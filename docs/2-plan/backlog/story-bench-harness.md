# Story: Bench harness

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M8
- Epic: [Baseline bench](epic-baseline-bench.md)

Status: done 2026-12-05, commit 47c75ca, checked by `test/bench.test.ts`. Criterion 1 ran with a stand-in pi for three runs and once in real pi (haiku, todo-fix, check passed).

As the owner, I want one command that runs a rail several times in pi and records tokens, time and an outside check per run, so that I can compare two rails on the same task.

## Acceptance criteria
1. Given a bench task with a rail and a check command, when I run `pnpm bench:autopilot --host pi --task todo-fix --runs 3`, then three JSON files appear under `bench/autopilot/results/pi/todo-fix/`, each with input, output, cache-read and cache-write tokens summed from the provider usage of every assistant message, subagent usage added, wall time, model, pi version and the check's exit code.
2. Given a run whose check exits non-zero, when the table is printed, then that run shows as failed and its tokens are not part of the task's median.
3. Given results for several tasks, when I run `pnpm bench:autopilot table`, then a Markdown table prints the median tokens and time per task and rail, with the number of passing runs.
4. Given the bench runs, when it starts pi, then it goes through RPC like `e2e/run.ts` in a fresh copy of the task's fixture, so no run sees another run's files.

## INVEST
Independent of the tracer; valuable alone as the measuring stick; small (one script and its parser); testable with recorded RPC events.

## Check
`test/bench.test.ts` feeds recorded pi RPC events and checks the summed usage and the table; one real run with haiku shows the files.
