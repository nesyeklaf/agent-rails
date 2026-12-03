import type { JsonSchema } from "./schema.ts";
import { check, coerce, parseAnswer } from "./schema.ts";
import { Paused } from "./journey.ts";

export type Ui = {
	select(title: string, options: string[]): Promise<string | undefined>;
	input(title: string, placeholder?: string): Promise<string | undefined>;
	notify(message: string, level?: "info" | "warning" | "error"): void;
	setStatus(key: string, text: string | undefined): void;
};

export type Ctx = {
	cwd: string;
	hasUI: boolean;
	ui: Ui;
	isIdle(): boolean;
	hasPendingMessages(): boolean;
	abort(): void;
	model?: { provider: string; id: string };
	sessionManager: { getBranch(): readonly { type?: string; customType?: string; data?: unknown }[] };
	isProjectTrusted?(): boolean;
	getSystemPromptOptions?(): { skills?: { name: string; filePath: string; baseDir: string }[] };
};

export type Pi = {
	on(event: string, handler: (event: any, ctx: Ctx) => unknown): void;
	registerTool(tool: Record<string, unknown>): void;
	registerFlag?(name: string, options: Record<string, unknown>): void;
	registerCommand(name: string, options: { description: string; handler: (args: string, ctx: Ctx) => Promise<void> | void }): void;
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
	getAllTools(): { name: string }[];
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

export function installSession(pi: Pi, isJourneyActive: () => boolean) {
	let step: Step | undefined;
	let lastText = "";
	let waiters: ((aborted: boolean) => void)[] = [];

	pi.on("tool_call", (event: { toolName: string }) => {
		const name = baseName(event.toolName);
		if (name === "rail_board" && isJourneyActive()) return { block: true, reason: "A journey is running in this session; it cannot board another rail." };
		if (step && name !== "codemode" && !step.allowed.has(name))
			return { block: true, reason: `Station ${step.station} does not allow ${event.toolName}. Allowed: ${[...step.allowed].join(", ") || "none"}.` };
		return undefined;
	});

	pi.on("message_end", (event: { message?: { role?: string; content?: unknown } }) => {
		if (event.message?.role === "assistant") {
			const said = textOf(event.message);
			if (said.trim()) lastText = said;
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

	async function turn(ctx: Ctx, prompt: string): Promise<{ text: string; aborted: boolean }> {
		await untilIdle(ctx);
		lastText = "";
		const done = settled();
		pi.sendUserMessage(prompt);
		const aborted = await done;
		return { text: lastText, aborted };
	}

	async function drive(ctx: Ctx, station: string, prompt: string, tools: string[], schema?: JsonSchema): Promise<unknown> {
		const current: Step = { allowed: new Set(tools.map(baseName)), schema, submitted: false, station };
		step = current;
		try {
			let result = await turn(ctx, prompt);
			if (result.aborted) throw new Paused(`station ${station} was interrupted; /rail resume runs it again`);
			if (!schema) return { said: result.text };
			const accept = (text: string) => {
				if (current.submitted) return;
				const parsed = parseAnswer(text);
				if (parsed === undefined) return;
				const value = coerce(parsed, schema);
				if (!check(value, schema)) Object.assign(current, { value, submitted: true });
			};
			accept(result.text);
			if (!current.submitted) {
				result = await turn(ctx, `You ended station ${station} without its value. Answer now with only a \`\`\`json block holding a value that matches the station's JSON schema.`);
				if (result.aborted) throw new Paused(`station ${station} was interrupted; /rail resume runs it again`);
				accept(result.text);
			}
			if (!current.submitted) throw new Error(`station ${station} ended without a valid value (last text: ${result.text.slice(0, 300)})`);
			return current.value;
		} finally {
			step = undefined;
		}
	}

	return { drive, untilIdle };
}
