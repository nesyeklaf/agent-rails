# Story: Baseline in pi

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M8
- Epic: [Baseline bench](epic-baseline-bench.md)

Status: done 2026-12-05, commits d2dab60 (cherry-picked onto autopilot) and the one with this line, checked by `pnpm bench:autopilot table`, which reproduces the committed table from the 15 result files, and by a supervisor read of the result files and a grep for secrets. All 15 runs ended done and passed their check.

As the owner, I want the baseline numbers of the plain `drive` rails in pi, so that the tracer has a number to beat and the kill date has a measurement.

## Acceptance criteria
1. Given the harness and the five tasks, when each runs three times in pi with the owner's default model, then `bench/autopilot/results/pi/` holds 15 runs and the table in `bench/autopilot/README.md` shows them with date, model and pi version.
2. Given the table, when I read [assumptions.md](../../1-discover/assumptions.md), then row 1 links it as the baseline.
3. Given committed results, when they are reviewed before the commit, then they hold no private task text beyond the fixtures.

## INVEST
Depends on the two stories before it, by design: it is their first use. Small: running and recording. Testable: the table exists and matches the result files.

## Check
`pnpm bench:autopilot table` reproduces the committed table in `bench/autopilot/README.md` from the result files; `test/bench.test.ts` covers the table code.
