// Every station kind once, for the Claude Code self-test: plan, write, a command, a subagent review, the owner's pick, wrap.
export default rail({
  description: "Self-test: plan, write, verify, review, approve, wrap.",
  input: { topic: "text" },
  stations: {
    plan: drive("plan", { tools: ["read", "grep", "find", "ls"], output: { steps: "text[]" } }),
    write: drive("write", { tools: ["read", "write"], output: { path: "text" } }),
    verify: run(["sh", "-c", "test -s NOTES.md && wc -l < NOTES.md"]),
    review: spawn("review", { tools: ["read"], output: { ok: "bool", why: "text" } }),
    approve: ask("Ship the notes?"),
    wrap: drive("wrap", { tools: [] }),
  },
  async run(j, input) {
    const plan = await j.drive("plan", { topic: input.topic });
    const written = await j.drive("write", { steps: plan.steps });
    const verify = await j.run("verify");
    if (!verify.ok) return { failed: "verify", verify };
    const review = await j.spawn("review", { path: written.path });
    const answer = await j.ask("approve", { text: "Review says " + (review.ok ? "ok" : "not ok") + ": " + review.why, choices: [{ label: "ship", description: "keep NOTES.md as written and finish; nothing is committed or pushed" }, { label: "redo", description: "finish too, with a note that the notes need another pass" }] });
    const wrap = await j.drive("wrap", { answer });
    return { steps: plan.steps.length, lines: verify.stdout.trim(), review, answer, wrap };
  },
});
