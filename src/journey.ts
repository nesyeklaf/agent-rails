import type { AskStation, DriveStation, Rail, RunStation, SpawnStation, Station, ThinkStation, ToolStation } from "./define.ts";
import type { BegunStep, CallRecord, JournalRecord, Usage } from "./journal.ts";

export type RunResult = { ok: boolean; code: number; stdout: string; stderr: string };
export type AskQuestion = { text?: string; choices: (string | { label: string; description?: string })[]; comment?: boolean };
export type AskAnswer = string | { choice: string; comment: string };
/** A tool step's outcome; a call the host refused or that failed comes back with ok false and the reason in text. */
export type ToolResult = { ok: boolean; text: string; details: unknown };

export type StationInfo = { journey: string; rail: string; station: string; kind: string; seq: number };

export type Executors = {
	drive(station: DriveStation, info: StationInfo, vars: Record<string, unknown>): Promise<unknown>;
	spawn(station: SpawnStation, info: StationInfo, vars: Record<string, unknown>): Promise<unknown>;
	run(station: RunStation, info: StationInfo, args: string[]): Promise<RunResult>;
	ask(station: AskStation, info: StationInfo, question: AskQuestion): Promise<AskAnswer>;
	tool(station: ToolStation, info: StationInfo, args: Record<string, unknown>): Promise<ToolResult>;
	think(station: ThinkStation, info: StationInfo, vars: Record<string, unknown>): Promise<Metered>;
	today(): string;
	now(): string;
};

/** An executor's value with what it cost: the logbook keeps both, the rail gets only the value. */
export class Metered {
	readonly value: unknown;
	readonly usage: Usage;
	constructor(value: unknown, usage: Usage) {
		this.value = value;
		this.usage = usage;
	}
}

export class Paused extends Error {
	constructor(reason: string) {
		super(reason);
		this.name = "Paused";
	}
}

export class Aborted extends Error {
	constructor(reason: string) {
		super(reason);
		this.name = "Aborted";
	}
}

export type JourneyOptions = {
	id: string;
	rail: Rail;
	input: unknown;
	replay: Map<number, CallRecord>;
	/** Steps whose start is in the logbook, by sequence number. */
	begun?: Map<number, BegunStep>;
	/** Whether to run again a step that started and never finished; without an answer of yes the journey pauses. */
	rerun?(info: StationInfo): Promise<boolean>;
	executors: Executors;
	record(record: JournalRecord): void;
	beforeStation?(info: StationInfo): Promise<void>;
	onStation?(info: StationInfo, phase: "start" | "replayed" | "done", value?: unknown): void;
};

export type JourneyOutcome = { outcome: "done"; result: unknown } | { outcome: "paused"; reason: string } | { outcome: "failed" | "aborted"; error: string };

function plain(value: unknown): unknown {
	return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/** A result with a handoff text hands the session back to the agent with that text; the rest is the result shown. */
export function handoffOf(result: unknown): { handoff: string; shown: unknown } {
	if (!result || typeof result !== "object" || Array.isArray(result)) return { handoff: "", shown: result };
	const { handoff, ...rest } = result as Record<string, unknown>;
	return typeof handoff === "string" && handoff.trim() ? { handoff: handoff.trim(), shown: rest } : { handoff: "", shown: result };
}

export function createJourney(options: JourneyOptions) {
	const { id, rail, replay, executors } = options;
	let seq = 0;
	let stopped: Error | undefined;

	const expect = <K extends Station["kind"]>(station: string, kind: K): Extract<Station, { kind: K }> => {
		const definition = rail.stations[station];
		if (!definition) throw new Error(`rail ${rail.name} has no station ${station}`);
		if (definition.kind !== kind) throw new Error(`station ${station} is a ${definition.kind} station, called as ${kind}`);
		return definition as Extract<Station, { kind: K }>;
	};

	/** Runs a step once: a logged one replays, and one with a side effect records its start first. */
	async function call<T>(kind: string, station: string, perform: (info: StationInfo) => Promise<T | Metered>, sideEffect = false): Promise<T> {
		if (stopped) throw stopped;
		const mine = seq++;
		const info: StationInfo = { journey: id, rail: rail.name, station, kind, seq: mine };
		const logged = replay.get(mine);
		const begun = options.begun?.get(mine);
		const before = logged ?? begun;
		// A rail that catches this error still ends failed: it would otherwise run steps out of step with the logbook.
		if (before && (before.kind !== kind || before.station !== station)) {
			stopped = new Error(`the rail changed since this journey started: step ${mine} was ${before.kind} ${before.station}, now ${kind} ${station}`);
			throw stopped;
		}
		if (logged) {
			options.onStation?.(info, "replayed");
			return logged.value as T;
		}
		try {
			if (begun && !(await options.rerun?.(info)))
				throw new Paused(`step ${mine} (${kind} ${station}) started and never finished; resume to choose whether to run it again`);
			await options.beforeStation?.(info);
			options.onStation?.(info, "start");
			if (sideEffect) options.record({ t: "begin", journey: id, seq: mine, kind, station, at: executors.now() });
			const done = await perform(info);
			const value = plain(done instanceof Metered ? done.value : done) as T;
			const usage = done instanceof Metered ? { usage: done.usage } : {};
			options.record({ t: "call", journey: id, seq: mine, kind, station, value, ...usage, at: executors.now() });
			options.onStation?.(info, "done", value);
			return value;
		} catch (error) {
			if (error instanceof Paused || error instanceof Aborted) stopped = error;
			throw error;
		}
	}

	const j = {
		drive: (station: string, vars: Record<string, unknown> = {}) => call("drive", station, (info) => executors.drive(expect(station, "drive"), info, vars)),
		spawn: (station: string, vars: Record<string, unknown> = {}) => call("spawn", station, (info) => executors.spawn(expect(station, "spawn"), info, vars), true),
		run: (station: string, args: string[] = []) => {
			if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) throw new Error(`j.run("${station}", args): args must be a list of text`);
			return call("run", station, (info) => executors.run(expect(station, "run"), info, args));
		},
		ask: (station: string, question: AskQuestion) => call("ask", station, (info) => executors.ask(expect(station, "ask"), info, question)),
		tool: (station: string, args: Record<string, unknown> = {}) =>
			call("tool", station, (info) => executors.tool(expect(station, "tool"), info, args), true),
		think: (station: string, vars: Record<string, unknown> = {}) => call("think", station, (info) => executors.think(expect(station, "think"), info, vars)),
		today: () => call("today", "today", async () => executors.today()),
	};

	async function start(): Promise<JourneyOutcome> {
		try {
			const result = plain(await rail.run(j, options.input));
			if (stopped) throw stopped;
			options.record({ t: "end", journey: id, outcome: "done", result, at: executors.now() });
			return { outcome: "done", result };
		} catch (thrown) {
			const error = stopped ?? (thrown instanceof Error ? thrown : new Error(String(thrown)));
			if (error instanceof Paused) {
				options.record({ t: "pause", journey: id, reason: error.message, at: executors.now() });
				return { outcome: "paused", reason: error.message };
			}
			const outcome = error instanceof Aborted ? "aborted" : "failed";
			options.record({ t: "end", journey: id, outcome, error: error.message, at: executors.now() });
			return { outcome, error: error.message };
		}
	}

	return { j, start };
}
