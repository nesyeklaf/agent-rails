# Epic: Ship autopilot in pi

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), the pi half
- Outcome: other people can install autopilot in pi, and the README says what it saves with measured numbers.
- Stories: refined just in time, after the harden epic. The go/kill gate is in the [tracer epic](epic-autopilot-tracer.md). Scope known today:
  1. The three bench tasks rewritten with `tool` and `think`, one of them a shipped rail (the `rfc` discovery).
  2. `docs/authoring.md` explains the new station kinds; `RAILS_SPAWN_EXTENSIONS` goes where the subagent plugin covers it.
  3. CI green on the pushed branch, then release 0.3.0 by the [release rules](../../4-release/release.md).
- Exit criteria: the roadmap's [Now exit criteria](../../../ROADMAP.md#now).
