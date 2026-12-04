// @ts-check
// Rail: be-delusional. Port of the be-delusional skill by Dan McAteer (github.com/DannyMac180/skills, MIT: NOTICE.md).
// The agent answers the four questions and rewrites the prompt in one station. Code checks what the skill only asked
// for (one or two levers, a concrete target, no fluff words, an invariant and a proof bar), then asks the owner before
// anything runs. "run" hands the prompt to the agent when the journey ends; "change" writes it again with the note.

const READ = ["read", "grep", "find", "ls", "bash"];
const FLUFF = /\b(world-class|dramatically|significantly|best-in-class|cutting-edge|state-of-the-art|seamless(ly)?|massively|robust)\b/i;
const CONCRETE = /\d|\b(every|all|each|zero|none|no)\b/i;

const Upgrade = {
  task: "text",
  ceiling: "text",
  levers: "(leap | subtract | systematize | prove)[]",
  target: "text",
  baseline: "text",
  invariant: "text",
  proof: "text",
  floor: "text",
  prompt: "text",
};

export default rail({
  description: "Push a task by an order of magnitude on the same axis (10x-100x, delete half, sweep every case, prove all invariants), locked to a hard invariant and a proof bar; rewrites the prompt and asks before running it. For 'be delusional', '10x this', 'push this way harder'.",
  modelInvocation: true,
  input: { task: "text?" },
  stations: {
    upgrade: drive("upgrade", { tools: READ, output: Upgrade }),
    run: ask("Run the delusional prompt?"),
  },
  async run(j, input) {
    let note = "";
    let up;
    for (let round = 0; round < 3; round++) {
      up = await gated(2, (gate) => j.drive("upgrade", { task: input.task ?? "", note: [note, gate].filter(Boolean).join("\n\n") }), problemsOf);
      if (!String(up.task ?? "").trim()) return { stopped: "No task: start it with /rail:be-delusional <task>." };
      const answer = await j.ask("run", {
        text: [`Lever: ${up.levers.join(" + ")} · target: ${up.target}`, `Invariant: ${up.invariant}`, `Honest floor: ${up.floor}`, "", up.prompt].join("\n"),
        choices: [
          { label: "run", description: "hand this prompt to the agent now" },
          { label: "change", description: "write it again with your note (n)" },
          { label: "stop", description: "end here; the prompt stays in the result" },
        ],
        comment: true,
      });
      const result = { task: up.task, target: up.target, prompt: up.prompt };
      if (answer.choice === "run") return { ...result, handoff: withNote(up.prompt, answer.comment) };
      if (answer.choice === "stop") return { ...result, note: answer.comment };
      note = `The owner read your last version and wants a change: ${answer.comment || "no note given; make it sharper"}\nLast prompt:\n${up.prompt}`;
    }
    return { task: up.task, prompt: up.prompt, stopped: "three rounds of changes; run the last prompt or start again" };
  },
});

function problemsOf(up) {
  if (!String(up.task ?? "").trim()) return [];
  const problems = [];
  if (up.levers.length < 1 || up.levers.length > 2) problems.push(`levers: pick one escalation mode, or two that reinforce each other (got ${up.levers.length})`);
  if (!CONCRETE.test(up.target)) problems.push("target: give a number (10x, 50% deleted, 0 left) or a universal scope (every, all)");
  if (!CONCRETE.test(up.prompt)) problems.push("prompt: carry the concrete target, with its number or universal scope");
  const fluff = `${up.target} ${up.prompt}`.match(FLUFF);
  if (fluff) problems.push(`no fluff words: "${fluff[0]}" says nothing measurable; replace it with a number or a check`);
  for (const key of ["ceiling", "baseline", "invariant", "proof", "floor", "prompt"]) if (!String(up[key] ?? "").trim()) problems.push(`${key} is empty`);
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
