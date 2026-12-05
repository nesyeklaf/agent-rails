# Epic: Baseline bench

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step [M8 Baseline bench](../../../ROADMAP.md#m8-baseline-bench), the pi half
- Outcome: the owner knows what a routine task costs today in pi, so every later claim is measured against something; it also tests the [leap-of-faith assumption](../../1-discover/assumptions.md) first.
- Stories, in order:
  1. [Bench harness](story-bench-harness.md)
  2. [Bench tasks and holdouts](story-bench-tasks.md)
  3. [Baseline in pi](story-bench-baseline-pi.md)
- Exit criteria: `bench/autopilot/` holds the baseline table for pi from at least three runs per task, three routine tasks and two holdouts, each judged by a check outside the rail.
