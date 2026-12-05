// The autopilot bench: usage summed from recorded pi RPC events, the results table, the runner against a stand-in pi,
// and every task's check against its known-correct and known-wrong results.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { observedThinking, type RunResult, readResults, runUsage, sessionUsage, stationUsage, subagentUsage, table } from "../bench/autopilot/measure.ts";
import { chooseFixture, loadSuite, type Suite } from "../bench/autopilot/suite.ts";
import { loadRail } from "../src/define.ts";

const ROOT = join(import.meta.dirname, "..");
const BENCH = join(ROOT, "bench", "autopilot");
const TASKS = join(BENCH, "tasks");

const usage = (input: number, output: number, cacheRead: number, cacheWrite: number) => ({
	input,
	output,
	cacheRead,
	cacheWrite,
	totalTokens: input + output + cacheRead + cacheWrite,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
});

test("sessionUsage sums the provider usage of every assistant message in the RPC events", () => {
	const events = [
		{ type: "agent_start" },
		{ type: "message_end", message: { role: "user", content: [{ type: "text", text: "/rail todo-fix" }] } },
		{ type: "message_update", message: { role: "assistant", usage: usage(999, 999, 999, 999) } },
		{ type: "message_end", message: { role: "assistant", provider: "anthropic", model: "claude-haiku-5-5", usage: usage(10, 20, 300, 40) } },
		{ type: "message_end", message: { role: "toolResult", content: [] } },
		{ type: "message_end", message: { role: "assistant", provider: "anthropic", model: "claude-haiku-5-5", usage: usage(5, 7, 1000, 0) } },
		{ type: "extension_ui_request", method: "notify", message: "Rail todo-fix (j-1) done: {}" },
		{ type: "agent_end" },
	];
	assert.deepEqual(sessionUsage(events), { input: 15, output: 27, cacheRead: 1300, cacheWrite: 40 });
});

test("subagentUsage adds the usage of the logbook's spawn records, and is 0 without any", () => {
	const entries = [
		{ type: "session", id: "s" },
		{ type: "custom", customType: "rail", data: { t: "start", journey: "j-1", rail: "review", hash: "h", input: {}, at: "" } },
		{ type: "custom", customType: "rail", data: { t: "call", journey: "j-1", seq: 0, kind: "drive", station: "a", value: {}, at: "" } },
		{
			type: "custom",
			customType: "rail",
			data: { t: "call", journey: "j-1", seq: 1, kind: "spawn", station: "b", value: {}, at: "", usage: { input: 3, output: 4, cacheRead: 50, cacheWrite: 6, cost: 0.01, turns: 2 } },
		},
		{ type: "custom", customType: "other", data: { t: "call", usage: { input: 1000, output: 0, cacheRead: 0, cacheWrite: 0 } } },
	];
	assert.deepEqual(subagentUsage(entries), { input: 3, output: 4, cacheRead: 50, cacheWrite: 6 });
	assert.deepEqual(subagentUsage([{ type: "session" }]), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
});

let started = 0;
/** A start time no other run in these tests has, so each run has its own identity. */
const nextStart = () => new Date(Date.UTC(2026, 11, 5, 10) + started++ * 1000).toISOString();

function result(task: string, seconds: number, input: number, exitCode: number): RunResult {
	return {
		host: "pi",
		task,
		rail: task,
		fixture: "fixture-b",
		model: "anthropic/claude-haiku-5-5",
		thinking: "high",
		thinkingObserved: "high",
		piVersion: "1.8.0",
		startedAt: nextStart(),
		seconds,
		outcome: exitCode === 0 ? "done" : "failed",
		usage: { input, output: input / 10, cacheRead: input * 10, cacheWrite: 0 },
		subagentUsage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		answers: [],
		check: { exitCode, output: "" },
	};
}

const CODE = "Code implementation, testing & review";
const RESEARCH = "Requirements engineering & research";
const PLANNING = "Planning, shaping, architecture & ticket slicing";
const DOCS = "Documentation & PR closing";
const RELEASE = "Release, deployment & operations";
/** The ten SDLC tasks of the epic, the claim's tasks, with their categories. */
const SDLC_TASKS = [
	["interview-synthesis", RESEARCH],
	["tech-selection", RESEARCH],
	["prd-to-stories", PLANNING],
	["adr-with-impact", PLANNING],
	["feature-from-spec", CODE],
	["pr-review-and-fix", CODE],
	["docs-sync", DOCS],
	["pr-close-out", DOCS],
	["release-and-deploy", RELEASE],
	["incident-response", RELEASE],
];
const SUITE: Suite = {
	model: "anthropic/claude-haiku-5-5",
	thinking: "high",
	categories: [RESEARCH, CODE, "Release, deployment & operations"],
	tasks: [
		{ name: "todo-fix", category: CODE, fixture: "fixture-b" },
		{ name: "review", category: CODE, fixture: "fixture-b" },
		{ name: "rfc-discovery", category: RESEARCH, fixture: "fixture-b" },
		{ name: "slug-tests", holdout: true, fixture: "fixture" },
	],
};

test("bench/autopilot/suite.json registers the ten SDLC tasks in the epic's five categories, the four earlier tasks and the two holdouts; every task folder is registered", () => {
	const suite = loadSuite(join(BENCH, "suite.json"));
	assert.deepEqual(suite.categories, [RESEARCH, PLANNING, CODE, DOCS, RELEASE]);
	assert.deepEqual(
		suite.tasks.map((task) => [task.name, task.holdout ? "holdout" : task.earlier ? `earlier, ${task.category}` : task.category]),
		[
			...SDLC_TASKS,
			["release-prep", `earlier, ${RELEASE}`],
			["todo-fix", `earlier, ${CODE}`],
			["review", `earlier, ${CODE}`],
			["rfc-discovery", `earlier, ${RESEARCH}`],
			["slug-tests", "holdout"],
			["timeout-ms", "holdout"],
		],
	);
	for (const name of readdirSync(TASKS)) assert.ok(suite.tasks.some((task) => task.name === name), `task folder ${name} is registered`);
	const fixture = (name: string) => suite.tasks.find((task) => task.name === name)?.fixture;
	for (const [name] of SDLC_TASKS) assert.equal(fixture(name), "fixture-b", `${name}: B`);
	for (const name of ["release-prep", "todo-fix", "review", "rfc-discovery", "slug-tests", "timeout-ms"]) assert.equal(fixture(name), "fixture", `${name}: its one fixture/`);
});

test("table prints every registered task, with not run where no result exists", () => {
	const lines = table([result("todo-fix", 10, 100, 0)], SUITE).split("\n");
	const row = (task: string) => lines.find((line) => line.startsWith(`| ${task} |`)) ?? "";
	assert.match(row("todo-fix"), /\| 1\/1 \|/);
	assert.match(row("review"), /^\| review \| Code implementation, testing & review \| – \| – \| not run \|/);
	assert.match(row("rfc-discovery"), /\| not run \|/);
	assert.match(row("slug-tests"), /^\| slug-tests \| holdout \| – \| – \| not run \|/);
});

test("chooseFixture: without --fixture B, with it that fixture; a task with only fixture/ keeps it", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-fixtures-"));
	for (const name of ["fixture-a", "fixture-b", "fixture-c"]) mkdirSync(join(dir, "abc", name), { recursive: true });
	mkdirSync(join(dir, "one", "fixture"), { recursive: true });
	assert.equal(chooseFixture(join(dir, "abc")), "fixture-b");
	assert.equal(chooseFixture(join(dir, "abc"), "c"), "fixture-c");
	assert.equal(chooseFixture(join(dir, "one")), "fixture");
	assert.throws(() => chooseFixture(join(dir, "one"), "a"), /--fixture a/);
	assert.throws(() => chooseFixture(join(dir, "abc", "fixture-a")), /neither fixture-b\/ nor fixture\//);
});

test("stationUsage gives each station the main session's assistant messages since the previous call, and think and spawn calls apart", () => {
	const message = (input: number, cost: number) => ({ type: "message", message: { role: "assistant", usage: { ...usage(input, 10, 100, 1), cost: { total: cost } } } });
	const call = (seq: number, kind: string, station: string, extra = {}) => ({ type: "custom", customType: "rail", data: { t: "call", journey: "j-1", seq, kind, station, value: {}, at: "", ...extra } });
	const own = { usage: { input: 4, output: 977, cacheRead: 579, cacheWrite: 360, cost: 0.5, turns: 1, toolCalls: 1, durationMs: 1 } };
	const entries = [
		{ type: "session" },
		{ type: "message", message: { role: "user" } },
		message(1, 0.1),
		call(0, "tool", "test"),
		{ type: "message", message: { role: "toolResult" } },
		message(2, 0.2),
		message(3, 0.3),
		call(1, "drive", "fix"),
		call(2, "think", "classify", own),
		call(3, "ask", "confirm"),
		call(4, "spawn", "review", { usage: { ...own.usage, turns: 4 } }),
		message(5, 0.4),
	];
	const at = (station: string, where: string, turns: number, input: number, output: number, cacheRead: number, cacheWrite: number, cost: number) => ({ station, where, turns, input, output, cacheRead, cacheWrite, cost });
	assert.deepEqual(
		stationUsage(entries).map(({ kind, cost, ...s }) => ({ ...s, cost: Math.round(cost * 10) / 10 })),
		[
			at("test", "session", 1, 1, 10, 100, 1, 0.1),
			at("fix", "session", 2, 5, 20, 200, 2, 0.5),
			at("classify", "think", 1, 4, 977, 579, 360, 0.5),
			at("confirm", "session", 0, 0, 0, 0, 0, 0),
			at("review", "spawn", 4, 4, 977, 579, 360, 0.5),
			at("(none)", "session", 1, 5, 10, 100, 1, 0.4),
		],
	);
	assert.deepEqual(
		stationUsage(entries).map((s) => s.kind),
		["tool", "drive", "think", "ask", "spawn", "none"],
	);
});

test("stationUsage and runUsage count a pi compaction entry's usage once, in the station during which it happened and in the run total (reviewer's repro)", () => {
	const paid = { input: 10, output: 20, cacheRead: 30, cacheWrite: 4, cost: { total: 0.01 } };
	const call = (seq: number, kind: string, station: string, extra = {}) => ({ type: "custom", customType: "rail", data: { t: "call", journey: "j-1", seq, kind, station, value: {}, at: "", ...extra } });
	const compaction = { type: "compaction", summary: "s", firstKeptEntryId: "x", tokensBefore: 1, usage: paid };
	const entries = [{ type: "session" }, compaction, { type: "message", message: { role: "assistant", usage: paid } }, call(0, "drive", "fix")];
	const stations = stationUsage(entries);
	assert.deepEqual(stations, [{ station: "fix", kind: "drive", where: "session", input: 20, output: 40, cacheRead: 60, cacheWrite: 8, turns: 1, cost: 0.02 }]);
	const total = runUsage([{ type: "message_end", message: { role: "assistant", usage: paid } }], entries);
	assert.equal(total.input + total.output + total.cacheRead, 120, "agreed count");
	assert.equal(total.input + total.output + total.cacheRead + total.cacheWrite, 128, "with cache writes");
	assert.deepEqual(
		stationUsage([compaction, call(0, "think", "classify", { usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 1 } })]).map((s) => [s.where, s.turns, s.input]),
		[
			["session", 0, 10],
			["think", 1, 1],
		],
		"a compaction alone before a think record still has its station row",
	);
});

test("table: a run whose check exits non-zero shows as failed and stays out of the task's median", () => {
	const out = table([result("todo-fix", 10, 100, 0), result("todo-fix", 30, 300, 0), result("todo-fix", 500, 90000, 1)], SUITE);
	const row = out.split("\n").find((line) => line.startsWith("| todo-fix "));
	assert.ok(row, out);
	assert.match(row, /\| 2\/3 \|/, "2 of 3 runs passed");
	assert.match(row, /\| 200 \|/, "median input of the passing runs");
	assert.match(row, /\| 20s \|/, "median time of the passing runs");
	assert.doesNotMatch(row, /90000|500s/, "the failed run's tokens and time are not in the median");
});

test("table prints a Markdown table per task, rail and model: each run's agreed count, the medians of the passing runs, – where an old result file has no per-station data", () => {
	const out = table([result("review", 40, 1000, 0), result("todo-fix", 10, 100, 0), result("review", 60, 3000, 0), result("review", 9, 9, 2)], SUITE);
	const lines = out.trim().split("\n");
	assert.equal(
		lines[0],
		"| task | category | rail | model | passed | runs (agreed count) | agreed count | with cache writes | input | output | cache read | cache write | main turns | think | spawn | cost | time |",
	);
	assert.match(lines[1], /^\|( --- \|)+$/);
	assert.equal(lines[2], `| todo-fix | ${CODE} | todo-fix | anthropic/claude-haiku-5-5 | 1/1 | 1110 | 1110 | 1110 | 100 | 10 | 1000 | 0 | – | – | – | – | 10s |`);
	assert.equal(
		lines[3],
		`| review | ${CODE} | review | anthropic/claude-haiku-5-5 | 2/3 | 11100, 33300, 99.9 (failed) | 22200 | 22200 | 2000 | 200 | 20000 | 0 | – | – | – | – | 50s |`,
	);
	const none = table([result("review", 9, 9, 1)], SUITE).trim().split("\n")[3];
	assert.equal(none, `| review | ${CODE} | review | anthropic/claude-haiku-5-5 | 0/1 | 99.9 (failed) | – | – | – | – | – | – | – | – | – | – | – |`);
});

/** A run whose usage is all cache reads but its cache writes, so its agreed count is `agreed`. */
function counted(task: string, rail: string, agreed: number, cacheWrite: number, exitCode = 0): RunResult {
	return { ...result(task, 10, 0, exitCode), rail, usage: { input: 0, output: 0, cacheRead: agreed, cacheWrite } };
}

/** A rail's two runs, alike but for their start time. */
const twice = (run: RunResult): RunResult[] => [run, { ...run, startedAt: nextStart() }];

test("table: a task's saving is 1 − the mean agreed count of its autopilot runs over that of its plain runs, the suite's the median over tasks, one number per category", () => {
	const out = table(
		[
			...twice(counted("todo-fix", "todo-fix", 1000, 100)),
			counted("todo-fix", "autopilot", 400, 100),
			counted("todo-fix", "autopilot", 600, 100),
			counted("rfc-discovery", "rfc-discovery", 100, 0),
			counted("rfc-discovery", "rfc-discovery", 900, 0),
			...twice(counted("rfc-discovery", "autopilot", 100, 0)),
		],
		SUITE,
	);
	const lines = out.split("\n");
	assert.ok(lines.includes("| task | category | plain: mean agreed count | autopilot: mean agreed count | saving (agreed count) | saving with cache writes |"), out);
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 500 | 50.0 % | 45.5 % |`), out);
	assert.ok(lines.includes(`| rfc-discovery | ${RESEARCH} | 500 | 100 | 80.0 % | 80.0 % |`), "1 − 100/500, not the mean of the pairs' savings (44.4 %)");
	assert.ok(lines.includes(`| review | ${CODE} | – | – | not run | not run |`), out);
	assert.ok(!out.slice(out.indexOf("Saving on the suite's model")).includes("| slug-tests |"), "holdouts are not in the claim");
	assert.ok(lines.includes("| category | saving (agreed count) | saving with cache writes |"), out);
	assert.ok(lines.includes(`| ${RESEARCH} | 80.0 % | 80.0 % |`), out);
	assert.ok(lines.includes(`| ${CODE} | 50.0 % | 45.5 % |`), out);
	assert.ok(lines.includes(`| ${RELEASE} | not shown | not shown |`), out);
	assert.ok(lines.includes("| suite: median over tasks | 65.0 % (not judged: 2 of 3) | 62.7 % (not judged: 2 of 3) |"), out);
});

test("table: plain [1000, 1000] against autopilot [200 passed, 1200 failed] is failed check, shown in the table and not counted", () => {
	const out = table(
		[...twice(counted("todo-fix", "todo-fix", 1000, 0)), counted("todo-fix", "autopilot", 200, 0), counted("todo-fix", "autopilot", 1200, 0, 1)],
		SUITE,
	);
	const lines = out.split("\n");
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 200 | failed check | failed check |`), out);
	assert.ok(lines.includes(`| ${CODE} | not shown | not shown |`), out);
	assert.ok(lines.includes("| suite: median over tasks | not judged: 0 of 3 | not judged: 0 of 3 |"), out);
});

test("table: one run per rail is not run (1 of 2 runs)", () => {
	const out = table([counted("todo-fix", "todo-fix", 1000, 0), counted("todo-fix", "autopilot", 200, 0)], SUITE);
	assert.ok(out.split("\n").includes(`| todo-fix | ${CODE} | 1000 | 200 | not run (1 of 2 runs) | not run (1 of 2 runs) |`), out);
});

test("table: with every task shown the suite row says k of k tasks; earlier tasks get their own savings table, outside the suite median", () => {
	const suite: Suite = { ...SUITE, tasks: [...SUITE.tasks, { name: "release-prep", category: RELEASE, earlier: true, fixture: "fixture-b" }] };
	const out = table(
		[
			...["todo-fix", "review", "rfc-discovery"].flatMap((task) => [...twice(counted(task, task, 1000, 0)), ...twice(counted(task, "autopilot", 500, 0))]),
			...twice(counted("release-prep", "release-prep", 1000, 0)),
			...twice(counted("release-prep", "autopilot", 100, 0)),
		],
		suite,
	);
	const lines = out.split("\n");
	assert.ok(lines.includes("| suite: median over tasks | 50.0 % (3 of 3 tasks) | 50.0 % (3 of 3 tasks) |"), out);
	const earlier = out.slice(out.indexOf("Earlier tasks"));
	assert.ok(earlier.split("\n").includes(`| release-prep | ${RELEASE} | 1000 | 100 | 90.0 % | 90.0 % |`), out);
	assert.ok(!out.slice(0, out.indexOf("Earlier tasks")).includes(`| release-prep | ${RELEASE} | 1000`), "not in the suite's savings");
	assert.ok(lines.some((l) => l.startsWith(`| release-prep | ${RELEASE} (earlier) | autopilot | anthropic/claude-haiku-5-5 | 2/2 | 100, 100 |`)), out);
});

test("table: the suite row's second column is the median of the savings with cache writes, and a saving is positive for fewer tokens, − for more", () => {
	const out = table(
		[
			...twice(counted("todo-fix", "todo-fix", 1000, 0)),
			...twice(counted("todo-fix", "autopilot", 1250, 250)),
			...twice(counted("rfc-discovery", "rfc-discovery", 1000, 1000)),
			...twice(counted("rfc-discovery", "autopilot", 500, 0)),
		],
		SUITE,
	);
	const lines = out.split("\n");
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 1250 | −25.0 % | −50.0 % |`), out);
	assert.ok(lines.includes(`| rfc-discovery | ${RESEARCH} | 1000 | 500 | 50.0 % | 75.0 % |`), out);
	assert.ok(lines.includes("| suite: median over tasks | 12.5 % (not judged: 2 of 3) | 12.5 % (not judged: 2 of 3) |"), out);
});

test("table: a task's saving counts only runs on the suite's model and thinking; other runs show marked, and a task without a matching pair is not run", () => {
	const opus = (run: RunResult): RunResult => ({ ...run, model: "anthropic/claude-opus-5-5" });
	const out = table(
		[
			...twice(counted("todo-fix", "todo-fix", 1000, 0)),
			...twice(counted("todo-fix", "autopilot", 500, 0)),
			{ ...counted("todo-fix", "autopilot", 100, 0), thinking: undefined },
			opus(counted("review", "review", 1000, 0)),
			opus(counted("review", "autopilot", 100, 0)),
			{ ...counted("rfc-discovery", "rfc-discovery", 1000, 0), thinking: "low" },
			counted("rfc-discovery", "autopilot", 100, 0),
		],
		SUITE,
	);
	const lines = out.split("\n");
	assert.ok(lines.includes(`| todo-fix | ${CODE} | autopilot | anthropic/claude-haiku-5-5 | 2/2 | 500, 500 | 500 | 500 | 0 | 0 | 500 | 0 | – | – | – | – | 10s |`), out);
	assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | autopilot | anthropic/claude-haiku-5-5, thinking not recorded (not the suite's model) | 1/1 | 100 |`)), out);
	assert.ok(lines.some((l) => l.startsWith(`| review | ${CODE} | review | anthropic/claude-opus-5-5, thinking high (not the suite's model) | 1/1 | 1000 |`)), out);
	assert.ok(lines.some((l) => l.startsWith(`| rfc-discovery | ${RESEARCH} | rfc-discovery | anthropic/claude-haiku-5-5, thinking low (not the suite's model) |`)), out);
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 500 | 50.0 % | 50.0 % |`), out);
	assert.ok(lines.includes(`| review | ${CODE} | – | – | not run | not run |`), out);
	assert.ok(lines.includes(`| rfc-discovery | ${RESEARCH} | – | 100 | not run | not run |`), out);
	assert.ok(lines.includes("| suite: median over tasks | 50.0 % (not judged: 1 of 3) | 50.0 % (not judged: 1 of 3) |"), out);
});

test("table: plain runs on fixture-b and autopilot runs on fixture-a: the A runs show marked in the run table and the task is not run", () => {
	const on = (fixture: string, run: RunResult): RunResult => ({ ...run, fixture });
	const out = table([...twice(on("fixture-b", counted("todo-fix", "todo-fix", 1000, 0))), ...twice(on("fixture-a", counted("todo-fix", "autopilot", 200, 0)))], SUITE);
	const lines = out.split("\n");
	assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | autopilot | anthropic/claude-haiku-5-5, fixture-a, registered fixture-b (not counted) | 2/2 | 200, 200 |`)), out);
	assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | todo-fix | anthropic/claude-haiku-5-5 | 2/2 | 1000, 1000 |`)), out);
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | – | not run | not run |`), out);
	const registered: Suite = { ...SUITE, tasks: SUITE.tasks.map((task) => (task.name === "todo-fix" ? { ...task, fixture: "fixture-a" } : task)) };
	assert.ok(
		table([...twice(on("fixture-a", counted("todo-fix", "todo-fix", 1000, 0))), ...twice(on("fixture-a", counted("todo-fix", "autopilot", 200, 0)))], registered)
			.split("\n")
			.includes(`| todo-fix | ${CODE} | 1000 | 200 | 80.0 % | 80.0 % |`),
		"suite.json's fixture for the task decides",
	);
	const old = (run: RunResult): RunResult => ({ ...run, fixture: undefined });
	const oldLayout: Suite = { ...SUITE, tasks: SUITE.tasks.map((task) => (task.name === "todo-fix" ? { ...task, fixture: "fixture" } : task)) };
	assert.ok(
		table([...twice(old(counted("todo-fix", "todo-fix", 1000, 0))), ...twice(old(counted("todo-fix", "autopilot", 200, 0)))], oldLayout)
			.split("\n")
			.includes(`| todo-fix | ${CODE} | 1000 | 200 | 80.0 % | 80.0 % |`),
		"a result file without fixture ran in the task's one fixture/",
	);
});

test("table: a run whose observed thinking differs from the requested level, or was not recorded, shows marked and is not counted", () => {
	const out = table(
		[
			...twice(counted("todo-fix", "todo-fix", 1000, 0)),
			...twice({ ...counted("todo-fix", "autopilot", 200, 0), thinkingObserved: "low" }),
			...twice(counted("rfc-discovery", "rfc-discovery", 1000, 0)),
			...twice({ ...counted("rfc-discovery", "autopilot", 200, 0), thinkingObserved: undefined }),
		],
		SUITE,
	);
	const lines = out.split("\n");
	assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | autopilot | anthropic/claude-haiku-5-5, thinking observed low, requested high (not counted) | 2/2 |`)), out);
	assert.ok(lines.some((l) => l.startsWith(`| rfc-discovery | ${RESEARCH} | autopilot | anthropic/claude-haiku-5-5, thinking observed: not recorded (not counted) | 2/2 |`)), out);
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | – | not run | not run |`), out);
	assert.ok(lines.includes(`| rfc-discovery | ${RESEARCH} | 1000 | – | not run | not run |`), out);
});

test("observedThinking: the levels pi used, from thinking_level_change entries and the assistant messages, in order", () => {
	const level = (thinkingLevel: string) => ({ type: "thinking_level_change", thinkingLevel });
	const said = (thinkingLevel?: string) => ({ type: "message", message: { role: "assistant", thinkingLevel, usage: usage(1, 1, 1, 1) } });
	assert.equal(observedThinking([{ type: "session" }, level("low"), said("low"), said("low")]), "low");
	assert.equal(observedThinking([level("high"), said("high"), said("low")]), "high, low");
	assert.equal(observedThinking([{ type: "session" }, said()]), undefined);
});

test("table: an excluded run shows with its reason and stays out of the medians and the savings; ./ and other spellings of its path match", () => {
	const at = (file: string, run: RunResult) => ({ ...run, file });
	const runs = [
		at("pi/todo-fix/a.json", counted("todo-fix", "todo-fix", 1000, 0)),
		at("pi/todo-fix/a2.json", counted("todo-fix", "todo-fix", 1000, 0)),
		at("pi/todo-fix/b-autopilot.json", counted("todo-fix", "autopilot", 100, 0)),
		at("pi/todo-fix/c-autopilot.json", counted("todo-fix", "autopilot", 600, 0)),
		at("pi/todo-fix/d-autopilot.json", counted("todo-fix", "autopilot", 600, 0)),
	];
	for (const file of ["pi/todo-fix/b-autopilot.json", "./pi/todo-fix/b-autopilot.json", "pi/./todo-fix/../todo-fix/b-autopilot.json"]) {
		const out = table(runs, { ...SUITE, excluded: [{ file, reason: "ran in parallel" }] });
		const lines = out.split("\n");
		assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | autopilot | anthropic/claude-haiku-5-5 | 2/2, 1 excluded | 100 (excluded), 600, 600 | 600 | 600 |`)), out);
		assert.ok(lines.includes("- `pi/todo-fix/b-autopilot.json`: ran in parallel"), out);
		assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 600 | 40.0 % | 40.0 % |`), out);
	}
});

test("loadSuite: an excluded file that does not exist under results/ is an error, a path is canonical, one that escapes results/ is an error; a task without its fixture is an error", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-suite-"));
	mkdirSync(join(dir, "results", "pi"), { recursive: true });
	writeFileSync(join(dir, "results", "pi", "there.json"), "{}");
	const tasks: Record<string, string>[] = [
		{ name: "abc", category: "c", fixture: "fixture-b" },
		{ name: "one", category: "c", fixture: "fixture" },
	];
	const write = (file: string) =>
		writeFileSync(join(dir, "suite.json"), JSON.stringify({ model: "m", thinking: "high", categories: ["c"], tasks, excluded: [{ file, reason: "r" }] }));
	write("pi/there.json");
	const suite = loadSuite(join(dir, "suite.json"));
	assert.deepEqual(suite.excluded, [{ file: "pi/there.json", reason: "r" }]);
	assert.deepEqual(
		suite.tasks.map((task) => task.fixture),
		["fixture-b", "fixture"],
		"as registered, with no tasks/ folder to look at",
	);
	tasks.push({ name: "none", category: "c" });
	write("pi/there.json");
	assert.throws(() => loadSuite(join(dir, "suite.json")), /task none names no fixture/);
	tasks.pop();
	write("./pi/there.json");
	assert.deepEqual(loadSuite(join(dir, "suite.json")).excluded, [{ file: "pi/there.json", reason: "r" }]);
	write("pi/gone.json");
	assert.throws(() => loadSuite(join(dir, "suite.json")), /pi\/gone\.json/);
	write("pi/../../suite.json");
	assert.throws(() => loadSuite(join(dir, "suite.json")), /pi\/\.\.\/\.\.\/suite\.json escapes results\//);
});

test("the committed suite.json with ./ before its first exclusion still excludes all three parallel release-prep runs (reviewer's repro)", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-suite-"));
	const committed = JSON.parse(readFileSync(join(BENCH, "suite.json"), "utf8"));
	committed.excluded[0].file = `./${committed.excluded[0].file}`;
	writeFileSync(join(dir, "suite.json"), JSON.stringify(committed));
	symlinkSync(join(BENCH, "results"), join(dir, "results"));
	symlinkSync(TASKS, join(dir, "tasks"));
	const out = table(readResults(join(BENCH, "results")), loadSuite(join(dir, "suite.json")));
	const lines = out.split("\n");
	assert.ok(lines.some((l) => l.startsWith(`| release-prep | ${RELEASE} (earlier) | autopilot | anthropic/claude-haiku-5-5 | 3/3, 3 excluded |`)), out);
	assert.ok(lines.includes(`| release-prep | ${RELEASE} | 340311 | 95890 | 71.8 % | 67.8 % |`), out);
});

/** A folder with the committed suite.json and a copy of the committed results, for a repro to change. */
function committedCopy(): string {
	const dir = mkdtempSync(join(tmpdir(), "bench-suite-"));
	copyFileSync(join(BENCH, "suite.json"), join(dir, "suite.json"));
	cpSync(join(BENCH, "results"), join(dir, "results"), { recursive: true });
	return dir;
}

test("the registered fixture comes from suite.json, not the task folder: with tasks/release-prep/fixture-a/ next to fixture/, release-prep still saves 71.8 % (reviewer's repro)", () => {
	const dir = committedCopy();
	for (const name of ["fixture", "fixture-a"]) mkdirSync(join(dir, "tasks", "release-prep", name), { recursive: true });
	const out = table(readResults(join(dir, "results")), loadSuite(join(dir, "suite.json")));
	assert.ok(out.slice(out.indexOf("Earlier tasks")).split("\n").includes(`| release-prep | ${RELEASE} | 340311 | 95890 | 71.8 % | 67.8 % |`), out);
});

test("an SDLC task with only tasks/<task>/fixture/: two passing runs per rail on fixture/ show no saving, B is registered (reviewer's repro)", () => {
	const dir = committedCopy();
	mkdirSync(join(dir, "tasks", "interview-synthesis", "fixture"), { recursive: true });
	const on = (run: RunResult): RunResult => ({ ...run, fixture: "fixture" });
	const runs = [...twice(on(counted("interview-synthesis", "interview-synthesis", 1000, 0))), ...twice(on(counted("interview-synthesis", "autopilot", 200, 0)))];
	const out = table(runs, loadSuite(join(dir, "suite.json")));
	const lines = out.split("\n");
	assert.ok(lines.includes(`| interview-synthesis | ${RESEARCH} | – | – | not run | not run |`), out);
	assert.ok(lines.some((l) => l.startsWith(`| interview-synthesis | ${RESEARCH} | autopilot | anthropic/claude-haiku-5-5, fixture, registered fixture-b (not counted) | 2/2 |`)), out);
	assert.ok(lines.includes("| suite: median over tasks | not judged: 0 of 10 | not judged: 0 of 10 |"), out);
});

test("a copy of a result file under another name is the same run: one passing run per rail, each copied, is still not run (1 of 2 runs) (reviewer's repro)", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-results-"));
	mkdirSync(join(dir, "pi", "todo-fix"), { recursive: true });
	const file = (name: string) => join(dir, "pi", "todo-fix", name);
	writeFileSync(file("a.json"), JSON.stringify(counted("todo-fix", "todo-fix", 1000, 0)));
	writeFileSync(file("b-autopilot.json"), JSON.stringify(counted("todo-fix", "autopilot", 200, 0)));
	copyFileSync(file("a.json"), file("z-copy.json"));
	copyFileSync(file("b-autopilot.json"), file("z-copy-autopilot.json"));
	const out = table(readResults(dir), SUITE);
	const lines = out.split("\n");
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 200 | not run (1 of 2 runs) | not run (1 of 2 runs) |`), out);
	assert.ok(lines.some((l) => l.startsWith(`| todo-fix | ${CODE} | todo-fix | anthropic/claude-haiku-5-5 | 1/1 | 1000 |`)), out);
	assert.ok(lines.includes("- `pi/todo-fix/z-copy.json`: a copy of `pi/todo-fix/a.json`"), out);
	assert.ok(lines.includes("- `pi/todo-fix/z-copy-autopilot.json`: a copy of `pi/todo-fix/b-autopilot.json`"), out);
});

test("an excluded run copied under another name stays excluded: release-prep still saves 71.8 % (reviewer's repro)", () => {
	const dir = committedCopy();
	const release = join(dir, "results", "pi", "release-prep");
	copyFileSync(join(release, "2026-12-05T12-53-46-439Z-autopilot.json"), join(release, "2026-12-05T99-copy-autopilot.json"));
	const out = table(readResults(join(dir, "results")), loadSuite(join(dir, "suite.json")));
	const lines = out.split("\n");
	assert.ok(lines.some((l) => l.startsWith(`| release-prep | ${RELEASE} (earlier) | autopilot | anthropic/claude-haiku-5-5 | 3/3, 3 excluded |`)), out);
	assert.ok(lines.includes(`| release-prep | ${RELEASE} | 340311 | 95890 | 71.8 % | 67.8 % |`), out);
});

test("a copy with the run's identity but other content is a conflict: plain [1000, 1000], autopilot [200, 1200 failed] and a copy of the failed run that passed, sorting first, is conflicting copies, not a saving (reviewer's repro)", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-results-"));
	mkdirSync(join(dir, "pi", "todo-fix"), { recursive: true });
	const file = (name: string, run: RunResult) => writeFileSync(join(dir, "pi", "todo-fix", name), JSON.stringify(run));
	const [plain1, plain2] = twice(counted("todo-fix", "todo-fix", 1000, 0));
	file("b-1.json", plain1);
	file("b-2.json", plain2);
	file("b-3-autopilot.json", counted("todo-fix", "autopilot", 200, 0));
	const failed = counted("todo-fix", "autopilot", 1200, 0, 1);
	file("b-4-autopilot.json", failed);
	file("a-copy-autopilot.json", { ...failed, check: { exitCode: 0, output: "" } });
	const out = table(readResults(dir), SUITE);
	const lines = out.split("\n");
	assert.ok(lines.includes(`| todo-fix | ${CODE} | 1000 | 200 | conflicting copies | conflicting copies |`), out);
	assert.ok(lines.includes(`| ${CODE} | not shown | not shown |`), out);
	assert.ok(lines.includes("- `pi/todo-fix/a-copy-autopilot.json`, `pi/todo-fix/b-4-autopilot.json`"), out);
});

test("a copy with only startedAt changed is the same run when it has pi's session ids: one passing run per rail, each copied so, is still not run (1 of 2 runs) (reviewer's repro)", () => {
	const plain = { ...counted("todo-fix", "todo-fix", 1000, 0), sessionIds: ["s-plain"] };
	const autopilot = { ...counted("todo-fix", "autopilot", 200, 0), sessionIds: ["s-autopilot"] };
	const out = table([plain, { ...plain, startedAt: nextStart() }, autopilot, { ...autopilot, startedAt: nextStart() }], SUITE);
	assert.ok(out.split("\n").includes(`| todo-fix | ${CODE} | 1000 | 200 | not run (1 of 2 runs) | not run (1 of 2 runs) |`), out);
});

test("an excluded run without sessionIds and its copy carrying the session id from its thinkingObservedFrom are one run: it stays excluded, release-prep still saves 71.8 % (reviewer's repro)", () => {
	const dir = committedCopy();
	const release = join(dir, "results", "pi", "release-prep");
	const excluded = JSON.parse(readFileSync(join(release, "2026-12-05T12-53-46-439Z-autopilot.json"), "utf8"));
	assert.equal(excluded.sessionIds, undefined);
	const copy = { ...excluded, sessionIds: ["01a24644-8c0c-740f-a2ae-a38a56f9c318"] };
	writeFileSync(join(release, "2026-12-05T99-copy-autopilot.json"), JSON.stringify(copy));
	const out = table(readResults(join(dir, "results")), loadSuite(join(dir, "suite.json")));
	const lines = out.split("\n");
	assert.ok(lines.some((l) => l.startsWith(`| release-prep | ${RELEASE} (earlier) | autopilot | anthropic/claude-haiku-5-5 | 3/3, 3 excluded |`)), out);
	assert.ok(lines.includes(`| release-prep | ${RELEASE} | 340311 | 95890 | 71.8 % | 67.8 % |`), out);
	assert.ok(lines.includes("- `pi/release-prep/2026-12-05T99-copy-autopilot.json`: a copy of `pi/release-prep/2026-12-05T12-53-46-439Z-autopilot.json`"), out);
});

test("the committed results: the ten SDLC tasks are not run and the suite is not judged (0 of 10); release-prep, an earlier task, saves 71.8 % (mean of the runs after the plain baseline)", () => {
	const suite = loadSuite(join(BENCH, "suite.json"));
	assert.equal(suite.model, "anthropic/claude-haiku-5-5");
	assert.equal(suite.thinking, "high");
	assert.deepEqual(
		suite.excluded?.map((entry) => entry.file),
		["12-53-46-439Z", "12-54-38-843Z", "12-55-29-680Z"].map((at) => `pi/release-prep/2026-12-05T${at}-autopilot.json`),
	);
	const out = table(readResults(join(BENCH, "results")), suite);
	const lines = out.split("\n");
	for (const [name, category] of SDLC_TASKS) {
		assert.ok(lines.includes(`| ${name} | ${category} | – | – | not run | – | – | – | – | – | – | – | – | – | – | – | – |`), `${name} in the run table\n${out}`);
		assert.ok(lines.includes(`| ${name} | ${category} | – | – | not run | not run |`), `${name} in the savings\n${out}`);
	}
	assert.ok(lines.includes("| suite: median over tasks | not judged: 0 of 10 | not judged: 0 of 10 |"), out);
	const earlier = out.slice(out.indexOf("Earlier tasks")).split("\n");
	assert.ok(earlier.includes(`| release-prep | ${RELEASE} | 340311 | 95890 | 71.8 % | 67.8 % |`), out);
	assert.ok(earlier.includes(`| todo-fix | ${CODE} | – | – | not run | not run |`), out);
});

/** A stand-in for pi over RPC: logs where it ran, asks the rail's question, fixes the TODOs from the known-correct
 * result, reports assistant usage and a spawn record with usage in its session file, then says the journey is done. Its
 * session file logs the thinking level of its agent dir's settings, or FAKE_PI_THINKING when set, as pi does. */
const FAKE_PI = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log("9.9.9-fake"); process.exit(0); }
const log = process.env.FAKE_PI_LOG;
const sawMarker = fs.existsSync("pi-was-here");
fs.writeFileSync("pi-was-here", "");
fs.appendFileSync(log, JSON.stringify({ cwd: process.cwd(), args, sawMarker, agent: process.env.PI_CODING_AGENT_DIR, files: fs.readdirSync("src") }) + "\\n");
const say = (record) => process.stdout.write(JSON.stringify(record) + "\\n");
const usage = (input) => ({ input, output: 2, cacheRead: 100, cacheWrite: 10, cost: { total: 0.001 } });
const assistant = (input) => say({ type: "message_end", message: { role: "assistant", usage: usage(input) } });
let buffer = "";
process.stdin.on("data", (data) => {
	const lines = (buffer + data).split("\\n");
	buffer = lines.pop();
	for (const line of lines) {
		if (!line.trim()) continue;
		const record = JSON.parse(line);
		if (record.type === "prompt") {
			fs.appendFileSync(log, JSON.stringify({ prompt: record.message }) + "\\n");
			say({ type: "agent_start" });
			assistant(1);
			say({ type: "agent_end" });
			say({ type: "extension_ui_request", id: "q1", method: "select", title: "[todo-fix] Fix these TODOs?", options: ["Fix all — every TODO", "Stop — fix nothing"] });
		} else if (record.type === "extension_ui_response") {
			fs.appendFileSync(log, JSON.stringify({ answered: record.value }) + "\\n");
			say({ type: "agent_start" });
			assistant(3);
			fs.cpSync(process.env.FAKE_PI_FIX, "src", { recursive: true });
			const dir = args[args.indexOf("--session-dir") + 1];
			fs.mkdirSync(dir, { recursive: true });
			const rail = (data) => ({ type: "custom", customType: "rail", data: { journey: "j-1", value: {}, at: "", ...data } });
			const settings = path.join(process.env.PI_CODING_AGENT_DIR, "settings.json");
			const level = process.env.FAKE_PI_THINKING ?? JSON.parse(fs.readFileSync(settings, "utf8")).defaultThinkingLevel;
			const message = (input) => ({ type: "message", message: { role: "assistant", thinkingLevel: level, usage: usage(input) } });
			const spawn = rail({ t: "call", seq: 2, kind: "spawn", station: "x", usage: { input: 1000, output: 200, cacheRead: 0, cacheWrite: 5, cost: 0.01, turns: 2 } });
			const entries = [{ type: "session", id: "fake-" + process.pid }, { type: "thinking_level_change", thinkingLevel: level }, message(1), rail({ t: "call", seq: 0, kind: "ask", station: "confirm" }), message(3), rail({ t: "call", seq: 1, kind: "drive", station: "fix" }), spawn];
			fs.writeFileSync(path.join(dir, "s.jsonl"), entries.map((entry) => JSON.stringify(entry) + "\\n").join(""));
			say({ type: "extension_ui_request", id: "n1", method: "notify", message: 'Rail todo-fix (j-1) done: {"fixed":2}' });
			say({ type: "agent_end" });
		}
	}
});
process.stdin.on("end", () => process.exit(0));
`;

test("pnpm bench:autopilot --host pi --task todo-fix --runs 3 writes three results, starting pi over RPC in fresh fixture copies", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-test-"));
	const pi = join(dir, "pi.cjs");
	writeFileSync(pi, FAKE_PI);
	chmodSync(pi, 0o755);
	const log = join(dir, "pi.log");
	writeFileSync(log, "");
	const results = join(dir, "results");
	const run = spawnSync(
		process.execPath,
		["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "--host", "pi", "--task", "todo-fix", "--runs", "3", "--model", "anthropic/claude-haiku-5-5", "--thinking", "high", "--results", results],
		{ encoding: "utf8", env: { ...process.env, PI_CLI: pi, FAKE_PI_LOG: log, FAKE_PI_FIX: join(TASKS, "todo-fix", "known-correct", "src") }, timeout: 60_000 },
	);
	assert.equal(run.status, 0, run.stderr + run.stdout);

	const files = readdirSync(join(results, "pi", "todo-fix"));
	assert.equal(files.length, 3, files.join(", "));
	for (const file of files) {
		const r = JSON.parse(readFileSync(join(results, "pi", "todo-fix", file), "utf8")) as RunResult;
		assert.deepEqual(r.usage, { input: 1004, output: 204, cacheRead: 200, cacheWrite: 25 }, "assistant usage plus the subagent's");
		assert.deepEqual(r.subagentUsage, { input: 1000, output: 200, cacheRead: 0, cacheWrite: 5 });
		assert.equal(r.model, "anthropic/claude-haiku-5-5");
		assert.equal(r.piVersion, "9.9.9-fake");
		assert.equal(r.outcome, "done");
		assert.equal(r.check.exitCode, 0, r.check.output);
		assert.ok(r.seconds > 0 && r.seconds < 60);
		assert.deepEqual(r.answers, [{ question: "[todo-fix] Fix these TODOs?", answer: "Fix all — every TODO" }]);
		assert.equal(r.fixture, "fixture", "the task's only fixture, recorded");
		assert.match(r.sessionIds?.join() ?? "", /^fake-\d+$/, "pi's session id, from the session file's header");
		assert.match(r.railCommit ?? "", /^[0-9a-f]{7,}(-dirty)?$/, "the commit of the rail");
		const tokens = { output: 2, cacheRead: 100, cacheWrite: 10, cost: 0.001 };
		assert.deepEqual(r.stations, [
			{ station: "confirm", kind: "ask", where: "session", turns: 1, input: 1, ...tokens },
			{ station: "fix", kind: "drive", where: "session", turns: 1, input: 3, ...tokens },
			{ station: "x", kind: "spawn", where: "spawn", turns: 2, input: 1000, output: 200, cacheRead: 0, cacheWrite: 5, cost: 0.01 },
		]);
		assert.equal(Math.round((r.cost ?? 0) * 1000), 12, "the cost of every station");
	}

	const logged = readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line));
	const starts = logged.filter((entry) => entry.cwd);
	assert.equal(starts.length, 3);
	assert.equal(new Set(starts.map((s) => s.cwd)).size, 3, "every run has its own copy");
	for (const start of starts) {
		assert.ok(start.args.includes("--mode") && start.args[start.args.indexOf("--mode") + 1] === "rpc", "pi runs over RPC");
		assert.equal(start.args[start.args.indexOf("--model") + 1], "anthropic/claude-haiku-5-5");
		assert.equal(start.sawMarker, false, "no run sees another run's files");
		assert.deepEqual(start.files, ["price.js"], "the run starts in a copy of the task's fixture");
		assert.ok(existsSync(join(start.agent, "rails", "todo-fix", "rail.js")), "the task's rail is installed for the run");
	}
	assert.equal(logged.filter((entry) => entry.prompt?.startsWith("/rail todo-fix")).length, 3);
	assert.equal(logged.filter((entry) => entry.answered === "Fix all — every TODO").length, 3, "the task's scripted answer");

	const shown = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "table", "--results", results], { encoding: "utf8" });
	assert.match(
		shown,
		/^\| todo-fix \| Code implementation, testing & review \(earlier\) \| todo-fix \| anthropic\/claude-haiku-5-5 \| 3\/3 \| 1408, 1408, 1408 \| 1408 \| 1433 \| 1004 \| 204 \| 200 \| 25 \| 2 \| 0 \| 1200 \| \$0\.0120 \| \d+s \|$/m,
	);
	for (const task of ["release-prep", "review", "rfc-discovery", "slug-tests", "timeout-ms"]) assert.match(shown, new RegExp(`^\\| ${task} \\| [^|]+ \\| – \\| – \\| not run \\|`, "m"));
	assert.equal(readResults(results).length, 3);
});

test("--rail autopilot runs the task's rail-autopilot as the task's rail, declares its non-default tool-station tools and tells the two rails apart", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-test-"));
	const pi = join(dir, "pi.cjs");
	writeFileSync(pi, FAKE_PI);
	chmodSync(pi, 0o755);
	const log = join(dir, "pi.log");
	writeFileSync(log, "");
	const results = join(dir, "results");
	const bench = (...rail: string[]) =>
		spawnSync(
			process.execPath,
			["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "--host", "pi", "--task", "todo-fix", ...rail, "--model", "anthropic/claude-haiku-5-5", "--thinking", "high", "--results", results],
			{ encoding: "utf8", env: { ...process.env, PI_CLI: pi, FAKE_PI_LOG: log, FAKE_PI_FIX: join(TASKS, "todo-fix", "known-correct", "src") }, timeout: 60_000 },
		);
	for (const run of [bench(), bench("--rail", "autopilot")]) assert.equal(run.status, 0, run.stderr + run.stdout);

	const [plain, autopilot] = readFileSync(log, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line))
		.filter((entry) => entry.cwd);
	const settings = (start: { agent: string }) => JSON.parse(readFileSync(join(start.agent, "settings.json"), "utf8"));
	assert.equal(settings(plain).defaultTools, undefined, "the plain rail's run keeps pi's default tools");
	assert.deepEqual(settings(autopilot).defaultTools, ["+grep"], "grep is added to pi's default tools so the tool station can call it");
	assert.match(readFileSync(join(autopilot.agent, "rails", "todo-fix", "rail.js"), "utf8"), /tool\("grep"\)/, "the autopilot rail runs under the task's name");

	const files = readdirSync(join(results, "pi", "todo-fix")).sort();
	assert.equal(files.length, 2);
	const byRail = new Map(files.map((file) => JSON.parse(readFileSync(join(results, "pi", "todo-fix", file), "utf8")) as RunResult).map((r) => [r.rail, r]));
	assert.deepEqual([...byRail.keys()].sort(), ["autopilot", "todo-fix"]);
	assert.deepEqual(byRail.get("autopilot")?.addedTools, ["grep"]);
	assert.equal("addedTools" in (byRail.get("todo-fix") as RunResult), false, "a plain result file keeps its fields");
	assert.ok(files.some((file) => file.endsWith("-autopilot.json")));

	const shown = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "table", "--results", results], { encoding: "utf8" });
	assert.match(shown, /^\| todo-fix \| [^|]+ \| autopilot \| anthropic\/claude-haiku-5-5 \| 1\/1 \|/m);
	assert.match(shown, /^\| todo-fix \| [^|]+ \| todo-fix \| anthropic\/claude-haiku-5-5 \| 1\/1 \|/m);
	const bad = bench("--fixture", "a");
	assert.notEqual(bad.status, 0, "todo-fix has no fixture-a");
	assert.match(bad.stderr, /--fixture a/);
});

test("--thinking sets the run's thinking level and every result file records it; without it, the owner's level", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-test-"));
	const pi = join(dir, "pi.cjs");
	writeFileSync(pi, FAKE_PI);
	chmodSync(pi, 0o755);
	const log = join(dir, "pi.log");
	writeFileSync(log, "");
	const owner = join(dir, "owner");
	mkdirSync(owner);
	writeFileSync(join(owner, "settings.json"), JSON.stringify({ defaultThinkingLevel: "low" }));
	const results = join(dir, "results");
	const bench = (...thinking: string[]) =>
		spawnSync(
			process.execPath,
			["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "--host", "pi", "--task", "todo-fix", ...thinking, "--model", "anthropic/claude-haiku-5-5", "--results", results],
			{ encoding: "utf8", env: { ...process.env, PI_CLI: pi, PI_CODING_AGENT_DIR: owner, FAKE_PI_LOG: log, FAKE_PI_FIX: join(TASKS, "todo-fix", "known-correct", "src") }, timeout: 60_000 },
		);
	for (const run of [bench("--thinking", "high"), bench()]) assert.equal(run.status, 0, run.stderr + run.stdout);
	const bad = bench("--thinking", "loud");
	assert.notEqual(bad.status, 0, "an unknown level is refused");
	assert.match(bad.stderr, /--thinking loud/);

	const [high, ownerLevel] = readFileSync(log, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line))
		.filter((entry) => entry.cwd);
	const settings = (start: { agent: string }) => JSON.parse(readFileSync(join(start.agent, "settings.json"), "utf8"));
	assert.equal(settings(high).defaultThinkingLevel, "high", "the flag wins over the owner's level");
	assert.equal(settings(ownerLevel).defaultThinkingLevel, "low", "without the flag, the owner's level");
	const recorded = readdirSync(join(results, "pi", "todo-fix"))
		.sort()
		.map((file) => (JSON.parse(readFileSync(join(results, "pi", "todo-fix", file), "utf8")) as RunResult).thinking);
	assert.deepEqual(recorded, ["high", "low"]);
});

test("a run asked for --thinking high whose pi logs low records thinkingObserved low, and the table does not count it (reviewer's repro)", () => {
	const dir = mkdtempSync(join(tmpdir(), "bench-test-"));
	const pi = join(dir, "pi.cjs");
	writeFileSync(pi, FAKE_PI);
	chmodSync(pi, 0o755);
	const log = join(dir, "pi.log");
	writeFileSync(log, "");
	const results = join(dir, "results");
	const env = { ...process.env, PI_CLI: pi, FAKE_PI_LOG: log, FAKE_PI_FIX: join(TASKS, "todo-fix", "known-correct", "src"), FAKE_PI_THINKING: "low" };
	const args = [join(BENCH, "run.ts"), "--host", "pi", "--task", "todo-fix", "--model", "anthropic/claude-haiku-5-5", "--thinking", "high", "--results", results];
	const run = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", ...args], { encoding: "utf8", env, timeout: 60_000 });
	assert.equal(run.status, 0, run.stderr + run.stdout);
	const [file] = readdirSync(join(results, "pi", "todo-fix"));
	const r = JSON.parse(readFileSync(join(results, "pi", "todo-fix", file), "utf8")) as RunResult;
	assert.equal(r.thinking, "high", "what the bench asked for");
	assert.equal(r.thinkingObserved, "low", "what pi used");
	const shown = execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(BENCH, "run.ts"), "table", "--results", results], { encoding: "utf8" });
	assert.match(shown, /^\| todo-fix \| [^|]+ \| todo-fix \| anthropic\/claude-haiku-5-5, thinking observed low, requested high \(not counted\) \| 1\/1 \|/m);
});

test("todo-fix's rail-autopilot uses tool, think, ask, drive and spawn, its review with read-only tools", () => {
	const rail = loadRail(join(TASKS, "todo-fix", "rail-autopilot"), "todo-fix");
	assert.deepEqual(
		Object.entries(rail.stations).map(([id, station]) => `${id}:${station.kind}`),
		["find:tool", "classify:think", "confirm:ask", "fix:drive", "review:spawn"],
	);
	assert.deepEqual(rail.stations.find, { kind: "tool", tool: "grep" });
	assert.deepEqual(rail.stations.confirm, { kind: "ask", title: "Fix these TODOs?" });
	const review = rail.stations.review;
	assert.ok(review.kind === "spawn" && review.tools.every((tool) => ["read", "grep", "find", "ls"].includes(tool)), "review only reads");
	assert.deepEqual(JSON.parse(readFileSync(join(TASKS, "todo-fix", "task.json"), "utf8")).input, { path: "src" }, "the same input as the plain rail");
});

test("release-prep's two rails have the same stations in the same order; the tracer adds writeChangelog, a tool edit", () => {
	const plain = loadRail(join(TASKS, "release-prep", "rail"), "release-prep");
	const tracer = loadRail(join(TASKS, "release-prep", "rail-autopilot"), "release-prep");
	const kinds = (rail: typeof plain) => Object.entries(rail.stations).map(([id, station]) => `${id}:${station.kind}`);
	assert.deepEqual(kinds(plain), ["test:drive", "fixTests:drive", "todos:drive", "classify:drive", "confirm:ask", "fixTodos:drive", "retest:drive", "bump:drive", "changelog:drive", "review:drive"]);
	assert.deepEqual(kinds(tracer), [
		"test:tool",
		"fixTests:drive",
		"todos:tool",
		"classify:think",
		"confirm:ask",
		"fixTodos:drive",
		"retest:tool",
		"bump:tool",
		"changelog:think",
		"writeChangelog:tool",
		"review:spawn",
	]);
	assert.deepEqual(tracer.stations.writeChangelog, { kind: "tool", tool: "edit" });
	const readOnly = ["read", "grep", "find", "ls"];
	for (const review of [plain.stations.review, tracer.stations.review]) {
		assert.ok((review.kind === "drive" || review.kind === "spawn") && review.tools.every((tool) => readOnly.includes(tool)), "review only reads");
	}
	const brief = (variant: string, name: string) => readFileSync(join(TASKS, "release-prep", variant, "briefs.md"), "utf8").split(/^## /m).find((part) => part.startsWith(`${name}\n`));
	for (const name of ["fixTests", "fixTodos"]) {
		// Stations come out of the rail's sandbox, so they are compared as JSON.
		assert.equal(JSON.stringify(tracer.stations[name]), JSON.stringify(plain.stations[name]), `the same ${name} station`);
		assert.equal(brief("rail-autopilot", name), brief("rail", name), `the same ${name} brief`);
	}
	assert.equal(brief("rail-autopilot", "review"), brief("rail", "review"), "the same review brief");
	assert.deepEqual(JSON.parse(readFileSync(join(TASKS, "release-prep", "task.json"), "utf8")), {
		input: { version: "1.5.0" },
		answers: [{ question: "Release 1.5.0?", choice: "Release" }],
	});
});

const TASK_NAMES = ["release-prep", "review", "rfc-discovery", "slug-tests", "timeout-ms", "todo-fix"];

test("bench/autopilot/tasks holds six tasks, each with a fixture, a plain drive rail and a check", () => {
	assert.deepEqual(readdirSync(TASKS).sort(), TASK_NAMES);
	for (const name of TASK_NAMES) {
		const dir = join(TASKS, name);
		assert.ok(readdirSync(join(dir, "fixture")).length > 0, `${name}: fixture`);
		assert.ok(existsSync(join(dir, "check.mjs")), `${name}: check`);
		const task = JSON.parse(readFileSync(join(dir, "task.json"), "utf8"));
		assert.equal(typeof task.input, "object", `${name}: task.json input`);
		const rail = loadRail(join(dir, "rail"), name);
		const kinds = Object.values(rail.stations).map((station) => station.kind);
		assert.ok(kinds.includes("drive"), `${name}: drives the session`);
		assert.ok(kinds.every((kind) => kind === "drive" || kind === "ask"), `${name}: a plain drive rail, got ${kinds.join(", ")}`);
	}
});

for (const name of TASK_NAMES) {
	test(`${name}: the check passes the known-correct result and fails the known-wrong one`, () => {
		const check = (which: string) =>
			spawnSync(process.execPath, [join(TASKS, name, "check.mjs"), join(TASKS, name, which)], { encoding: "utf8", timeout: 60_000 });
		const right = check("known-correct");
		assert.equal(right.status, 0, right.stdout + right.stderr);
		const wrong = check("known-wrong");
		assert.notEqual(wrong.status, 0, wrong.stdout + wrong.stderr);
		assert.notEqual(wrong.status, null, "the check ended by itself");
		const untouched = check("fixture");
		assert.notEqual(untouched.status, 0, "the untouched fixture does not pass");
	});
}

test("README names the two holdouts and says their rail and check stay unchanged", () => {
	const readme = readFileSync(join(BENCH, "README.md"), "utf8");
	const section = readme.split(/^## /m).find((part) => part.startsWith("Holdouts"));
	assert.ok(section, "a Holdouts section");
	assert.match(section, /`slug-tests`/);
	assert.match(section, /`timeout-ms`/);
	assert.match(section, /rail and (its )?check stay unchanged/);
});
