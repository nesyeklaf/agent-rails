# Story: interview-synthesis, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 1 Requirements engineering & research

As a product owner, I want six interview transcripts and the backlog turned into a problem statement, ranked pains and an assumption map, so that discovery ends in facts I can cite, not in impressions.

## The task
Input: six interview transcripts (markdown, numbered lines) and the current backlog. Output: a problem statement as a job to be done, the pains ranked by how many interviews name them, one quote per pain with file and line, and an assumption map (importance × evidence).

- Code does: list the transcripts, extract candidate quotes with line numbers, check that each cited line exists and says what is quoted, write the files from the templates.
- The model does: which statements are facts about past behaviour and which are opinions about the future, how pains group, the wording of the job.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: the pain planted in 4 of the 6 interviews ranks first; every quote exists at the cited file and line; the seeded opinions ("I would pay for that") are not listed as facts; the assumption map lists the leap-of-faith assumption the fixture plants.
2. Given the rail in `rails/interview-synthesis/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check interview-synthesis` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/interview-synthesis/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task interview-synthesis --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
