# Story: Bench rules and usage per station

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release)
- Epic: [SDLC bench](epic-sdlc-bench.md)

Status: done 2026-12-05, commits `7973198`, `344ba12`, `3b4260c`, `0850cd1`, `e9bbc37`, checked by three gpt-6.2-sol review rounds and by the lead rerunning the round-3 repros on the committed results (a conflicting copy shows `conflicting copies`; a copy with another start time or a backfilled session id leaves release-prep at 71.8 %). The table guards against honest mistakes, not forged files (bench README).

As the owner, I want the bench to enforce its rules and keep usage per station, so that every number in the README can be rebuilt from committed files and no task can be dropped after a bad run.

## Acceptance criteria
1. Given `bench/autopilot/suite.json` listing the registered tasks, when `pnpm bench:autopilot table` runs, then every registered task appears, with "not run" where no result exists.
2. Given a task with fixtures A, B and C, when the bench runs without `--fixture`, then it uses B.
3. Given an autopilot run, when the result file is written, then it holds turns, tokens and cost per station, with think and spawn apart, and the commit of the rail.
4. Given result files only, when `table` runs, then it prints each task's runs, medians and the saving by the agreed count, and the count with cache writes next to it.

## INVEST
Independent of the rails; small: harness and result format. Absorbs item 6 of the [harden epic](epic-harden-autopilot.md) on result files.

## Check
`test/bench.test.ts` for criteria 1, 2 and 4 against fixture result files; one real run for criterion 3.
