// Structure proof for the rfc rail. Usage: node check-rfc.mjs <file> <max words> <max summary words> <section>...
// Prints "ok: ..." and exits 0, or prints one problem per line and exits 1. Checks structure only, never quality:
// that is the lenses' job.
import { readFileSync } from "node:fs";

const [file, maxWordsArg, maxSummaryArg, ...sections] = process.argv.slice(2);
if (!file || !maxWordsArg || !maxSummaryArg || !sections.length) {
  console.log("usage: check-rfc.mjs <file> <max words> <max summary words> <section>...");
  process.exit(2);
}

const text = readFileSync(file, "utf8");
const prose = text.replace(/```[\s\S]*?```/g, "");
const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length;
const problems = [];

const h1 = prose.match(/^# RFC (\d{4}): .+$/m);
if (!h1) problems.push('title: first heading must be "# RFC NNNN: <title>"');
if (!/^Status: (Draft|Discussion)$/m.test(prose)) problems.push('header: missing "Status: Draft"');
for (const field of ["Author", "Date", "Deciders"]) {
  if (!new RegExp(`^${field}: \\S`, "m").test(prose)) problems.push(`header: missing "${field}: ..."`);
}

const found = [...prose.matchAll(/^## (.+?)\s*$/gm)].map((m) => ({ name: m[1], at: m.index }));
const body = (name) => {
  const i = found.findIndex((s) => s.name === name);
  if (i < 0) return null;
  const start = found[i].at + found[i].name.length + 3;
  return prose.slice(start, i + 1 < found.length ? found[i + 1].at : undefined);
};

const names = found.map((s) => s.name);
const missing = sections.filter((s) => !names.includes(s));
for (const s of missing) problems.push(`section missing: ## ${s}`);
const extra = names.filter((n) => !sections.includes(n));
for (const n of extra) problems.push(`section not in this size's template: ## ${n}`);
const order = names.filter((n) => sections.includes(n));
if (!missing.length && order.join("|") !== sections.join("|")) problems.push(`sections out of order: expected ${sections.join(", ")}`);
for (const s of sections) {
  const b = body(s);
  if (b !== null && words(b) === 0) problems.push(`section empty: ## ${s}`);
}

const summary = body("Summary");
if (summary !== null) {
  const n = words(summary);
  if (n > Number(maxSummaryArg)) problems.push(`summary too long: ${n} words, at most ${maxSummaryArg}`);
  if (n < 15) problems.push(`summary too short: ${n} words, say the decision, the recommendation and why`);
}

const problem = body("Problem");
if (problem !== null && /\b(we will|we should|we propose|the solution|should be replaced|switch to)\b/i.test(problem)) {
  problems.push("problem names a solution: move it to Options or Recommendation");
}

const options = body("Options");
if (options !== null) {
  const parts = options.split(/^### /m).slice(1);
  if (parts.length < 2) problems.push("options: at least two ### options");
  if (!parts[0]?.startsWith("Baseline:")) problems.push('options: the first option must be "### Baseline: <name>"');
  for (const part of parts) {
    const title = part.split("\n")[0].trim();
    if (!/^Pros:/m.test(part)) problems.push(`option without "Pros:": ${title}`);
    if (!/^Cons:[ \t]*(\S|\n[ \t]*[-*][ \t]+\S)/m.test(part)) problems.push(`option without a downside under "Cons:": ${title}`);
  }
}

const leftovers = prose.match(/\b(TODO|TBD|FIXME|XXX)\b|RFC NNNN|<the decision[^>]*>|<from the frame>|<name>/g);
if (leftovers) problems.push(`placeholders left: ${[...new Set(leftovers)].join(", ")}`);

const total = words(prose);
if (total > Number(maxWordsArg)) problems.push(`too long: ${total} words, at most ${maxWordsArg}. Cut, don't shrink`);

if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log(`ok: ${total} words, summary ${words(summary ?? "")} words, ${sections.length} sections`);
