# Story: The bench runs in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M8 in Claude Code](../../roadmap/claude-code.md#m8-baseline-bench)
- Epic: [SDLC bench](epic-sdlc-bench.md)

As the owner, I want the same bench tasks run in Claude Code, so that I know what rails save for the people who use Claude Code, not only in pi.

## Acceptance criteria
1. Given `pnpm bench:autopilot --host claude --task <task>`, when it runs, then `claude -p --plugin-dir` runs the rail in a temp copy of the fixture with `--output-format stream-json`, answers `ask` stations from `task.json` through `--input-format stream-json`, and the result file records usage per message and per station.
2. Given a finished run, when the bench's check runs, then it is the same `check.mjs` as in pi.
3. Given the plain rails, when they run twice per task, then the bench table has a Claude Code baseline column; autopilot rails follow once `tool` and `think` run in Claude Code.

## INVEST
Independent of the Claude Code stations for the plain baseline. Testable with one real run per task.

## Check
`test/bench.test.ts` parses a recorded stream-json file into a result; one real `--host claude` run on release-and-deploy.
