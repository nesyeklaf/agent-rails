// @ts-check
// Rail: ux-ask. UX self-test of the question dialog, no model calls: described choices, long choices that shrink
// and open with d, and a comment. Run by ux/smoke.ts; not for real work.

const LONG = "This choice has a description long enough that the dialog must shorten it on a phone screen and offer d to read it in full.";

export default rail({
  description: "UX self-test of the question dialog (no model). Used by ux/smoke.ts, not for real work.",
  stations: {
    pick: ask("Pick a layout"),
    many: ask("Pick one of many"),
    note: ask("Confirm with a note"),
  },
  async run(j) {
    const pick = await j.ask("pick", {
      text: "Which layout should the widget use?",
      choices: [
        { label: "compact", description: "two lines above the editor" },
        { label: "roomy", description: "one line per running station" },
        { label: "stop", description: "end the test here" },
      ],
    });
    if (pick === "stop") return { pick };
    const many = await j.ask("many", {
      text: "Plan: 6 sections, 900 words.\n" + ["Summary 60", "Context 100", "Design 300", "Alternatives 80", "Risks 60", "Open questions 40"].map((s) => "- " + s).join("\n"),
      choices: ["first", "second", "third", "fourth", "fifth"].map((label) => ({ label, description: label + ": " + LONG })),
    });
    const note = await j.ask("note", { text: "Ready to write?", choices: [{ label: "ok", description: "go on" }, { label: "change", description: "go on with a note" }], comment: true });
    return { pick, many, note };
  },
});
