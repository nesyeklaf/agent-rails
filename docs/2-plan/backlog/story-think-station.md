# Story: `think` station

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M10
- Epic: [Autopilot tracer](epic-autopilot-tracer.md)

Status: done 2026-12-05, commits 59ba3a7, 9d14ee9, checked by `test/units.test.ts`, `pnpm e2e`, a real pi run with haiku (value and usage in `/rail log`, thinking low) and a cross-family review (gpt-6.2-sol). The retry after a refused answer and "no model call on resume" are covered by tests only.

As a rail author, I want a `think` station that makes one model call without tools and returns a value checked against its schema, so that the code can branch on judgment without a session turn.

## Acceptance criteria
1. Given a station `sort: think(["Classify each TODO"], { output: schema })`, when the rail calls `j.think("sort", { hits })`, then one call goes through `ctx.modelRegistry.streamSimple` with the session's model and the value the schema accepts comes back.
2. Given an answer the schema refuses, when the step runs, then it is retried once with the refusal reason, and a second refusal fails the step with that reason.
3. Given a finished `think` step, when the logbook is read, then it holds the value and the call's tokens.
4. Given the session's thinking level is on, when the step runs, then the submit tool is not forced (Anthropic refuses forced tools with thinking) and the answer is still checked.
5. Given a finished `think` step, when the journey resumes, then no model call is made.

## INVEST
Independent of `tool` (no carrier needed); small; testable with a fake model registry.

## Check
New cases in `test/journey.test.ts` and `test/units.test.ts`, red first.
