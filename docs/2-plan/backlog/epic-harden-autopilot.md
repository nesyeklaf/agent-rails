# Epic: Harden autopilot

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step [M12 Visibility](../../../ROADMAP.md#m12-visibility), and the invariants of the [roadmap](../../../ROADMAP.md#invariants-for-every-stage), in pi
- Outcome: the owner can trust a code-made call as much as one the model makes: each shows while it runs, and breaking an invariant on purpose turns the check red.
- Stories: refined just in time, when the tracer is done. Scope known today:
  1. Every code-made call shows in the progress widget and in `/rail log` with arguments, result and tokens (M12).
  2. A saboteur per invariant: break it on purpose, and `scripts/check.sh` goes red.
  3. A property test: random interrupts replay to the same state.
  4. The guards the [design doc](../rfcs/pi-rails-a-pi-extension-that-runs-skills-as-prog.md#implementation-plan) promised and nobody built: `rail_board` refuses a project rail pi does not trust, "a second journey is refused while one runs", and the doc check "the design doc names only code and tests that exist".
  5. Found in the wave-1 reviews (2026-12-05): pi writes no journal before the first chat message, so a crash in a fresh session that starts with a spawn or tool step leaves nothing to resume; a cache proof with pi-subagents loaded (`pnpm e2e` loads only rails); the 30 s wait for a `rail_step` turn is a guess; `docs/authoring.md` does not describe `tool` and `think` stations yet; `e2e` defaults to a pi in `../pi-env`, which no longer exists (set `PI_CLI`).
  6. Found in the release-prep fairness review (2026-12-05): the bench result files keep only token totals, so the README's split (turns, cost, think, spawn, review) is rebuilt from session files that are not committed: record station-level usage in the result; the plain rail's `test` and `todos` stations make the model copy failures and TODOs into structured fields, so a leaner plain rail (bash-grep output passed through, fewer fields) would cost less; the tracer's grep hands over only the first line of a two-line TODO; the two reviews differ in tools and context, and neither gets the diff; `check.mjs` accepts any three changelog lines and runs candidate code in its own process.
- Exit criteria: each invariant has a saboteur that turns the check red, and a UX recording shows each call of a bench run.
