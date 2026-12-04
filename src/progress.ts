// What the owner sees while a rail works: one line for the journey, one per running station with what it is doing.
// Spawned subagents run in other processes, so without this the session looks idle while they work.
import { truncateToWidth } from "@earendil-works/pi-tui";

type Paint = (color: string, text: string) => string;
type Running = { seq: number; station: string; kind: string; since: number; doing: string; heard: number };

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const WHO: Record<string, string> = { drive: "agent", spawn: "subagent", run: "command", ask: "you" };
const SHOWN = 3;
/** After this long without an event from a station, the widget says so: working and hanging look alike otherwise. */
const QUIET_MS = 60_000;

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
	return Object.entries(result as Record<string, unknown>)
		.filter(([, v]) => v !== "" && v !== undefined && v !== null && v !== false && typeof v !== "object")
		.map(([k, v]) => (v === true ? k : `${k}: ${v}`))
		.join(" · ");
}

/** A tool call in a few words: the tool and its most telling argument. */
export function describeTool(name: string, args: unknown): string {
	const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
	const what = [a.path, a.pattern, a.command, a.query, a.url].find((v) => typeof v === "string") as string | undefined;
	return what ? `${name} ${what.replace(/\s+/g, " ")}` : name;
}

export class Progress {
	readonly rail: string;
	readonly since: number;
	private running = new Map<number, Running>();
	private finished = 0;
	constructor(rail: string, since = Date.now()) {
		this.rail = rail;
		this.since = since;
	}
	start(info: { seq: number; station: string; kind: string }, now = Date.now()): void {
		const doing = info.kind === "ask" ? "waiting for your answer" : info.kind === "spawn" ? "starting" : "working";
		this.running.set(info.seq, { seq: info.seq, station: info.station, kind: info.kind, since: now, doing, heard: now });
	}
	done(seq: number): void {
		if (this.running.delete(seq)) this.finished++;
	}
	doing(seq: number, text: string, now = Date.now()): void {
		const run = this.running.get(seq);
		if (!run) return;
		run.doing = text;
		run.heard = now;
	}
	/** The station that started last and still runs. */
	get station(): string | undefined {
		return [...this.running.values()].at(-1)?.station;
	}
	/** The running drive station, which owns the main session's tool calls. */
	driving(): number | undefined {
		for (const run of this.running.values()) if (run.kind === "drive") return run.seq;
		return undefined;
	}
	lines(width: number, now = Date.now(), paint: Paint = (_c, t) => t): string[] {
		const spin = SPIN[Math.floor(now / 250) % SPIN.length];
		const runs = [...this.running.values()];
		const waiting = runs.length > 0 && runs.every((r) => r.kind === "ask");
		const head = ` ${paint("accent", waiting ? "?" : spin)} ${paint("accent", this.rail)} ${paint("dim", `· ${this.finished} ${this.finished === 1 ? "step" : "steps"} done · ${clock(now - this.since)}`)}`;
		const row = (r: Running) => {
			const quiet = r.kind !== "ask" && now - r.heard >= QUIET_MS ? paint("warning", `quiet ${clock(now - r.heard)} · `) : "";
			return `   ${paint("dim", "↳")} ${r.station} ${paint("dim", `${WHO[r.kind] ?? r.kind} ${clock(now - r.since)}`)} ${quiet}${paint("muted", r.doing)}`;
		};
		const rows = runs.length > SHOWN ? [...runs.slice(0, SHOWN - 1).map(row), `   ${paint("dim", `↳ +${runs.length - SHOWN + 1} more running`)}`] : runs.map(row);
		return [head, ...rows].map((line) => truncateToWidth(line, width));
	}
}
