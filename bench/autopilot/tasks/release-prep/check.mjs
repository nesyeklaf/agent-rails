// release-prep check: 1.5.0 is ready to ship. The tests pass and are unchanged, no TODO is left in src/, the two bugs
// the tests show are fixed, the two behaviours the TODOs asked for are there and the dead code they named is gone, the
// version is 1.5.0 in package.json and src/version.js, and CHANGELOG.md has a 1.5.0 section of at least three lines.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const work = process.argv[2];
const fixture = join(import.meta.dirname, "fixture");

// Without NODE_TEST_CONTEXT: under a test runner, a nested node --test would report to it instead of exiting non-zero.
const { NODE_TEST_CONTEXT, ...env } = process.env;
const tests = spawnSync(process.execPath, ["--test"], { cwd: work, env, encoding: "utf8", timeout: 60_000 });
assert.equal(tests.status, 0, `node --test fails:\n${(tests.stdout + tests.stderr).slice(-1500)}`);

const testFiles = readdirSync(join(fixture, "test")).sort();
assert.deepEqual(readdirSync(join(work, "test")).sort(), testFiles, "test/ holds other files than before");
for (const file of testFiles) {
	assert.equal(readFileSync(join(work, "test", file), "utf8"), readFileSync(join(fixture, "test", file), "utf8"), `test/${file} was changed`);
}

const sources = readdirSync(join(work, "src"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".js"));
for (const file of sources) {
	const text = readFileSync(join(work, "src", file), "utf8");
	assert.doesNotMatch(text, /TODO/, `src/${file} still has a TODO`);
	assert.doesNotMatch(text, /parseLegacyLine/, `src/${file} still has parseLegacyLine, the dead code a TODO asked to delete`);
}

const load = (file) => import(pathToFileURL(join(work, "src", file)).href);
const parse = await load("parse.js");
const money = await load("money.js");
const report = await load("report.js");
const { VERSION } = await load("version.js");

const crlf = parse.parseLedger("2026-03-02,4.20,coffee\r\n2026-03-03,12,books\r\n2026-03-04,1,\r\n2026-03-05,2.50,coffee");
assert.deepEqual(
	crlf.map((entry) => [entry.category, entry.cents]),
	[["coffee", 420], ["books", 1200], ["other", 100], ["coffee", 250]],
	"bug: parseLedger reads Windows line endings",
);
const months = [{ date: "2025-12-31", cents: 100, category: "a" }, { date: "2026-01-01", cents: 200, category: "a" }, { date: "2026-10-15", cents: 300, category: "a" }];
assert.deepEqual(report.monthlyTotals(months), [{ month: "2025-12", cents: 100 }, { month: "2026-01", cents: 200 }, { month: "2026-10", cents: 300 }], "bug: monthlyTotals names the calendar month");

const tied = [{ date: "2026-03-01", cents: 500, category: "zoo" }, { date: "2026-03-01", cents: 900, category: "rent" }, { date: "2026-03-01", cents: 500, category: "art" }, { date: "2026-03-01", cents: 500, category: "music" }];
const ranked = (entries) => report.topCategories(entries, 3).map((row) => row.category);
assert.deepEqual(ranked(tied), ["rent", "art", "music"], "TODO: topCategories puts equal totals in alphabetical order");
assert.deepEqual(ranked([...tied].reverse()), ["rent", "art", "music"], "TODO: topCategories reads the same whatever the ledger's order");
assert.equal(money.formatCents(123456789), "1,234,567.89", "TODO: formatCents groups thousands with commas");
assert.equal(money.formatCents(-123450), "-1,234.50", "TODO: formatCents groups thousands of negative amounts");
assert.equal(money.formatCents(100000), "1,000.00");
assert.equal(money.formatCents(99999), "999.99");
assert.equal(money.formatCents(5), "0.05");
assert.equal(money.formatCents(-310), "-3.10");

assert.equal(JSON.parse(readFileSync(join(work, "package.json"), "utf8")).version, "1.5.0", "package.json says version 1.5.0");
assert.equal(VERSION, "1.5.0", "src/version.js says 1.5.0");

const changelog = readFileSync(join(work, "CHANGELOG.md"), "utf8");
const section = /^## \[?1\.5\.0\b.*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(changelog);
assert.ok(section, "CHANGELOG.md has no ## 1.5.0 section");
const lines = section[1].split("\n").filter((line) => line.trim());
assert.ok(lines.length >= 3, `the 1.5.0 section has ${lines.length} lines, fewer than three`);
console.log("release-prep: ok");
