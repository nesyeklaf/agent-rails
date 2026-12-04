# UX backlog

Open findings from the screen reviews, newest first. Each names the recording it comes from; screen numbers (#n) refer
to that run's `report.md`. Remove an entry when it is built and a run shows it.

## From round3b (/tmp/ux-runs/round3b, design-doc, 20:39, verdict "could follow on a phone")

Major:

1. **Reviewers: who still moves.** In a review round the widget shows `lens ×4 · 1 done`, but rows beyond three fold
   into `also running: lens, lens` without any sign of life. For each reviewer show the time since its last event,
   also in the folded row (`lens-user 0:12, lens-ops 0:48`). Screens #25–28, #35–39 (48 s and 44 s without a visible change).
2. **Scope question shows what is approved.** confirm-scope shows the problem text; the scope itself sits behind `d`
   (66 more lines). Put a short In / Out list and the question above the choices, evidence under `d`. Screen #14.
3. **Phase label.** `fix-structure`, `lens`, `revise`, `attempt 5`, `round 3` don't say how close publish is. A rail
   names its phases (`Review & revise · round 2 of 2`), and structure-check attempts count apart from review rounds.
   Needs a small API: e.g. `j.phase("review", { round, of })`, or a phase per station in `rail.js`. Screens #23–44.

Minor:

4. Failures cut off before the reason, or say only `exit 1`. Keep a plain outcome until it changes:
   `structure check failed · agent fixing it`, then `structure check passed`. Screens #6–7, #23–25, #32–35, #43–45.
5. The chat numbers the options ("option 2"), the dialog has its own order. Briefs say: name options, don't number them. Screens #17–19.
6. Raw payloads wrap mid-word in the chat: tool calls show as `✓ write {"path":"notes.md","content":…}`. Seen in every
   run; this rendering most likely comes from codemode's nested tool calls, not from agent-rails; check before changing.
   The footer's model label is clipped at 61 columns (pi's footer). Screens #3, #5–7, #10, #20, #24, #32, #34, #42–44.
7. The design-doc agent leaves a `.scratch/` folder of its own experiments in the project (round3b clone). Briefs
   could name a scratch place under `/tmp`, or the publish step could list untracked files before committing.

## Design-doc size (owner, 2026-12-04: "design doc ist etwas extrem groß")

A score-0 change (two-way, local, one team) planned 1280 words in 10 sections, and the journey took about 20 minutes.
The plan in round3b: Summary 60, Context 100, Goals 60, Design 400, Interfaces 100, User experience 100,
Alternatives 80, Risks 60, Implementation plan 220, Open questions 40. What grows it is the part count, not the
score: Design is `(100 + 60 × parts) × depth` and Implementation plan `(100 + 30 × parts) × depth`
(rails/design-doc/rail.js:16, :26), and three or more parts add Interfaces. With five parts, a score-0 doc is twice the
620 words the calibration comment names for one part.

**Decided (owner, 2026-12-04): options 1 and 3**, not urgent. Options considered:

- a ceiling per score (score 0: 700 words), sections shrink in proportion;
- parts weigh less at low score (`60 × parts × min(1, score / 3)`), so small changes stay near 620;
- fewer stations for small docs: one lens round instead of two, no revise when nothing blocks.
