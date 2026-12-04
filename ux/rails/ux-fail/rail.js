// @ts-check
// Rail: ux-fail. UX self-test of a failed journey, no model calls: one question, then a check that fails and ends
// the journey. Shows the failure receipt. Run by ux/smoke.ts; not for real work.

export default rail({
  description: "UX self-test of a failing journey (no model). Used by ux/smoke.ts, not for real work.",
  stations: {
    go: ask("Start the failing check?"),
    check: run(["ls", "no-such-file"]),
  },
  async run(j) {
    await j.ask("go", { text: "The next step runs a check that fails on purpose.", choices: [{ label: "run it", description: "the journey fails" }] });
    const result = await j.run("check");
    if (!result.ok) throw new Error("the check failed on purpose: " + result.stderr.trim());
    return { unexpected: "the check passed" };
  },
});
