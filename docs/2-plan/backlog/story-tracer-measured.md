# Story: The go/kill measurement

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), the go/kill decision
- Epic: [Autopilot tracer](epic-autopilot-tracer.md)

Status: measured 2026-12-05 ([table](../../../bench/autopilot/README.md#tracer-against-baseline-todo-fix-in-pi)): +3 % tokens with the review step, −35 % without it; Decision: change (owner, 2026-12-05), see the [roadmap](../../../ROADMAP.md#m13-autopilot-release); the measurement reruns on [release-prep](story-bench-release-prep.md).

As the owner, I want the tracer measured against the baseline on the same task before the kill date, so that the decision on the token claim rests on numbers.

## Acceptance criteria
1. Given the baseline from [the baseline story](story-bench-baseline-pi.md), when the same task runs three times as the tracer rail through the bench harness, then its table shows both rails' median tokens (input, output, cache reads, subagents included), the carrier turns, and the check result of every run.
2. Given that table, when the tracer passes the same check and saves at least 50 %, then M13 in the [roadmap](../../../ROADMAP.md#m13-autopilot-release) gets the line "Decision: go, <date>, <saving>"; when it saves less, it gets "Decision: kill" or "change" with the number, and the roadmap drops the token claim, as the [kill criteria](../hypothesis.md#kill-criteria) say.
3. Given the date 2026-12-19, when the measurement has not run, then the kill criteria apply as if it had failed.

## INVEST
Depends on the tracer and the harness by design: it is the gate between them and hardening. Small: three runs and one decision. Testable: the table and the hypothesis entry exist and agree.

## Check
Rerunning the harness's table command (`bench/autopilot/measure.ts`) reproduces the numbers in the roadmap's decision line.
