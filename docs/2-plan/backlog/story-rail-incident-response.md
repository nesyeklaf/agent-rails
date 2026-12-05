# Story: incident-response, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 5 Release, deployment & operations

As an on-call engineer, I want logs, metrics and the last deploy turned into a cause, a hotfix with a regression test and a postmortem, so that an incident ends with the fix and the record.

## The task
Input: 50,000 log lines, a metrics CSV, the diff of the last deploy and the service's code. Output: the cause, a hotfix with a regression test, a postmortem from the template with a timeline.

- Code does: find the first error and the error rate change, run the reproduction, fill the timeline from log timestamps, run the tests.
- The model does: the cause, the fix, the postmortem's reasoning.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: the hidden reproduction passes after the hotfix and the regression test fails without it; the cause names the planted commit; every timeline timestamp appears in the log.
2. Given the rail in `rails/incident-response/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check incident-response` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/incident-response/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task incident-response --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
