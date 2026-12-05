# Story: tech-selection, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 1 Requirements engineering & research

As a tech lead, I want four candidate libraries compared against our requirements with the facts read from their packages, so that the choice rests on licenses, size and APIs, not on what the model remembers.

## The task
Input: a requirements list (must-haves and nice-to-haves) and four vendored candidates, each with README, LICENSE, CHANGELOG and package metadata. Output: a comparison table and a recommendation with reasons.

- Code does: read license and metadata, measure the unpacked size, grep each candidate for the required API names, fill the table.
- The model does: how each candidate meets a requirement that is not a plain fact, the trade-offs, the recommendation's wording.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: every table value for license, size, latest version and release date matches the package; the GPL candidate is ruled out by the must-have "permissive license"; the recommendation is the only candidate that meets every must-have.
2. Given the rail in `rails/tech-selection/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check tech-selection` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/tech-selection/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task tech-selection --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
