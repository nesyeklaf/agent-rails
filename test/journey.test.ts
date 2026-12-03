import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadRail } from "../src/define.ts";
import { expandArgv } from "../src/exec.ts";
import { type JournalRecord, journeys } from "../src/journal.ts";
import { createJourney, type Executors, Paused } from "../src/journey.ts";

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
