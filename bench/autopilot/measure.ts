// What one bench run cost and whether it passed, and the table of medians over many runs.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { records } from "../../src/journal.ts";

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

/** One station's usage: the main session's assistant messages that ended in its call record (`where: "session"`), or a
 * think or spawn call's own model calls (`where: "think"` or `"spawn"`). Cost in dollars, as pi reports it. */
export type StationUsage = Usage & { station: string; kind: string; where: "session" | "think" | "spawn"; turns: number; cost: number };

export type RunResult = {
	host: string;
	task: string;
	/** The task's name for its plain rail, or the variant's name, such as autopilot. */
	rail: string;
	/** The last commit that changed the rail's folder, with -dirty when it has changes since; older result files lack it. */
	railCommit?: string;
	/** The fixture folder the run started from, such as fixture-b; older result files lack it. */
	fixture?: string;
	/** Tools added to pi's default tools for the rail's tool stations; the rail pays for declaring them. */
	addedTools?: string[];
	model: string;
	/** The thinking level the run's pi used: --thinking, else the owner's default level, else "pi default"; older result files lack it. */
	thinking?: string;
	piVersion: string;
	startedAt: string;
	seconds: number;
	/** done, failed, paused or aborted: what the journey's notice said; "no outcome" when pi gave none. */
	outcome: string;
	/** The session's assistant messages plus the subagents. */
	usage: Usage;
	subagentUsage: Usage;
	/** Dollars, summed over `stations`; older result files lack both. */
	cost?: number;
	stations?: StationUsage[];
	/** The questions the rail asked and what the bench answered. */
	answers: { question: string; answer: string }[];
	check: { exitCode: number; output: string };
};

const KEYS = ["input", "output", "cacheRead", "cacheWrite"] as const;

function zero(): Usage {
	return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
}

function add(total: Usage, usage: Partial<Record<keyof Usage, unknown>>): Usage {
	for (const key of KEYS) total[key] += typeof usage[key] === "number" ? usage[key] : 0;
	return total;
}

export function addUsage(a: Usage, b: Usage): Usage {
	return add(add(zero(), a), b);
}

type Event = { type?: string; message?: { role?: string; usage?: Partial<Usage> } };

/** The provider usage of every assistant message, from pi's RPC events. */
export function sessionUsage(events: readonly unknown[]): Usage {
	const total = zero();
	for (const event of events as Event[]) {
		if (event.type === "message_end" && event.message?.role === "assistant" && event.message.usage) add(total, event.message.usage);
	}
	return total;
}

/** The usage spawn steps recorded in the session's logbook, from the session file's entries. */
export function subagentUsage(entries: readonly unknown[]): Usage {
	const total = zero();
	for (const record of records(entries as Parameters<typeof records>[0])) {
		const usage = (record as { usage?: Partial<Usage> }).usage;
		if (record.t === "call" && usage) add(total, usage);
	}
	return total;
}

type SessionEntry = { type?: string; message?: { role?: string; usage?: Partial<Usage> & { cost?: { total?: number } } } };

/** Usage per station from the session file's entries in order: the assistant messages since the previous call record go to
 * that record's station; a think or spawn record's own usage is an entry of its own. Messages after the last call
 * record go to station "(none)". */
export function stationUsage(entries: readonly unknown[]): StationUsage[] {
	const stations: StationUsage[] = [];
	const fresh = () => ({ ...zero(), turns: 0, cost: 0 });
	let session = fresh();
	for (const entry of entries as SessionEntry[]) {
		const usage = entry.message?.usage;
		if (entry.type === "message" && entry.message?.role === "assistant" && usage) {
			add(session, usage);
			session.turns += 1;
			session.cost += usage.cost?.total ?? 0;
			continue;
		}
		const [record] = records([entry as Parameters<typeof records>[0][number]]);
		if (record?.t !== "call") continue;
		const { station, kind } = record;
		if (session.turns || !record.usage) stations.push({ station, kind, where: "session", ...session });
		if (record.usage) {
			const own = record.usage;
			stations.push({ station, kind, where: kind === "spawn" ? "spawn" : "think", ...add(zero(), own), turns: own.turns ?? 0, cost: own.cost ?? 0 });
		}
		session = fresh();
	}
	if (session.turns) stations.push({ station: "(none)", kind: "none", where: "session", ...session });
	return stations;
}

export function readResults(dir: string): RunResult[] {
	const found: RunResult[] = [];
	const walk = (at: string) => {
		for (const entry of readdirSync(at, { withFileTypes: true })) {
			if (entry.isDirectory()) walk(join(at, entry.name));
			else if (entry.name.endsWith(".json")) found.push(JSON.parse(readFileSync(join(at, entry.name), "utf8")));
		}
	};
	walk(dir);
	return found;
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One row per task, rail and model: passing runs out of all, and the medians of the passing runs only. */
export function table(results: readonly RunResult[]): string {
	const groups = new Map<string, RunResult[]>();
	for (const result of results) {
		const key = [result.task, result.rail, result.model].join(" | ");
		groups.set(key, [...(groups.get(key) ?? []), result]);
	}
	const lines = ["| task | rail | model | passed | input | output | cache read | cache write | time |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
	for (const key of [...groups.keys()].sort()) {
		const runs = groups.get(key) as RunResult[];
		const passed = runs.filter((run) => run.check.exitCode === 0);
		const medianOf = (pick: (run: RunResult) => number) => (passed.length ? String(Math.round(median(passed.map(pick)))) : "–");
		const tokens = KEYS.map((k) => medianOf((run) => run.usage[k]));
		const time = passed.length ? `${medianOf((run) => run.seconds)}s` : "–";
		lines.push(`| ${key} | ${passed.length}/${runs.length} | ${tokens.join(" | ")} | ${time} |`);
	}
	return `${lines.join("\n")}\n`;
}
