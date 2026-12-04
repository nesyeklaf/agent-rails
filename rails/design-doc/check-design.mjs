// Structure proof for the design-doc rail. Usage: node check-design.mjs <file> <max words> <section>=<max words>...
// Prints "ok: ..." and exits 0, or prints one problem per line and exits 1. Checks structure and size only, never
// quality: that is the lenses' job.
import { existsSync, readFileSync } from "node:fs";

const [file, maxWordsArg, ...pairs] = process.argv.slice(2);
if (!file || !maxWordsArg || !pairs.length) {
  console.log("usage: check-design.mjs <file> <max words> <section>=<max words>...");
  process.exit(2);
}
const budgets = pairs.map((pair) => {
  const at = pair.lastIndexOf("=");
  return { name: pair.slice(0, at), words: Number(pair.slice(at + 1)) };
});
const sections = budgets.map((b) => b.name);

if (!existsSync(file)) {
  console.log("file: no doc at " + file + " (relative to " + process.cwd() + "). Write the doc exactly there.");
  process.exit(1);
}
const text = readFileSync(file, "utf8");
const prose = text.replace(/```[\s\S]*?```/g, "");
const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length;
const problems = [];

if (!/^# Design: \S.*$/m.test(prose)) problems.push('title: first heading must be "# Design: <title>"');
if (!/^Status: (Draft|Review)$/m.test(prose)) problems.push('header: missing "Status: Draft"');
for (const field of ["Author", "Date"]) {
  if (!new RegExp("^" + field + ": \\S", "m").test(prose)) problems.push('header: missing "' + field + ': ..."');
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
for (const s of missing) problems.push("section missing: ## " + s);
for (const n of names.filter((n) => !sections.includes(n))) problems.push("section not in this doc's plan: ## " + n);
if (!missing.length && names.filter((n) => sections.includes(n)).join("|") !== sections.join("|")) problems.push("sections out of order: expected " + sections.join(", "));
for (const { name, words: max } of budgets) {
  const b = body(name);
  if (b === null) continue;
  const n = words(b);
  if (n === 0) problems.push("section empty: ## " + name);
  else if (n > max) problems.push("section too long: ## " + name + " has " + n + " words, at most " + max + ". Cut, don't shrink");
}

const summary = body("Summary");
if (summary !== null && words(summary) < 15) problems.push("summary too short: " + words(summary) + " words. Say what gets built, the approach and why");

const alternatives = body("Alternatives");
if (alternatives !== null) {
  const parts = alternatives.split(/^### /m).slice(1);
  if (!parts.length) problems.push("alternatives: at least one ### option that was not chosen");
  for (const part of parts) {
    if (!/^Why not:[ \t]*\S/m.test(part)) problems.push('alternative without "Why not:": ' + part.split("\n")[0].trim());
  }
}

const leftovers = prose.match(/\b(TODO|TBD|FIXME|XXX)\b|<title>/g);
if (leftovers) problems.push("placeholders left: " + [...new Set(leftovers)].join(", "));

const total = words(prose);
if (total > Number(maxWordsArg)) problems.push("too long: " + total + " words, at most " + maxWordsArg + ". Cut, don't shrink");

if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log("ok: " + total + " of " + maxWordsArg + " words, " + sections.length + " sections, summary " + words(summary ?? "") + " words");
