# Story: docs-sync, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 4 Documentation & PR closing

As a maintainer, I want the README, reference docs and examples brought up to date after an API change, with a migration guide, so that users do not trip over names that no longer exist.

## The task
Input: a repository where eight commits renamed options and added an endpoint, and docs that still describe the old API. Output: updated docs, runnable examples, a migration guide.

- Code does: diff the exported API between two commits, list doc passages that use removed names, extract and run the code examples, check the links.
- The model does: the new text and the migration guide.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: every exported name is documented; no removed name remains in the docs, except in the migration guide; every code example in the docs runs; every link resolves.
2. Given the rail in `rails/docs-sync/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check docs-sync` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/docs-sync/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task docs-sync --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
