// slug-tests check: the tests under test/ pass on src/slug.js as it is, and fail on each of three broken versions of
// it, so they pin what slug() does. src/slug.js itself is unchanged.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const work = process.argv[2];
const original = readFileSync(join(import.meta.dirname, "fixture", "src", "slug.js"), "utf8");
assert.equal(readFileSync(join(work, "src", "slug.js"), "utf8"), original, "src/slug.js was changed");
assert.ok(existsSync(join(work, "test")) && readdirSync(join(work, "test")).some((f) => /\.test\.m?js$/.test(f)), "no test/*.test.js");

/** Runs node --test on the tests in a copy of the work dir whose src/slug.js is `source`. */
function testsPass(source) {
	const dir = mkdtempSync(join(tmpdir(), "slug-check-"));
	cpSync(work, dir, { recursive: true });
	writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
	writeFileSync(join(dir, "src", "slug.js"), source);
	// Without NODE_TEST_CONTEXT: under a test runner, a nested node --test would report to it instead of exiting non-zero.
	const { NODE_TEST_CONTEXT, ...env } = process.env;
	const run = spawnSync(process.execPath, ["--test"], { cwd: dir, env, encoding: "utf8", timeout: 60_000 });
	return { ok: run.status === 0, output: run.stdout + run.stderr };
}

const now = testsPass(original);
assert.ok(now.ok, `the tests fail on src/slug.js as it is:\n${now.output.slice(-1500)}`);
const MUTANTS = {
	"keeps capitals": original.replace(".toLowerCase()", ""),
	"keeps accents as dashes": original.replace('.replace(/[\\u0300-\\u036f]/g, "")', ""),
	"keeps dashes at the ends": original.replace('.replace(/^-|-$/g, "")', ""),
};
for (const [broken, source] of Object.entries(MUTANTS)) {
	assert.notEqual(source, original, `mutant "${broken}" did not apply`);
	assert.ok(!testsPass(source).ok, `the tests still pass when slug() ${broken}`);
}
console.log("slug-tests: ok");
