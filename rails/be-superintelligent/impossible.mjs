// IMPOSSIBLE.md in the working directory, in the format of the be-superintelligent skill.
//   node impossible.mjs list          prints {"exists":bool,"entries":[{date,title,status,diagnosis,...,text}]}
//   node impossible.mjs write JSON    action "new" appends an entry; "solved" and "attempt" update one by its title
// The rail's agent only supplies the fields, so the file keeps one exact format that list can read back.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const FILE = "IMPOSSIBLE.md";
const HEADER = `# IMPOSSIBLE.md

Empirical log of ambitious tasks the agent tried and failed to pass under real
verification. Re-run entries as checks, prompts, and models improve.

---
`;
const HEAD = /^## \[(\d{4}-\d{2}-\d{2})\] (.+)$/;
const DIAGNOSES = ["underspecified", "missing-check", "model-ceiling"];

function parse(text) {
  const lines = text.split("\n");
  const entries = [];
  lines.forEach((line, i) => {
    const m = line.match(HEAD);
    if (m) entries.push({ date: m[1], title: m[2].trim(), start: i, end: lines.length });
  });
  entries.forEach((e, k) => (e.end = k + 1 < entries.length ? entries[k + 1].start : lines.length));
  for (const e of entries) {
    const body = lines.slice(e.start, e.end).join("\n");
    const field = (name) => body.match(new RegExp(`^- \\*\\*${name}:\\*\\* *(.*)$`, "m"))?.[1].replace(/`/g, "").trim() ?? "";
    Object.assign(e, { status: field("Status"), diagnosis: field("Diagnosis"), goal: field("Goal"), failing_check: field("Failing check"), next_try: field("Next time, try"), text: body.trim() });
  }
  return { lines, entries };
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [command, arg] = process.argv.slice(2);
const text = existsSync(FILE) ? readFileSync(FILE, "utf8") : "";

if (command === "list") {
  const { entries } = parse(text);
  console.log(JSON.stringify({ exists: Boolean(text), entries: entries.map(({ start, end, ...e }) => e) }));
} else if (command === "write") {
  let v;
  try {
    v = JSON.parse(arg ?? "");
  } catch {
    fail("write needs one JSON argument");
  }
  const one = (s) => String(s ?? "").replace(/\s*\n\s*/g, " ").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date ?? "")) fail("date must be YYYY-MM-DD");
  if (v.action === "new") {
    if (!DIAGNOSES.includes(v.diagnosis)) fail(`diagnosis must be one of ${DIAGNOSES.join(", ")}`);
    for (const key of ["title", "goal", "prompt", "failing_check", "next_try"]) if (!one(v[key])) fail(`${key} is empty`);
    if (parse(text).entries.some((e) => e.title.toLowerCase() === one(v.title).toLowerCase())) fail(`an entry "${one(v.title)}" exists already: use solved or attempt`);
    const quote = String(v.prompt).trim().split("\n").map((l) => `  > ${l}`.trimEnd()).join("\n");
    const entry = [
      `## [${v.date}] ${one(v.title)}`,
      "",
      "- **Status:** `OPEN`",
      `- **Diagnosis:** \`${v.diagnosis}\``,
      `- **Model / Harness:** ${one(v.model) || "unknown"}`,
      `- **Goal:** ${one(v.goal)}`,
      "- **Prompt used:**",
      quote,
      `- **Context:** ${one(v.context) || "none given"}`,
      `- **Failing check:** ${one(v.failing_check)}`,
      `- **Next time, try:** ${one(v.next_try)}`,
    ].join("\n");
    const base = text ? text.replace(/\s*$/, "\n") : HEADER;
    writeFileSync(FILE, `${base}\n${entry}\n`);
  } else if (v.action === "solved" || v.action === "attempt") {
    const { lines, entries } = parse(text);
    const e = entries.find((x) => x.title.toLowerCase() === one(v.entry).toLowerCase());
    if (!e) fail(`no entry titled "${one(v.entry)}"; titles: ${entries.map((x) => x.title).join(" | ") || "none"}`);
    if (!one(v.note)) fail("note is empty");
    let last = e.end - 1;
    while (last > e.start && !lines[last].trim()) last--;
    const model = one(v.model) || "unknown";
    const added = v.action === "solved" ? `- **Solved on:** ${v.date}, ${model}: ${one(v.note)}` : `- **Attempt [${v.date}]:** ${model}: ${one(v.note)}`;
    lines.splice(last + 1, 0, added);
    if (v.action === "solved") for (let i = e.start; i <= last; i++) if (/^- \*\*Status:\*\*/.test(lines[i])) lines[i] = "- **Status:** `SOLVED`";
    writeFileSync(FILE, lines.join("\n"));
    v.title = e.title;
  } else fail("action must be new, solved or attempt");
  console.log(JSON.stringify({ path: FILE, action: v.action, title: one(v.title) }));
} else fail("usage: impossible.mjs list | write JSON");
