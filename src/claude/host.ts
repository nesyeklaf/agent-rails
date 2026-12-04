// Claude Code host for rails. Claude Code runs each hook as a fresh process, so nothing lives in memory: every hook
// replays the session's open journey from its logbook file with the same engine pi uses (createJourney) until the
// journey waits, for the agent (drive), for the owner (ask), or for this hook to run a command or a subagent.
//   pre     PreToolUse: rail_board starts a journey, rail_submit is checked and logged, other tools are limited per station.
//   stop    Stop: runs run and spawn stations, then blocks the stop with the next drive brief, or lets the turn end.
//   prompt  UserPromptSubmit: the owner's message answers an open ask station.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DriveStation, Rail, SpawnStation } from "../define.ts";
import { expandArgv, sandboxed, sandboxMode } from "../exec.ts";
import type { CallRecord, EndRecord, JournalRecord, StartRecord } from "../journal.ts";
import { type AskQuestion, createJourney, type Executors, handoffOf, Paused, type StationInfo } from "../journey.ts";
import { type SkillRef, stationPrompt, SUBMIT } from "../prompt.ts";
import { findRail, type RailRoot } from "../registry.ts";
import { check, coerce, type JsonSchema, parseAnswer } from "../schema.ts";
import { baseName, inside } from "../session.ts";

export type HookEvent = "pre" | "stop" | "prompt";

/** The fields of Claude Code's hook input this host reads. */
export type HookInput = {
	session_id: string;
	transcript_path?: string;
	cwd?: string;
	prompt?: string;
	tool_name?: string;
	tool_input?: Record<string, unknown>;
	last_assistant_message?: string;
};

export type Env = {
	/** The project the journey works in. */
	project: string;
	/** Where the plugin lives; its rails/ folder holds the bundled rails. */
	pluginRoot: string;
	/** Writable plugin state; logbooks go to journeys/ inside it. */
	dataDir: string;
	home: string;
	/** The command a spawn station runs, normally claude. */
	claude: string;
	skills?: Map<string, SkillRef>;
	now?: () => string;
	trace?: (line: string) => void;
};

/** Claude Code tools for the pi tool names rails use. Names without an entry pass as they are (MCP and custom tools). */
export const CLAUDE_TOOLS: Record<string, string[]> = {
	read: ["Read"],
	bash: ["Bash"],
	edit: ["Edit", "MultiEdit", "NotebookEdit"],
	write: ["Write"],
	grep: ["Grep"],
	find: ["Glob"],
	ls: ["Glob"],
};
/** Tools that only manage the conversation; a station never needs to forbid them. ToolSearch loads rail_submit. */
const ALWAYS = new Set(["ToolSearch", "TodoWrite"]);
const WRITERS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

export function claudeTools(tools: string[]): string[] {
	return [...new Set(tools.flatMap((tool) => CLAUDE_TOOLS[tool] ?? [tool]))];
}

/** Where Claude Code looks for rails; the first root that has a name wins. Rails written for pi work unchanged. */
export function claudeRoots(env: Pick<Env, "project" | "home" | "pluginRoot">): RailRoot[] {
	return [
		{ dir: join(env.project, ".claude", "rails"), scope: "project" },
		{ dir: join(env.home, ".claude", "rails"), scope: "user" },
		{ dir: join(env.project, ".pi", "rails"), scope: "project" },
		{ dir: join(env.home, ".pi", "agent", "rails"), scope: "user" },
		{ dir: join(env.pluginRoot, "rails"), scope: "bundled" },
	];
}

/** Records only this host writes, next to the engine's: a brief was shown, the agent was nudged once, the station gave up. */
type ShownRecord = { t: "shown"; journey: string; seq: number; at: string };
type NudgeRecord = { t: "nudge"; journey: string; seq: number; at: string };
type GiveUpRecord = { t: "giveup"; journey: string; seq: number; error: string; at: string };
type LogRecord = JournalRecord | ShownRecord | NudgeRecord | GiveUpRecord;

type Waiting =
	| { kind: "drive"; journey: string; station: string; seq: number; prompt: string; tools: string[]; output?: JsonSchema; shown: boolean; nudged: boolean }
	| { kind: "ask"; journey: string; station: string; seq: number; title: string; question: AskQuestion; shown: boolean }
	| { kind: "run" | "spawn"; journey: string; station: string; seq: number };
type State = { kind: "none" } | { kind: "ended"; rail: Rail; end: EndRecord } | Waiting;

type PreOutput = { hookSpecificOutput: { hookEventName: "PreToolUse"; permissionDecision: "allow" | "deny"; permissionDecisionReason: string } };
type StopOutput = { decision: "block"; reason: string } | { systemMessage: string };
type PromptOutput = { decision: "block"; reason: string } | { hookSpecificOutput: { hookEventName: "UserPromptSubmit"; additionalContext: string } };
export type HookOutput = PreOutput | StopOutput | PromptOutput | undefined;

export function createHost(input: HookInput, env: Env) {
	const now = env.now ?? (() => new Date().toISOString());
	const trace = env.trace ?? (() => {});
	const book = join(env.dataDir, "journeys", `${input.session_id.replace(/[^\w-]/g, "_")}.jsonl`);
	const roots = claudeRoots(env);

	const read = (): LogRecord[] =>
		existsSync(book)
			? readFileSync(book, "utf8")
					.split("\n")
					.filter(Boolean)
					.map((line) => JSON.parse(line))
			: [];
	const add = (record: LogRecord) => {
		mkdirSync(join(env.dataDir, "journeys"), { recursive: true });
		appendFileSync(book, `${JSON.stringify(record)}\n`);
	};

	function open(): { start: StartRecord; mine: LogRecord[] } | undefined {
		const all = read();
		const start = all.filter((r): r is StartRecord => r.t === "start").at(-1);
		if (!start || all.some((r) => r.t === "end" && r.journey === start.journey)) return undefined;
		return { start, mine: all.filter((r) => r.journey === start.journey) };
	}

	/** Replays the open journey up to where it waits. With execute false, run and spawn stations wait instead of running. */
	async function advance(execute: boolean): Promise<State> {
		const current = open();
		if (!current) return { kind: "none" };
		const { start, mine } = current;
		const rail = findRail(env.project, start.rail, true, roots);
		const replay = new Map(mine.filter((r): r is CallRecord => r.t === "call").map((r) => [r.seq, r]));
		const has = (t: LogRecord["t"], seq: number) => mine.some((r) => r.t === t && "seq" in r && r.seq === seq);
		const gaveUp = (seq: number) => mine.find((r): r is GiveUpRecord => r.t === "giveup" && r.seq === seq);
		let waiting: Waiting | undefined;
		let end: EndRecord | undefined;
		const wait = (w: Waiting): never => {
			waiting = w;
			throw new Paused(`station ${w.station} waits`);
		};
		const skills = env.skills ?? new Map();
		const executors: Executors = {
			async drive(station: DriveStation, info: StationInfo, vars) {
				const failed = gaveUp(info.seq);
				if (failed) throw new Error(failed.error);
				const prompt = stationPrompt(rail, station, info, vars, { skills, answerBy: "tool", cwd: env.project });
				return wait({ kind: "drive", journey: info.journey, station: info.station, seq: info.seq, prompt, tools: station.tools, output: station.output, shown: has("shown", info.seq), nudged: has("nudge", info.seq) });
			},
			async spawn(station: SpawnStation, info, vars) {
				if (!execute) return wait({ kind: "spawn", journey: info.journey, station: info.station, seq: info.seq });
				return spawnStation(rail, station, info, vars, skills);
			},
			async run(station, info, args) {
				if (!execute) return wait({ kind: "run", journey: info.journey, station: info.station, seq: info.seq });
				const mode = sandboxMode();
				const argv = sandboxed([...expandArgv(station.argv, rail.dir), ...args], { cwd: env.project, net: station.net, mode });
				const result = spawnSync(argv[0], argv.slice(1), { cwd: env.project, encoding: "utf8", timeout: station.timeout * 1000, maxBuffer: 1 << 26 });
				const clip = (text: string) => (text.length > 20_000 ? `…${text.slice(-20_000)}` : text);
				trace(`run ${info.station} exit ${result.status} (${mode})`);
				return { ok: result.status === 0, code: result.status ?? -1, stdout: clip(result.stdout ?? ""), stderr: clip(result.stderr ?? (result.error?.message ?? "")), sandbox: mode };
			},
			async ask(station, info, question) {
				if (!question.choices?.length) throw new Error(`station ${info.station} asks a question without choices`);
				return wait({ kind: "ask", journey: info.journey, station: info.station, seq: info.seq, title: station.title, question, shown: has("shown", info.seq) });
			},
			today: () => now().slice(0, 10),
			now,
		};
		const journey = createJourney({
			id: start.journey,
			rail,
			input: start.input,
			replay,
			executors,
			record: (r) => {
				if (r.t === "pause") return;
				add(r);
				if (r.t === "end") end = r;
			},
		});
		const outcome = await journey.start();
		if (outcome.outcome === "paused" && waiting) return waiting;
		if (end) {
			trace(`journey ${start.journey} ${end.outcome}`);
			return { kind: "ended", rail, end };
		}
		throw new Error(`journey ${start.journey} paused without a station: ${outcome.outcome === "paused" ? outcome.reason : outcome.outcome}`);
	}

	async function spawnStation(rail: Rail, station: SpawnStation, info: StationInfo, vars: Record<string, unknown>, skills: Map<string, SkillRef>) {
		const tools = claudeTools(station.tools).join(",");
		const model = lastAssistant().model;
		let problem = "";
		for (let attempt = 0; attempt < 2; attempt++) {
			const prompt =
				stationPrompt(rail, station, info, vars, { skills, answerBy: "text", cwd: env.project }) +
				(problem ? `\n\nYour last answer was rejected: ${problem}. Answer again.` : "");
			// No settings, no MCP servers, no plugins: the child sees only the station's tools, all of them allowed.
			const args = ["-p", "--output-format", "json", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", tools, "--allowedTools", tools];
			if (model) args.push("--model", model);
			trace(`spawn ${info.station} start`);
			const child = spawnSync(env.claude, args, { cwd: env.project, input: prompt, encoding: "utf8", timeout: 1_800_000, maxBuffer: 1 << 26, env: { ...process.env, RAILS_CLAUDE_CHILD: "1" } });
			if (child.error) throw new Error(`subagent of station ${info.station} did not start: ${child.error.message}`);
			let text = child.stdout ?? "";
			try {
				const result = JSON.parse(text);
				if (result.is_error) throw new Error(`subagent of station ${info.station} failed: ${String(result.result).slice(0, 300)}`);
				text = String(result.result ?? "");
			} catch (error) {
				if (!(error instanceof SyntaxError)) throw error;
			}
			trace(`spawn ${info.station} exit ${child.status}`);
			if (child.status !== 0 && !text.trim()) throw new Error(`subagent of station ${info.station} exited ${child.status}: ${(child.stderr ?? "").slice(0, 300)}`);
			if (!station.output) return { said: text };
			const parsed = parseAnswer(text);
			const value = parsed === undefined ? undefined : coerce(parsed, station.output);
			problem = value === undefined ? "it held no JSON value" : (check(value, station.output) ?? "");
			if (!problem) return value;
		}
		throw new Error(`subagent of station ${info.station} gave no valid value: ${problem}`);
	}

	/** The agent's last words and model, from the hook input or the transcript. */
	function lastAssistant(): { text: string; model?: string } {
		let text = typeof input.last_assistant_message === "string" ? input.last_assistant_message : "";
		let model: string | undefined;
		if (!input.transcript_path || !existsSync(input.transcript_path)) return { text };
		const lines = readFileSync(input.transcript_path, "utf8").trim().split("\n").reverse();
		for (const line of lines) {
			let entry: { type?: string; message?: { model?: string; content?: { type: string; text?: string }[] } };
			try {
				entry = JSON.parse(line);
			} catch {
				continue;
			}
			if (entry.type !== "assistant") continue;
			model ??= entry.message?.model;
			if (!text) text = (entry.message?.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
			if (text && model) break;
		}
		return { text, model: model && model !== "<synthetic>" ? model : undefined };
	}

	const deny = (reason: string): PreOutput => {
		trace(`deny ${input.tool_name}: ${reason.slice(0, 120)}`);
		return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
	};
	const allow = (reason: string): PreOutput => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: reason } });

	function board(args: Record<string, unknown>): PreOutput {
		if (open()) return deny("A journey is running in this session; it cannot board another rail.");
		let rail: Rail;
		try {
			rail = findRail(env.project, String(args.rail ?? ""), true, roots);
		} catch (error) {
			return deny((error as Error).message);
		}
		if (!rail.modelInvocation) return deny(`rail ${rail.name} is not open to the agent (no modelInvocation: true). The owner starts it.`);
		const value = coerce(args.input ?? {}, rail.input);
		const problem = check(value, rail.input, "input");
		if (problem) return deny(`rail ${rail.name}: ${problem}`);
		const journey = `j-${randomBytes(3).toString("hex")}`;
		add({ t: "start", journey, rail: rail.name, hash: rail.hash, input: value, at: now() });
		trace(`board ${rail.name} ${journey}`);
		return allow("rail boarded");
	}

	async function pre(): Promise<HookOutput> {
		const name = baseName(input.tool_name ?? "");
		const args = input.tool_input ?? {};
		if (name === "rail_board") return board(args);
		const state = await advance(false);
		if (name === SUBMIT) {
			if (state.kind !== "drive" || !state.shown || !state.output) return deny("No rail station expects a value now.");
			const value = coerce(args.value, state.output);
			const problem = check(value, state.output);
			if (problem) return deny(`Rejected: ${problem}. Call ${SUBMIT} again with a corrected value.`);
			add({ t: "call", journey: state.journey, seq: state.seq, kind: "drive", station: state.station, value, at: now() });
			trace(`submit ${state.station}`);
			return allow("value recorded");
		}
		if (state.kind === "none" || state.kind === "ended" || ALWAYS.has(name)) return undefined;
		if (state.kind === "drive" && state.shown) {
			const allowed = claudeTools(state.tools);
			if (!allowed.includes(name)) return deny(`Station ${state.station} does not allow ${input.tool_name}. Allowed: ${allowed.join(", ") || "none"}.`);
			const target = args.file_path ?? args.notebook_path;
			if (WRITERS.has(name) && typeof target === "string" && !inside(env.project, target))
				return deny(`Station ${state.station} writes only inside the working directory ${env.project}; ${target} is outside it. Use a path inside it.`);
			return undefined;
		}
		if (state.kind === "ask") return deny("The rail waits for the owner's answer. End your turn.");
		return deny("The rail continues when your turn ends. End your turn now.");
	}

	/** What the agent is told when the journey ended: the result to report, or the handoff to work on. */
	function endText(state: Extract<State, { kind: "ended" }>): StopOutput {
		const { end, rail } = state;
		const head = `[rail ${rail.name} · journey ${end.journey}]`;
		if (end.outcome !== "done") return { systemMessage: `${head} ${end.outcome}: ${end.error}` };
		const { handoff, shown } = handoffOf(end.result);
		if (handoff)
			return { decision: "block", reason: `${head} done. Result: ${JSON.stringify(shown)}\n\nThe journey is over, so the stations' tool limits no longer apply. The owner chose to go on. Do this now:\n\n${handoff}` };
		return { decision: "block", reason: `${head} done. Result: ${JSON.stringify(shown)}\n\nTell the owner the outcome in a few sentences, then end your turn.` };
	}

	async function stop(): Promise<HookOutput> {
		for (let guard = 0; guard < 200; guard++) {
			const state = await advance(true);
			if (state.kind === "none") return undefined;
			if (state.kind === "ended") return endText(state);
			if (state.kind === "drive") {
				if (!state.shown) {
					add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
					trace(`brief ${state.station} #${state.seq}`);
					return { decision: "block", reason: state.prompt };
				}
				const said = lastAssistant().text;
				if (!state.output) {
					add({ t: "call", journey: state.journey, seq: state.seq, kind: "drive", station: state.station, value: { said }, at: now() });
					continue;
				}
				const parsed = parseAnswer(said);
				const value = parsed === undefined ? undefined : coerce(parsed, state.output);
				if (value !== undefined && !check(value, state.output)) {
					add({ t: "call", journey: state.journey, seq: state.seq, kind: "drive", station: state.station, value, at: now() });
					continue;
				}
				if (!state.nudged) {
					add({ t: "nudge", journey: state.journey, seq: state.seq, at: now() });
					trace(`nudge ${state.station}`);
					return { decision: "block", reason: `You ended station ${state.station} without its value. Call ${SUBMIT} now with the value.` };
				}
				add({ t: "giveup", journey: state.journey, seq: state.seq, error: `station ${state.station} ended without a valid ${SUBMIT} (last text: ${said.slice(0, 300)})`, at: now() });
				continue;
			}
			if (state.kind === "ask") {
				if (!state.shown) add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
				trace(`ask ${state.station}`);
				return { systemMessage: `${askText(state)}\nAnswer with your next message.` };
			}
			throw new Error(`station ${state.station} did not run`);
		}
		return { systemMessage: "rails: the journey took more than 200 steps in one stop" };
	}

	async function prompt(): Promise<HookOutput> {
		const state = await advance(false);
		if (state.kind !== "ask" || !state.shown) return undefined;
		const said = String(input.prompt ?? "").trim();
		const labels = state.question.choices.map((c) => (typeof c === "string" ? c : String(c.label)));
		const number = /^(\d+)\b/.exec(said)?.[1];
		const choice = (number ? labels[Number(number) - 1] : undefined) ?? labels.find((label) => said.toLowerCase().startsWith(label.toLowerCase()));
		if (!choice) return { decision: "block", reason: `${askText(state)}\nStart your answer with one of the choices (or its number).` };
		const skip = number && labels[Number(number) - 1] === choice ? number.length : choice.length;
		const comment = said.slice(skip).replace(/^[\s:,.—-]+/, "");
		add({ t: "call", journey: state.journey, seq: state.seq, kind: "ask", station: state.station, value: state.question.comment ? { choice, comment } : choice, at: now() });
		trace(`answer ${state.station}: ${choice}`);
		const next = await advance(false);
		const answered = `The owner answered the rail's question (${state.station}): "${choice}".`;
		let context = `${answered} End your turn now; the rail continues.`;
		if (next.kind === "drive" && !next.shown) {
			add({ t: "shown", journey: next.journey, seq: next.seq, at: now() });
			trace(`brief ${next.station} #${next.seq} (after answer)`);
			context = `${answered} The rail continues with the next station:\n\n${next.prompt}`;
		} else if (next.kind === "ended") {
			const told = endText(next);
			context = `${answered} ${"reason" in told ? told.reason : told.systemMessage}`;
		}
		return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context } };
	}

	return { pre, stop, prompt, book };
}

function askText(state: Extract<Waiting, { kind: "ask" }>): string {
	const choices = state.question.choices.map((c, i) => `${i + 1}. ${typeof c === "string" ? c : c.description ? `${c.label} — ${c.description}` : c.label}`);
	return [`The rail asks (${state.station}): ${state.question.text ?? state.title}`, ...choices].join("\n");
}

export async function handle(event: HookEvent, input: HookInput, env: Env): Promise<HookOutput> {
	const host = createHost(input, env);
	return host[event]();
}
