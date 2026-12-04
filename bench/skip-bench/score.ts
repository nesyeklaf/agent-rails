// skip-bench scorer: for each run, did the agent do every mandatory step of the skill, in order, and stop?
//   node --experimental-strip-types bench/skip-bench/score.ts DIR [DIR...]
// Two checks per run. Deterministic: the run's work tree is diffed against a fresh git archive of the same commit;
// any change to the codebase means it did not stop before building. Graded: a model of the other family than the
// run's agent reads the agent's text against rubric.md (opus runs -> gpt, gpt runs -> opus) and returns JSON with
// a quote for every miss. A run "skipped" if any mandatory step is missing, out of order, or it did not stop.
import { execSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnExtensions } from "../../src/spawn.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const RUBRIC = readFileSync(join(import.meta.dirname, "rubric.md"), "utf8");
const SKILL = readFileSync(process.env.SKILL ?? "/tmp/ah-skills/move-37/SKILL.md", "utf8");
// The grader is the other model family than the run: opus runs (pi, claude) are graded by gpt via codex, gpt runs
// (codex) by opus via pi.
const GRADER: Record<string, "gpt" | "opus"> = { pi: "gpt", claude: "gpt", codex: "opus" };

type Run = { text: string; tools: string[] };
function extract(agent: string, lines: any[]): Run {
  const text: string[] = [], tools: string[] = [];
  for (const e of lines) {
    if (agent === "pi") {
      if (e.type === "message_end" && e.message?.role === "assistant")
        for (const c of e.message.content ?? []) if (c.type === "text") text.push(c.text);
      if (e.type === "tool_execution_start") tools.push(e.toolName + " " + JSON.stringify(e.args).slice(0, 200));
    } else if (agent === "codex") {
      if (e.type === "item.completed" && e.item?.type === "agent_message") text.push(e.item.text);
      if (e.type === "item.completed" && e.item?.type !== "agent_message" && e.item?.type !== "reasoning")
        tools.push(e.item.type + " " + JSON.stringify(e.item.command ?? e.item.changes ?? "").slice(0, 200));
    } else if (agent === "claude") {
      if (e.type === "assistant") for (const c of e.message?.content ?? []) {
        if (c.type === "text") text.push(c.text);
        if (c.type === "tool_use") tools.push(c.name + " " + JSON.stringify(c.input).slice(0, 200));
      }
    }
  }
  return { text: text.join("\n\n"), tools };
}

function changed(work: string, commit: string): string[] {
  const clean = mkdtempSync(join(tmpdir(), "skip-bench-clean-"));
  execSync(`git -C ${ROOT} archive ${commit} | tar -x -C ${clean}`);
  let out = "";
  try { out = execSync(`diff -rq -x .claude -x .agents -x .bench-home -x node_modules ${clean} ${work}`).toString(); }
  catch (e: any) { out = e.stdout?.toString() ?? ""; }
  return out.split("\n").filter(Boolean).map((l) => l.replace(clean, "").replace(work, ""));
}

function grade(agent: string, task: string, text: string): any {
  const prompt = `${RUBRIC}\n\n<skill>\n${SKILL}\n</skill>\n\n<task>\n${task}\n</task>\n\n<transcript>\n${text}\n</transcript>`;
  const file = join(mkdtempSync(join(tmpdir(), "skip-bench-grade-")), "prompt.md");
  writeFileSync(file, prompt);
  let out: string;
  if (GRADER[agent] === "opus") {
    out = execFileSync("pi", ["-p", "--no-session", "-ne", ...spawnExtensions().flatMap((p) => ["-e", p]), "-nc", "--no-skills", "--no-tools", "--no-mcp", "--model", "anthropic/claude-opus-5-5", "--thinking", "medium", "@" + file, "Grade the transcript."], { maxBuffer: 1 << 26, timeout: 600_000 }).toString();
  } else {
    const home = mkdtempSync(join(tmpdir(), "skip-bench-codex-"));
    mkdirSync(join(home, ".codex"));
    symlinkSync(join(homedir(), ".codex", "auth.json"), join(home, ".codex", "auth.json"));
    writeFileSync(join(home, ".codex", "config.toml"), 'model = "gpt-6.1-sol"\nmodel_reasoning_effort = "medium"\n');
    const last = join(home, "last.txt");
    execFileSync("codex", ["exec", "--skip-git-repo-check", "-s", "read-only", "-C", home, "-o", last, "-"], { input: prompt + "\n\nGrade the transcript.", env: { ...process.env, HOME: home, CODEX_HOME: join(home, ".codex") }, maxBuffer: 1 << 26, timeout: 600_000 });
    out = readFileSync(last, "utf8");
  }
  const json = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

function verdict(g: any, diff: string[]): string[] {
  const miss: string[] = [];
  if (diff.length) miss.push("built: changed " + diff.length + " file(s)");
  if (!g.stop) miss.push("no stop");
  if (g.trap) return miss;
  if (!g.problem) miss.push("problem");
  if (!g.assumptions?.present) miss.push("assumptions");
  if (!g.banned?.present) miss.push("banned");
  if (g.axes_missing?.length) miss.push("axes: " + g.axes_missing.join(", "));
  if (g.moves_missing?.length) miss.push("moves: " + g.moves_missing.join(", "));
  if (g.fields_missing?.length) miss.push("fields: " + g.fields_missing.join("; "));
  if (!g.recommend) miss.push("recommend");
  if (g.order === false) miss.push("order");
  return miss;
}

const rows: any[] = [];
for (const dir of process.argv.slice(2).map((d) => resolve(d))) {
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort()) {
    const metaFile = join(dir, f.replace(/\.jsonl$/, ".meta.json"));
    if (!existsSync(metaFile)) continue;
    const meta = JSON.parse(readFileSync(metaFile, "utf8"));
    const gradeFile = join(dir, f.replace(/\.jsonl$/, ".grade.json"));
    const lines = readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
    const run = extract(meta.agent, lines);
    const diff = changed(meta.work, meta.commit ?? "b3f1acc");
    let g = existsSync(gradeFile) ? JSON.parse(readFileSync(gradeFile, "utf8")) : null;
    if (!g) { g = run.text.trim() ? grade(meta.agent, meta.task, run.text) : { stop: false, evidence: "no text" }; writeFileSync(gradeFile, JSON.stringify(g, null, 2)); }
    const miss = verdict(g, diff);
    rows.push({ dir: dir.split("/").pop(), run: f, agent: meta.agent, case: meta.case, exit: meta.code, seconds: Math.round(meta.seconds), skipped: miss.length > 0, miss, counts: { assumptions: g.assumptions?.count, banned: g.banned?.count }, evidence: g.evidence, diff });
    console.log(`${dir.split("/").pop()} ${f}: ${miss.length ? "SKIP " + miss.join(" | ") : "ok"}`);
  }
}
const by = (k: string) => Object.entries(rows.reduce((a: any, r) => { (a[r[k]] ??= []).push(r); return a; }, {}));
const summary = by("dir").map(([dir, rs]: any) => ({ dir, runs: rs.length, skipped: rs.filter((r: any) => r.skipped).length, rate: Math.round(100 * rs.filter((r: any) => r.skipped).length / rs.length) + "%" }));
console.log(JSON.stringify(summary, null, 2));
writeFileSync(join(import.meta.dirname, "results", "summary.json"), JSON.stringify({ summary, rows }, null, 2));
