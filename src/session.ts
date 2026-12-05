import { isAbsolute, relative, resolve } from "node:path";
import type { JsonSchema } from "./schema.ts";
import { check, coerce, parseAnswer } from "./schema.ts";
import { SUBMIT } from "./prompt.ts";
import { Paused } from "./journey.ts";
import type { ThinkRegistry } from "./think.ts";

export type Ui = {
	select(title: string, options: string[], opts?: { signal?: AbortSignal }): Promise<string | undefined>;
	input(title: string, placeholder?: string, opts?: { signal?: AbortSignal }): Promise<string | undefined>;
	notify(message: string, level?: "info" | "warning" | "error"): void;
	setStatus(key: string, text: string | undefined): void;
	/** TUI only: a component above the editor; undefined removes it. */
	setWidget?(key: string, content: WidgetFactory | undefined): void;
	/** TUI only: a custom dialog in place of the editor. */
	custom?: unknown;
};

export type WidgetFactory = (
	tui: { requestRender(): void },
	theme: { fg(color: string, text: string): string },
) => { render(width: number): string[]; invalidate(): void; dispose?(): void };

export type Ctx = {
	cwd: string;
	hasUI: boolean;
	mode?: "tui" | "rpc" | "json" | "print";
	ui: Ui;
	isIdle(): boolean;
	hasPendingMessages(): boolean;
	abort(): void;
	model?: { provider: string; id: string; api?: string };
	modelRegistry?: ThinkRegistry;
	sessionManager: { getBranch(): readonly { type?: string; customType?: string; data?: unknown }[] };
	isProjectTrusted?(): boolean;
	getSystemPromptOptions?(): { skills?: { name: string; filePath: string; baseDir: string }[] };
};

/** pi.events: the bus extensions talk to each other on. */
export type EventBus = {
	on(event: string, handler: (data: unknown) => void): () => void;
	emit(event: string, data: unknown): void;
};

export type Pi = {
	events?: EventBus;
	on(event: string, handler: (event: any, ctx: Ctx) => unknown): void;
	registerTool(tool: Record<string, unknown>): void;
	registerCommand(
		name: string,
		options: {
			description: string;
			getArgumentCompletions?: (prefix: string) => { value: string; label: string; description?: string }[] | null;
			handler: (args: string, ctx: Ctx) => Promise<void> | void;
		},
	): void;
	sendUserMessage(content: string, options?: { deliverAs?: "steer" | "followUp" }): void;
	sendMessage(
		message: { customType: string; content: string; display: boolean; details?: unknown },
		options?: { triggerTurn?: boolean; deliverAs?: string },
	): void;
	appendEntry(customType: string, data?: unknown): void;
	exec(
		command: string,
		args: string[],
		options?: { cwd?: string; timeout?: number; signal?: AbortSignal },
	): Promise<{ stdout: string; stderr: string; code: number; killed?: boolean }>;
	getAllTools(): { name: string; exposure?: string }[];
	getActiveTools(): string[];
	getThinkingLevel(): string;
};

export function baseName(toolName: string): string {
	const at = toolName.lastIndexOf("__");
	return toolName.startsWith("mcp__") && at > 4 ? toolName.slice(at + 2) : toolName;
}

function textOf(message: { content?: unknown }): string {
	const content = message.content;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((part) => part && part.type === "text")
		.map((part) => part.text)
		.join("");
}

type Step = { allowed: Set<string>; schema?: JsonSchema; value?: unknown; submitted: boolean; station: string };

/** Whether a tool's path (relative to cwd, absolute, or ~/...) lands inside cwd. */
export function inside(cwd: string, path: string): boolean {
	const home = process.env.HOME ?? "";
	const full = resolve(cwd, path.startsWith("~/") && home ? home + path.slice(1) : path);
	const rel = relative(resolve(cwd), full);
	return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** toolStation: the station whose tool steps run in the open rail_step call, if one is open. */
export function installSession(pi: Pi, isJourneyActive: () => boolean, toolStation: () => string | undefined = () => undefined) {
	let step: Step | undefined;
	let lastText = "";
	let lastError = "";
	let waiters: ((aborted: boolean) => void)[] = [];

	pi.registerTool({
		name: SUBMIT,
		label: "Rail submit",
		description: "Submit the value the current rail station asks for. Refused outside a rail station.",
		promptSnippet: "Submit a rail station's result",
		parameters: { type: "object", properties: { value: { description: "The value the station's JSON schema asks for" } }, required: ["value"] },
		async execute(_id: string, params: { value: unknown }) {
			if (!step?.schema) return { content: [{ type: "text", text: "No rail station expects a value now." }], details: undefined, isError: true };
			const value = coerce(params.value, step.schema);
			const problem = check(value, step.schema);
			if (problem)
				return { content: [{ type: "text", text: `Rejected: ${problem}. Call ${SUBMIT} again with a corrected value.` }], details: undefined, isError: true };
			step.value = value;
			step.submitted = true;
			return { content: [{ type: "text", text: "Recorded. The station is done." }], details: undefined, terminate: true };
		},
	});

	pi.on("tool_call", (event: { toolName: string; input?: Record<string, unknown> }, ctx?: { cwd?: string }) => {
		const name = baseName(event.toolName);
		if (name === SUBMIT && !step?.schema) return { block: true, reason: "No rail station expects a value now." };
		if (name === "rail_board" && isJourneyActive()) return { block: true, reason: "A journey is running in this session; it cannot board another rail." };
		if (step && name !== "codemode" && !step.allowed.has(name))
			return { block: true, reason: `Station ${step.station} does not allow ${event.toolName}. Allowed: ${[...step.allowed].join(", ") || "none"}.` };
		// A station writes into the project the rail runs for, also when the code it reads lives elsewhere.
		const station = step?.station ?? toolStation();
		const target = event.input?.path;
		if (station && ctx?.cwd && (name === "write" || name === "edit") && typeof target === "string" && !inside(ctx.cwd, target))
			return { block: true, reason: `Station ${station} writes only inside the working directory ${ctx.cwd}; ${target} is outside it. Use a path relative to it.` };
		return undefined;
	});

	pi.on("message_end", (event: { message?: { role?: string; content?: unknown; stopReason?: string; errorMessage?: string } }) => {
		if (event.message?.role === "assistant") {
			const said = textOf(event.message);
			if (said.trim()) lastText = said;
			lastError = event.message.stopReason === "error" ? (event.message.errorMessage ?? "the model call failed") : "";
		}
	});

	pi.on("agent_settled", (event: { aborted?: boolean }) => {
		const ready = waiters;
		waiters = [];
		for (const resolve of ready) resolve(Boolean(event?.aborted));
	});

	const settled = () => new Promise<boolean>((resolve) => waiters.push(resolve));

	async function untilIdle(ctx: Ctx): Promise<void> {
		for (let i = 0; i < 600 && (!ctx.isIdle() || ctx.hasPendingMessages()); i++) {
			await Promise.race([settled(), new Promise((resolve) => setTimeout(resolve, 500))]);
		}
		if (!ctx.isIdle()) throw new Error("the session never became idle");
	}

	/** One agent turn. A turn that was interrupted or whose model call failed pauses the journey: resuming runs the station again. */
	async function turn(ctx: Ctx, station: string, prompt: string): Promise<string> {
		await untilIdle(ctx);
		lastText = "";
		lastError = "";
		const done = settled();
		pi.sendUserMessage(prompt);
		if (await done) throw new Paused(`station ${station} was interrupted; /rail resume runs it again`);
		if (lastError) throw new Paused(`station ${station} stopped, the model call failed: ${lastError.slice(0, 300)}; /rail resume runs it again`);
		return lastText;
	}

	async function drive(ctx: Ctx, station: string, prompt: string, tools: string[], schema?: JsonSchema): Promise<unknown> {
		const current: Step = { allowed: new Set([...tools.map(baseName), ...(schema ? [SUBMIT] : [])]), schema, submitted: false, station };
		step = current;
		try {
			let text = await turn(ctx, station, prompt);
			if (!schema) return { said: text };
			const accept = (text: string) => {
				if (current.submitted) return;
				const parsed = parseAnswer(text);
				if (parsed === undefined) return;
				const value = coerce(parsed, schema);
				if (!check(value, schema)) Object.assign(current, { value, submitted: true });
			};
			accept(text);
			if (!current.submitted) {
				text = await turn(ctx, station, `You ended station ${station} without its value. Call ${SUBMIT} now with the value.`);
				accept(text);
			}
			if (!current.submitted) throw new Error(`station ${station} ended without a valid ${SUBMIT} (last text: ${text.slice(0, 300)})`);
			return current.value;
		} finally {
			step = undefined;
		}
	}

	return { drive, untilIdle };
}
