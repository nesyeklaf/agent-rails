// Claude Code host for rails. Claude Code runs each hook as a fresh process, so nothing lives in memory: every hook
// replays the session's open journey from its logbook file with the same engine pi uses (createJourney) until the
// journey waits, for the agent (drive), for the owner (ask), or for this hook to run a command or a subagent.
//   pre     PreToolUse: rail_board starts a journey, rail_submit is checked and logged, other tools are limited per station.
//   stop    Stop: runs run and spawn stations, then blocks the stop with the next drive brief, or lets the turn end.
//   prompt  UserPromptSubmit: the owner's message answers an open ask station; /rails:rail lists, checks and starts rails.
//   session SessionStart: tells the agent which rails it may start.
//   view    not a hook: prints where the session's latest journey stands, as JSON, for the rails-ui hooks module.
//   attach  not a hook: the rails-ui module draws this session's questions, so the stop leaves them to it; prints the view.
//   asking  not a hook: the rails-ui module is about to open its dialog; the next AskUserQuestion at an ask is let through.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkListsProblems, type DriveStation, describeRail, parseRailInput, preflight, type Rail, railSkills, type SpawnStation, skillStatus } from "../define.ts";
import { expandArgv, sandboxed, sandboxMode } from "../exec.ts";
import type { CallRecord, EndRecord, JournalRecord, StartRecord } from "../journal.ts";
import { type AskQuestion, createJourney, type Executors, handoffOf, Paused, type StationInfo } from "../journey.ts";
import { type SkillRef, stationPrompt, SUBMIT } from "../prompt.ts";
import { findRail, listRails, type RailRoot } from "../registry.ts";
import { check, coerce, type JsonSchema, parseAnswer } from "../schema.ts";
import { baseName, inside } from "../session.ts";
import type { Answer, CheckedRail, JourneyLog, SpawnBrief, SpawnDone, View, ViewActivity } from "./view.ts";

export type HookEvent = "pre" | "stop" | "prompt" | "session";

/** The fields of Claude Code's hook input this host reads. */
export type HookInput = {
	session_id: string;
	transcript_path?: string;
	cwd?: string;
	prompt?: string;
	/** SessionStart: startup, resume, clear or compact. */
	source?: string;
	tool_name?: string;
	tool_input?: Record<string, unknown>;
	/** PreToolUse inside a subagent: its id. */
	agent_id?: string;
	/** PreToolUse: the call's id. Claude Code gives a call a plugin makes (`$.agent.spawn` included) a `toolu_plugin_` id, which the model's own calls never have. */
	tool_use_id?: string;
	last_assistant_message?: string;
	/** `hook.ts answer`: what followed /rails:rail, such as `check rfc`. */
	args?: string;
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
/**
 * Tools that only manage the conversation; a station never needs to forbid them. ToolSearch loads rail_submit.
 * In Code Mode (CLAUDE_CODE_EXPERIMENTAL_CODE_MODE) the agent calls every tool from REPL, and each call inside it
 * reaches PreToolUse under its own name, so REPL and Poll only carry calls that are checked one by one.
 */
const ALWAYS = new Set(["ToolSearch", "TodoWrite", "REPL", "Poll"]);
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

type InstalledPlugin = { scope?: string; projectPath?: string; installPath?: string };

/** The skills/ folders of the plugins Claude Code has installed for this project: user scope, and project or local scope for this project only. */
function pluginSkillDirs(env: Pick<Env, "project" | "home">): string[] {
	let plugins: Record<string, InstalledPlugin[]>;
	try {
		plugins = JSON.parse(readFileSync(join(env.home, ".claude", "plugins", "installed_plugins.json"), "utf8")).plugins ?? {};
	} catch {
		return [];
	}
	const dirs: string[] = [];
	for (const id of Object.keys(plugins).sort()) {
		const installs = Array.isArray(plugins[id]) ? plugins[id] : [];
		const install = installs.find((i) => i.scope !== "user" && i.projectPath === env.project) ?? installs.find((i) => i.scope === "user");
		if (install?.installPath) dirs.push(join(install.installPath, "skills"));
	}
	return dirs;
}

/** Skills a drive or spawn station can name: <name>/SKILL.md in the project's and the user's Claude Code skill folders, then in the installed plugins' skills/ folders, by bare name. */
export function claudeSkills(env: Pick<Env, "project" | "home">): Map<string, SkillRef> {
	const found = new Map<string, SkillRef>();
	for (const dir of [join(env.project, ".claude", "skills"), join(env.home, ".claude", "skills"), ...pluginSkillDirs(env)]) {
		if (!existsSync(dir)) continue;
		for (const name of readdirSync(dir).sort()) {
			const filePath = join(dir, name, "SKILL.md");
			if (!found.has(name) && existsSync(filePath)) found.set(name, { name, filePath, baseDir: join(dir, name) });
		}
	}
	return found;
}

/** Records only this host writes, next to the engine's: a brief was shown, the agent was nudged once, the station gave up. */
type ShownRecord = { t: "shown"; journey: string; seq: number; at: string };
type NudgeRecord = { t: "nudge"; journey: string; seq: number; at: string };
type GiveUpRecord = { t: "giveup"; journey: string; seq: number; error: string; at: string };
/**
 * The station's tool limit blocked a call; the station stalled on those blocks and waits for the owner; the owner
 * resumed it. Denials count from the station's latest resume.
 */
type DeniedRecord = { t: "denied"; journey: string; seq: number; tool: string; at: string };
type StallRecord = { t: "stall"; journey: string; seq: number; reason: string; at: string };
/** hash: the rail's version the owner resumed on, when it had changed. */
type ResumeRecord = { t: "resume"; journey: string; seq: number; hash?: string; at: string };
/**
 * The owner wrote something of their own while the journey waited at this step (not an answer, not the module's
 * prompt, not /rails:rail): until the step goes on, the turns are the owner's, so no tool limit, nudge or failure.
 */
type AsideRecord = { t: "aside"; journey: string; seq: number; at: string };
/**
 * A spawn station's subagent runs as a native Claude Code subagent, which the rails-ui module started: `agent` is
 * its id, `attempt` 1 or 2. A retry follows a value the station's schema refused, with the reason.
 */
type AgentRecord = { t: "agent"; journey: string; seq: number; agent: string; attempt: number; tools: string[]; at: string };
type RetryRecord = { t: "retry"; journey: string; seq: number; problem: string; at: string };
/** The end of a journey left to the rails-ui module's prompt, and that prompt's arrival. */
type HeldRecord = { t: "held" | "told"; journey: string; at: string };
type LogRecord = JournalRecord | ShownRecord | NudgeRecord | GiveUpRecord | HeldRecord | DeniedRecord | StallRecord | ResumeRecord | AsideRecord | AgentRecord | RetryRecord;

/**
 * A station whose tool limit blocked this many calls and that ends without its value pauses instead of failing: the
 * limit itself may be what keeps the agent from answering (a tool shape the gate does not know), so the owner gets to
 * fix the cause and resume. Rejected rail_submit values do not count; a wrong value is the agent's to correct.
 */
export const STALL_AFTER = 3;

type Waiting =
	| { kind: "drive"; journey: string; station: string; seq: number; prompt: string; tools: string[]; output?: JsonSchema; shown: boolean; nudged: boolean; denied: string[]; stalled?: string; aside: boolean; asides: number }
	| { kind: "ask"; journey: string; station: string; seq: number; title: string; question: AskQuestion; shown: boolean; aside: boolean; asides: number }
	| { kind: "run" | "spawn"; journey: string; station: string; seq: number; aside: boolean; asides: number; spawns?: SpawnBrief[] };
type State = { kind: "none" } | { kind: "ended"; rail: Rail; end: EndRecord } | Waiting;

type PreOutput = { hookSpecificOutput: { hookEventName: "PreToolUse"; permissionDecision: "allow" | "deny"; permissionDecisionReason: string } };
type StopOutput = { decision: "block"; reason: string } | { systemMessage: string };
type PromptOutput = { decision: "block"; reason: string } | { hookSpecificOutput: { hookEventName: "UserPromptSubmit"; additionalContext: string } };
type SessionOutput = { hookSpecificOutput: { hookEventName: "SessionStart"; additionalContext: string } };
export type HookOutput = PreOutput | StopOutput | PromptOutput | SessionOutput | undefined;

/** The rail version the journey goes on with: the one it started on, or the latest the owner resumed on. */
function acceptedHash(start: StartRecord, mine: LogRecord[]): string {
	return mine.findLast((r): r is ResumeRecord => r.t === "resume" && Boolean(r.hash))?.hash ?? start.hash;
}

/** The owner's /rails:rail command; Claude Code shows plugin commands namespaced, typed short when unambiguous. */
const COMMAND = /^\/(?:rails:)?rail(?:\s+([\s\S]*))?$/;

export function createHost(input: HookInput, env: Env) {
	const now = env.now ?? (() => new Date().toISOString());
	const trace = env.trace ?? (() => {});
	const book = join(env.dataDir, "journeys", `${input.session_id.replace(/[^\w-]/g, "_")}.jsonl`);
	/** Present when the rails-ui hooks module asks this session's questions in Claude Code's own dialog. */
	const drawn = book.replace(/\.jsonl$/, ".ui");
	/** Present between the module's `asking` and the AskUserQuestion of its dialog, which the guard lets through once. */
	const asking = book.replace(/\.jsonl$/, ".asking");
	/** The running subagent's output, one JSON event per line (claude -p --output-format stream-json), for `view`. */
	const spawning = book.replace(/\.jsonl$/, ".spawn.jsonl");
	/** Present when the rails-ui module runs spawn stations as native background subagents; else the stop runs claude -p. */
	const nativeMark = book.replace(/\.jsonl$/, ".native");
	const native = () => existsSync(nativeMark);
	const roots = claudeRoots(env);
	let skillCache: Map<string, SkillRef> | undefined;
	const installed = () => (skillCache ??= env.skills ?? claudeSkills(env));
	/** What keeps a rail from starting here: tool and think stations, and skills its stations name that Claude Code does not have. */
	const missing = (rail: Rail) => [
		...Object.entries(rail.stations).flatMap(([id, station]) => (station.kind === "tool" || station.kind === "think" ? [`station ${id}: ${station.kind} stations are not supported in Claude Code`] : [])),
		...preflight(rail, { skills: new Set(installed().keys()) }),
	];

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

	/**
	 * Replays the open journey up to where it waits. With execute false, run and spawn stations wait instead of running.
	 * With write false, nothing goes into the logbook, not even the end the replay reaches. With accept, the replay takes that rail hash as accepted.
	 */
	async function advance(execute: boolean, write = true, accept?: string): Promise<State> {
		const current = open();
		if (!current) return { kind: "none" };
		const { start, mine } = current;
		const rail = findRail(env.project, start.rail, true, roots);
		const replay = new Map(mine.filter((r): r is CallRecord => r.t === "call").map((r) => [r.seq, r]));
		const has = (t: LogRecord["t"], seq: number) => mine.some((r) => r.t === t && "seq" in r && r.seq === seq);
		const gaveUp = (seq: number) => mine.find((r): r is GiveUpRecord => r.t === "giveup" && r.seq === seq);
		/** The station's records since the owner last resumed it. */
		const live = (seq: number) => {
			const at = mine.findLastIndex((r) => r.t === "resume" && r.seq === seq);
			return mine.slice(at + 1).filter((r) => "seq" in r && r.seq === seq);
		};
		/** Whether the owner's own turns hold this step (an aside since the step was last handed over), and how many asides it had. */
		const asideOf = (seq: number) => {
			const own = mine.filter((r) => "seq" in r && r.seq === seq);
			const last = own.findLastIndex((r) => r.t === "shown" || r.t === "resume");
			return { aside: own.slice(last + 1).some((r) => r.t === "aside"), asides: own.filter((r) => r.t === "aside").length };
		};
		let waiting: Waiting | undefined;
		let end: EndRecord | undefined;
		const wait = (w: Waiting): never => {
			waiting = w;
			throw new Paused(`station ${w.station} waits`);
		};
		const skills = railSkills(rail, installed());
		// The rail's briefs and skills are read on every hook: a station not yet handed over waits while they differ from the version the owner started or resumed on.
		const accepted = accept ?? acceptedHash(start, mine);
		const changed = rail.hash === accepted ? undefined : `rail ${rail.name} changed since this journey started (${accepted} → ${rail.hash})`;
		const spawns: SpawnBrief[] = [];
		/** What the module needs to start the station's subagent, the attempt it is at, and its agent once started. */
		const spawnBrief = (rail: Rail, station: SpawnStation, info: StationInfo, vars: Record<string, unknown>, skills: Map<string, SkillRef>): SpawnBrief => {
			const retries = mine.filter((r): r is RetryRecord => r.t === "retry" && r.seq === info.seq);
			const attempt = retries.length + 1;
			const own = mine.filter((r) => "seq" in r && r.seq === info.seq);
			const since = own.slice(own.findLastIndex((r) => r.t === "resume") + 1);
			const agent = since.findLast((r): r is AgentRecord => r.t === "agent" && r.attempt === attempt)?.agent;
			const problem = retries.at(-1)?.problem;
			const prompt = stationPrompt(rail, station, info, vars, { skills, answerBy: "text", cwd: env.project }) + (problem ? `\n\nYour last answer was rejected: ${problem}. Answer again.` : "");
			return { seq: info.seq, rail: rail.name, station: info.station, prompt, tools: claudeTools(station.tools), attempt, ...(agent ? { agent } : {}) };
		};
		const executors: Executors = {
			async drive(station: DriveStation, info: StationInfo, vars) {
				const failed = gaveUp(info.seq);
				if (failed) throw new Error(failed.error);
				const recent = live(info.seq);
				const denied = recent.filter((r): r is DeniedRecord => r.t === "denied").map((r) => r.tool);
				const held = has("shown", info.seq) ? undefined : changed;
				const stalled = recent.findLast((r): r is StallRecord => r.t === "stall")?.reason ?? held;
				// A station held for a changed rail builds no prompt: the new version may not render it, which must not end the journey.
				const prompt = held ? "" : stationPrompt(rail, station, info, vars, { skills, answerBy: "tool", cwd: env.project });
				return wait({ kind: "drive", journey: info.journey, station: info.station, seq: info.seq, prompt, tools: station.tools, output: station.output, shown: has("shown", info.seq), nudged: has("nudge", info.seq), denied, ...(stalled ? { stalled } : {}), ...asideOf(info.seq) });
			},
			async spawn(station: SpawnStation, info, vars) {
				const failed = gaveUp(info.seq);
				if (failed) throw new Error(failed.error);
				if (native()) {
					// Parallel spawns (Promise.all) all reach here before the journey stops: each joins the list.
					spawns.push(spawnBrief(rail, station, info, vars, skills));
					return wait({ kind: "spawn", journey: info.journey, station: info.station, seq: info.seq, ...asideOf(info.seq), spawns });
				}
				if (!execute) return wait({ kind: "spawn", journey: info.journey, station: info.station, seq: info.seq, ...asideOf(info.seq) });
				return spawnStation(rail, station, info, vars, skills);
			},
			async run(station, info, args) {
				if (!execute) return wait({ kind: "run", journey: info.journey, station: info.station, seq: info.seq, ...asideOf(info.seq) });
				const mode = sandboxMode();
				const argv = sandboxed([...expandArgv(station.argv, rail.dir), ...args], { cwd: env.project, net: station.net, mode });
				const result = spawnSync(argv[0], argv.slice(1), { cwd: env.project, encoding: "utf8", timeout: station.timeout * 1000, maxBuffer: 1 << 26 });
				const clip = (text: string) => (text.length > 20_000 ? `…${text.slice(-20_000)}` : text);
				trace(`run ${info.station} exit ${result.status} (${mode})`);
				return { ok: result.status === 0, code: result.status ?? -1, stdout: clip(result.stdout ?? ""), stderr: clip(result.stderr ?? (result.error?.message ?? "")), sandbox: mode };
			},
			tool: async () => {
				throw new Error("tool stations are not supported in Claude Code");
			},
			think: async () => {
				throw new Error("think stations are not supported in Claude Code");
			},
			async ask(station, info, question) {
				if (!question.choices?.length) throw new Error(`station ${info.station} asks a question without choices`);
				return wait({ kind: "ask", journey: info.journey, station: info.station, seq: info.seq, title: station.title, question, shown: has("shown", info.seq), ...asideOf(info.seq) });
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
				// Claude Code replays to a waiting step on every hook and keeps its own records of a step in progress.
				if (r.t === "pause" || r.t === "begin") return;
				if (write) add(r);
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
			const args = ["-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", tools, "--allowedTools", tools];
			if (model) args.push("--model", model);
			trace(`spawn ${info.station} start`);
			// The events go to a file, not a pipe, so that `view` can tell the owner what the subagent is doing meanwhile.
			mkdirSync(dirname(spawning), { recursive: true });
			const out = openSync(spawning, "w");
			const child = (() => {
				try {
					return spawnSync(env.claude, args, { cwd: env.project, input: prompt, stdio: ["pipe", out, "pipe"], encoding: "utf8", timeout: 1_800_000, maxBuffer: 1 << 26, env: { ...process.env, RAILS_CLAUDE_CHILD: "1" } });
				} finally {
					closeSync(out);
				}
			})();
			const events = readFileSync(spawning, "utf8");
			rmSync(spawning, { force: true });
			if (child.error) throw new Error(`subagent of station ${info.station} did not start: ${child.error.message}`);
			let text = events.trim().split("\n").at(-1) ?? "";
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

	function begin(rail: Rail, input: unknown): string {
		const journey = `j-${randomBytes(3).toString("hex")}`;
		add({ t: "start", journey, rail: rail.name, hash: rail.hash, input, at: now() });
		trace(`board ${rail.name} ${journey}`);
		return journey;
	}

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
		const problems = missing(rail);
		if (problems.length) return deny(`rail ${rail.name} cannot run here: ${problems.join("; ")}`);
		begin(rail, value);
		return allow("rail boarded");
	}

	/** Every rail this session can see, with the error of one that does not load. */
	function known(): { name: string; scope: string; dir: string; description: string; loads: boolean; modelInvocation: boolean; problems: string[] }[] {
		return listRails(env.project, roots).map((place) => {
			try {
				const rail = findRail(env.project, place.name, true, roots);
				return { ...place, description: rail.description, loads: true, modelInvocation: rail.modelInvocation, problems: missing(rail) };
			} catch (error) {
				return { ...place, description: `does not load: ${(error as Error).message}`, loads: false, modelInvocation: false, problems: [] };
			}
		});
	}

	/** Aborting reads the logbook leniently, so a torn line cannot keep the owner from ending the journey; its end record starts on a line of its own. */
	function abort(): string {
		const start = openStart(book);
		if (!start) return "Nothing to abort.";
		if (!readFileSync(book, "utf8").endsWith("\n")) appendFileSync(book, "\n");
		add({ t: "end", journey: start.journey, outcome: "aborted", error: "aborted with /rails:rail abort", at: now() });
		trace(`abort ${start.journey}`);
		return `Journey ${start.journey} of rail ${start.rail} closed. Its tool limits no longer apply.`;
	}

	/** A rail's stations and input for `/rails:rail check`, each skill marked bundled, installed or missing. */
	function checked(name: string): CheckedRail {
		const rail = findRail(env.project, name, true, roots);
		const required = new Set(rail.input.required ?? []);
		return {
			name: rail.name,
			hash: rail.hash,
			dir: rail.dir,
			description: rail.description,
			mayStart: rail.modelInvocation && !missing(rail).length,
			input: Object.keys(rail.input.properties ?? {}).map((field) => ({ name: field, required: required.has(field) })),
			stations: Object.entries(rail.stations).map(([id, station]) =>
				station.kind === "run"
					? { id, kind: "run", argv: Array.from(station.argv), net: station.net }
					: station.kind === "ask"
						? { id, kind: "ask", title: station.title }
						: station.kind === "tool"
							? { id, kind: "tool", tool: station.tool }
							: station.kind === "think"
								? { id, kind: "think" }
						// The rail's arrays come from its vm context; Array.from makes them plain arrays of this one.
						: { id, kind: station.kind, tools: Array.from(station.tools), skills: Array.from(station.skills, (skill) => skillStatus(rail, skill, installed())), output: Boolean(station.output) },
			),
		};
	}

	/** A journey's logbook entries for `/rails:rail log`: the latest journey, or the one named. */
	function journeyLog(id?: string): Answer {
		const all = read();
		const starts = all.filter((r): r is StartRecord => r.t === "start");
		const start = id ? starts.find((r) => r.journey === id) : starts.at(-1);
		if (!start) return { kind: "said", text: id ? `No journey ${id} in this session.` : "No journeys in this session." };
		const mine = all.filter((r) => r.journey === start.journey);
		const nudged = new Set(mine.filter((r) => r.t === "nudge").map((r) => (r as NudgeRecord).seq));
		const end = mine.find((r): r is EndRecord => r.t === "end");
		const log: JourneyLog = {
			journey: start.journey,
			rail: start.rail,
			hash: start.hash,
			input: start.input,
			at: start.at,
			steps: mine.filter((r): r is CallRecord => r.t === "call").map((r) => ({ seq: r.seq, kind: r.kind, station: r.station, at: r.at, value: r.value, nudged: nudged.has(r.seq) })),
			...(end ? { end: { outcome: end.outcome, ...(end.error ? { error: end.error } : {}), at: end.at } } : {}),
			isOpen: !end,
		};
		return { kind: "log", log, journeys: starts.map((r) => r.journey) };
	}

	/** `/rails:rail list|check|log|abort` as data, for the rails-ui module, which answers them without the model. */
	function answer(): Answer {
		const [word = "list", name] = (input.args ?? "").trim().split(/\s+/).filter(Boolean);
		try {
			if (word === "list")
				return {
					kind: "list",
					home: env.home,
					rails: known().map((rail) => ({
						name: rail.name,
						scope: rail.scope,
						dir: rail.dir,
						description: rail.description,
						loads: rail.loads,
						mayStart: rail.modelInvocation && !rail.problems.length,
						problems: rail.problems,
					})),
				};
			if (word === "check") return { kind: "check", rail: checked(name ?? "") };
			if (word === "log") return journeyLog(name);
			if (word === "abort") return { kind: "said", text: abort() };
			return { kind: "said", text: `rails: /rails:rail ${word} is not answered here.` };
		} catch (error) {
			return { kind: "said", text: `rails: ${(error as Error).message}` };
		}
	}

	/** Where an open journey stands, for the owner: rail, journey, station and what it waits for. */
	function whereText(state: Waiting): string {
		const what = state.kind === "drive" ? (state.stalled ? `it is paused (${state.stalled})` : state.aside ? "it waits while the owner talks to the agent" : "the agent works on it") : state.kind === "ask" ? "it waits for the owner's answer" : `it ${state.kind}s when the agent's turn ends`;
		return `journey ${state.journey} is at station ${state.station}; ${what}`;
	}

	/** One line per record of the session's journeys, newest journey last. */
	function logText(id?: string): string {
		const all = read();
		const starts = all.filter((r): r is StartRecord => r.t === "start");
		const start = id ? starts.find((r) => r.journey === id) : starts.at(-1);
		if (!start) return id ? `No journey ${id} in this session.` : "No journeys in this session.";
		const lines = [`journey ${start.journey} · rail ${start.rail} (${start.hash}) · input ${JSON.stringify(start.input).slice(0, 200)}`];
		let end: EndRecord | undefined;
		for (const r of all.filter((r) => r.journey === start.journey)) {
			if (r.t === "call") lines.push(`  #${r.seq} ${r.kind} ${r.station} → ${JSON.stringify(r.value).slice(0, 160)}`);
			else if (r.t === "nudge") lines.push(`  #${r.seq} nudged for its value`);
			else if (r.t === "stall") lines.push(`  #${r.seq} paused: ${r.reason}`);
			else if (r.t === "resume") lines.push(`  #${r.seq} resumed`);
			else if (r.t === "aside") lines.push(`  #${r.seq} the owner wrote in between`);
			else if (r.t === "end") end = r;
		}
		lines.push(end ? `  ${end.outcome}${end.error ? `: ${end.error}` : ""}` : "  open");
		return lines.join("\n");
	}

	async function session(): Promise<HookOutput> {
		const mine = known().filter((rail) => rail.modelInvocation && !rail.problems.length);
		const lines = [
			`Rails (agent-rails plugin): programs that drive this session station by station. The owner runs /rails:rail list, /rails:rail check <name> and /rails:rail <name> [input]. Before writing or changing a rail, read ${join(env.pluginRoot, "docs", "authoring.md")}. Rails live in .claude/rails/<name>/rail.js or ~/.claude/rails/<name>/rail.js.`,
		];
		if (mine.length)
			lines.push(
				"",
				"Rails you may start yourself with the rail_board tool when a task matches one; end your turn right after rail_board. A rail runs its procedure step by step with checks, so when a skill has the same name or purpose, start the rail instead of the skill:",
				...mine.map((rail) => `- ${rail.name}: ${rail.description}`),
			);
		const output: SessionOutput & { systemMessage?: string } = { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: lines.join("\n") } };
		const current = open();
		if (current && input.source !== "compact") {
			const state = await advance(false);
			if (state.kind !== "none" && state.kind !== "ended")
				output.systemMessage = `Rail ${current.start.rail}: ${whereText(state)}. /rails:rail resume continues it, /rails:rail abort ends it.`;
		}
		return output;
	}

	/** /rails:rail list | check <name> | <name> [input], answered through the agent, which shows the output or works the first station. */
	async function command(args: string): Promise<HookOutput> {
		const [word = "list", ...rest] = args.trim().split(/\s+/).filter(Boolean);
		const tail = args.trim().slice(word.length).trim();
		const context = (text: string): PromptOutput => ({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: text } });
		const show = (text: string) => context(`The owner ran /rails:rail ${args.trim()}. Show them this output unchanged in a code block, then end your turn:\n\n${text}`);
		try {
			if (word === "list") {
				const all = known();
				return show(
					all.length
						? all
								.map((rail) => {
									const head = `${rail.name} (${rail.scope}${rail.modelInvocation && !rail.problems.length ? ", agent may start" : ""}) ${rail.description}`;
									return [head, `  ${rail.dir}`, ...rail.problems.map((problem) => `  cannot run: ${problem}`)].join("\n");
								})
								.join("\n")
						: "No rails. Put one in .claude/rails/<name>/rail.js or ~/.claude/rails/<name>/rail.js.",
				);
			}
			if (word === "check") {
				const rail = findRail(env.project, rest[0] ?? "", true, roots);
				const problems = checkListsProblems(rail) ? missing(rail) : [];
				return show(`${describeRail(rail, installed())}${problems.length ? `\ncannot run here:\n- ${problems.join("\n- ")}` : ""}`);
			}
			if (word === "log") return show(logText(rest[0]));
			if (word === "abort") return show(abort());
			if (word === "resume") {
				let state = await advance(false);
				if (state.kind === "none" || state.kind === "ended") return show("No unfinished journey to resume.");
				const current = open();
				const rail = findRail(env.project, current?.start.rail ?? "", true, roots);
				const accepted = current ? acceptedHash(current.start, current.mine) : rail.hash;
				const changed = rail.hash !== accepted ? ` The rail changed since the journey started (${accepted} → ${rail.hash}); it resumes on the new version.` : "";
				if (state.kind === "drive" && !state.shown && changed) {
					// The held station is built on the new version without writing anything: if that fails, the journey stays paused.
					const fresh = await advance(false, false, rail.hash);
					if (fresh.kind === "ended")
						return show(`rails: cannot resume rail ${rail.name} on its new version: ${fresh.end.error ?? `it ends the journey (${fresh.end.outcome})`}. The journey stays paused; fix the rail and run /rails:rail resume again, or /rails:rail abort ends it.`);
					if (fresh.kind !== "none") state = fresh;
				}
				// A paused station goes on as an ordinary one: the resume record below lifts the pause.
				const going = state.kind === "drive" && (state.stalled || state.aside) ? { ...state, stalled: undefined, aside: false } : state;
				const resumed = `The owner resumed rail ${rail.name}: ${whereText(going)}.${changed}`;
				if (state.kind === "drive") {
					if (!state.shown) add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
					if (state.stalled || state.aside || changed) add({ t: "resume", journey: state.journey, seq: state.seq, ...(changed ? { hash: rail.hash } : {}), at: now() });
					trace(`brief ${state.station} #${state.seq} (resume)`);
					return context(`${resumed} Work on it now:\n\n${state.prompt}`);
				}
				if (state.kind === "ask") {
					if (!state.shown) add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
					return context(`${resumed} Show the owner this question unchanged, then end your turn; their next message answers it:\n\n${askText(state)}`);
				}
				// Native subagents start again: one of the session before may be gone, a late answer of it no longer counts.
				for (const spawn of state.kind === "spawn" ? (state.spawns ?? []) : []) if (spawn.agent) add({ t: "resume", journey: state.journey, seq: spawn.seq, at: now() });
				return context(`${resumed} End your turn now; the rail continues.`);
			}
			if (open()) return show(`A journey is running in this session (${open()?.start.journey}); it has to end before another starts.`);
			const rail = findRail(env.project, word, true, roots);
			const value = parseRailInput(rail, tail);
			const problems = missing(rail);
			const skillHint = problems.some((problem) => problem.includes(" skill "))
				? " Install the skills in .claude/skills/<name>/SKILL.md or ~/.claude/skills/<name>/SKILL.md, or install a plugin that brings them."
				: "";
			if (problems.length) return show(`rails: rail ${rail.name} cannot run here: ${problems.join("; ")}.${skillHint}`);
			const journey = begin(rail, value);
			const next = await advance(false);
			const started = `The owner started rail ${rail.name} (journey ${journey}).`;
			if (next.kind === "drive" && next.stalled) return context(`${started} ${pausedText(next)}`);
			if (next.kind === "drive") {
				add({ t: "shown", journey: next.journey, seq: next.seq, at: now() });
				trace(`brief ${next.station} #${next.seq} (command)`);
				return context(`${started} Its first station:\n\n${next.prompt}`);
			}
			if (next.kind === "ended") {
				const told = endText(next);
				return context(`${started} ${"reason" in told ? told.reason : told.systemMessage}`);
			}
			return context(`${started} End your turn now; the rail continues.`);
		} catch (error) {
			return show(`rails: ${(error as Error).message}`);
		}
	}

	async function pre(): Promise<HookOutput> {
		const name = baseName(input.tool_name ?? "");
		const args = input.tool_input ?? {};
		if (name === "rail_board") return board(args);
		// A native spawn station's subagent keeps to its station's tools, and writes stay in the project.
		const ours = input.agent_id ? agentRecord(input.agent_id) : undefined;
		if (ours) {
			if (!ALWAYS.has(name) && !ours.tools.includes(name)) return deny(`This subagent's station does not allow ${input.tool_name}. Allowed: ${ours.tools.join(", ") || "none"}.`);
			const target = args.file_path ?? args.notebook_path;
			if (WRITERS.has(name) && typeof target === "string" && !inside(env.project, target))
				return deny(`This subagent writes only inside the working directory ${env.project}; ${target} is outside it. Use a path inside it.`);
			return undefined;
		}
		const state = await advance(false);
		if (name === SUBMIT) {
			if (state.kind !== "drive" || !state.shown || !state.output) return deny("No rail station expects a value now.");
			if (state.stalled) return deny(`The rail is paused (${state.stalled}). The owner continues it with /rails:rail resume.`);
			const value = coerce(args.value, state.output);
			const problem = check(value, state.output);
			if (problem) return deny(`Rejected: ${problem}. Call ${SUBMIT} again with a corrected value.`);
			add({ t: "call", journey: state.journey, seq: state.seq, kind: "drive", station: state.station, value, at: now() });
			trace(`submit ${state.station}`);
			return allow("value recorded");
		}
		if (state.kind === "none" || state.kind === "ended" || ALWAYS.has(name)) return undefined;
		// A paused journey holds no limits: the owner may need the agent's help to fix what blocked the station.
		if (state.kind === "drive" && state.stalled) return undefined;
		// The module's native subagent reaches this guard as an Agent call of the main loop, also in the owner's turns.
		if (state.kind === "spawn" && name === "Agent") {
			const brief = moduleSpawn(state.spawns ?? [], args.prompt);
			if (brief) {
				trace(`agent call for #${brief.seq}`);
				return undefined;
			}
		}
		// Nor do the owner's own turns: the limits keep the rail's agent on its step, not the owner from their session.
		if (state.aside) return undefined;
		if (state.kind === "drive" && state.shown) {
			const allowed = claudeTools(state.tools);
			if (!allowed.includes(name)) {
				add({ t: "denied", journey: state.journey, seq: state.seq, tool: String(input.tool_name), at: now() });
				const count = state.denied.length + 1;
				const stall = count >= STALL_AFTER ? ` This station has blocked ${count} calls. If the limit keeps you from answering, say why and end your turn: the rail then pauses so the owner can fix the cause.` : "";
				return deny(`Station ${state.station} does not allow ${input.tool_name}. Allowed: ${allowed.join(", ") || "none"}.${stall}`);
			}
			const target = args.file_path ?? args.notebook_path;
			if (WRITERS.has(name) && typeof target === "string" && !inside(env.project, target))
				return deny(`Station ${state.station} writes only inside the working directory ${env.project}; ${target} is outside it. Use a path inside it.`);
			return undefined;
		}
		if (state.kind === "ask") {
			// The module's dialog is a tool call like the agent's; the marker tells them apart.
			if (name === "AskUserQuestion" && existsSync(asking)) {
				rmSync(asking, { force: true });
				trace(`dialog ${state.station}`);
				return undefined;
			}
			return deny("The rail waits for the owner's answer. End your turn.");
		}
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
		return { decision: "block", reason: `${head} done. Result: ${JSON.stringify(shown)}\n\nTell the owner the outcome in a few sentences, unless your last reply already did; then end your turn.` };
	}

	async function stop(): Promise<HookOutput> {
		for (let guard = 0; guard < 200; guard++) {
			const state = await advance(true);
			if (state.kind === "none") return undefined;
			if (state.kind === "ended") {
				const told = endText(state);
				// Like a brief: the module hands the result over as a prompt, which prompt() fills in.
				if ("decision" in told && existsSync(drawn)) {
					add({ t: "held", journey: state.end.journey, at: now() });
					trace(`end of ${state.end.journey} left to the module`);
					return undefined;
				}
				return told;
			}
			if (state.kind === "drive") {
				if (!state.shown && state.stalled) return { systemMessage: pausedText(state) };
				if (!state.shown) {
					// The rails-ui module hands the brief over as a prompt once the turn is over, which prompt() fills in;
					// a blocked stop would show as "Stop hook reported a problem".
					if (existsSync(drawn)) {
						trace(`brief ${state.station} #${state.seq} left to the module`);
						return undefined;
					}
					add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
					trace(`brief ${state.station} #${state.seq}`);
					return { decision: "block", reason: state.prompt };
				}
				// The owner decides how a paused journey goes on; until then every turn may end.
				if (state.stalled) return undefined;
				// The turn was the owner's; the station waits for /rails:rail resume instead of a nudge.
				if (state.aside) return { systemMessage: `[rail ${open()?.start.rail} · journey ${state.journey}] waits at station ${state.station}. /rails:rail resume continues it, /rails:rail abort ends it.` };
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
				if (state.denied.length >= STALL_AFTER) {
					const reason = `station ${state.station}: ${state.denied.length} calls denied (${tally(state.denied)})`;
					add({ t: "stall", journey: state.journey, seq: state.seq, reason, at: now() });
					trace(`stall ${state.station}`);
					const rail = open()?.start.rail;
					return { systemMessage: `[rail ${rail} · journey ${state.journey}] paused at ${reason}. Its tool limits are off until it goes on. Fix the cause, then /rails:rail resume continues the station, /rails:rail abort ends the journey.` };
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
				trace(`ask ${state.station}${existsSync(drawn) ? " (drawn)" : ""}`);
				// The rails-ui module shows the question as a card and opens the dialog once the turn is over.
				if (existsSync(drawn)) return undefined;
				return { systemMessage: `${askText(state)}\nAnswer with your next message.` };
			}
			// The module runs native spawns in the background; the turn may end meanwhile.
			if (state.kind === "spawn" && native()) return undefined;
			throw new Error(`station ${state.station} did not run`);
		}
		return { systemMessage: "rails: the journey took more than 200 steps in one stop" };
	}

	/** A station held back before its brief went out, because the rail changed under the journey. */
	function pausedText(state: Extract<Waiting, { kind: "drive" }>): string {
		return `[rail ${open()?.start.rail} · journey ${state.journey}] paused before station ${state.station}: ${state.stalled}. /rails:rail resume continues on the new version, /rails:rail abort ends the journey.`;
	}

	async function prompt(): Promise<HookOutput> {
		const asked = COMMAND.exec(String(input.prompt ?? "").trim());
		if (asked) return command(asked[1] ?? "");
		const held = heldEnd();
		if (held) {
			add({ t: "told", journey: held.end.journey, at: now() });
			const told = endText(held);
			return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "reason" in told ? told.reason : told.systemMessage } };
		}
		const state = await advance(false);
		if (state.kind === "drive" && !state.shown && !state.stalled) {
			// A brief nobody has handed over yet (the module's prompt, or the owner's own) goes with this prompt.
			add({ t: "shown", journey: state.journey, seq: state.seq, at: now() });
			trace(`brief ${state.station} #${state.seq} (with a prompt)`);
			return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `The rail continues with the next station:\n\n${state.prompt}` } };
		}
		if (state.kind === "none" || state.kind === "ended") return undefined;
		const said = String(input.prompt ?? "").trim();
		const labels = state.kind === "ask" ? state.question.choices.map((c) => (typeof c === "string" ? c : String(c.label))) : [];
		const number = /^(\d+)\b/.exec(said)?.[1];
		const choice = (number ? labels[Number(number) - 1] : undefined) ?? labels.find((label) => said.toLowerCase().startsWith(label.toLowerCase()));
		if (state.kind !== "ask" || !state.shown || !choice) {
			// The module's own prompt between steps is not the owner talking: it only lets the stop move the rail on.
			if (MODULE_PROMPT.test(said)) return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: "The rail continues when your turn ends. End your turn now." } };
			add({ t: "aside", journey: state.journey, seq: state.seq, at: now() });
			trace(`aside at ${state.station}`);
			return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: asideText(state, open()?.start.rail ?? "") } };
		}
		const skip = number && labels[Number(number) - 1] === choice ? number.length : choice.length;
		const comment = said.slice(skip).replace(/^[\s:,.—-]+/, "");
		add({ t: "call", journey: state.journey, seq: state.seq, kind: "ask", station: state.station, value: state.question.comment ? { choice, comment } : choice, at: now() });
		trace(`answer ${state.station}: ${choice}`);
		const next = await advance(false);
		const answered = `The owner answered the rail's question (${state.station}): "${choice}".`;
		let context = `${answered} End your turn now; the rail continues.`;
		if (next.kind === "drive" && !next.shown && next.stalled) context = `${answered} ${pausedText(next)}`;
		else if (next.kind === "drive" && !next.shown) {
			add({ t: "shown", journey: next.journey, seq: next.seq, at: now() });
			trace(`brief ${next.station} #${next.seq} (after answer)`);
			context = `${answered} The rail continues with the next station:\n\n${next.prompt}`;
		} else if (next.kind === "ended") {
			const told = endText(next);
			context = `${answered} ${"reason" in told ? told.reason : told.systemMessage}`;
		}
		return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context } };
	}

	/** The latest journey's end when the Stop hook left it to the module's prompt and no prompt has carried it yet. */
	function heldEnd(): Extract<State, { kind: "ended" }> | undefined {
		const all = read();
		const start = all.filter((r): r is StartRecord => r.t === "start").at(-1);
		if (!start) return undefined;
		const mine = all.filter((r) => r.journey === start.journey);
		const end = mine.find((r): r is EndRecord => r.t === "end");
		if (!end || !mine.some((r) => r.t === "held") || mine.some((r) => r.t === "told")) return undefined;
		return { kind: "ended", rail: findRail(env.project, start.rail, true, roots), end };
	}

	async function view(): Promise<View> {
		const all = read();
		const start = all.filter((r): r is StartRecord => r.t === "start").at(-1);
		if (!start) return { kind: "none" };
		const mine = all.filter((r) => r.journey === start.journey);
		const steps = mine
			.filter((r): r is CallRecord => r.t === "call")
			.map((r) => ({ seq: r.seq, kind: r.kind, station: r.station, ...(r.kind === "run" ? { ok: Boolean((r.value as { ok?: boolean } | null)?.ok) } : {}) }));
		const base = { rail: start.rail, journey: start.journey, steps };
		const held = mine.some((r) => r.t === "held") && !mine.some((r) => r.t === "told");
		const ended = (end: EndRecord): View => ({ kind: "ended", ...base, outcome: end.outcome, ...(end.error ? { error: end.error } : {}), ...(held ? { held: true as const } : {}) });
		const end = mine.find((r): r is EndRecord => r.t === "end");
		if (end) return ended(end);
		const state = await advance(false, false);
		if (state.kind === "none") return { kind: "none" };
		if (state.kind === "ended") return ended(state.end);
		const since = mine.reduce((latest, r) => ("at" in r && r.at > latest ? r.at : latest), start.at);
		const order = Object.keys(findRail(env.project, start.rail, true, roots).stations);
		const place = { index: order.indexOf(state.station) + 1, total: order.length };
		const at = { kind: state.kind, ...base, station: state.station, seq: state.seq, since, place, ...(state.asides ? { asides: state.asides } : {}), ...(state.aside ? { aside: true as const } : {}) };
		if (state.kind === "spawn") {
			if (state.spawns?.length) return { ...at, background: state.spawns.length };
			const activity = spawnActivity();
			return activity ? { ...at, activity } : at;
		}
		if (state.kind === "drive") return { ...at, shown: state.shown, ...(state.stalled ? { paused: state.stalled } : {}) };
		if (state.kind !== "ask") return at;
		// The choices come from the rail's vm context; Array.from makes them plain arrays of this one.
		const choices = Array.from(state.question.choices, (c) => (typeof c === "string" ? { label: c } : { label: c.label, ...(c.description ? { description: c.description } : {}) }));
		return { ...at, shown: state.shown, title: state.title, question: { text: state.question.text ?? state.title, choices, comment: Boolean(state.question.comment) } };
	}

	/** What the running subagent has done, read from its event file; undefined when none runs. */
	function spawnActivity(): ViewActivity | undefined {
		if (!existsSync(spawning)) return undefined;
		let calls = 0;
		let tool: string | undefined;
		for (const line of readFileSync(spawning, "utf8").split("\n")) {
			let event: { type?: string; message?: { content?: { type?: string; name?: string }[] } };
			try {
				event = JSON.parse(line);
			} catch {
				continue;
			}
			if (event.type !== "assistant") continue;
			for (const part of event.message?.content ?? []) if (part.type === "tool_use") (calls++, (tool = part.name));
		}
		return { calls, ...(tool ? { tool } : {}), at: statSync(spawning).mtime.toISOString() };
	}

	async function ask(): Promise<View> {
		const now = await view();
		if (now.kind === "ask") writeFileSync(asking, String(now.seq));
		return now;
	}

	async function attach(): Promise<View> {
		mkdirSync(join(env.dataDir, "journeys"), { recursive: true });
		writeFileSync(drawn, now());
		trace("attach rails-ui");
		return view();
	}

	/** The open journey's record of a native subagent this module started, by agent id. */
	function agentRecord(agent: string): AgentRecord | undefined {
		return open()?.mine.findLast((r): r is AgentRecord => r.t === "agent" && r.agent === agent);
	}

	/** The spawn stations that wait for a native subagent: each with its brief, its attempt, and its agent once started. */
	async function pendingSpawns(): Promise<SpawnBrief[]> {
		if (!native()) return [];
		const state = await advance(false, false);
		return state.kind === "spawn" ? (state.spawns ?? []) : [];
	}

	/**
	 * The waiting spawn station an Agent call starts, if it is the module's: Claude Code ids it `toolu_plugin_…`, which the
	 * model cannot produce, and its prompt's first line, the brief's header, names this journey and a station not yet started.
	 * Without a tool_use_id (an older Claude Code) no call is the module's: its spawn is refused and the stop runs claude -p.
	 */
	function moduleSpawn(spawns: SpawnBrief[], prompt: unknown): SpawnBrief | undefined {
		if (!input.tool_use_id?.startsWith("toolu_plugin_") || typeof prompt !== "string") return undefined;
		const head = prompt.split("\n", 1)[0];
		return spawns.find((brief) => !brief.agent && brief.prompt.split("\n", 1)[0] === head);
	}

	/** The module started a station's subagent. */
	async function started(args: { seq: number; agent: string; attempt: number }) {
		const current = open();
		const brief = (await pendingSpawns()).find((b) => b.seq === args.seq);
		if (!current || !brief) return;
		add({ t: "agent", journey: current.start.journey, seq: args.seq, agent: args.agent, attempt: args.attempt, tools: brief.tools, at: now() });
		trace(`agent ${args.agent} for #${args.seq}`);
	}

	/**
	 * A native subagent's run ended with its answer: the station's value, a retry with the reason, or the station gives up
	 * after the second attempt. When the journey ends with it, the end is held for the module's prompt.
	 */
	async function spawnDone(args: { agent: string; answer: string; failed?: boolean }): Promise<SpawnDone> {
		const record = agentRecord(args.agent);
		if (!record) return { kind: "ignored" };
		const brief = (await pendingSpawns()).find((b) => b.seq === record.seq);
		if (!brief || brief.agent !== args.agent) return { kind: "ignored" };
		const rail = findRail(env.project, brief.rail, true, roots);
		const station = rail.stations[brief.station] as SpawnStation;
		let problem = args.failed ? "its run ended without an answer" : "";
		let value: unknown;
		if (!problem && !station.output) value = { said: args.answer };
		else if (!problem && station.output) {
			const parsed = parseAnswer(args.answer);
			value = parsed === undefined ? undefined : coerce(parsed, station.output);
			problem = value === undefined ? "it held no JSON value" : (check(value, station.output) ?? "");
		}
		if (!problem) {
			add({ t: "call", journey: record.journey, seq: record.seq, kind: "spawn", station: brief.station, value, at: now() });
			trace(`spawn ${brief.station} done (native)`);
			const next = await advance(false);
			if (next.kind === "ended" && "decision" in endText(next)) add({ t: "held", journey: record.journey, at: now() });
			return { kind: "done" };
		}
		if (brief.attempt < 2) {
			add({ t: "retry", journey: record.journey, seq: record.seq, problem, at: now() });
			return { kind: "retry", problem };
		}
		add({ t: "giveup", journey: record.journey, seq: record.seq, error: `subagent of station ${brief.station} gave no valid value: ${problem}`, at: now() });
		await advance(false);
		return { kind: "failed", problem };
	}

	/** The module can run spawn stations as native subagents (`on`), or no longer can (`off`): the stop runs them again. */
	function nativeSwitch(on: boolean) {
		mkdirSync(join(env.dataDir, "journeys"), { recursive: true });
		if (on) writeFileSync(nativeMark, now());
		else rmSync(nativeMark, { force: true });
		trace(`native spawns ${on ? "on" : "off"}`);
	}

	return { pre, stop, prompt, session, view, attach, ask, answer, book, pendingSpawns, started, spawnDone, nativeSwitch };
}

/** Denied tool names with their counts, most frequent first: `REPL ×3, Bash`. */
function tally(tools: string[]): string {
	const counts = new Map<string, number>();
	for (const tool of tools) counts.set(tool, (counts.get(tool) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1]).map(([tool, n]) => (n > 1 ? `${tool} ×${n}` : tool)).join(", ");
}

/** The prompts the rails-ui module submits between steps; everything else the owner types is their own. */
const MODULE_PROMPT = /^(Next station: \S+ › \S+|Rail \S+ done)$/;

/** What the agent is told when the owner writes something of their own while a journey waits. */
function asideText(state: Waiting, rail: string): string {
	const head = `The owner wrote this themselves while rail ${rail} is at station ${state.station}. This turn is theirs: no station tool limits apply, so skills and any tool work.`;
	if (state.kind === "ask") return `${head} Answer the owner's message. Do not answer the rail's question for them: it is put to them again when your turn ends.`;
	if (state.kind === "drive") return `${head} If the message is about the station's work, go on with it and finish with ${SUBMIT}; otherwise just answer the owner. The station waits until the owner runs /rails:rail resume.`;
	return `${head} Answer the owner; the rail ${state.kind === "run" ? "runs its command" : "starts its subagent"} when your turn ends.`;
}

function askText(state: Extract<Waiting, { kind: "ask" }>): string {
	const choices = state.question.choices.map((c, i) => `${i + 1}. ${typeof c === "string" ? c : c.description ? `${c.label} — ${c.description}` : c.label}`);
	return [`The rail asks (${state.station}): ${state.question.text ?? state.title}`, ...choices].join("\n");
}

export async function handle(event: HookEvent, input: HookInput, env: Env): Promise<HookOutput> {
	const host = createHost(input, env);
	return host[event]();
}

/**
 * What a hook answers when it threw. The guard denies the call while a journey may be open, since letting it through would
 * lift the station's limits; other hooks, and the guard without a journey, tell the owner and let the session go on.
 */
export function failed(event: HookEvent, input: HookInput, env: Env, error: Error): HookOutput {
	const message = `rails: ${error.message}`;
	if (event !== "pre" || !mayBeOpen(input, env)) return { systemMessage: message };
	const reason = `${message}. The rail's guard failed, so it denies tool calls while the journey is open; the owner can end the journey with /rails:rail abort.`;
	return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}

/** The start record of the logbook's open journey, if any, skipping lines it cannot read. Only for closing a journey, never for replay. */
function openStart(book: string): { journey: string; rail?: string } | undefined {
	if (!existsSync(book)) return undefined;
	const records = readFileSync(book, "utf8")
		.split("\n")
		.flatMap((line): { t?: string; journey?: string; rail?: string }[] => {
			try {
				return [JSON.parse(line)];
			} catch {
				return [];
			}
		});
	const start = records.findLast((r) => r?.t === "start");
	if (!start?.journey || records.some((r) => r?.t === "end" && r.journey === start.journey)) return undefined;
	return { journey: start.journey, rail: start.rail };
}

/** Whether the session's logbook may hold an open journey: lines it cannot read are skipped, and a logbook it cannot read at all counts as open. */
function mayBeOpen(input: HookInput, env: Env): boolean {
	try {
		return openStart(createHost(input, env).book) !== undefined;
	} catch {
		return true;
	}
}

export type { View } from "./view.ts";

export async function view(input: HookInput, env: Env, command: "view" | "attach" | "asking" = "view"): Promise<View> {
	const host = createHost(input, env);
	return command === "attach" ? host.attach() : command === "asking" ? host.ask() : host.view();
}

/** `hook.ts spawns|spawned|spawn-done|native`: the rails-ui module runs spawn stations as native subagents (input.args: JSON). */
export async function agents(input: HookInput, env: Env, command: "spawns" | "spawned" | "spawn-done" | "native"): Promise<unknown> {
	const host = createHost(input, env);
	const args = input.args ? JSON.parse(input.args) : {};
	if (command === "spawns") return host.pendingSpawns();
	if (command === "spawned") return await host.started(args), {};
	if (command === "spawn-done") return host.spawnDone(args);
	return host.nativeSwitch(args.on !== false), {};
}

/** `hook.ts answer`: `/rails:rail list|check|log|abort` as data for the rails-ui module (input.args). */
export function answer(input: HookInput, env: Env): Answer {
	return createHost(input, env).answer();
}
