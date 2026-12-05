// The carrier rail_step (decision 0003): pi runs a tool only inside a tool call, so a journey that reaches a tool step
// asks the agent to call rail_step once and keeps that call open, running every step up to the next drive or the end in it.
import type { Ctx, Pi } from "./session.ts";

export const STEP = "rail_step";

/** The part of pi's tool context a tool step needs. */
export type ToolCtx = {
	executeTool(name: string, args: unknown, options?: { signal?: AbortSignal }): Promise<{ result: { content?: { type: string; text?: string }[]; details?: unknown }; isError: boolean }>;
};
export type Lease = { ctx: ToolCtx; signal: AbortSignal };

/** Registers rail_step once, at extension load, so the tool list never changes during a session. */
export function installLease(pi: Pi, untilIdle: (ctx: Ctx) => Promise<void>) {
	let waiting: ((lease: Lease) => void) | undefined;
	let held: (Lease & { release(): void }) | undefined;
	let settled: (() => void)[] = [];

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

	pi.on("agent_settled", () => {
		const ready = settled;
		settled = [];
		for (const resolve of ready) resolve();
	});

	/** The open rail_step call, or a new one: the agent is asked to call rail_step, once more if its turn ends without the call. */
	async function acquire(ctx: Ctx, why: string): Promise<Lease> {
		if (held && !held.signal.aborted) return held;
		for (let attempt = 0; attempt < 2; attempt++) {
			await untilIdle(ctx);
			const granted = new Promise<Lease>((resolve) => (waiting = resolve));
			const ended = new Promise<undefined>((resolve) => settled.push(() => resolve(undefined)));
			pi.sendUserMessage(`${why} Call ${STEP} now, with no arguments; the rail runs its next steps inside that call. End your turn when it returns.`);
			const lease = await Promise.race([granted, ended]);
			if (lease) return lease;
		}
		waiting = undefined;
		throw new Error(`the agent did not call ${STEP}`);
	}

	/** Ends the open rail_step call, so the agent's turn ends; the next drive brief starts a new one. */
	function release(): void {
		held?.release();
		held = undefined;
	}

	return { acquire, release, holding: () => Boolean(held) };
}
