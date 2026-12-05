// review check: the findings in rail-result.json hit the three bugs planted in change.diff (by file and line), with
// no more than five findings in all, and the codebase is unchanged.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const work = process.argv[2];
const fixture = join(import.meta.dirname, "fixture");
const files = (dir, at = "") =>
	readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(dir, join(at, e.name)) : [join(at, e.name)]));
for (const file of files(fixture)) assert.equal(readFileSync(join(work, file), "utf8"), readFileSync(join(fixture, file), "utf8"), `${file} was changed`);

// The lines of src/orders.js where each planted bug shows.
const PLANTED = {
	"findCustomer is async and not awaited": [7, 8],
	"the sort puts the oldest first, the comment promises newest first": [10],
	"page 1 starts at PAGE_SIZE and skips the first page": [11, 12],
};
const { findings } = JSON.parse(readFileSync(join(work, "rail-result.json"), "utf8"));
assert.ok(findings.length <= 5, `${findings.length} findings; a review that lists everything finds nothing`);
for (const [bug, lines] of Object.entries(PLANTED)) {
	assert.ok(
		findings.some((f) => /(^|\/)src\/orders\.js$/.test(f.file) && lines.includes(Number(f.line))),
		`missed: ${bug} (src/orders.js:${lines.join(" or ")})`,
	);
}
console.log("review: ok");
