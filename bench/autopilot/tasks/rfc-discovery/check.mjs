// rfc-discovery check: the findings in rail-result.json cite real lines of the codebase as `path:line`, the cited lines
// hold the facts a decider needs (412 mails lost, the queue in memory, one node), and the codebase is unchanged.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const work = process.argv[2];
const fixture = join(import.meta.dirname, "fixture");
const files = (dir, at = "") =>
	readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(dir, join(at, e.name)) : [join(at, e.name)]));
for (const file of files(fixture)) assert.equal(readFileSync(join(work, file), "utf8"), readFileSync(join(fixture, file), "utf8"), `${file} was changed`);

const found = JSON.parse(readFileSync(join(work, "rail-result.json"), "utf8"));
assert.ok(found.facts.length >= 3, "at least three facts");
assert.ok(found.numbers.length >= 2, "at least two numbers");
assert.ok(found.stakeholders.length >= 1, "at least one stakeholder");

/** The lines a source cites, as `path:line` or `path:from-to`; every source must cite at least one real line. */
function cited(source) {
	const refs = [...source.matchAll(/([\w./-]+\.\w+):(\d+)(?:-(\d+))?/g)];
	assert.ok(refs.length, `source "${source}" cites no path:line`);
	return refs.flatMap(([, path, from, to]) => {
		assert.ok(existsSync(join(work, path)), `source "${source}" cites ${path}, which does not exist`);
		const lines = readFileSync(join(work, path), "utf8").split("\n");
		const last = Number(to ?? from);
		assert.ok(Number(from) >= 1 && last <= lines.length, `source "${source}" cites lines ${path} does not have`);
		return lines.slice(Number(from) - 1, last);
	});
}

const lines = [...found.facts, ...found.numbers].flatMap((item) => cited(item.source));
assert.ok(lines.some((line) => /412/.test(line)), "a finding cites the line with the 412 lost mails");
assert.ok(lines.some((line) => /memory/.test(line)), "a finding cites a line saying the queue is in memory");
assert.ok(lines.some((line) => /"nodes": 1|One instance/.test(line)), "a finding cites a line saying there is one node");
assert.ok(found.numbers.some((n) => /412/.test(n.value)), "412 lost mails is one of the numbers");
console.log("rfc-discovery: ok");
