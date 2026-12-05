// The carrier rail_step (decision 0003): pi runs a tool only inside a tool call, so a journey that reaches a tool step
// asks the agent to call rail_step once and keeps that call open, running every step up to the next drive or the end in it.
import { STEP } from "./define.ts";
import { Paused } from "./journey.ts";
import type { Ctx, Pi } from "./session.ts";

export { STEP };

/** The part of pi's tool context a tool step needs. */
export type ToolCtx = {
	executeTool(name: string, args: unknown, options?: { signal?: AbortSignal }): Promise<{ result: { content?: { type: string; text?: string }[]; details?: unknown }; isError: boolean }>;
};
export type Lease = { ctx: ToolCtx; signal: AbortSignal };

/** Registers rail_step once, at extension load, so the tool list never changes during a session.
 * startWithinMs: how long a request may wait for its turn to start; pi drops a prompt it refuses (no model, no auth) without a turn. */
export function installLease(pi: Pi, untilIdle: (ctx: Ctx) => Promise<void>, options: { startWithinMs?: number } = {}) {
	const startWithinMs = options.startWithinMs ?? 30_000;
	let waiting: ((lease: Lease) => void) | undefined;
	let pending: Promise<Lease> | undefined;
	let held: (Lease & { release(): void }) | undefined;
	let settled: (() => void)[] = [];
	let started: (() => void)[] = [];
	let lastError = "";

	pi.registerTool({
		name: STEP,
		label: "Rail step",
		description: "Run the rail's next steps. Call it only when a rail message asks for it, with no arguments, then end your turn.",
		promptSnippet: "Run a rail's next steps when the rail asks for it",
		parameters: { type: "object", properties: {} },
		async execute(_id: string, _params: unknown, signal: AbortSignal, _update: unknown, ctx: ToolCtx) {
			const ready = waiting;
			if (!ready) return { content: [{ type: "text", text: "No rail step waits for rail_step now." }], details: undefined, isError: true };
			waiting = undefined;
			await new Promise<void>((release) => {
				held = { ctx, signal, release };
				signal.addEventListener("abort", () => release(), { once: true });
				ready({ ctx, signal });
			});
			held = undefined;
			return { content: [{ type: "text", text: "The rail ran its steps. End your turn now." }], details: undefined, terminate: true };
		},
	});

	pi.on("agent_start", () => {
		const ready = started;
		started = [];
		for (const resolve of ready) resolve();
	});
	pi.on("message_end", (event: { message?: { role?: string; stopReason?: string; errorMessage?: string } }) => {
		if (event.message?.role === "assistant") lastError = event.message.stopReason === "error" ? (event.message.errorMessage ?? "the model call failed") : "";
	});
	pi.on("agent_settled", () => {
		const ready = settled;
		settled = [];
		for (const resolve of ready) resolve();
	});

	/** The open rail_step call, or a new one; steps asking at once share one request. The signal stops the wait.
	 * An aborted request drops its waiter at once, so a rail_step call that comes later returns instead of holding a turn nobody releases. */
	function acquire(ctx: Ctx, why: string, signal?: AbortSignal): Promise<Lease> {
		if (held && !held.signal.aborted) return Promise.resolve(held);
		if (!pending) {
			const asked: Promise<Lease> = request(ctx, why, signal).finally(() => {
				if (pending === asked) pending = undefined;
			});
			pending = asked;
		}
		if (!signal) return pending;
		const stopped = stoppedBy(signal);
		return Promise.race([pending, stopped.promise]).finally(stopped.dispose);
	}

	/** Asks the agent to call rail_step, once more if its turn ends without the call. */
	async function request(ctx: Ctx, why: string, signal?: AbortSignal): Promise<Lease> {
		let grant: ((lease: Lease) => void) | undefined;
		const stopped = signal ? stoppedBy(signal) : undefined;
		stopped?.promise.catch(() => {});
		const stop = stopped ? [stopped.promise] : [];
		try {
			for (let attempt = 0; attempt < 2; attempt++) {
				await untilIdle(ctx);
				if (signal?.aborted) throw new Error("aborted");
				const granted = new Promise<Lease>((resolve) => (waiting = grant = resolve));
				const ended = new Promise<"ended">((resolve) => settled.push(() => resolve("ended")));
				let timer: ReturnType<typeof setTimeout> | undefined;
				const unstarted = new Promise<"unstarted">((resolve) => {
					timer = setTimeout(() => resolve("unstarted"), startWithinMs);
					started.push(() => clearTimeout(timer));
				});
				lastError = "";
				pi.sendUserMessage(`${why} Call ${STEP} now, with no arguments; the rail runs its next steps inside that call. End your turn when it returns.`);
				const outcome = await Promise.race([granted, ended, unstarted, ...stop]).finally(() => clearTimeout(timer));
				// A busy session started the turn after all; only an idle one dropped the prompt.
				const settledOutcome = outcome === "unstarted" && !ctx.isIdle() ? await Promise.race([granted, ended, ...stop]) : outcome;
				if (settledOutcome === "unstarted")
					throw new Paused(`pi started no turn for the ${STEP} request within ${startWithinMs / 1000}s; it refused the prompt (pi shows why: no model or no auth); /rail resume runs the step again`);
				if (settledOutcome !== "ended") return settledOutcome;
				if (lastError) throw new Paused(`the model call failed: ${lastError.slice(0, 300)}; /rail resume runs the step again`);
				if (signal?.aborted) throw new Error("aborted");
			}
			throw new Error(`the agent did not call ${STEP}`);
		} finally {
			if (waiting === grant) waiting = undefined;
			stopped?.dispose();
		}
	}

	/** Ends the open rail_step call, so the agent's turn ends; the next drive brief starts a new one. */
	function release(): void {
		held?.release();
		held = undefined;
	}

	return { acquire, release, holding: () => Boolean(held) };
}

function stoppedBy(signal: AbortSignal): { promise: Promise<never>; dispose(): void } {
	let stop = () => {};
	const promise = new Promise<never>((_, reject) => {
		stop = () => reject(new Error("aborted"));
		if (signal.aborted) stop();
		else signal.addEventListener("abort", stop, { once: true });
	});
	return { promise, dispose: () => signal.removeEventListener("abort", stop) };
}
