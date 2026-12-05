# Story: pr-review-and-fix, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 3 Code implementation, testing & review

As a reviewer, I want a ten-file pull request reviewed against our template and the found bugs fixed, so that a review ends in fixes, not only in comments.

## The task
Input: a branch with a ten-file change and five planted bugs (an off-by-one, a missing `await`, an injection, an unhandled null, a wrong status code). Output: findings in the review template with file and line, then a fix commit per finding. Rebuilt from the `review` bench task.

- Code does: produce the diff, run linters and tests, collect findings into the template, run the tests after each fix.
- The model does: the findings and the fixes.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: the findings hit at least four of the five planted bug locations; there are at most two findings with no bug behind them; hidden tests pass after the fixes; each fix is its own commit naming its finding.
2. Given the rail in `rails/pr-review-and-fix/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check pr-review-and-fix` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/pr-review-and-fix/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task pr-review-and-fix --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
