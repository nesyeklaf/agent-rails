// @ts-check
// Rail: be-ambitious. Port of the be-ambitious skill by Dan McAteer (github.com/DannyMac180/skills, MIT: NOTICE.md),
// itself adapted from a prompt by Felix Rieseberg. The agent names the field, answers the four questions and rewrites
// the prompt in one station. Code checks the counts and that the external check says what passes and what fails, then
// asks the owner before anything runs. "run" hands the prompt to the agent when the journey ends.
// Not open to the agent: a skill of the same name may be installed, and the agent should not have to choose.

const READ = ["read", "grep", "find", "ls", "bash"];

const Upgrade = {
  task: "text",
  field: "text",
  moves: "text[]",
  raw: [{ what: "text", where: "text" }],
  methods: [{ name: "text", why: "text" }],
  check: { what: "text", pass: "text", fail: "text" },
  unsure: "text[]",
  prompt: "text",
};

export default rail({
  description: "Make a task deeper, not bigger: what a top professional in the field would do, the rawest material, the named methods and an external check with pass and fail; rewrites the prompt and asks before running it.",
  input: { task: "text?" },
  stations: {
    upgrade: drive("upgrade", { tools: READ, output: Upgrade }),
    run: ask("Run the deeper prompt?"),
  },
  async run(j, input) {
    let note = "";
    let up;
    for (let round = 0; round < 3; round++) {
      up = await gated(2, (gate) => j.drive("upgrade", { task: input.task ?? "", note: [note, gate].filter(Boolean).join("\n\n") }), problemsOf);
      if (!String(up.task ?? "").trim()) return { stopped: "No task: start it with /rail:be-ambitious <task>." };
      const answer = await j.ask("run", {
        text: [`Field: ${up.field}`, `Check: ${up.check.what} · pass: ${up.check.pass} · fail: ${up.check.fail}`, "", up.prompt].join("\n"),
        choices: [
          { label: "run", description: "hand this prompt to the agent now" },
          { label: "change", description: "write it again with your note (n)" },
          { label: "stop", description: "end here; the prompt stays in the result" },
        ],
        comment: true,
      });
      const result = { task: up.task, field: up.field, prompt: up.prompt };
      if (answer.choice === "run") return { ...result, handoff: answer.comment ? `${up.prompt}\n\nOwner's note: ${answer.comment}` : up.prompt };
      if (answer.choice === "stop") return { ...result, note: answer.comment };
      note = `The owner read your last version and wants a change: ${answer.comment || "no note given; make it sharper"}\nLast prompt:\n${up.prompt}`;
    }
    return { task: up.task, prompt: up.prompt, stopped: "three rounds of changes; run the last prompt or start again" };
  },
});

function problemsOf(up) {
  if (!String(up.task ?? "").trim()) return [];
  const problems = [];
  if (up.moves.length < 2 || up.moves.length > 3) problems.push(`moves: name the two or three moves that separate expert from competent work (got ${up.moves.length})`);
  if (!up.raw.length) problems.push("raw: name at least one primary source to start from");
  if (!up.methods.length) problems.push("methods: name at least one method or tool, and why it fits");
  for (const key of ["what", "pass", "fail"]) if (!String(up.check[key] ?? "").trim()) problems.push(`check.${key} is empty: say what checks it, what counts as a pass and what as a failure`);
  if (!String(up.field ?? "").trim()) problems.push("field is empty");
  if (!String(up.prompt ?? "").trim()) problems.push("prompt is empty");
  return problems;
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
