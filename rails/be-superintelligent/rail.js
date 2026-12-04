// @ts-check
// Rail: be-superintelligent. Port of the be-superintelligent skill by Dan McAteer (github.com/DannyMac180/skills,
// MIT: NOTICE.md), after Addy Osmani's essay "Your Ambition is your Agent's Bottleneck". Three modes, as in the skill:
//   upgrade (default)  diagnose the rung, then the code divides the effort by 30; triage, play, anti-slop harness and
//                      an unscripted prompt; the owner decides before it runs
//   log                add a failed ambitious run to IMPOSSIBLE.md, or mark an entry solved or record another attempt
//   rerun              pick an OPEN entry, sharpen its prompt and check, and hand it over to run
// The mode comes from input.mode, or from a task that starts with "log" or "rerun". IMPOSSIBLE.md is written only by
// impossible.mjs, so its format stays exact.

const READ = ["read", "grep", "find", "ls", "bash"];

const Diagnosis = { task: "text", rung: "2x | 5x | 10x | 100x", anchor: "text", reflex: "text", effort_days: "number", effort_from: "text" };
const Blocker = [{ blocker: "text", action: "text" }];
const Plan = {
  real: Blocker,
  inherited: Blocker,
  verification: Blocker,
  plays: "(collapse | batching | funnel | kill-switch | competitor)[]",
  play: "text",
  harness: { spec: "text", rejection: "text[]", exposure: "text", signal: "text", kill: "text?" },
  missing: "text[]",
  prompt: "text",
};
const Log = {
  action: "new | solved | attempt",
  entry: "text?",
  title: "text?",
  diagnosis: "underspecified | missing-check | model-ceiling?",
  model: "text",
  goal: "text?",
  prompt: "text?",
  context: "text?",
  failing_check: "text?",
  next_try: "text?",
  note: "text?",
};
const Sharpened = { prompt: "text", check: "text", sharper: "text" };

const CHOICES = [
  { label: "run", description: "hand this prompt to the agent now" },
  { label: "change", description: "write it again with your note (n)" },
  { label: "stop", description: "end here; the prompt stays in the result" },
];

export default rail({
  description: "Break dual conservatism on a task, plan or roadmap: place it on the 2x-100x ladder, divide the effort by 30 and sort the blockers, pick a play, design the 4-layer anti-slop harness, write an unscripted goal + guardrails + definition-of-done prompt. Modes: upgrade (default), log (IMPOSSIBLE.md), rerun (an open entry).",
  modelInvocation: true,
  input: { task: "text?", mode: "upgrade | log | rerun?" },
  stations: {
    diagnose: drive("diagnose", { tools: READ, output: Diagnosis }),
    upgrade: drive("upgrade", { tools: READ, output: Plan }),
    run: ask("Run the superintelligent prompt?"),
    list: run(["node", "$rail/impossible.mjs", "list"]),
    log: drive("log", { tools: READ, output: Log }),
    write: run(["node", "$rail/impossible.mjs", "write"]),
    pick: ask("Which entry to rerun?"),
    sharpen: drive("sharpen", { tools: READ, output: Sharpened }),
  },
  async run(j, input) {
    const said = String(input.task ?? "").trim();
    const prefix = said.match(/^(log|rerun)\b[:\s]*/i);
    const mode = input.mode ?? (prefix ? prefix[1].toLowerCase() : "upgrade");
    const task = prefix && !input.mode ? said.slice(prefix[0].length) : said;
    if (mode === "log") return logMode(j, task);
    if (mode === "rerun") return rerunMode(j, task);
    return upgradeMode(j, task);
  },
});

async function upgradeMode(j, task) {
  let note = "";
  let plan;
  for (let round = 0; round < 3; round++) {
    const diag = await gated(2, (gate) => j.drive("diagnose", { task, note: [note, gate].filter(Boolean).join("\n\n") }), diagnoseProblems);
    if (!diag.task.trim()) return { stopped: "No task: start it with /rail:be-superintelligent <task, plan or roadmap>." };
    const target = divide(diag.effort_days);
    plan = await gated(2, (gate) => j.drive("upgrade", { diagnosis: diag, target, note: [note, gate].filter(Boolean).join("\n\n") }), planProblems);
    const answer = await j.ask("run", {
      text: [
        `Rung: ${diag.rung} · ${diag.effort_days} days ÷ 30 → ${target}`,
        `Play: ${plan.plays.join(" + ")} · real constraints: ${plan.real.length}, inherited: ${plan.inherited.length}, verification: ${plan.verification.length}`,
        `Checks to build first: ${plan.missing.join("; ") || "none missing"}`,
        "",
        plan.prompt,
      ].join("\n"),
      choices: CHOICES,
      comment: true,
    });
    const result = { task: diag.task, rung: diag.rung, target, prompt: plan.prompt };
    if (answer.choice === "run") return { ...result, handoff: withNote(plan.prompt, answer.comment) };
    if (answer.choice === "stop") return { ...result, note: answer.comment };
    note = `The owner read your last version and wants a change (the rung, the constraints or the prompt): ${answer.comment || "no note given; make it sharper"}\nLast prompt:\n${plan.prompt}`;
  }
  return { prompt: plan.prompt, stopped: "three rounds of changes; run the last prompt or start again" };
}

async function logMode(j, task) {
  const before = await listed(j);
  const date = await j.today();
  for (let i = 0; i < 2; i++) {
    const log = await gated(2, (note) => j.drive("log", { task, entries: before.entries.map(({ text, ...e }) => e), note }), (v) => logProblems(v, before.entries));
    const wrote = await j.run("write", [JSON.stringify({ ...log, date })]);
    if (wrote.ok) {
      const { title } = JSON.parse(wrote.stdout);
      const fastest =
        log.action !== "new" ? undefined : log.diagnosis === "model-ceiling" ? "wait for the next model, then rerun the entry" : "fix the spec or add the missing check now; that turns it green, not a new model";
      return { path: "IMPOSSIBLE.md", action: log.action, title, diagnosis: log.diagnosis, fastest };
    }
    task = `${task}\n\nWriting the entry failed: ${wrote.stderr.trim()}`;
  }
  throw new Error("IMPOSSIBLE.md could not be written; see the last write step in /rail log");
}

async function rerunMode(j, task) {
  const { exists, entries } = await listed(j);
  if (!exists) return { stopped: "There is no IMPOSSIBLE.md here yet. The log mode starts one after the next ambitious run that hits a wall." };
  const open = entries.filter((e) => e.status === "OPEN");
  if (!open.length) return { stopped: `IMPOSSIBLE.md has no OPEN entries (${entries.length} solved).` };
  const named = task ? open.filter((e) => e.title.toLowerCase().includes(task.toLowerCase())) : [];
  let entry = named.length === 1 ? named[0] : open.length === 1 ? open[0] : undefined;
  if (!entry) {
    const title = await j.ask("pick", {
      text: `${open.length} OPEN entries in IMPOSSIBLE.md.${task ? ` None matches "${task}" alone.` : ""}`,
      choices: [...open.map((e) => ({ label: e.title, description: `${e.date} · ${e.diagnosis} · next: ${e.next_try}` })), { label: "stop", description: "end here" }],
    });
    if (title === "stop") return { stopped: "no entry chosen" };
    entry = open.find((e) => e.title === title);
  }
  let note = "";
  let sharp;
  for (let round = 0; round < 3; round++) {
    sharp = await gated(2, (gate) => j.drive("sharpen", { entry: entry.text, note: [note, gate].filter(Boolean).join("\n\n") }), (s) => (s.check.trim() && s.sharper.trim() ? [] : ["check and sharper must not be empty"]));
    const answer = await j.ask("run", { text: [`Entry: ${entry.title} (${entry.diagnosis})`, `Sharper than last time: ${sharp.sharper}`, `Check: ${sharp.check}`, "", sharp.prompt].join("\n"), choices: CHOICES, comment: true });
    const result = { entry: entry.title, check: sharp.check, prompt: sharp.prompt };
    if (answer.choice === "stop") return { ...result, note: answer.comment };
    if (answer.choice === "run") {
      const after = `Afterwards, run the check (${sharp.check}) and record the outcome for the entry "${entry.title}" in IMPOSSIBLE.md: start the rail be-superintelligent with mode "log" and say whether it is solved (what unlocked it) or still failing (the observed delta).`;
      return { ...result, handoff: `${withNote(sharp.prompt, answer.comment)}\n\n${after}` };
    }
    note = `The owner wants a change: ${answer.comment || "no note given; make it sharper"}\nLast prompt:\n${sharp.prompt}`;
  }
  return { entry: entry.title, prompt: sharp.prompt, stopped: "three rounds of changes; run the last prompt or start again" };
}

async function listed(j) {
  const out = await j.run("list");
  if (!out.ok) throw new Error(`reading IMPOSSIBLE.md failed: ${out.stderr.trim()}`);
  return JSON.parse(out.stdout);
}

// The ÷30 forcing function: 90 days → 3 days; 3 weeks → under a day; 1 week → about 2 working hours (8-hour days).
function divide(days) {
  const d = days / 30;
  if (d >= 1) return `${Math.round(d * 10) / 10} days`;
  const hours = Math.max(1, Math.round(d * 8));
  return `${hours} working hour${hours === 1 ? "" : "s"}`;
}

function diagnoseProblems(d) {
  if (!d.task.trim()) return [];
  const problems = [];
  if (!(d.effort_days > 0)) problems.push("effort_days: give the stated or implied effort in days, more than 0");
  for (const key of ["anchor", "reflex", "effort_from"]) if (!d[key].trim()) problems.push(`${key} is empty`);
  return problems;
}

function planProblems(p) {
  const problems = [];
  if (p.plays.length < 1 || p.plays.length > 2) problems.push(`plays: pick the sharpest play, or two combined (got ${p.plays.length})`);
  if (p.real.length + p.inherited.length + p.verification.length < 3) problems.push("triage: sort at least three blockers into the piles; ask what would have to be true to hit the date");
  if (!p.harness.rejection.length) problems.push("harness.rejection: name the exact tests, evals, checks or budgets that reject bad output");
  for (const key of ["spec", "exposure", "signal"]) if (!p.harness[key].trim()) problems.push(`harness.${key} is empty`);
  if (p.plays.some((x) => x === "funnel" || x === "kill-switch") && !String(p.harness.kill ?? "").trim()) problems.push("harness.kill: an experiment needs its success threshold and a default kill date");
  if (!/step 0/i.test(p.prompt)) problems.push('prompt: start with "Step 0: verification harness first" and the checks to build or confirm green');
  if (!/definition of done/i.test(p.prompt)) problems.push('prompt: say the "Definition of Done" with its objective evidence');
  if (!/IMPOSSIBLE\.md/.test(p.prompt)) problems.push("prompt: carry the honest wall protocol: stop and log to IMPOSSIBLE.md with the root cause");
  return problems;
}

function logProblems(v, entries) {
  const problems = [];
  if (v.action === "new") {
    if (!v.diagnosis) problems.push("diagnosis: underspecified, missing-check or model-ceiling");
    for (const key of ["title", "goal", "prompt", "failing_check", "next_try"]) if (!String(v[key] ?? "").trim()) problems.push(`${key} is empty`);
    if (entries.some((e) => e.title.toLowerCase() === String(v.title ?? "").trim().toLowerCase())) problems.push("title: an entry of that title exists; use solved or attempt for it");
  } else {
    if (!entries.some((e) => e.title.toLowerCase() === String(v.entry ?? "").trim().toLowerCase())) problems.push(`entry: one of the existing titles: ${entries.map((e) => e.title).join(" | ") || "there are none, so use new"}`);
    if (!String(v.note ?? "").trim()) problems.push(v.action === "solved" ? "note: what unlocked it" : "note: the observed delta since the last attempt");
  }
  return problems;
}

function withNote(prompt, comment) {
  return comment ? `${prompt}\n\nOwner's note: ${comment}` : prompt;
}

async function gated(max, attempt, problemsOf) {
  let note = "";
  for (let i = 0; i < max; i++) {
    const value = await attempt(note);
    const problems = problemsOf(value);
    if (!problems.length) return value;
    note = `The rail checked your last answer and sent it back. Fix these, then submit again:\n- ${problems.join("\n- ")}`;
  }
  throw new Error(`gate still failing after ${max} tries:\n${note}`);
}
