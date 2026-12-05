import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { loadRail } from "../src/define.ts";
import { expandArgv } from "../src/exec.ts";
import type { JournalRecord } from "../src/journal.ts";
import { createJourney, type Executors } from "../src/journey.ts";
import { type SkillRef, stationPrompt } from "../src/prompt.ts";

const RAIL_DIR = join(import.meta.dirname, "..", "rails", "design-doc");

function workspace(): string {
	const dir = mkdtempSync(join(tmpdir(), "design-work-"));
	execFileSync("git", ["init", "-q", dir]);
	execFileSync("git", ["-C", dir, "config", "user.name", "Falk"]);
	execFileSync("git", ["-C", dir, "config", "user.email", "falk@example.com"]);
	return dir;
}

const SMALL = {
	title: "Mail retry queue",
	goal: "No lost mail",
	builder: "self",
	readers: [],
	reversible: "two-way",
	teams: 1,
	blast: "local",
	cost_days: 2,
	novel: false,
	parts: 1,
	touches: [],
	prior: [],
};
// score 3: 2 teams +1, service blast radius +1, ~8 days +1
const MEDIUM = { ...SMALL, builder: "agent", teams: 2, blast: "service", cost_days: 8, parts: 3, touches: ["data", "api"] };
// score 8: one-way +2, 4 teams +2, platform +2, ~30 days +2
const LARGE = { ...SMALL, builder: "other-team", reversible: "one-way", teams: 4, blast: "platform", cost_days: 30, parts: 6, touches: ["data", "api", "ui", "auth", "personal-data", "migration"] };

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");

// Writes a doc that follows the outline the rail handed over, each section at its budget minus 10 words plus extra[name].
function writeDoc(path: string, outline: string, extra: Record<string, number> = {}) {
	const budgets = [...outline.matchAll(/## (.+?) \(at most (\d+) words/g)].map((m) => ({ name: m[1], words: Number(m[2]) }));
	const body = (name: string, n: number) => (name === "Alternatives" ? `### Cron retries\n\nWhy not: ${words(n - 4)}` : words(n));
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		"# Design: Mail retry queue\nStatus: Draft\nAuthor: Falk\nDate: 2026-12-03\n\n" +
			budgets.map((b) => `## ${b.name}\n\n${body(b.name, b.words - 10 + (extra[b.name] ?? 0))}\n\n`).join(""),
	);
}

type Log = { calls: string[] };

function scripted(work: string, log: Log, frame: object, answers: Record<string, any[]>): Executors {
	let reviews = 0;
	const rail = loadRail(RAIL_DIR, "design-doc");
	// Build the real prompt, so a brief that names a value the rail does not pass fails here, not in a live run.
	const stub = join(mkdtempSync(join(tmpdir(), "design-skill-")), "SKILL.md");
	writeFileSync(stub, "stub skill\n");
	const skills = new Map<string, SkillRef>(
		Object.values(rail.stations).flatMap((s: any) => (s.skills ?? []).map((name: string) => [name, { name, filePath: stub, baseDir: dirname(stub) }] as const)),
	);
	const prompt = (station: any, info: any, vars: any) => stationPrompt(rail, station, info, vars, { skills, answerBy: "tool" });
	const drives: Record<string, (v: any) => unknown> = {
		frame: () => frame,
		discover: (v) => ({
			facts: [{ claim: "Mail is sent inline today", source: v.note ? "src/mail.ts:40" : "" }],
			numbers: [{ what: "failed sends", value: "0.3%", source: "logs", limit: "last 30 days" }],
			reuse: [{ what: "job runner", where: "src/jobs.ts" }],
			constraints: [],
		}),
		scope: () => ({
			problem: "Failed sends are lost; users never get their receipts.",
			goals: ["no lost mail"],
			non_goals: ["a new mail provider"],
			success: [{ measure: "lost mails per month", target: "0" }],
		}),
		options: (v) => ({
			options: [
				{ name: "Outbox table", summary: "persist, then send from a job", pros: ["durable"], cons: ["a table to clean up"], cost_days: 6 },
				{ name: "Cron retries", summary: "retry from logs", pros: ["small"], cons: v.note ? ["misses crashes"] : [], cost_days: 2 },
			],
			recommended: "Outbox table",
			unknowns: [
				{ question: "Does the job runner keep order?", blocks: true, settle: "prototype" },
				{ question: "Retention for sent mail?", blocks: false, settle: "person", who: "Philipp" },
			],
		}),
		prototype: (v) => ({ question: v.question, learned: "order kept", evidence: "node spike.mjs: 1000 in order" }),
		draft: (v) => (writeDoc(join(work, v.path), v.outline, { Design: 30 }), { said: "drafted" }),
		"fix-structure": (v) => (writeDoc(join(work, v.path), v.outline), { said: "fixed" }),
		revise: (v) => {
			writeDoc(join(work, v.path), v.outline, { "Data model": 50 });
			return {
				rejected: [{ claim: "add a provider switch", why: "non-goal" }],
				grow: [
					{ section: "## Data model", words: 200, why: "the retry state needs its fields" },
					{ section: "Risks", words: 50, why: "no reviewer asked for this" },
				],
			};
		},
	};
	return {
		async drive(station, info, vars) {
			log.calls.push(`drive ${info.station}`);
			prompt(station, info, vars);
			return drives[info.station](vars);
		},
		async spawn(station, info, vars) {
			log.calls.push(`spawn ${info.station}`);
			prompt(station, info, vars);
			const first = reviews++ < 5;
			return {
				findings:
					first && info.station === "lens-builder"
						? [{ severity: "major", kind: "missing", section: "Data model", claim: "retry state has no fields", fix: "list them" }]
						: [],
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

async function journey(frame: object, answers: Record<string, any[]>) {
	const work = workspace();
	const rail = loadRail(RAIL_DIR, "design-doc");
	const recorded: JournalRecord[] = [{ t: "start", journey: "j-1", rail: "design-doc", hash: rail.hash, input: {}, at: "" }];
	const log = { calls: [] as string[] };
	const outcome = await createJourney({
		id: "j-1",
		rail,
		input: { topic: "Stop losing mail" },
		replay: new Map(),
		executors: scripted(work, log, frame, answers),
		record: (r) => recorded.push(r),
	}).start();
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	return { work, log, recorded, result: (outcome as { result: any }).result };
}

const budgets = (plan: any) => Object.fromEntries(plan.sections.map((s: any) => [s.name, s.words]));

test("a small local change gets no design doc, and nothing else runs", async () => {
	const { log, result } = await journey(SMALL, { "confirm-plan": ["ok"] });
	assert.equal(result.path, "");
	assert.match(result.plan.none, /score 0, 1 part/);
	assert.deepEqual(log.calls, ["drive frame", "ask confirm-plan"]);
});

test("the owner can insist on a doc for a small change and gets only the core sections", async () => {
	const { result } = await journey(SMALL, { "confirm-plan": ["write one anyway", "stop"] });
	assert.equal(result.stopped, true);
	assert.deepEqual(budgets(result.plan), {
		Summary: 60,
		"Context and problem": 100,
		"Goals and non-goals": 60,
		Design: 160,
		Alternatives: 80,
		Risks: 60,
		"Open questions": 40,
	});
	assert.equal(result.plan.total, 620);
});

test("a large change gets every section its facts call for, and smaller scales every budget", async () => {
	const { result } = await journey(LARGE, { "confirm-plan": ["smaller", "stop"] });
	assert.equal(result.plan.score, 8);
	assert.deepEqual(
		result.plan.sections.map((s: any) => s.name),
		["Summary", "Context and problem", "Goals and non-goals", "Design", "Data model", "Interfaces", "User experience", "Alternatives", "Security and privacy", "Operations", "Migration and rollout", "Risks", "Implementation plan", "Open questions"],
	);
	assert.equal(budgets(result.plan).Design, 900, "(100 + 60 * 6) * 2.6 * 0.75");
	assert.equal(budgets(result.plan)["Implementation plan"], 550, "(100 + 30 * 6) * 2.6 * 0.75");
});

test("a medium change runs from topic to commit; the doc grows only where a reviewer found something missing", async () => {
	const { work, log, result, recorded } = await journey(MEDIUM, {
		"confirm-plan": ["ok"],
		"confirm-scope": [
			{ choice: "change", comment: "say who misses the receipts" },
			{ choice: "ok", comment: "" },
		],
		approach: ["Outbox table"],
		publish: ["publish"],
	});
	assert.equal(result.plan.score, 3);
	assert.deepEqual(budgets(result.plan), {
		Summary: 80,
		"Context and problem": 160,
		"Goals and non-goals": 110,
		Design: 450,
		"Data model": 240,
		Interfaces: 160,
		Alternatives: 130,
		Operations: 130,
		Risks: 100,
		"Implementation plan": 300,
		"Open questions": 60,
	});
	assert.equal(result.plan.total, 1980, "1900 planned + 80 granted");
	assert.deepEqual(result.grown, [{ section: "Data model", words: 80, why: "the retry state needs its fields" }], "half of 160, and nothing for Risks");
	assert.deepEqual(result.lenses, ["cut", "builder", "zoom-out", "reader", "ops"]);
	assert.equal(result.rounds, 2);
	assert.deepEqual(result.unresolved, []);
	assert.equal(result.path, "docs/design/mail-retry-queue.md");
	const count = (call: string) => log.calls.filter((c) => c === call).length;
	assert.equal(count("drive discover"), 2, "an unsourced fact sends discover back once");
	assert.equal(count("drive scope"), 2, "the owner's change request runs scope again");
	assert.equal(count("drive options"), 2, "an option without a downside sends options back once");
	assert.equal(count("drive prototype"), 1, "one blocking unknown, settled by a prototype");
	assert.equal(count("drive fix-structure"), 1, "the check catches the long Design and fix-structure repairs it");
	assert.equal(count("spawn lens-builder"), 2, "the lens with a finding looks again after the revision");
	assert.equal(count("spawn lens-cut"), 1);
	const text = readFileSync(join(work, result.path), "utf8");
	assert.match(text, /^Status: Review$/m);
	assert.match(execFileSync("git", ["-C", work, "log", "--oneline"], { encoding: "utf8" }), /design: Mail retry queue/);
	assert.equal(recorded.at(-1)?.t, "end");
});

test("every station prompt tells the agent not to ask the owner in chat; the scope brief has a place for open points", () => {
	const rail = loadRail(RAIL_DIR, "design-doc");
	const info = { journey: "j-1", rail: "design-doc", station: "scope", kind: "drive", seq: 3 };
	const text = stationPrompt(rail, rail.stations.scope as any, info, { frame: {}, found: {}, feedback: "", note: "" }, { skills: new Map(), answerBy: "tool" });
	assert.match(text, /does not answer in this chat/);
	assert.match(text, /`open`: questions this scope leaves open/);
	assert.match(text, /"open"/, "the output schema has the field");
});
