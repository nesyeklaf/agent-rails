// The rail.js example at the top of README.md is real: it loads with the loader and runs both of its paths.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadRail, preflight } from "../src/define.ts";
import { createJourney, type Executors } from "../src/journey.ts";

function readmeRail() {
	const readme = readFileSync(join(import.meta.dirname, "..", "README.md"), "utf8");
	const code = readme.match(/```js\n([\s\S]*?)\n```/)?.[1];
	assert.ok(code, "README.md has a js block");
	const dir = join(mkdtempSync(join(tmpdir(), "readme-rail-")), "demo");
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "rail.js"), code);
	writeFileSync(join(dir, "briefs.md"), "## plan\nPlan $task.\n\n## step\nDo $step.\n\n## review\nReview $task.\n");
	return loadRail(dir, "demo");
}


function scripted(testsPass: boolean, calls: string[]): Executors {
	return {
		async drive(_s, info, vars) {
			calls.push("drive " + info.station + (vars.step ? " " + vars.step : ""));
			return info.station === "plan" ? { steps: ["one", "two"] } : { said: "done" };
		},
		async spawn(_s, info) { calls.push("spawn " + info.station); return { findings: ["looks fine"] }; },
		async run(_s, info) { calls.push("run " + info.station); return { ok: testsPass, code: testsPass ? 0 : 1, stdout: "", stderr: "" }; },
		async ask(_s, info, q) { calls.push("ask " + info.station + ": " + q.text); return "ship"; },
		tool: () => Promise.reject(new Error("no tool station in this rail")),
		think: () => Promise.reject(new Error("no think station in this rail")),
		today: () => "2026-12-04",
		now: () => "",
	};
}

async function journey(testsPass: boolean) {
	const rail = readmeRail();
	const calls: string[] = [];
	const outcome = await createJourney({ id: "j-1", rail, input: { task: "t" }, replay: new Map(), executors: scripted(testsPass, calls), record: () => {} }).start();
	return { rail, calls, outcome: outcome as any };
}

test("the README rail loads and needs only known tools", () => {
	const rail = readmeRail();
	assert.deepEqual(Object.keys(rail.stations), ["plan", "step", "test", "review", "ship"]);
	assert.deepEqual(preflight(rail, { tools: new Set(["read", "edit", "write", "bash", "grep"]), skills: new Set() }), []);
});

test("the README rail plans, builds each step, tests, reviews and asks", async () => {
	const { calls, outcome } = await journey(true);
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	assert.deepEqual(outcome.result, { shipped: true });
	assert.deepEqual(calls, ["drive plan", "drive step one", "drive step two", "run test", "spawn review", "ask ship: looks fine"]);
});

test("the README rail stops before review when the tests fail", async () => {
	const { calls, outcome } = await journey(false);
	assert.deepEqual(outcome.result, { shipped: false });
	assert.deepEqual(calls, ["drive plan", "drive step one", "drive step two", "run test"]);
});

// The README's claims about the shipped rails and where skills are found hold against the code.
const ROOT = join(import.meta.dirname, "..");
const README = readFileSync(join(ROOT, "README.md"), "utf8");

function section(heading: string): string {
	const start = README.indexOf(`\n## ${heading}\n`);
	assert.ok(start >= 0, `README.md has a "## ${heading}" section`);
	const end = README.indexOf("\n## ", start + 1);
	return README.slice(start, end < 0 ? undefined : end);
}

function shippedRails() {
	return readdirSync(join(ROOT, "rails"))
		.filter((name) => existsSync(join(ROOT, "rails", name, "rail.js")))
		.sort()
		.map((name) => {
			const rail = loadRail(join(ROOT, "rails", name), name);
			const skills = new Set(Object.values(rail.stations).flatMap((s: any) => s.skills ?? []));
			return { name, open: rail.modelInvocation, skills: skills.size };
		});
}

test("the README's table lists every shipped rail, whether the agent may start it and how many skills it needs", () => {
	const rows = section("The rails in this repo")
		.split("\n")
		.map((line) => line.match(/^\| `([^`]+)` \|.*\| (yes|no) \| (none|\d+) \|$/))
		.filter((m) => m !== null)
		.map((m) => ({ name: m[1], open: m[2] === "yes", skills: m[3] === "none" ? 0 : Number(m[3]) }))
		.sort((a, b) => a.name.localeCompare(b.name));
	assert.deepEqual(rows, shippedRails());
});

test("the README counts the open rails and names the closed ones", () => {
	const rails = shippedRails();
	const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
	const open = rails.filter((r) => r.open).length;
	const closed = rails.filter((r) => !r.open).map((r) => `\`${r.name}\``);
	const line = `${words[open][0].toUpperCase()}${words[open].slice(1)} of the ${words[rails.length]} shipped rails are open; ${closed.join(", ")} ${closed.length === 1 ? "is" : "are"} not.`;
	assert.ok(section("Use").includes(line), `README "Use" says: ${line}`);
});

test("the README names every folder Claude Code takes skills from, in the order the host reads them", () => {
	const host = readFileSync(join(ROOT, "src", "claude", "host.ts"), "utf8");
	assert.match(host, /join\(env\.project, "\.claude", "skills"\), join\(env\.home, "\.claude", "skills"\), \.\.\.pluginSkillDirs\(env\)/);
	assert.ok(section("Use").includes("Claude Code looks for `<name>/SKILL.md` in `<project>/.claude/skills`, `~/.claude/skills`, then the `skills/` folder of each installed plugin"));
});
