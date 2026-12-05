import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { loadRail } from "../src/define.ts";
import { expandArgv } from "../src/exec.ts";
import type { JournalRecord } from "../src/journal.ts";
import { createJourney, type Executors } from "../src/journey.ts";
import { stationPrompt } from "../src/prompt.ts";

const RAIL_DIR = join(import.meta.dirname, "..", "rails", "implement-this");
const SLUG = "2026-12-05-greet-by-name";
const NOTES = `.rails/implement/${SLUG}`;

function workspace(): string {
	const dir = mkdtempSync(join(tmpdir(), "implement-work-"));
	const git = (...args: string[]) => execFileSync("git", ["-C", dir, ...args]);
	git("init", "-q", "-b", "main");
	git("config", "user.name", "Falk");
	git("config", "user.email", "falk@example.com");
	writeFileSync(join(dir, "greet.js"), "export const greet = () => 'hello';\n");
	git("add", ".");
	git("commit", "-q", "-m", "start");
	return dir;
}

/** A note with the sections a station's brief asks for. */
function note(work: string, path: string, sections: string[]) {
	mkdirSync(dirname(join(work, path)), { recursive: true });
	writeFileSync(join(work, path), `# Note\n\n${sections.map((s) => `## ${s}\n\n${"Enough detail for the next station to go on. ".repeat(2)}\n`).join("\n")}`);
}

type Options = { plans?: object[]; answers?: Record<string, any[]>; conflict?: boolean; blockers?: number };

function scripted(work: string, log: string[], options: Options = {}): Executors {
	const rail = loadRail(RAIL_DIR, "implement-this");
	// The real prompt, so a brief that names a value the rail does not pass fails here, not in a live run.
	const prompt = (station: any, info: any, vars: any) => stationPrompt(rail, station, info, vars, { skills: new Map(), answerBy: "tool" });
	const plans = [...(options.plans ?? [])];
	const answers: Record<string, any[]> = { approve: ["build"], ship: ["open-pr"], ...options.answers };
	const sh = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
	const drives: Record<string, (v: any) => unknown> = {
		plan: (v) => {
			note(work, v.path, ["Goal", "Approach", "Tasks", "Check", "Out of scope"]);
			const tasks = options.conflict
				? [{ id: "code", title: "greet by name", files: ["greet.js"] }, { id: "tests", title: "test it", files: ["greet.test.js"] }]
				: [{ id: "code", title: "greet by name", files: ["greet.js"] }, { id: "docs", title: "document it", files: ["README.md"] }];
			return plans.shift() ?? { note: v.path, summary: "Greet by name.", tasks, check: "node -e 0" };
		},
		resolve: (v) => {
			// Both tasks changed greet.js; this session merges by hand and keeps both.
			for (const c of v.conflicts) {
				spawnSync("git", ["-C", work, "merge", "--no-ff", "--no-edit", `rail/${SLUG}/${c.id}`]);
				writeFileSync(join(work, "greet.js"), "export const greet = (name = 'you') => `hello ${name}`;\n");
				sh(work, "commit", "-qam", "resolve");
			}
			note(work, v.path, ["Merges", "Conflicts", "State"]);
			return { note: v.path, summary: "merged by hand" };
		},
		fix: (v) => (note(work, v.path, ["Findings handled", "Changes", "Left open"]), { note: v.path, summary: "fixed" }),
		close: (v) => (note(work, v.path, ["Pull request", "Docs", "Summary"]), { note: v.path, pr: "https://example.com/pr/1", summary: "done" }),
	};
	const spawns: Record<string, (v: any) => unknown> = {
		brainstorm: (v) => (note(work, v.path, ["Idea", "Options", "Recommendation", "Risks"]), { note: v.path, summary: v.lens }),
		implement: (v) => {
			const tree = join(work, v.worktree);
			// With conflict, both tasks edit greet.js although the plan gave them disjoint files: plans are not always right.
			const file = options.conflict ? "greet.js" : v.task.files[0];
			writeFileSync(join(tree, file), options.conflict || file === "greet.js" ? `export const greet = (name) => 'hello ' + name; // ${v.task.id}\n` : "# Greet\n");
			sh(tree, "add", ".");
			sh(tree, "commit", "-qm", v.task.title);
			note(work, v.path, ["Task", "Changes", "Commits", "Tests", "Open points"]);
			return { note: v.path, summary: v.task.title, commits: 1 };
		},
		review: (v) => (note(work, v.path, ["Scope", "Findings", "Verdict"]), { note: v.path, blockers: v.lens === "correctness" ? (options.blockers ?? 0) : 0, minors: 1 }),
	};
	return {
		async drive(station, info, vars) {
			prompt(station, info, vars);
			log.push(`drive ${info.station}`);
			return drives[info.station](vars);
		},
		async spawn(station, info, vars) {
			prompt(station, info, vars);
			log.push(`spawn ${info.station}`);
			return spawns[info.station](vars);
		},
		async run(station, info, args) {
			log.push(`run ${info.station}`);
			const argv = [...expandArgv(station.argv, RAIL_DIR), ...args];
			const r = spawnSync(argv[0], argv.slice(1), { cwd: work, encoding: "utf8" });
			return { ok: r.status === 0, code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
		},
		async ask(_station, info) {
			log.push(`ask ${info.station}`);
			return answers[info.station]?.shift();
		},
		tool: () => Promise.reject(new Error("no tool station in this rail")),
		think: () => Promise.reject(new Error("no think station in this rail")),
		today: () => "2026-12-05",
		now: () => "2026-12-05T10:00:00Z",
	};
}

async function journey(work: string, log: string[], options: Options = {}, input: object = { idea: "Greet by name" }) {
	const rail = loadRail(RAIL_DIR, "implement-this");
	const recorded: JournalRecord[] = [];
	const outcome = await createJourney({ id: "j-1", rail, input, replay: new Map(), executors: scripted(work, log, options), record: (r) => recorded.push(r) }).start();
	return outcome as { outcome: string; result?: any; error?: string };
}

test("implement-this takes an idea from brainstorm to a pull request, with a note per station and the work merged", async () => {
	const work = workspace();
	const log: string[] = [];
	const outcome = await journey(work, log);
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	assert.deepEqual(outcome.result, {
		idea: "Greet by name",
		branch: `implement/${SLUG}`,
		pr: "https://example.com/pr/1",
		check: "passes",
		tasks: [{ id: "code", summary: "greet by name" }, { id: "docs", summary: "document it" }],
		notes: NOTES,
	});
	assert.deepEqual(
		log.filter((l) => !l.startsWith("run note")),
		["run setup", "spawn brainstorm", "spawn brainstorm", "spawn brainstorm", "drive plan", "ask approve", "run worktrees", "spawn implement", "spawn implement", "run merge", "run check", "spawn review", "spawn review", "ask ship", "drive close", "run cleanup"],
	);
	const git = (...args: string[]) => execFileSync("git", ["-C", work, ...args], { encoding: "utf8" }).trim();
	assert.equal(git("branch", "--show-current"), `implement/${SLUG}`, "the work leaves the default branch");
	assert.match(readFileSync(join(work, "greet.js"), "utf8"), /hello ' \+ name/);
	assert.ok(existsSync(join(work, "README.md")));
	assert.equal(git("status", "--porcelain"), "", "the notes stay out of git");
	assert.equal(git("worktree", "list").split("\n").length, 1, "the worktrees are gone");
	assert.equal(git("branch", "--list", "rail/*"), "", "the merged task branches are gone");
	const notes = execFileSync("ls", [join(work, NOTES)], { encoding: "utf8" }).trim().split("\n");
	for (const name of ["00-setup.md", "01-brainstorm-smallest.md", "02-plan.md", "03-worktrees.md", "04-implement-code.md", "05-merge.md", "06-check-1.md", "07-review-fit.md", "09-close.md", "10-cleanup.md", "merge.diff"])
		assert.ok(notes.includes(name), `${name} in ${notes.join(", ")}`);
	assert.match(readFileSync(join(work, NOTES, "05-merge.md"), "utf8"), /- code \(rail\/.*\/code\)\n- docs/);
});

test("a plan whose tasks share a file goes back once; conflicts are merged by hand; a blocker gets one fix round", async () => {
	const work = workspace();
	const log: string[] = [];
	const shared = { note: `${NOTES}/02-plan.md`, summary: "x", tasks: [{ id: "a", title: "a", files: ["greet.js"] }, { id: "b", title: "b", files: ["greet.js"] }], check: "node -e 0" };
	const outcome = await journey(work, log, { plans: [shared], conflict: true, blockers: 1, answers: { ship: ["stop"] } });
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	assert.equal(log.filter((l) => l === "drive plan").length, 2);
	assert.ok(log.includes("drive resolve"));
	assert.deepEqual(log.filter((l) => /fix|check|close/.test(l)), ["run check", "drive fix", "run check"]);
	assert.equal(outcome.result.pr, "none");
	assert.match(readFileSync(join(work, "greet.js"), "utf8"), /name = 'you'/);
	assert.ok(existsSync(join(work, NOTES, "05-resolve.md")) && existsSync(join(work, NOTES, "08-fix.md")) && existsSync(join(work, NOTES, "06-check-2.md")));
});

test("a failing check is fixed in the round too, and a note without its sections sends the station back", async () => {
	const work = workspace();
	const log: string[] = [];
	const outcome = await journey(work, log, { answers: { ship: ["stop"] } }, { idea: "Greet by name", check: "test -f FIXED" });
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	assert.equal(outcome.result.check, "fails", "the fix brief did not make it pass here");
	assert.ok(log.includes("drive fix"));
	assert.match(readFileSync(join(work, NOTES, "06-check-1.md"), "utf8"), /failed \(exit 1\)/);
	const short = spawnSync("node", [join(RAIL_DIR, "work.mjs"), "note", join(work, NOTES, "x.md"), "Goal"], { encoding: "utf8" });
	assert.match(short.stdout, /does not exist/);
	writeFileSync(join(work, NOTES, "x.md"), `# x\n\n## Other\n\n${"words ".repeat(50)}`);
	assert.match(spawnSync("node", [join(RAIL_DIR, "work.mjs"), "note", join(work, NOTES, "x.md"), "Goal"], { encoding: "utf8" }).stdout, /lacks the section "## Goal"/);
});

test("uncommitted changes are put to the owner before anything starts", async () => {
	const work = workspace();
	writeFileSync(join(work, "greet.js"), "changed\n");
	const log: string[] = [];
	const outcome = await journey(work, log, { answers: { dirty: ["stop"] } });
	assert.deepEqual(outcome.result, { stopped: "uncommitted changes", notes: NOTES });
	assert.deepEqual(log, ["run setup", "ask dirty"]);
});
