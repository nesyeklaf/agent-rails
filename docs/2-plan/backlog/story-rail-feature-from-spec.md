# Story: feature-from-spec, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 3 Code implementation, testing & review

As a developer, I want a spec with six acceptance criteria implemented test-first in a small service, so that each criterion is proven by a test before the code exists.

## The task
Input: a spec with six acceptance criteria and a small service with its test suite. Output: one failing test per criterion, then the code that makes them pass.

- Code does: run the tests, map criteria to test names, confirm each new test fails before the change and passes after it, run the linter.
- The model does: the tests and the code.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: a hidden acceptance suite passes; the agent's own tests fail against a known-wrong implementation; each criterion has a test whose name the rail maps to it; the linter passes.
2. Given the rail in `rails/feature-from-spec/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check feature-from-spec` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/feature-from-spec/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task feature-from-spec --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
