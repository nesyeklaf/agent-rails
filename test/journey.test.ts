import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadRail } from "../src/define.ts";
import { expandArgv } from "../src/exec.ts";
import { type JournalRecord, journeys } from "../src/journal.ts";
import { createJourney, type Executors, Metered, Paused } from "../src/journey.ts";

const RAIL_DIR = join(import.meta.dirname, "..", "rails", "rfc");

function workspace(): string {
	const dir = mkdtempSync(join(tmpdir(), "rfc-work-"));
	execFileSync("git", ["init", "-q", dir]);
	execFileSync("git", ["-C", dir, "config", "user.name", "Falk"]);
	execFileSync("git", ["-C", dir, "config", "user.email", "falk@example.com"]);
	mkdirSync(join(dir, "docs/rfcs"), { recursive: true });
	writeFileSync(join(dir, "docs/rfcs/0003-old.md"), "old\n");
	return dir;
}

function rfc(v: any, fixed: boolean): string {
	const full = v.size === "full";
	const s = (name: string, text: string) => `## ${name}\n\n${text}\n\n`;
	return (
		`# RFC ${v.number}: ${v.frame.decision}\nStatus: Draft\nAuthor: ${v.author}\nDate: ${v.today}\nDeciders: Philipp\n\n` +
		s(
			"Summary",
			"We run MailGate on two nodes so a single node loss no longer drops mail. The baseline loses mail twice a year; the change costs eight days.",
		) +
		(full ? s("Context", "MailGate relays mail.") : "") +
		s("Problem", "A single node drops queued mail during outages, twice a year (incident log).") +
		s("Goals and non-goals", "- Goal: no lost mail\n- Non-goal: a new UI") +
		s("Options", `### Baseline: Keep one node\n\nPros: cheap\nCons: drops mail\n\n### Two nodes\n\nPros: no loss\nCons:${fixed ? " more ops work" : ""}`) +
		s("Recommendation", "Two nodes: zero lost mail against two outages a year.") +
		(full ? s("Design", "Active-passive.") + s("Rollout", "Add node, test failover, switch DNS.") : "") +
		s("Risks", "Split brain: low, high, fencing.") +
		s("Open questions", "Budget: Philipp.")
	);
}

type Log = { calls: string[] };

function scripted(work: string, log: Log, options: { interruptAt?: string } = {}): Executors {
	let draft: any;
	let reviews = 0;
	const answers: Record<string, any[]> = {
		"confirm-size": ["ok"],
		"confirm-problem": [
			{ choice: "change", comment: "say who loses mail" },
			{ choice: "ok", comment: "" },
		],
		recommend: ["Two nodes"],
		publish: ["publish"],
	};
	const drives: Record<string, (v: any) => unknown> = {
		frame: () => ({
			goal: "No lost mail",
			decision: "Run MailGate on two nodes",
			deciders: ["Philipp"],
			reversible: "two-way",
			teams: 2,
			blast: "service",
			cost_days: 8,
			novel: false,
			already_decided: false,
			touches: ["infra"],
			prior: [],
		}),
		discover: (v) => ({
			facts: [{ claim: "One node today", source: v.note ? "hosts:3" : "" }],
			numbers: [{ what: "outages", value: "2/year", source: "incident log", limit: "since 2025" }],
			constraints: [],
			stakeholders: ["ops"],
		}),
		problem: () => ({
			problem: "A single node drops mail during outages.",
			goals: ["no lost mail"],
			non_goals: ["new UI"],
			success: [{ measure: "lost mails per outage", target: "0" }],
		}),
		options: (v) => ({
			options: [
				{ name: "Keep one node", kind: "baseline", summary: "today", pros: ["cheap"], cons: ["drops mail"], cost_days: 0, reversible: "two-way" },
				{
					name: "Two nodes",
					kind: "change",
					summary: "active-passive",
					pros: ["no loss"],
					cons: v.note ? ["more ops"] : [],
					cost_days: 8,
					reversible: "two-way",
				},
			],
			unknowns: [
				{ question: "Does failover keep the queue?", blocks: true, settle: "prototype" },
				{ question: "Budget?", blocks: false, settle: "person" },
			],
		}),
		prototype: (v) => ({ question: v.question, learned: "queue survives", evidence: "make failover: 0 lost" }),
		questionnaire: (v) => (writeFileSync(join(work, v.path), "# Questions\n"), { said: "written" }),
		draft: (v) => {
			draft = v;
			writeFileSync(join(work, v.path), rfc(v, false));
			return { said: "drafted" };
		},
		"fix-structure": (v) => (writeFileSync(join(work, v.path), rfc(draft, true)), { said: "fixed" }),
		revise: () => ({ rejected: [{ claim: "add a UI", why: "non-goal" }] }),
	};
	return {
		async drive(_station, info, vars) {
			log.calls.push(`drive ${info.station}`);
			if (options.interruptAt === info.station) throw new Paused(`station ${info.station} was interrupted`);
			return drives[info.station](vars);
		},
		async spawn(_station, info) {
			log.calls.push(`spawn ${info.station}`);
			const first = reviews++ < 3;
			return {
				findings: first && info.station === "lens-skeptic" ? [{ severity: "major", section: "Options", claim: "baseline cost unclear", fix: "quantify" }] : [],
			};
		},
		async run(station, info, args) {
			log.calls.push(`run ${info.station}`);
			const argv = [...expandArgv(station.argv, RAIL_DIR), ...args];
			const r = spawnSync(argv[0], argv.slice(1), { cwd: work, encoding: "utf8" });
			return { ok: r.status === 0, code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
		},
		async ask(_station, info) {
			log.calls.push(`ask ${info.station}`);
			return answers[info.station].shift();
		},
		tool: () => Promise.reject(new Error("no tool station in this rail")),
		think: () => Promise.reject(new Error("no think station in this rail")),
		today: () => "2026-12-03",
		now: () => "2026-12-03T10:00:00Z",
	};
}

function entries(recorded: JournalRecord[]) {
	return recorded.map((data) => ({ type: "custom", customType: "rail", data }));
}

test("the rfc rail drives a lite RFC from question to commit", async () => {
	const work = workspace();
	const rail = loadRail(RAIL_DIR, "rfc");
	const recorded: JournalRecord[] = [];
	const log = { calls: [] as string[] };
	recorded.push({ t: "start", journey: "j-1", rail: "rfc", hash: rail.hash, input: {}, at: "" });
	const journey = createJourney({
		id: "j-1",
		rail,
		input: { question: "How do we stop losing mail?" },
		replay: new Map(),
		executors: scripted(work, log),
		record: (r) => recorded.push(r),
	});
	const outcome = await journey.start();
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	const result = (outcome as { result: any }).result;
	assert.equal(result.size, "lite");
	assert.equal(result.path, "docs/rfcs/0004-run-mailgate-on-two-nodes.md");
	assert.deepEqual(result.lenses, ["skeptic", "reader", "cost"]);
	assert.equal(log.calls.filter((c) => c === "drive discover").length, 2, "an unsourced fact sends discover back once");
	assert.equal(log.calls.filter((c) => c === "drive options").length, 2, "an option without a downside sends options back once");
	assert.equal(log.calls.filter((c) => c === "drive fix-structure").length, 1, "the checker catches the empty Cons and fix-structure repairs it");
	const text = readFileSync(join(work, result.path), "utf8");
	assert.match(text, /^Status: Discussion$/m);
	assert.match(text, /^Author: Falk$/m);
	assert.match(execFileSync("git", ["-C", work, "log", "--oneline"], { encoding: "utf8" }), /rfc 0004: Run MailGate on two nodes/);
	assert.equal(recorded.at(-1)?.t, "end");
});

test("an interrupted journey resumes from its logbook without redoing finished stations", async () => {
	const work = workspace();
	const rail = loadRail(RAIL_DIR, "rfc");
	const recorded: JournalRecord[] = [{ t: "start", journey: "j-2", rail: "rfc", hash: rail.hash, input: { question: "Q" }, at: "" }];
	const first = { calls: [] as string[] };
	const stopped = await createJourney({
		id: "j-2",
		rail,
		input: { question: "Q" },
		replay: new Map(),
		executors: scripted(work, first, { interruptAt: "draft" }),
		record: (r) => recorded.push(r),
	}).start();
	assert.equal(stopped.outcome, "paused");
	assert.ok(first.calls.includes("ask recommend"));

	const state = journeys(entries(recorded)).get("j-2");
	assert.ok(state && !state.end && state.pauses.length === 1);
	const second = { calls: [] as string[] };
	const resumed = await createJourney({
		id: "j-2",
		rail,
		input: { question: "Q" },
		replay: state.calls,
		executors: scripted(work, second),
		record: (r) => recorded.push(r),
	}).start();
	assert.equal(resumed.outcome, "done", JSON.stringify(resumed));
	assert.equal(second.calls[0], "drive draft", "the first live call after replay is the station that was interrupted");
	assert.ok(!second.calls.includes("ask recommend"), "answered questions are not asked again");
});

test("a rail that changed shape refuses to replay a logbook it no longer matches", async () => {
	const work = workspace();
	const rail = loadRail(RAIL_DIR, "rfc");
	const replay = new Map([[0, { t: "call" as const, journey: "j-3", seq: 0, kind: "drive", station: "discover", value: {}, at: "" }]]);
	const outcome = await createJourney({
		id: "j-3",
		rail,
		input: { question: "Q" },
		replay,
		executors: scripted(work, { calls: [] }),
		record: () => {},
	}).start();
	assert.equal(outcome.outcome, "failed");
	assert.match((outcome as { error: string }).error, /the rail changed since this journey started: step 0 was drive discover, now drive frame/);
});

/** A rail with a tool step and a think step, from code written into a temp folder. */
function toolRail() {
	const dir = mkdtempSync(join(tmpdir(), "tool-rail-"));
	writeFileSync(
		join(dir, "rail.js"),
		`export default rail({ description: "Find and sort.", stations: { find: tool("grep"), sort: think(["sort"], { output: { labels: "text[]" } }) },
			async run(j) { const hits = await j.tool("find", { pattern: "TODO", path: "src" }); const sorted = await j.think("sort", { hits: hits.text }); return { hits, sorted }; } });`,
	);
	writeFileSync(join(dir, "briefs.md"), "## sort\n\nSort $hits.\n");
	return loadRail(dir, "finder");
}

function toolExecutors(calls: string[]): Executors {
	const none = async () => {
		throw new Error("not in this rail");
	};
	return {
		drive: none,
		spawn: none,
		run: none,
		ask: none,
		async tool(station, _info, args) {
			calls.push(`tool ${station.tool} ${JSON.stringify(args)}`);
			return { ok: true, text: "src/a.ts:1: TODO fix", details: { matches: 1 } };
		},
		async think(_station, _info, vars) {
			calls.push(`think ${JSON.stringify(vars)}`);
			return new Metered({ labels: ["bug"] }, { input: 120, output: 30, cacheRead: 0, cacheWrite: 0, cost: 0.001, turns: 1, toolCalls: 1, durationMs: 900 });
		},
		today: () => "2026-12-05",
		now: () => "2026-12-05T10:00:00Z",
	};
}

test("a finished think step's logbook entry holds the value and the call's tokens, and the rail gets only the value", async () => {
	const rail = toolRail();
	const recorded: JournalRecord[] = [];
	const outcome = await createJourney({ id: "j-t1", rail, input: {}, replay: new Map(), executors: toolExecutors([]), record: (r) => recorded.push(r) }).start();
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	assert.deepEqual((outcome as { result: any }).result.sorted, { labels: ["bug"] });
	const think = recorded.find((r) => r.t === "call" && r.kind === "think");
	assert.deepEqual(think && "value" in think && think.value, { labels: ["bug"] });
	assert.equal(think && "usage" in think && think.usage?.input, 120);
});

test("a journey whose tool and think steps finished replays them from the logbook without running the tool or the model again", async () => {
	const rail = toolRail();
	const recorded: JournalRecord[] = [{ t: "start", journey: "j-t2", rail: rail.name, hash: rail.hash, input: {}, at: "" }];
	await createJourney({ id: "j-t2", rail, input: {}, replay: new Map(), executors: toolExecutors([]), record: (r) => recorded.push(r) }).start();
	const state = journeys(entries(recorded.filter((r) => r.t !== "end"))).get("j-t2");
	assert.ok(state);
	const calls: string[] = [];
	const resumed = await createJourney({ id: "j-t2", rail, input: {}, replay: state.calls, executors: toolExecutors(calls), record: () => {} }).start();
	assert.equal(resumed.outcome, "done");
	assert.deepEqual(calls, [], "neither the tool nor the model runs again");
	assert.deepEqual((resumed as { result: any }).result.hits, { ok: true, text: "src/a.ts:1: TODO fix", details: { matches: 1 } });
});

test("a journey cut off after a tool step started pauses on resume and asks the owner whether to run the step again", async () => {
	const rail = toolRail();
	const cutOff: JournalRecord[] = [
		{ t: "start", journey: "j-t3", rail: rail.name, hash: rail.hash, input: {}, at: "" },
		{ t: "begin", journey: "j-t3", seq: 0, kind: "tool", station: "find", at: "" },
	];
	const state = journeys(entries(cutOff)).get("j-t3");
	assert.ok(state && state.calls.size === 0 && state.begun.has(0), "the start of the step is in the logbook, its result is not");
	const asked: string[] = [];
	const resume = (answer: boolean, calls: string[]) =>
		createJourney({
			id: "j-t3",
			rail,
			input: {},
			replay: state.calls,
			begun: state.begun,
			rerun: async (info) => (asked.push(`${info.kind} ${info.station}`), answer),
			executors: toolExecutors(calls),
			record: () => {},
		}).start();
	const kept: string[] = [];
	const paused = await resume(false, kept);
	assert.equal(paused.outcome, "paused");
	assert.match((paused as { reason: string }).reason, /find.*started and never finished/);
	assert.deepEqual(kept, [], "the tool does not run without the owner's go");
	const again: string[] = [];
	assert.equal((await resume(true, again)).outcome, "done");
	assert.equal(again[0], 'tool grep {"pattern":"TODO","path":"src"}');
	assert.deepEqual(asked, ["tool find", "tool find"]);
});

test("a step that started under another station of an edited rail is not offered to run again: the journey fails as for a changed rail", async () => {
	const rail = toolRail();
	const cutOff: JournalRecord[] = [
		{ t: "start", journey: "j-t5", rail: rail.name, hash: "older", input: {}, at: "" },
		{ t: "begin", journey: "j-t5", seq: 0, kind: "spawn", station: "review", at: "" },
	];
	const state = journeys(entries(cutOff)).get("j-t5");
	assert.deepEqual(state && { ...state.begun.get(0) }, { kind: "spawn", station: "review" });
	const asked: string[] = [];
	const calls: string[] = [];
	const outcome = await createJourney({
		id: "j-t5",
		rail,
		input: {},
		replay: state!.calls,
		begun: state!.begun,
		rerun: async (info) => (asked.push(`${info.kind} ${info.station}`), true),
		executors: toolExecutors(calls),
		record: () => {},
	}).start();
	assert.equal(outcome.outcome, "failed");
	assert.match((outcome as { error: string }).error, /the rail changed since this journey started: step 0 was spawn review, now tool find/);
	assert.deepEqual(asked, [], "the owner is not asked about a step the rail no longer has there");
	assert.deepEqual(calls, []);
});

test("a rail that catches the changed-rail error cannot run further steps or finish done", async () => {
	const rail = toolRail();
	const calls: string[] = [];
	const caught = { ...rail, run: async (j: any) => {
		try {
			await j.tool("find", { pattern: "x" });
		} catch {}
		return await j.tool("find", { pattern: "y" });
	} };
	const outcome = await createJourney({
		id: "j-t6",
		rail: caught,
		input: {},
		replay: new Map(),
		begun: new Map([[0, { kind: "spawn", station: "review" }]]),
		executors: toolExecutors(calls),
		record: () => {},
	}).start();
	assert.equal(outcome.outcome, "failed");
	assert.match((outcome as { error: string }).error, /the rail changed since this journey started/);
	assert.deepEqual(calls, []);
});

test("a tool step records its start before it runs, and a logbook without such records still reads", async () => {
	const rail = toolRail();
	const recorded: JournalRecord[] = [];
	await createJourney({ id: "j-t4", rail, input: {}, replay: new Map(), executors: toolExecutors([]), record: (r) => recorded.push(r) }).start();
	assert.deepEqual(
		recorded.map((r) => `${r.t}${"seq" in r ? ` ${r.seq}` : ""}`),
		["begin 0", "call 0", "call 1", "end"],
	);
	const old = journeys(entries([{ t: "start", journey: "j-old", rail: "rfc", hash: "h", input: {}, at: "" }])).get("j-old");
	assert.equal(old?.begun.size, 0);
});
