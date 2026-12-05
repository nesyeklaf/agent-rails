# Story: A larger bench task, release-prep, measured on haiku

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), the go/kill decision
- Epic: [Autopilot tracer](epic-autopilot-tracer.md)

Status: done 2026-12-05, commits cd9e287, a998441 and the one with this line, checked by `scripts/check.sh`, by `check.mjs` passing on known-correct and failing on known-wrong and the untouched fixture (rerun by the supervisor), by totals rebuilt from the session files, and by a cross-family review (gpt-6.2-sol): its run-order and token-count findings are fixed by the rerun in the [bench README](../../../bench/autopilot/README.md#rerun-after-the-plain-baseline-and-the-agreed-token-count), the rest is item 6 of the [harden epic](epic-harden-autopilot.md)

As the owner, I want the tracer measured on a routine task with ten steps instead of three, so that the go/kill decision does not rest on a task too small to show what code-made steps save ([decision](../../../ROADMAP.md#m13-autopilot-release), [reason](../hypothesis.md#kill-criteria)).

## The task
A small JavaScript package in `bench/autopilot/tasks/release-prep/fixture/` (version 1.4.0, `src/` with about four modules and `src/version.js`, `test/` run by `node --test`, `CHANGELOG.md` with an empty `## Unreleased`). Two tests fail because of two bugs in `src/`. Three TODO comments sit in `src/`: two ask for a behaviour change the check tests, one marks dead code to delete. The task: ship 1.5.0.

Both rails have these stations, in this order, with the same names:
1. `test`: run the tests, list the failures
2. `fixTests`: fix the code until they pass
3. `todos`: find the TODOs under `src/`
4. `classify`: sort them into bug, feature, cleanup
5. `confirm`: ask "Release 1.5.0?" with the choice "Release" (and "Stop")
6. `fixTodos`: do what each TODO asks and remove it
7. `retest`: run the tests; if they fail, `fixTodos` once more, then fail
8. `bump`: version 1.5.0 in `package.json` and `src/version.js`
9. `changelog`: a `## 1.5.0` section with one line per fix
10. `review`: read the changes with read-only tools and list findings

The plain rail uses `drive` for every step but `confirm` (`ask`). The tracer uses code where code can do it: `tool` for `test`, `todos`, `retest` and `bump` (`bash`: a fixed `sed` built from the input's version, so it needs no old version); `think` for `classify` and the changelog text; `drive` for the two fixes; `spawn` for `review`. The tracer has these ten stations plus one, `writeChangelog`, after `changelog`: the `tool` edit that puts the changelog text in place. It costs no model tokens, and the logbook names what ran.

## Acceptance criteria
1. Given the fixture, when `check.mjs` runs against `known-correct/`, it passes, and against `known-wrong/` and the untouched fixture, it fails. The check requires: `node --test` green, the test files unchanged, no TODO in `src/`, the two TODO behaviours and the two bug fixes, version 1.5.0 in both places, and a `## 1.5.0` changelog section with at least three lines.
2. Given the bench, when `--rail` is left out or set to `autopilot`, then three runs of each rail on `--model anthropic/claude-haiku-5-5` at thinking `high` end done with the check passing, and each result file records the model and the thinking level.
3. Given those six runs, the bench README gets a table like the todo-fix one: per rail, the median main session, think and spawn tokens, the total, the total without the review step, the cost and the main turns, with every run's numbers.
4. Given haiku at `high`, both holdouts (`timeout-ms`, `slug-tests`) run three times each and pass.

## INVEST
Independent of hardening. Small: one fixture, two rails, one flag. Testable: the check validates itself against known-correct and known-wrong, and the table is rebuilt from result files.

## Check
`pnpm bench:autopilot table` reproduces the README's medians from the committed result files; the go/kill decision line in the roadmap cites that table.
