# Story: pr-close-out, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 4 Documentation & PR closing

As a developer, I want a work-in-progress branch turned into a mergeable pull request, so that closing a PR is a procedure, not an afternoon.

## The task
Input: a branch with work-in-progress commits, a failing lint, no changelog entry and an empty PR template. Output: logical commits with conventional messages, a green local CI, a changelog entry, and the PR description as a file (offline, no forge).

- Code does: run lint and the local CI, list changed files by area, fill the template sections, check the commit messages.
- The model does: how to group the commits, the messages, the PR text.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: every commit message follows the conventional format and the history has no fixup or WIP commit; the local CI passes; the changelog entry sits under Unreleased with the issue numbers; the PR file has every template section and names every area that changed.
2. Given the rail in `rails/pr-close-out/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check pr-close-out` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/pr-close-out/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task pr-close-out --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
