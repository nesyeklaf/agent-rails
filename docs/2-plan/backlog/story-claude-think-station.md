# Story: `think` station in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M10 in Claude Code](../../roadmap/claude-code.md#m10-think-primitive)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As a rail author, I want `think` stations to run in Claude Code, so that a judgment costs one model call with only the context the code passes.

## Acceptance criteria
1. Given a station with a schema and `context`, when the rail calls `j.think`, then the module runs `$.model.complete` with the schema, and the answer passes `schema.ts` before the rail sees it.
2. Given an answer the schema refuses, then one retry with the reason, then the step fails with both answers in the logbook.
3. Given the session option, then the call runs through `$.model.fork`, its text is checked with `schema.ts` (fork takes no schema), and the logbook shows its cache reads; with no earlier turn (`nothing-to-fork`), then it falls back to `$.model.complete` and says so in the logbook.
5. Given a station schema with objects that do not say `additionalProperties: false`, then the schema sent to `$.model.complete` says it (the API refuses it otherwise, with a 400), and the station's own schema is unchanged.
4. Given any call, then its tokens are in the logbook as in pi.

Probe facts (${probes}): `complete` with a schema returns `isSchemaApplied: true`; it shares no cache with the session, its own cached system prompt does.

## INVEST
Probes done. Same contract tests as pi's `think` station.

## Check
`test/claude-think.test.ts` with a fake `$`; a real run for criteria 3 and 4.
