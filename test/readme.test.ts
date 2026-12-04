// The rail.js example at the top of README.md is real: it loads with the loader and runs both of its paths.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
