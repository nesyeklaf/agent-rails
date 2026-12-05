# Epic: Autopilot tracer

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), steps [M9 Tool primitive](../../../ROADMAP.md#m9-tool-primitive), [M10 Think primitive](../../../ROADMAP.md#m10-think-primitive) and spawn through the subagent plugin from [M6](../../../ROADMAP.md#m6-close-1x), in pi
- Outcome: one rail runs end to end in real pi with code-made `tool`, `think` and `spawn` steps next to `ask` and `drive`, under pi's guards: a tracer bullet through every layer, kept as production code.
- Decisions: [ADR-0002](../decisions/0002-tool-and-think-are-station-kinds.md), [ADR-0003](../decisions/0003-rail-step-is-a-lease.md), [ADR-0004](../decisions/0004-spawn-picks-its-adapter-at-session-start.md)
- Stories:
  1. [`tool` station](story-tool-station.md)
  2. [`think` station](story-think-station.md)
  3. [`spawn` through pi-subagents](story-spawn-through-subagents.md)
  4. [The tracer rail end to end](story-tracer-rail.md)
  5. [The go/kill measurement](story-tracer-measured.md)
- Exit criteria: the contract tests of stories 1 to 4 are green in `scripts/check.sh`, the tracer rail runs in real pi, `pnpm e2e` shows the prompt cache unchanged, and the tracer is measured against the M8 baseline before 2026-12-19 ([kill criteria](../hypothesis.md#kill-criteria)).
