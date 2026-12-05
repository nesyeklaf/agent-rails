# Story: prd-to-stories, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 2 Planning, shaping, architecture & ticket slicing

As a team lead, I want a PRD sliced into a story map and INVEST stories with Given/When/Then criteria in dependency order, so that the team can start on the first story the same day.

## The task
Input: a PRD with numbered requirements and a small codebase. Output: a story map, one story file per story from the template, and a table from requirements to stories.

- Code does: number the requirements, write the story files from the template, count the modules a story names against the codebase, build the trace table.
- The model does: where to cut the stories, the acceptance criteria, the order.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: every requirement maps to at least one story; no story touches more than three modules; the planted schema migration comes before the UI story that needs it; every acceptance criterion parses as Given/When/Then.
2. Given the rail in `rails/prd-to-stories/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check prd-to-stories` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/prd-to-stories/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task prd-to-stories --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
