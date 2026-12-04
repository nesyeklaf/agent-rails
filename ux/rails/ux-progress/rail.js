// @ts-check
// Rail: ux-progress. UX self-test of the progress widget in about two minutes: a drive with tools, a check that
// fails and its fix (a failure outcome, then round 2), four parallel spawns (more than the widget shows), a second
// smaller round, a last question, and the receipt. Run by ux/smoke.ts; not for real work.

export default rail({
  description: "UX self-test of the progress widget. Used by ux/smoke.ts, not for real work.",
  input: { topic: "text?" },
  stations: {
    note: drive("note", { tools: ["write"], output: { lines: "number" } }),
    check: run(["grep", "-qx", "ok"]),
    fix: drive("fix", { tools: ["read", "edit", "write"] }),
    lens: spawn("lens", { tools: ["read"], output: { word: "text" } }),
    keep: ask("Keep the note?"),
  },
  async run(j, input) {
    const path = "notes.md";
    await j.drive("note", { path, topic: input.topic ?? "a progress widget" });
    let checked = await j.run("check", [path]);
    for (let i = 0; !checked.ok && i < 2; i++) {
      await j.drive("fix", { path, problem: "no line in " + path + " is exactly: ok" });
      checked = await j.run("check", [path]);
    }
    if (!checked.ok) throw new Error("the check still fails after two fixes");
    const first = await Promise.all(["clear", "short", "true", "kind"].map((angle) => j.spawn("lens", { path, angle })));
    const second = await Promise.all(["clear", "short"].map((angle) => j.spawn("lens", { path, angle })));
    const keep = await j.ask("keep", {
      text: "The lenses said: " + [...first, ...second].map((r) => r.word).join(", "),
      choices: [{ label: "keep", description: "leave notes.md" }, { label: "drop", description: "the test ends the same way" }],
    });
    return { path, kept: keep === "keep", rounds: 2, words: [...first, ...second].map((r) => r.word).join(" ") };
  },
});
