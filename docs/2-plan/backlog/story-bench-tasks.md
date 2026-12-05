# Story: Bench tasks and holdouts

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M8
- Epic: [Baseline bench](epic-baseline-bench.md)

Status: done 2026-12-05, commit 47c75ca, checked by `test/bench.test.ts`. Only todo-fix has run in real pi so far; the baseline story runs the other four.

As the owner, I want three routine tasks and two holdouts with a check outside the rail, fixed before any autopilot code exists, so that the comparison cannot be tuned to win.

## Acceptance criteria
1. Given the folder `bench/autopilot/tasks/`, when I list it, then it holds five tasks (find and fix TODOs after a question; the `rfc` discovery; a review; two holdouts), each with a fixture, a plain `drive` rail and a check command.
2. Given a task's check, when it runs on a known-correct result, then it exits 0; when it runs on a known-wrong result, then it exits non-zero. Both cases are fixtures.
3. Given a holdout task, when the tracer rails are written, then its rail and check stay unchanged; `bench/autopilot/README.md` says so and names the two holdouts.

## INVEST
Independent of the harness's code (checks run alone); small per task; testable through the fixtures.

## Check
`test/bench.test.ts` runs every task's check against its correct and wrong fixtures.
