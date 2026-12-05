// What the owner sees while a rail works: where the journey is (phase and round), who runs and whether it still moves,
// and what the last step came to. Spawned subagents run in other processes, so without this the session looks idle.
import { truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

type Paint = (color: string, text: string) => string;
type Running = { seq: number; station: string; kind: string; since: number; doing: string; doingSince: number; heard: number; calls: number };
type Outcome = { ok: boolean; text: string; at: number };
type End = { mark: string; ok: boolean; head: string; detail: string };
/** The agent events progress is read from, in the main session and in a subagent's JSON stream alike. */
export type AgentEvent = { type?: string; toolName?: string; args?: unknown; isError?: boolean; result?: unknown; assistantMessageEvent?: { type?: string } };

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
/** Who works: the head line says it once; ask and command rows say it again because their names often don't. */
const WHO: Record<string, string> = { drive: "agent", spawn: "subagent", run: "command", ask: "you", tool: "tool", think: "model" };
const SHOWN_KINDS = new Set(Object.keys(WHO));
/** Rows for running stations; the rest fold into one line that still names them. */
const SHOWN = 3;
/** After this long without any event from a station, the widget says so: working and hanging look alike otherwise. */
const QUIET_MS = 30_000;

export function clock(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(s / 60);
	return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** A journey's result in one line: its plain fields as they are, lists and objects by their size. */
export function brief(result: unknown): string {
	if (result === undefined || result === null) return "";
	if (typeof result !== "object") return String(result);
	// What a person checks first: plain values and the flags that are set. Nested objects and unset flags are noise here;
	// the whole result stays in the journal and in the message's details.
	// A flat object such as an answer with a comment reads as "note: change — shorter".
	const flat = (v: unknown) =>
		v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x !== "object" || x === null)
			? Object.values(v).filter((x) => x !== "" && x !== undefined && x !== null && x !== false).join(" — ")
			: undefined;
	return Object.entries(result as Record<string, unknown>)
		.map(([k, v]): [string, unknown] => [k, typeof v === "object" ? flat(v) : v])
		.filter(([, v]) => v !== "" && v !== undefined && v !== null && v !== false && typeof v !== "object")
		.map(([k, v]) => (v === true ? k : `${k}: ${v}`))
		.join(" · ");
}

const base = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path;
const one = (text: string) => text.replace(/\s+/g, " ").trim();
/** Shell steps that set things up rather than do the work. */
const SETUP = /^(cd|pushd|export|set|source|echo|printf|sleep|true|which|command -v|test|\[)(\s|$)/;

/** What a shell command does, in a few words: the working part after any cd, programs and paths by their base name. */
export function shortCommand(command: string): string {
	const parts = command.split(/\s*(?:&&|\|\||;|\n)\s*/).map(one).filter(Boolean);
	const work = parts.filter((p) => !SETUP.test(p) && !/^[A-Za-z_][A-Za-z0-9_]*=\S*$/.test(p));
	const pick = (work.at(-1) ?? parts.at(-1) ?? "").split(" | ")[0];
	const words = pick.split(" ").filter((w) => w && !w.startsWith("-") && !/^[A-Z_][A-Z0-9_]*=/.test(w) && !/^\d?[<>]/.test(w));
	const shown = words.slice(0, 4).map((w) => (w.includes("/") ? base(w.replace(/['"]/g, "")) : w));
	return shown.join(" ") + (words.length > 4 || work.length > 1 ? " …" : "");
}

/** A tool call as an action a person recognizes: the verb and the file name first, never a whole command line. */
export function describeTool(name: string, args: unknown): string {
	const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
	const s = (key: string) => (typeof a[key] === "string" ? one(a[key] as string) : "");
	switch (name) {
		case "read":
			return `reading ${base(s("path"))}`;
		case "write":
			return `writing ${base(s("path"))}`;
		case "edit":
			return `editing ${base(s("path"))}`;
		case "grep":
			return `searching "${s("pattern")}"${s("path") ? ` in ${base(s("path"))}` : ""}`;
		case "find":
			return `finding ${s("pattern")}`;
		case "ls":
			return `listing ${base(s("path") || ".")}`;
		case "bash":
			return `running ${shortCommand(s("command"))}`;
		case "rail_submit":
			return "handing in its answer";
		case "codemode":
			return "running a script";
		default: {
			const what = ["path", "pattern", "query", "command", "url"].map(s).find(Boolean);
			return what ? `${name} ${what.includes("/") && !what.includes(" ") ? base(what) : what}` : name;
		}
	}
}

/** The first line of a failed tool's message, which usually says why. */
function why(result: unknown): string {
	const content = (result as { content?: { type?: string; text?: string }[] } | undefined)?.content;
	const text = Array.isArray(content) ? content.find((c) => c.type === "text")?.text : typeof result === "string" ? result : undefined;
	return text ? one(text.split("\n")[0]) : "";
}

/** Moves a running station's row on from one agent event. Every event counts as a sign of life. */
export function follow(progress: Progress, seq: number, event: AgentEvent, now = Date.now()): void {
	if (event.type === "tool_execution_start" && event.toolName) progress.doing(seq, describeTool(event.toolName, event.args), now, true);
	else if (event.type === "tool_execution_end" && event.isError && event.toolName) {
		const reason = why(event.result);
		progress.problem(seq, `${event.toolName} failed, the agent carries on${reason ? `: ${reason}` : ""}`, now);
	} else if (event.type === "turn_start") progress.doing(seq, "thinking", now);
	else if (event.type === "message_update" && event.assistantMessageEvent?.type === "text_delta") progress.doing(seq, "writing", now);
	else progress.heard(seq, now);
}

/** Stations started together (a Promise.all of lenses) by what their names share: lens-cut, lens-user → lens. */
function groupName(stations: string[]): string {
	const first = stations[0] ?? "";
	const cut = first.lastIndexOf("-");
	const prefix = cut > 0 ? first.slice(0, cut + 1) : "";
	return prefix && stations.every((s) => s.startsWith(prefix)) ? prefix.slice(0, -1) : first;
}

export class Progress {
	readonly rail: string;
	readonly since: number;
	private running = new Map<number, Running>();
	private finished = 0;
	/** How often each station started: the second start of revise is review round 2. */
	private visits = new Map<string, number>();
	/** The stations started since nothing ran, so a parallel group reads as "lens ×4 · 2 done". */
	private group = new Map<number, string>();
	private groupDone = 0;
	private last?: Outcome;
	private end?: End;
	constructor(rail: string, since = Date.now()) {
		this.rail = rail;
		this.since = since;
	}
	start(info: { seq: number; station: string; kind: string }, now = Date.now()): void {
		// Bookkeeping calls such as j.today() are steps of the journal, not work the owner waits for.
		if (!SHOWN_KINDS.has(info.kind)) return;
		if (!this.running.size) {
			this.group.clear();
			this.groupDone = 0;
		}
		// Four lens spawns side by side are one round of lens, not four.
		if (![...this.group.values()].includes(info.station)) this.visits.set(info.station, (this.visits.get(info.station) ?? 0) + 1);
		this.group.set(info.seq, info.station);
		const doing = info.kind === "ask" ? "waiting for your answer" : info.kind === "spawn" ? "starting" : info.kind === "run" ? "running" : "working";
		this.running.set(info.seq, { seq: info.seq, station: info.station, kind: info.kind, since: now, doing, doingSince: now, heard: now, calls: 0 });
	}
	/** A station ended; its value says how (a command's exit, the owner's choice). */
	done(seq: number, value?: unknown, now = Date.now()): void {
		const run = this.running.get(seq);
		if (!run) return;
		this.running.delete(seq);
		this.finished++;
		if (this.group.has(seq)) this.groupDone++;
		this.last = outcomeOf(run, value, now);
	}
	/** What a station does now. A tool call counts as one more call, which shows the station is still moving. */
	doing(seq: number, text: string, now = Date.now(), call = false): void {
		const run = this.running.get(seq);
		if (!run) return;
		if (call || run.doing !== text) run.doingSince = now;
		if (call) run.calls++;
		run.doing = text;
		run.heard = now;
	}
	heard(seq: number, now = Date.now()): void {
		const run = this.running.get(seq);
		if (run) run.heard = now;
	}
	/** A failure the station lives through (a blocked tool, a failed command); it stays visible after the chat scrolls on. */
	problem(seq: number, text: string, now = Date.now()): void {
		this.heard(seq, now);
		this.last = { ok: false, text, at: now };
	}
	/** The journey ended: the widget turns into a receipt that stays until the owner writes again. */
	finish(outcome: "done" | "paused" | "failed" | "aborted", detail: string, now = Date.now()): void {
		const took = clock(now - this.since);
		const head = outcome === "done" ? `done in ${took}` : `${outcome} after ${took}`;
		this.end = { mark: outcome === "done" ? "✓" : outcome === "paused" ? "‖" : "✗", ok: outcome === "done", head, detail };
		this.running.clear();
	}
	get ended(): boolean {
		return Boolean(this.end);
	}
	/** The station that started last and still runs. */
	get station(): string | undefined {
		return [...this.running.values()].at(-1)?.station;
	}
	/** The running drive station, which owns the main session's agent events. */
	driving(): number | undefined {
		for (const run of this.running.values()) if (run.kind === "drive") return run.seq;
		return undefined;
	}
	lines(width: number, now = Date.now(), paint: Paint = (_c, t) => t): string[] {
		const fit = (lines: string[]) => lines.map((line) => truncateToWidth(line, width));
		if (this.end) {
			const { mark, ok, head, detail } = this.end;
			const wrapped = detail ? wrapTextWithAnsi(detail, Math.max(10, width - 3)).slice(0, 3) : [];
			return fit([` ${paint(ok ? "success" : "warning", mark)} ${paint("accent", this.rail)} ${head}`, ...wrapped.map((l) => `   ${paint("muted", l)}`)]);
		}
		const spin = SPIN[Math.floor(now / 250) % SPIN.length];
		const runs = [...this.running.values()];
		const waiting = runs.length > 0 && runs.every((r) => r.kind === "ask");
		const together = [...this.group.values()];
		const current = runs.at(-1);
		const phase =
			together.length > 1
				? `${groupName(together)} ×${together.length} ${paint("dim", "subagents")} · ${this.groupDone} done`
				: current
					? `${current.station} ${paint("dim", current.kind === "ask" ? "your answer" : WHO[current.kind])}`
					: "next step";
		// A command that runs again is another attempt (a check after a fix); an agent's station again is another round.
		const visits = Math.max(0, ...together.map((s) => this.visits.get(s) ?? 0));
		const repeat = visits > 1 ? ` · ${current?.kind === "run" && together.length === 1 ? "attempt" : "round"} ${visits}` : "";
		const where = `${phase}${repeat}`;
		const head = ` ${paint("accent", waiting ? "?" : spin)} ${paint("accent", this.rail)} › ${where} ${paint("dim", `· ${clock(now - this.since)}`)}`;
		// "lens-cost 1:51 · 4 calls · reading x.md 0:03": the calls count up while it moves; a silent minute turns the end yellow.
		const row = (r: Running) => {
			const named = r.kind === "ask" || r.kind === "run";
			const who = paint("dim", `${named ? `${WHO[r.kind]} ` : ""}${clock(now - r.since)}${r.calls ? ` · ${r.calls} ${r.calls === 1 ? "call" : "calls"}` : ""}`);
			if (r.kind === "ask") return `   ${paint("dim", "↳")} ${r.station} ${who} ${paint("muted", r.doing)}`;
			const quiet = now - r.heard >= QUIET_MS;
			const doing = quiet ? `${paint("muted", r.doing)} · ${paint("warning", `no events ${clock(now - r.heard)}`)}` : paint("muted", `${r.doing} ${clock(now - r.doingSince)}`);
			return `   ${paint("dim", "↳")} ${r.station} ${who} · ${doing}`;
		};
		const folded = runs.slice(SHOWN - 1);
		const rows =
			runs.length > SHOWN
				? [...runs.slice(0, SHOWN - 1).map(row), `   ${paint("dim", `↳ also running: ${folded.map((r) => r.station).join(", ")}`)}`]
				: runs.map(row);
		const last = this.last
			? [`   ${paint(this.last.ok ? "success" : "warning", this.last.ok ? "✓" : "✗")} ${paint("dim", `${this.last.text} · ${clock(now - this.last.at)} ago`)}`]
			: [];
		return fit([head, ...rows, ...last]);
	}
}

/** How a station ended, in a few words: a command by its exit, a question by the answer, the rest by how long they took. */
function outcomeOf(run: Running, value: unknown, now: number): Outcome {
	if (run.kind === "run") {
		const result = (value ?? {}) as { ok?: boolean; code?: number };
		return { ok: result.ok !== false, text: result.ok === false ? `${run.station} failed (exit ${result.code})` : `${run.station} ok`, at: now };
	}
	if (run.kind === "ask") {
		const choice = typeof value === "string" ? value : (value as { choice?: string } | undefined)?.choice;
		return { ok: true, text: `you chose ${choice ?? "an answer"}`, at: now };
	}
	return { ok: true, text: `${run.station} done in ${clock(now - run.since)}`, at: now };
}
