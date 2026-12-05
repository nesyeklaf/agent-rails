// A stand-in for pi that runs agent-rails the way the owner meets it: commands, typed messages, the agent's turns,
// tool calls through the station guard, questions in the TUI or over RPC, commands, subagent processes, the session's
// journal. Tests script the agent and the person; everything agent-rails does in return is recorded.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import rails from "../src/index.ts";

export type Tool = { name: string; execute(id: string, params: any, signal?: unknown, update?: unknown, ctx?: unknown): Promise<any> };
export type ToolResult = { blocked?: string; text?: string; isError?: boolean };
/** What the scripted agent can do in one turn. */
export type Turn = {
	prompt: string;
	/** A tool call: first through the tool_call guard, then the registered tool (rail_submit, rail_board) or a stub. */
	call(tool: string, input?: Record<string, unknown>): Promise<ToolResult>;
	/** The assistant's text at the end of the turn. */
	say(text: string): void;
	/** The model call fails, as when the provider returns an error. */
	fail(message: string): void;
	/** Waits until the person aborts the turn (Escape or /rail abort). */
	hang(): Promise<void>;
};
export type Agent = (turn: Turn) => Promise<void> | void;
export type Dialog = { lines: string[]; key(data: string): void; answer(choice: string, comment?: string): void };
export type Rails = Record<string, { rail: string; briefs?: string; files?: Record<string, string> }>;

export type Options = {
	rails?: Rails;
	project?: Rails;
	trusted?: boolean;
	mode?: "tui" | "rpc" | "none";
	agent?: Agent;
	/** The person's answer to ui.select and ui.input (boundary choices, RPC questions, resume confirmation). */
	select?: (title: string, options: string[]) => string | undefined | Promise<string | undefined>;
	input?: (title: string) => string | undefined | Promise<string | undefined>;
	allTools?: string[];
	activeTools?: string[];
	/** pi's skill list; null: pi has not supplied one yet. */
	skills?: string[] | null;
	/** Journal entries of an earlier pi run in the same session. */
	entries?: { type: string; customType: string; data: unknown }[];
	/** pi.events, the bus other extensions such as pi-subagents listen on. */
	events?: { on(event: string, handler: (data: any) => void): () => void; emit(event: string, data: unknown): void };
};

const TOOLS = ["read", "write", "edit", "bash", "grep", "find", "ls", "rail_submit", "rail_board", "rail_step"];

function writeRails(root: string, all: Rails = {}) {
	for (const [name, rail] of Object.entries(all)) {
		const dir = join(root, name);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "rail.js"), rail.rail);
		writeFileSync(join(dir, "briefs.md"), rail.briefs ?? `# ${name}\n`);
		for (const [file, text] of Object.entries(rail.files ?? {})) {
			mkdirSync(dirname(join(dir, file)), { recursive: true });
			writeFileSync(join(dir, file), text);
		}
	}
}

/** A subagent stand-in: answers what the station's prompt says after REPLY<< and before >>. EXIT:n exits with n,
 * WORD:x answers {"word":"x"}, ERROR:text fails the model call, HANG waits to be killed, BAD-THEN:x answers prose first and
 * {"word":"x"} when told it was rejected; anything else is said as it is. */
const CHILD = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const prompt = fs.readFileSync(args[args.indexOf("--append-system-prompt") + 1], "utf8");
const reply = (/REPLY<<([\\s\\S]*?)>>/.exec(prompt) || [, "{}"])[1];
const emit = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
const usage = { input: 100, output: 20, cacheRead: 50, cacheWrite: 5, cost: { total: 0.001 } };
const say = (text, extra = {}) => emit({ type: "message_end", message: { role: "assistant", content: [{ type: "text", text }], usage, ...extra } });
emit({ type: "turn_start" });
emit({ type: "tool_execution_start", toolName: "read", args: { path: "notes.md" } });
emit({ type: "tool_execution_end", toolName: "read" });
if (reply.startsWith("EXIT:")) { process.stderr.write("child broke"); process.exit(Number(reply.slice(5))); }
else if (reply.startsWith("ERROR:")) say("", { stopReason: "error", errorMessage: reply.slice(6) });
else if (reply === "HANG") setInterval(() => {}, 1000);
else if (reply.startsWith("BAD-THEN:")) say(/was rejected/.test(prompt) ? JSON.stringify({ word: reply.slice(9) }) : "I looked, it is fine.");
else if (reply.startsWith("WORD:")) say(JSON.stringify({ word: reply.slice(5) }));
else say(reply);
`;

export async function harness(options: Options = {}) {
	const root = mkdtempSync(join(tmpdir(), "rails-flow-"));
	const agentDir = join(root, "agent");
	const cwd = join(root, "work");
	mkdirSync(join(agentDir, "rails"), { recursive: true });
	mkdirSync(cwd, { recursive: true });
	writeRails(join(agentDir, "rails"), options.rails);
	writeRails(join(cwd, ".pi", "rails"), options.project);
	const childPath = join(root, "child.cjs");
	writeFileSync(childPath, CHILD);
	chmodSync(childPath, 0o755);
	const skills = (options.skills ?? []).map((name) => {
		const dir = join(root, "skills", name);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${name}\n---\n\nSKILL-${name}\n`);
		return { name, filePath: join(dir, "SKILL.md"), baseDir: dir };
	});

	const env = { PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR, RAILS_PI_COMMAND: process.env.RAILS_PI_COMMAND, RAILS_SANDBOX: process.env.RAILS_SANDBOX };
	process.env.PI_CODING_AGENT_DIR = agentDir;
	process.env.RAILS_PI_COMMAND = childPath;
	process.env.RAILS_SANDBOX = "off";

	const handlers = new Map<string, ((event: any, ctx: any) => unknown)[]>();
	const commands = new Map<string, { description: string; handler(args: string, ctx: unknown): Promise<void> | void; getArgumentCompletions?: unknown }>();
	const tools = new Map<string, Tool>();
	const entries = [...(options.entries ?? [])];
	const notices: { text: string; level: string }[] = [];
	const messages: { content: string; triggerTurn?: boolean; details?: any }[] = [];
	const prompts: string[] = [];
	const selects: { title: string; options: string[] }[] = [];
	const statuses: (string | undefined)[] = [];
	const widgets: unknown[] = [];
	const dialogs: Dialog[] = [];
	let busy = false;
	let abortTurn: (() => void) | undefined;
	let aborted = false;

	const emit = (event: string, payload: unknown) => {
		let result: unknown;
		for (const handler of handlers.get(event) ?? []) result = handler(payload, ctx) ?? result;
		return result;
	};
	const agent = options.agent ?? (() => {});
	const runTurn = async (prompt: string) => {
		prompts.push(prompt);
		busy = true;
		aborted = false;
		const turn: Turn = {
			prompt,
			async call(name, input = {}) {
				const guard = emit("tool_call", { toolName: name, input }) as { block?: boolean; reason?: string } | undefined;
				if (guard?.block) return { blocked: guard.reason };
				const tool = tools.get(name);
				if (!tool) return { text: "ok" };
				const result = await tool.execute("call", input, undefined, undefined, ctx);
				return { text: result.content?.[0]?.text, isError: result.isError };
			},
			say: (text) => emit("message_end", { message: { role: "assistant", content: [{ type: "text", text }] } }),
			fail: (message) => emit("message_end", { message: { role: "assistant", content: [], stopReason: "error", errorMessage: message } }),
			hang: () => new Promise<void>((resolve) => (abortTurn = resolve)),
		};
		try {
			await agent(turn);
		} finally {
			busy = false;
			abortTurn = undefined;
			emit("agent_settled", { aborted });
		}
	};

	const pi = {
		on: (event: string, handler: (event: any, ctx: any) => unknown) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
		registerTool: (tool: Tool) => tools.set(tool.name, tool),
		registerCommand: (name: string, command: any) => commands.set(name, command),
		sendUserMessage: (text: string) => void setTimeout(() => void runTurn(text), 0),
		sendMessage: (message: { content: string; details?: unknown }, opts?: { triggerTurn?: boolean }) => messages.push({ ...message, triggerTurn: opts?.triggerTurn }),
		appendEntry: (customType: string, data: unknown) => entries.push({ type: "custom", customType, data }),
		exec: (command: string, args: string[], opts: { cwd?: string; timeout?: number; signal?: AbortSignal } = {}) =>
			new Promise((resolve) => {
				execFile(command, args, { cwd: opts.cwd, timeout: opts.timeout, signal: opts.signal, encoding: "utf8", maxBuffer: 1 << 26 }, (error: any, stdout, stderr) =>
					resolve({ stdout, stderr, code: error ? (typeof error.code === "number" ? error.code : 1) : 0, killed: Boolean(error?.killed || error?.signal) }),
				);
			}),
		getAllTools: () => (options.allTools ?? TOOLS).map((name) => ({ name })),
		getActiveTools: () => options.activeTools ?? options.allTools ?? TOOLS,
		getThinkingLevel: () => "off",
		events: options.events,
	};
	const mode = options.mode ?? "tui";
	const ui = {
		select: async (title: string, choices: string[]) => {
			// Labels built from a rail's own arrays come from the rail's VM realm; copy them into this one.
			selects.push({ title, options: [...choices] });
			return options.select?.(title, choices);
		},
		input: async (title: string) => options.input?.(title),
		notify: (text: string, level = "info") => notices.push({ text, level }),
		setStatus: (_key: string, text: string | undefined) => statuses.push(text),
		...(mode === "tui"
			? {
					setWidget: (_key: string, content: unknown) => widgets.push(content),
					custom: (factory: any) =>
						new Promise((done) => {
							const tui = { requestRender() {}, terminal: { rows: 31 } };
							const component = factory(tui, { fg: (_c: string, t: string) => t, bold: (t: string) => t }, {}, done);
							dialogs.push({
								get lines() {
									return component.render(61);
								},
								key: (data: string) => component.handleInput(data),
								answer: (choice: string, comment = "") => done({ choice, comment }),
							});
						}),
				}
			: {}),
	};
	const ctx = {
		cwd,
		hasUI: mode !== "none",
		mode: mode === "none" ? "print" : mode,
		ui,
		isIdle: () => !busy,
		hasPendingMessages: () => false,
		abort: () => {
			aborted = true;
			abortTurn?.();
		},
		model: { provider: "test", id: "model" },
		isProjectTrusted: () => options.trusted !== false,
		sessionManager: { getBranch: () => entries },
		getSystemPromptOptions: () => ({ skills: options.skills === null ? undefined : skills }),
	};

	rails(pi as never);
	emit("session_start", { type: "session_start" });

	const until = async (done: () => unknown, what = "condition") => {
		for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
		assert.ok(done(), `timed out waiting for ${what}`);
	};
	const h = {
		root,
		cwd,
		ctx,
		tools,
		commands,
		entries,
		notices,
		messages,
		prompts,
		selects,
		statuses,
		widgets,
		dialogs,
		until,
		emit,
		/** Runs a slash command the way the owner types it: "/rail list", "/rail:pick text". */
		async type(line: string) {
			const [, name, args = ""] = /^\/(\S+)\s*([\s\S]*)$/.exec(line) ?? [];
			const command = commands.get(name);
			assert.ok(command, `no command /${name}`);
			await command.handler(args, ctx);
		},
		/** The owner writes a normal message. Returns agent-rails' verdict: handled (held) or continue. */
		write: (text: string) => emit("input", { text, source: "interactive" }) as { action: string } | undefined,
		/** The agent's own turn that calls rail_board; the turn then ends. */
		async board(rail: string, input?: unknown) {
			const result = await tools.get("rail_board")!.execute("b", { rail, input }, undefined, undefined, ctx);
			// The agent's turn ends with the call; a turn already running (a station's) ends on its own.
			if (!busy) emit("agent_settled", {});
			return { text: result.content[0].text as string, isError: Boolean(result.isError) };
		},
		/** The journey's last message, once it arrived. */
		async ended() {
			await until(() => messages.some((m) => /\] (done|failed|paused|aborted)/.test(m.content)), "the journey's end message");
			return messages.filter((m) => /\] (done|failed|paused|aborted)/.test(m.content)).at(-1)!;
		},
		journal: () => entries.filter((e) => e.customType === "rail").map((e) => e.data as any),
		/** The widget as drawn now, or undefined when there is none. */
		widget(): string[] | undefined {
			const content = widgets.at(-1);
			if (typeof content !== "function") return undefined;
			const component = content({ requestRender() {} }, { fg: (_c: string, t: string) => t });
			const lines = component.render(61);
			component.dispose?.();
			return lines;
		},
		said: (pattern: RegExp) => notices.some((n) => pattern.test(n.text)),
		restore() {
			for (const [key, value] of Object.entries(env)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		},
	};
	return h;
}
export type Harness = Awaited<ReturnType<typeof harness>>;
