# Epic: Harden autopilot

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step [M12 Visibility](../../../ROADMAP.md#m12-visibility), and the invariants of the [roadmap](../../../ROADMAP.md#invariants-for-every-stage), in pi
- Outcome: the owner can trust a code-made call as much as one the model makes: each shows while it runs, and breaking an invariant on purpose turns the check red.
- Stories: refined just in time, when the tracer is done. Scope known today:
  1. Every code-made call shows in the progress widget and in `/rail log` with arguments, result and tokens (M12).
  2. A saboteur per invariant: break it on purpose, and `scripts/check.sh` goes red.
  3. A property test: random interrupts replay to the same state.
  4. The guards the [design doc](../rfcs/pi-rails-a-pi-extension-that-runs-skills-as-prog.md#implementation-plan) promised and nobody built: `rail_board` refuses a project rail pi does not trust, "a second journey is refused while one runs", and the doc check "the design doc names only code and tests that exist".
- Exit criteria: each invariant has a saboteur that turns the check red, and a UX recording shows each call of a bench run.
