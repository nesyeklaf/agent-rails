// What one bench run cost and whether it passed, and the table of medians and savings over many runs.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { records } from "../../src/journal.ts";
import { type ExcludedRun, resultPath, type Suite, type SuiteTask } from "./suite.ts";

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
	/** The thinking level the bench asked pi for: --thinking, else the owner's default level, else "pi default"; older result files lack it. */
	thinking?: string;
	/** The thinking levels pi's session file logged, in order and joined by ", " (see observedThinking); a run counts for
	 * the claim only when this is the suite's level. Older result files lack it. */
	thinkingObserved?: string;
	/** Where thinkingObserved came from when it was added to the result file later, from the run's session log. */
	thinkingObservedFrom?: string;
	piVersion: string;
	/** pi's session ids, from the session files' `session` headers; older result files lack them. */
	sessionIds?: string[];
	startedAt: string;
	seconds: number;
	/** done, failed, paused or aborted: what the journey's notice said; "no outcome" when pi gave none. */
	outcome: string;
	/** The session's assistant messages and compactions plus the subagents. */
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

type PaidUsage = Partial<Usage> & { cost?: { total?: number } };
type SessionEntry = { type?: string; thinkingLevel?: string; usage?: PaidUsage; message?: { role?: string; thinkingLevel?: string; usage?: PaidUsage } };

/** The usage pi's compaction entries carry: the model calls that wrote their summaries, in no assistant message. */
function compactionUsage(entries: readonly unknown[]): Usage {
	const total = zero();
	for (const entry of entries as SessionEntry[]) if (entry.type === "compaction" && entry.usage) add(total, entry.usage);
	return total;
}

/** A run's usage: the assistant messages of pi's RPC events, the compactions and the subagents of its session file. */
export function runUsage(events: readonly unknown[], entries: readonly unknown[]): Usage {
	return addUsage(addUsage(sessionUsage(events), compactionUsage(entries)), subagentUsage(entries));
}

/** The thinking levels pi used, from the session file's thinking_level_change entries and its assistant messages, each
 * level once in the order first seen and joined by ", "; undefined when none is logged. */
export function observedThinking(entries: readonly unknown[]): string | undefined {
	const levels: string[] = [];
	for (const entry of entries as SessionEntry[]) {
		const level = entry.type === "thinking_level_change" ? entry.thinkingLevel : entry.type === "message" && entry.message?.role === "assistant" ? entry.message.thinkingLevel : undefined;
		if (level && !levels.includes(level)) levels.push(level);
	}
	return levels.length ? levels.join(", ") : undefined;
}

/** pi's session ids, from the `session` header of each session file, in order. */
export function sessionIds(entries: readonly unknown[]): string[] {
	return (entries as { type?: string; id?: unknown }[]).flatMap((entry) => (entry.type === "session" && typeof entry.id === "string" ? [entry.id] : []));
}

/** Usage per station from the session file's entries in order: the assistant messages and compactions since the previous
 * call record go to that record's station (a compaction is no turn); a think or spawn record's own usage is an entry of
 * its own. Messages after the last call record go to station "(none)". */
export function stationUsage(entries: readonly unknown[]): StationUsage[] {
	const stations: StationUsage[] = [];
	const fresh = () => ({ ...zero(), turns: 0, cost: 0 });
	let session = fresh();
	let compacted = false;
	const pay = (usage: PaidUsage) => {
		add(session, usage);
		session.cost += usage.cost?.total ?? 0;
	};
	for (const entry of entries as SessionEntry[]) {
		const usage = entry.message?.usage;
		if (entry.type === "message" && entry.message?.role === "assistant" && usage) {
			pay(usage);
			session.turns += 1;
			continue;
		}
		if (entry.type === "compaction" && entry.usage) {
			pay(entry.usage);
			compacted = true;
			continue;
		}
		const [record] = records([entry as Parameters<typeof records>[0][number]]);
		if (record?.t !== "call") continue;
		const { station, kind } = record;
		if (session.turns || compacted || !record.usage) stations.push({ station, kind, where: "session", ...session });
		if (record.usage) {
			const own = record.usage;
			stations.push({ station, kind, where: kind === "spawn" ? "spawn" : "think", ...add(zero(), own), turns: own.turns ?? 0, cost: own.cost ?? 0 });
		}
		session = fresh();
		compacted = false;
	}
	if (session.turns || compacted) stations.push({ station: "(none)", kind: "none", where: "session", ...session });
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

/** The session id of the log a backfilled result file names in `thinkingObservedFrom`: pi names a session log
 * `<time>_<session id>.jsonl`. */
const loggedSessionId = (run: RunResult) => run.thinkingObservedFrom?.match(/_([^\s_]+)\.jsonl/)?.[1];

/** A run's identity, from what the run itself recorded: host, task, rail and pi's session ids. A result file from before
 * `sessionIds` takes the session id of the log in its `thinkingObservedFrom`, else its start time (to the millisecond).
 * Copies of one result file share it, whatever their start time. */
export function runIdentity(run: RunResult): string {
	const logged = loggedSessionId(run);
	const sessions = run.sessionIds?.length ? run.sessionIds : logged ? [logged] : undefined;
	return JSON.stringify([run.host, run.task, run.rail, sessions ?? run.startedAt]);
}

/** JSON with every object's keys sorted, so two results that are deep-equal give one string. */
function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
	if (value && typeof value === "object") {
		const entries = Object.entries(value).filter(([, field]) => field !== undefined);
		return `{${entries
			.sort(([a], [b]) => (a < b ? -1 : 1))
			.map(([key, field]) => `${JSON.stringify(key)}:${canonical(field)}`)
			.join(",")}}`;
	}
	return JSON.stringify(value);
}

/** What a run recorded, but its file name and the fields its identity may come from (start time, session ids): copies of
 * one run agree on it. */
function recorded(run: ReadResult): string {
	const { file: _file, startedAt: _startedAt, sessionIds: _sessionIds, ...rest } = run;
	return canonical(rest);
}

const byFile = (a: ReadResult, b: ReadResult) => ((a.file ?? "") < (b.file ?? "") ? -1 : (a.file ?? "") > (b.file ?? "") ? 1 : 0);

/** One result per run identity, the copy whose file sorts first, in the order first seen, and each other copy's file with
 * the file kept; when the copies of one run disagree on what they recorded, none of them (conflicts, each one's files). */
function distinctRuns(results: readonly ReadResult[]): { runs: ReadResult[]; copies: [copy: string, kept: string][]; conflicts: ReadResult[][] } {
	const byRun = new Map<string, ReadResult[]>();
	for (const run of results) byRun.set(runIdentity(run), [...(byRun.get(runIdentity(run)) ?? []), run]);
	const runs: ReadResult[] = [];
	const copies: [string, string][] = [];
	const conflicts: ReadResult[][] = [];
	for (const group of byRun.values()) {
		const [kept, ...others] = [...group].sort(byFile);
		if (others.some((copy) => recorded(copy) !== recorded(kept))) {
			conflicts.push([kept, ...others]);
			continue;
		}
		runs.push(kept);
		for (const copy of others) copies.push([copy.file ?? "", kept.file ?? ""]);
	}
	return { runs, copies: copies.sort(([a], [b]) => a.localeCompare(b)), conflicts };
}

/** suite.json's exclusions by run identity: a run is excluded when `excluded` names any copy of it; `file` is the copy named. */
function exclusions(results: readonly ReadResult[], suite: Suite): Map<string, ExcludedRun> {
	const byRun = new Map<string, ExcludedRun>();
	for (const run of results) {
		const entry = suite.excluded?.find((excluded) => run.file !== undefined && resultPath(excluded.file) === resultPath(run.file));
		if (entry && run.file !== undefined && !byRun.has(runIdentity(run))) byRun.set(runIdentity(run), { file: run.file, reason: entry.reason });
	}
	return byRun;
}

/** The agreed count: input + output + cache reads, subagents included; cache writes are shown next to it. */
const agreed = (usage: Usage) => usage.input + usage.output + usage.cacheRead;
const withWrites = (usage: Usage) => agreed(usage) + usage.cacheWrite;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const passing = (runs: readonly RunResult[]) => runs.filter((run) => run.check.exitCode === 0);
/** A saving: positive is fewer tokens than the plain rail, − more. */
const percent = (share: number) => `${share < 0 ? "−" : ""}${(Math.abs(share) * 100).toFixed(1)} %`;
const row = (cells: string[]) => `| ${cells.join(" | ")} |`;

/** The runs per rail a task's saving needs. */
const RUNS_PER_RAIL = 2;

const COLUMNS = ["task", "category", "rail", "model", "passed", "runs (agreed count)", "agreed count", "with cache writes", "input", "output", "cache read", "cache write", "main turns", "think", "spawn", "cost", "time"];

/** A file without `thinking` is not on the suite's model. */
const onSuiteModel = (suite: Suite, run: RunResult) => run.model === suite.model && run.thinking === suite.thinking;
/** The fixture whose runs count: suite.json's for the task, else (a task not registered) B. */
const registeredFixture = (suite: Suite, task: string) => suite.tasks.find((entry) => entry.name === task)?.fixture ?? "fixture-b";
/** A result file without `fixture` ran in its task's one `fixture`. */
const fixtureOf = (run: RunResult) => run.fixture ?? "fixture";

/** Why a run on the suite's model does not count for the claim, or undefined when it does; excluded runs aside. */
function notCounted(suite: Suite, run: RunResult): string | undefined {
	const registered = registeredFixture(suite, run.task);
	if (fixtureOf(run) !== registered) return `${fixtureOf(run)}, registered ${registered} (not counted)`;
	if (run.thinkingObserved === undefined) return "thinking observed: not recorded (not counted)";
	if (run.thinkingObserved !== suite.thinking) return `thinking observed ${run.thinkingObserved}, requested ${run.thinking} (not counted)`;
	return undefined;
}

/** The runs that count for the claim: on the suite's model and thinking, the registered fixture and the observed thinking, not excluded. */
const counts = (suite: Suite, excluded: Map<string, ExcludedRun>, run: RunResult) => onSuiteModel(suite, run) && !notCounted(suite, run) && !excluded.has(runIdentity(run));

function categoryOf(suite: Suite, task: string): string {
	const registered = suite.tasks.find((entry) => entry.name === task);
	if (!registered) return "not registered";
	if (registered.holdout) return "holdout";
	return `${registered.category ?? "–"}${registered.earlier ? " (earlier)" : ""}`;
}

/** A sum over a run's stations of one kind; undefined for an older result file without stations. */
function stationSum(run: RunResult, where: StationUsage["where"], pick: (station: StationUsage) => number): number | undefined {
	return run.stations?.filter((station) => station.where === where).reduce((sum, station) => sum + pick(station), 0);
}

/** Every registered task, then any other task in the results: one row per rail, model, thinking, fixture and observed
 * thinking, marked when not the suite's or not counted, "not run" for a registered task without results. Each run's agreed count, excluded runs marked, and the medians
 * of the passing runs that are not excluded; then the excluded runs' reasons, then the savings. Copies of one run (runIdentity)
 * count once, listed after the excluded runs; an exclusion holds for every copy. Copies of one run that recorded different
 * results count nowhere: they are listed, and their task shows conflicting copies instead of a saving. */
export function table(found: readonly ReadResult[], suite: Suite): string {
	const lines = [row(COLUMNS), row(COLUMNS.map(() => "---"))];
	const exclusionOf = exclusions(found, suite);
	const exclusion = (run: RunResult) => exclusionOf.get(runIdentity(run));
	const { runs: results, copies, conflicts } = distinctRuns(found);
	const excluded = new Map<string, string>();
	const others = [...new Set(results.map((result) => result.task))].filter((task) => !suite.tasks.some((entry) => entry.name === task)).sort();
	for (const task of [...suite.tasks.map((entry) => entry.name), ...others]) {
		const groups = new Map<string, RunResult[]>();
		for (const result of results.filter((run) => run.task === task)) {
			const key = [result.rail, result.model, result.thinking ?? "", fixtureOf(result), result.thinkingObserved ?? ""].join(" | ");
			groups.set(key, [...(groups.get(key) ?? []), result]);
		}
		if (!groups.size) lines.push(row([task, categoryOf(suite, task), "–", "–", "not run", ...COLUMNS.slice(5).map(() => "–")]));
		for (const key of [...groups.keys()].sort()) {
			const runs = (groups.get(key) as ReadResult[]).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
			for (const run of runs) {
				const entry = exclusion(run);
				if (entry) excluded.set(entry.file, entry.reason);
			}
			const included = runs.filter((run) => !exclusion(run));
			const passed = passing(included);
			const left = runs.length - included.length;
			const marked = onSuiteModel(suite, runs[0]) ? notCounted(suite, runs[0]) : `thinking ${runs[0].thinking ?? "not recorded"} (not the suite's model)`;
			const model = marked ? `${runs[0].model}, ${marked}` : runs[0].model;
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
					runs.map((run) => `${agreed(run.usage)}${run.check.exitCode === 0 ? "" : " (failed)"}${exclusion(run) ? " (excluded)" : ""}`).join(", "),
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
	if (copies.length) {
		lines.push("", "Copies of one run (the same host, task, rail and pi session ids; start time only when a file has no session id), counted once:", "");
		for (const [copy, kept] of copies) lines.push(`- \`${copy}\`: a copy of \`${kept}\``);
	}
	if (conflicts.length) {
		lines.push("", "Conflicting copies: files of one run that recorded different results, in neither the table nor the savings; their task shows conflicting copies:", "");
		for (const group of conflicts) lines.push(`- ${group.map((run) => `\`${run.file ?? run.startedAt}\``).join(", ")}`);
	}
	const conflicted = new Set(conflicts.map(([run]) => run.task));
	return `${lines.join("\n")}\n\n${savings(results, suite, exclusionOf, conflicted)}`;
}

/** The claim (owner, 2026-12-05): a task's saving is 1 − the mean count of its autopilot rail's runs over the mean of its
 * plain rail's. A task is shown only with at least two runs per rail that count (counts) and every one of them passed its
 * check. A category's number and the suite's are the medians over their shown tasks, by the agreed count and with cache
 * writes; the suite is judged only when all its tasks are shown. `results` holds one result per run (distinctRuns); a task
 * in `conflicted` has copies of one run that disagree and is not shown. Holdouts are left out; earlier tasks get a table of their own. */
function savings(results: readonly RunResult[], suite: Suite, excluded: Map<string, ExcludedRun>, conflicted: ReadonlySet<string>): string {
	const claimed = suite.tasks.filter((task) => !task.holdout && !task.earlier);
	const earlier = suite.tasks.filter((task) => !task.holdout && task.earlier);
	const counted = results.filter((run) => counts(suite, excluded, run));
	const header = [row(["task", "category", "plain: mean agreed count", "autopilot: mean agreed count", "saving (agreed count)", "saving with cache writes"]), row(Array(6).fill("---"))];
	const shown: { category: string; agreed: number; withWrites: number }[] = [];
	const taskRow = (task: SuiteTask, claim: boolean) => {
		const ran = (rail: string) => counted.filter((run) => run.task === task.name && run.rail === rail);
		const [plainRan, autopilotRan] = [ran(task.name), ran("autopilot")];
		const [plain, autopilot] = [passing(plainRan), passing(autopilotRan)];
		const meanOf = (runs: RunResult[], count: (usage: Usage) => number) => mean(runs.map((run) => count(run.usage)));
		const saving = (count: (usage: Usage) => number) => 1 - meanOf(autopilot, count) / meanOf(plain, count);
		const count = (runs: RunResult[]) => (runs.length ? String(Math.round(meanOf(runs, agreed))) : "–");
		const fewest = Math.min(plainRan.length, autopilotRan.length);
		let cell: string | undefined;
		if (conflicted.has(task.name)) cell = "conflicting copies";
		else if (!fewest) cell = "not run";
		else if (plain.length < plainRan.length || autopilot.length < autopilotRan.length) cell = "failed check";
		else if (fewest < RUNS_PER_RAIL) cell = `not run (${fewest} of ${RUNS_PER_RAIL} runs)`;
		let cells: string[];
		if (cell) cells = [cell, cell];
		else {
			const entry = { category: task.category ?? "", agreed: saving(agreed), withWrites: saving(withWrites) };
			if (claim) shown.push(entry);
			cells = [percent(entry.agreed), percent(entry.withWrites)];
		}
		return row([task.name, task.category ?? "–", count(plain), count(autopilot), ...cells]);
	};
	const lines = [
		`Saving on the suite's model (${suite.model}, thinking ${suite.thinking} as requested and observed, its registered fixture), excluded runs left out: 1 − the autopilot rail's mean count over the plain rail's. A task is shown with at least ${RUNS_PER_RAIL} such runs per rail, all passing their check; failed check when one did not. Positive is fewer tokens, − more. By the agreed count (input + output + cache read, subagents included), and with cache writes added.`,
		"",
		...header,
		...claimed.map((task) => taskRow(task, true)),
	];
	const medianSaving = (entries: typeof shown, pick: (entry: (typeof shown)[number]) => number) => (entries.length ? percent(median(entries.map(pick))) : "not shown");
	const both = (entries: typeof shown) => [medianSaving(entries, (entry) => entry.agreed), medianSaving(entries, (entry) => entry.withWrites)];
	const judged = (cell: string) =>
		shown.length === claimed.length ? `${cell} (${shown.length} of ${claimed.length} tasks)` : shown.length ? `${cell} (not judged: ${shown.length} of ${claimed.length})` : `not judged: 0 of ${claimed.length}`;
	lines.push(
		"",
		"Per category the median of its tasks' savings; the suite's, the median over its tasks, judged only when every task is shown. One column per count.",
		"",
		row(["category", "saving (agreed count)", "saving with cache writes"]),
		row(Array(3).fill("---")),
	);
	for (const category of suite.categories) lines.push(row([category, ...both(shown.filter((entry) => entry.category === category))]));
	lines.push(row(["suite: median over tasks", ...both(shown).map(judged)]));
	if (earlier.length) lines.push("", "Earlier tasks, benched before the suite: the same rules, outside the claim.", "", ...header, ...earlier.map((task) => taskRow(task, false)));
	return `${lines.join("\n")}\n`;
}
