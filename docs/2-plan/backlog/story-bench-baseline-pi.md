# Story: Baseline in pi

As the owner, I want the baseline numbers of the plain `drive` rails in pi, so that the tracer has a number to beat and the kill date has a measurement.

## Acceptance criteria
1. Given the harness and the five tasks, when each runs three times in pi with the owner's default model, then `bench/autopilot/results/pi/` holds 15 runs and the table in `bench/autopilot/README.md` shows them with date, model and pi version.
2. Given the table, when I read [assumptions.md](../../1-discover/assumptions.md), then row 1 links it as the baseline.
3. Given committed results, when they are reviewed before the commit, then they hold no private task text beyond the fixtures.

## INVEST
Depends on the two stories before it, by design: it is their first use. Small: running and recording. Testable: the table exists and matches the result files.

## Check
`pnpm bench:autopilot table` reproduces the committed table from the result files.
