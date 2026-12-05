# Story: `spawn` through pi-subagents

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), step M6, spawn row
- Epic: [Autopilot tracer](epic-autopilot-tracer.md)

Status: done 2026-12-05, commits fd7a79a, 4b08551, 012fe4b, 593e90a, checked by `test/spawn.test.ts`, `test/journey.test.ts`, `pnpm e2e`, real pi runs with haiku, and a cross-family review (gpt-6.2-sol, three rounds until no blocker). With pi-subagents loaded, a station that cannot run as its registered agent pauses the journey rather than running as a child pi. Open: a delegation does not pass the parent's `subagent` tool_call guard (owner decision pending).

As the owner, I want spawn stations to run through the active subagent plugin, so that the children show in its fleet view and get the extensions every child gets.

## Acceptance criteria
1. Given pi-subagents is loaded, when the session starts, then one runtime agent per spawn station, named `rail-` plus the rail and station names (`rail-tracer-review`), with the station's tools, is registered, and the system prompt and tools are unchanged.
2. Given a spawn step, when it runs, then a structured delegation request with `ownerRunId` = journey id and `nodeId` = station and sequence number returns the schema-checked value, and the logbook holds its usage.
3. Given a finished spawn step, when the journey resumes, then no second delegation is sent.
4. Given pi-subagents is not loaded, when a spawn step runs, then it runs as a child pi, as today.
5. Given the owner aborts the journey during a spawn, when the abort arrives, then the delegation is cancelled.

## INVEST
Independent of `tool` and `think`; small: one adapter behind the existing spawn executor; testable with a fake event bus.

## Check
`test/spawn.test.ts`, new cases for both adapters, red first.
