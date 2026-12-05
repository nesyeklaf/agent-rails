# Story: adr-with-impact, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 2 Planning, shaping, architecture & ticket slicing

As an architect, I want a change request turned into an ADR with options, consequences and the modules it touches, so that the decision shows its real blast radius before anyone builds it.

## The task
Input: a change request ("put a cache in front of the pricing service"), the codebase and its ADR folder. Output: the next ADR from the template with at least two options and a list of the modules the change affects. Rebuilt from the `rfc-discovery` bench task.

- Code does: find the next ADR number, fill the template, build the import graph of the affected module, check the links.
- The model does: the options, the consequences, the recommendation.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: every template section is filled; the impact list equals the import graph the check computes; the hidden coupling (a module that reads the price table directly) is named; the file has the next free number and every link resolves.
2. Given the rail in `rails/adr-with-impact/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check adr-with-impact` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/adr-with-impact/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task adr-with-impact --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
