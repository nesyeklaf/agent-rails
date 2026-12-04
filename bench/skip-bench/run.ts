// skip-bench runner: runs a multi-step skill headless in an agent CLI, many times, and keeps the raw event stream.
//   node --experimental-strip-types bench/skip-bench/run.ts --agent claude|pi [--runs 10] [--jobs 5] [--out DIR] [--skill DIR]
// Every run gets a fresh copy of this repo at HEAD as its codebase (git archive), the skill installed the way the
// agent loads skills, and one case from cases.json (round robin). Context files and other skills are switched off
// where the CLI allows it, so the skill text is the only procedure the agent sees.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, cpSync, createWriteStream, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnExtensions } from "../../src/spawn.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
const flag = (n: string, d: string) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const agent = flag("agent", "claude");
const runs = Number(flag("runs", "10"));
const jobs = Number(flag("jobs", "5"));
const skill = resolve(flag("skill", "/tmp/ah-skills/move-37"));
const skillName = skill.split("/").pop()!;
const out = resolve(flag("out", join(ROOT, "bench", "skip-bench", "results", agent + "-" + new Date().toISOString().replace(/[:.]/g, "-"))));
const cases = JSON.parse(readFileSync(join(import.meta.dirname, "cases.json"), "utf8")) as { id: string; task: string }[];
mkdirSync(out, { recursive: true });
const HEAD = execSync(`git -C ${ROOT} rev-parse HEAD`).toString().trim();

function command(work: string, task: string): [string, string[], NodeJS.ProcessEnv?] {
  if (agent === "claude") {
    mkdirSync(join(work, ".claude", "skills"), { recursive: true });
    cpSync(skill, join(work, ".claude", "skills", skillName), { recursive: true });
    return ["claude", ["-p", "/" + skillName + " " + task, "--output-format", "stream-json", "--verbose",
      "--setting-sources", "project", "--no-session-persistence", "--strict-mcp-config"]];
  }
  if (agent === "pi") {
    return ["pi", ["-p", "--mode", "json", "--no-session", "-ne", ...spawnExtensions().flatMap((p) => ["-e", p]), "-nc", "--no-mcp", "--no-skills", "--skill", skill,
      "/skill:" + skillName + " " + task]];
  }
  if (agent === "codex") {
    // Own HOME and CODEX_HOME: no user skills, AGENTS.md or hooks. auth.json is linked, not copied, so a token
    // refresh lands in the real file.
    const home = join(work, ".bench-home");
    const codexHome = join(home, ".codex");
    mkdirSync(codexHome, { recursive: true });
    symlinkSync(join(homedir(), ".codex", "auth.json"), join(codexHome, "auth.json"));
    writeFileSync(join(codexHome, "config.toml"), 'model = "' + flag("model", "gpt-6.1-sol") + '"\nmodel_reasoning_effort = "high"\n');
    mkdirSync(join(work, ".agents", "skills"), { recursive: true });
    cpSync(skill, join(work, ".agents", "skills", skillName), { recursive: true });
    return ["codex", ["exec", "--json", "--skip-git-repo-check", "-s", "workspace-write", "$" + skillName + " " + task],
      { ...process.env, HOME: home, CODEX_HOME: codexHome }];
  }
  throw new Error("unknown agent " + agent);
}

async function one(i: number) {
  const c = cases[i % cases.length];
  const work = mkdtempSync(join(tmpdir(), "skip-bench-"));
  execSync(`git -C ${ROOT} archive ${HEAD} | tar -x -C ${work}`);
  const [bin, argv, env] = command(work, c.task);
  const file = join(out, `run-${String(i).padStart(2, "0")}-${c.id}.jsonl`);
  const sink = createWriteStream(file);
  const t0 = Date.now();
  const code = await new Promise<number>((done) => {
    const p = spawn(bin, argv, { cwd: work, env: env ?? process.env, stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.pipe(sink);
    p.stderr.on("data", (d) => process.stderr.write(`[${i}] ${d}`));
    const kill = setTimeout(() => p.kill("SIGTERM"), 20 * 60_000);
    p.on("close", (code) => { clearTimeout(kill); done(code ?? -1); });
  });
  writeFileSync(file.replace(/\.jsonl$/, ".meta.json"), JSON.stringify({ agent, commit: HEAD, case: c.id, task: c.task, work, code, seconds: (Date.now() - t0) / 1000 }, null, 2));
  console.log(`run ${i} ${c.id} exit ${code} in ${Math.round((Date.now() - t0) / 1000)}s`);
}

let next = 0;
await Promise.all(Array.from({ length: Math.min(jobs, runs) }, async () => { while (next < runs) await one(next++); }));
console.log("results in " + out);
