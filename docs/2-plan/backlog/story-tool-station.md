# Story: `tool` station

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M9
- Epic: [Autopilot tracer](epic-autopilot-tracer.md)

Status: done 2026-12-05, commits 59ba3a7, 9d14ee9, 211662d, acecfd1, checked by `test/units.test.ts`, `test/journey.test.ts`, `pnpm e2e`, real pi runs with haiku (guard refusal, cut-off step, abort before `rail_step`) and a cross-family review (gpt-6.2-sol, three rounds). Criterion 3 for a tool missing entirely is covered by a test only.

As a rail author, I want a `tool` station whose tool the code calls with fixed arguments, so that a routine call costs no model reasoning and still passes pi's guards.

## Acceptance criteria
1. Given a station `find: tool("grep")`, when the rail calls `j.tool("find", { pattern: "TODO", path: "src" })`, then grep runs through `ctx.executeTool` and the rail gets `{ ok: true, text, details }`.
2. Given a `tool_call` handler that refuses the tool, when the rail calls it, then the rail gets `ok: false` with the handler's reason, and the logbook records the refusal.
3. Given a tool the session does not have, when the owner runs `/rail check`, then the station is listed with the missing tool and the rail does not start.
4. Given a journey started from `/rail` whose steps are `tool`, `think`, `ask`, `tool`, `drive`, when it runs, then the model calls `rail_step` once, the first four steps run inside that call, and the call returns before the `drive` brief.
5. Given a journey whose `tool` step finished, when it resumes, then the result comes from the logbook and the tool does not run again.
6. Given a journey cut off after a `tool` step started and before it finished, when it resumes, then it pauses and asks the owner whether to run the step again.

## INVEST
Independent of `think` and `spawn`; small enough for one merge request with its tests; testable with the fake `pi` and `ctx` of `test/units.test.ts`.

## Check
`test/journey.test.ts` and `test/units.test.ts`, new cases named after each criterion, red before the code exists.
