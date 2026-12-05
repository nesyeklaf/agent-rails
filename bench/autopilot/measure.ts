// What one bench run cost and whether it passed, and the table of medians and savings over many runs.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { records } from "../../src/journal.ts";
import type { Suite } from "./suite.ts";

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

/** A result file as `readResults` read it: `file` is its path under the results folder, parts joined by /, as
 * suite.json's `excluded` names it. Not in the file itself. */
export type ReadResult = RunResult & { file?: string };

export function readResults(dir: string): ReadResult[] {
	const found: ReadResult[] = [];
	const walk = (at: string) => {
		for (const entry of readdirSync(at, { withFileTypes: true })) {
			const path = join(at, entry.name);
			if (entry.isDirectory()) walk(path);
			else if (entry.name.endsWith(".json")) found.push({ ...JSON.parse(readFileSync(path, "utf8")), file: relative(dir, path).split(sep).join("/") });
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

/** The agreed count: input + output + cache reads, subagents included; cache writes are shown next to it. */
const agreed = (usage: Usage) => usage.input + usage.output + usage.cacheRead;
const withWrites = (usage: Usage) => agreed(usage) + usage.cacheWrite;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const passing = (runs: readonly RunResult[]) => runs.filter((run) => run.check.exitCode === 0);
/** A saving: positive is fewer tokens than the plain rail, − more. */
const percent = (share: number) => `${share < 0 ? "−" : ""}${(Math.abs(share) * 100).toFixed(1)} %`;
const row = (cells: string[]) => `| ${cells.join(" | ")} |`;

const COLUMNS = ["task", "category", "rail", "model", "passed", "runs (agreed count)", "agreed count", "with cache writes", "input", "output", "cache read", "cache write", "main turns", "think", "spawn", "cost", "time"];

/** A file without `thinking` is not on the suite's model. */
const onSuiteModel = (suite: Suite, run: RunResult) => run.model === suite.model && run.thinking === suite.thinking;
const exclusion = (suite: Suite, run: ReadResult) => suite.excluded?.find((entry) => entry.file === run.file);

function categoryOf(suite: Suite, task: string): string {
	const registered = suite.tasks.find((entry) => entry.name === task);
	return !registered ? "not registered" : registered.holdout ? "holdout" : (registered.category ?? "–");
}

/** A sum over a run's stations of one kind; undefined for an older result file without stations. */
function stationSum(run: RunResult, where: StationUsage["where"], pick: (station: StationUsage) => number): number | undefined {
	return run.stations?.filter((station) => station.where === where).reduce((sum, station) => sum + pick(station), 0);
}

/** Every registered task, then any other task in the results: one row per rail, model and thinking, marked when not the
 * suite's, "not run" for a registered task without results. Each run's agreed count, excluded runs marked, and the medians
 * of the passing runs that are not excluded; then the excluded runs' reasons, then the savings. */
export function table(results: readonly ReadResult[], suite: Suite): string {
	const lines = [row(COLUMNS), row(COLUMNS.map(() => "---"))];
	const excluded = new Map<string, string>();
	const others = [...new Set(results.map((result) => result.task))].filter((task) => !suite.tasks.some((entry) => entry.name === task)).sort();
	for (const task of [...suite.tasks.map((entry) => entry.name), ...others]) {
		const groups = new Map<string, RunResult[]>();
		for (const result of results.filter((run) => run.task === task)) {
			const key = [result.rail, result.model, result.thinking ?? ""].join(" | ");
			groups.set(key, [...(groups.get(key) ?? []), result]);
		}
		if (!groups.size) lines.push(row([task, categoryOf(suite, task), "–", "–", "not run", ...COLUMNS.slice(5).map(() => "–")]));
		for (const key of [...groups.keys()].sort()) {
			const runs = (groups.get(key) as ReadResult[]).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
			for (const run of runs) {
				const reason = exclusion(suite, run)?.reason;
				if (reason !== undefined) excluded.set(run.file as string, reason);
			}
			const included = runs.filter((run) => !exclusion(suite, run));
			const passed = passing(included);
			const left = runs.length - included.length;
			const model = onSuiteModel(suite, runs[0]) ? runs[0].model : `${runs[0].model}, thinking ${runs[0].thinking ?? "not recorded"} (not the suite's model)`;
			const medianOf = (pick: (run: RunResult) => number | undefined, format = (value: number) => String(Math.round(value))) => {
				const values = passed.map(pick);
				return values.length && values.every((value) => value !== undefined) ? format(median(values as number[])) : "–";
			};
			lines.push(
				row([
					task,
					categoryOf(suite, task),
					runs[0].rail,
					model,
					`${passed.length}/${included.length}${left ? `, ${left} excluded` : ""}`,
					runs.map((run) => `${agreed(run.usage)}${run.check.exitCode === 0 ? "" : " (failed)"}${exclusion(suite, run) ? " (excluded)" : ""}`).join(", "),
					medianOf((run) => agreed(run.usage)),
					medianOf((run) => withWrites(run.usage)),
					...KEYS.map((key) => medianOf((run) => run.usage[key])),
					medianOf((run) => stationSum(run, "session", (station) => station.turns)),
					medianOf((run) => stationSum(run, "think", agreed)),
					medianOf((run) => stationSum(run, "spawn", agreed)),
					medianOf((run) => run.cost, (value) => `$${value.toFixed(4)}`),
					medianOf((run) => run.seconds, (value) => `${Math.round(value)}s`),
				]),
			);
		}
	}
	if (excluded.size) {
		lines.push("", "Excluded runs (suite.json), shown above but in neither the medians nor the savings:", "");
		for (const [file, reason] of excluded) lines.push(`- \`${file}\`: ${reason}`);
	}
	return `${lines.join("\n")}\n\n${savings(results, suite)}`;
}

/** The claim (owner, 2026-12-05): a task's saving is 1 − the mean count of its autopilot rail's passing runs over the mean
 * of its plain rail's, counting only runs on the suite's model and thinking that are not excluded; a category's number and
 * the suite's are the medians over their tasks, by the agreed count and with cache writes. Holdouts are left out. */
function savings(results: readonly ReadResult[], suite: Suite): string {
	const tasks = suite.tasks.filter((task) => !task.holdout);
	const counted = results.filter((run) => onSuiteModel(suite, run) && !exclusion(suite, run));
	const lines = [
		`Saving on the suite's model (${suite.model}, thinking ${suite.thinking}), excluded runs left out: 1 − the autopilot rail's mean count over the plain rail's, each the mean of its passing runs. Positive is fewer tokens, − more. By the agreed count (input + output + cache read, subagents included), and with cache writes added.`,
		"",
		row(["task", "category", "plain: mean agreed count", "autopilot: mean agreed count", "saving (agreed count)", "saving with cache writes"]),
		row(Array(6).fill("---")),
	];
	const shown: { category: string; agreed: number; withWrites: number }[] = [];
	for (const task of tasks) {
		const ran = (rail: string) => counted.filter((run) => run.task === task.name && run.rail === rail);
		const [plainRan, autopilotRan] = [ran(task.name), ran("autopilot")];
		const [plain, autopilot] = [passing(plainRan), passing(autopilotRan)];
		const meanOf = (runs: RunResult[], count: (usage: Usage) => number) => mean(runs.map((run) => count(run.usage)));
		const saving = (count: (usage: Usage) => number) => 1 - meanOf(autopilot, count) / meanOf(plain, count);
		const count = (runs: RunResult[]) => (runs.length ? String(Math.round(meanOf(runs, agreed))) : "–");
		let cells: string[];
		if (!plainRan.length || !autopilotRan.length) cells = ["not run", "not run"];
		else if (!plain.length || !autopilot.length) cells = ["not shown", "not shown"];
		else {
			const entry = { category: task.category ?? "", agreed: saving(agreed), withWrites: saving(withWrites) };
			shown.push(entry);
			cells = [percent(entry.agreed), percent(entry.withWrites)];
		}
		lines.push(row([task.name, task.category ?? "–", count(plain), count(autopilot), ...cells]));
	}
	const medianSaving = (entries: typeof shown, pick: (entry: (typeof shown)[number]) => number) => (entries.length ? percent(median(entries.map(pick))) : "not shown");
	const both = (entries: typeof shown) => [medianSaving(entries, (entry) => entry.agreed), medianSaving(entries, (entry) => entry.withWrites)];
	lines.push(
		"",
		"Per category the median of its tasks' savings; the suite's, the median over its tasks. One column per count.",
		"",
		row(["category", "saving (agreed count)", "saving with cache writes"]),
		row(Array(3).fill("---")),
	);
	for (const category of suite.categories) lines.push(row([category, ...both(shown.filter((entry) => entry.category === category))]));
	lines.push(row(["suite: median over tasks", ...both(shown).map((cell) => `${cell} (${shown.length} of ${tasks.length} tasks)`)]));
	return `${lines.join("\n")}\n`;
}
