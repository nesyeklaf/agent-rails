# Epic: Ship autopilot in pi

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), the pi half
- Outcome: other people can install autopilot in pi, and the README says what it saves with measured numbers.
- Stories: refined just in time, after the harden epic. Scope known today:
  1. The go/kill gate: the tracer against the M8 baseline, 3 runs each; the [kill criteria](../hypothesis.md#kill-criteria) decide.
  2. The three bench tasks rewritten with `tool` and `think`, one of them a shipped rail (the `rfc` discovery).
  3. `docs/authoring.md` explains the new station kinds; `RAILS_SPAWN_EXTENSIONS` goes where the subagent plugin covers it.
  4. CI green on the pushed branch, then release 0.3.0 by the [release rules](../../4-release/release.md).
- Exit criteria: the roadmap's [Now exit criteria](../../../ROADMAP.md#now).
