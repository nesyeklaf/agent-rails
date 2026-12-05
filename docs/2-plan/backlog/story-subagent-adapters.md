# Story: Subagent adapters

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release)
- Epic: [Tool map](epic-tool-map.md)

As a user, I want a rail's `spawn` to run on whichever subagent plugin I chose in the map, so that my subagent plugin's settings, guards and fleet view apply to rail runs too.

## Acceptance criteria
1. Given the role `subagent` bound to pi-subagents, pi's example `subagent` extension, a plain child pi, or Claude Code's native agents, when a `spawn` station runs, then it runs through that binding, and the answer is checked against the station's schema.
2. Given a binding, then the station's task, model and tools reach the subagent as that plugin expects them, and a capability the plugin lacks (for example a tool limit) is refused at `/rail check`, not ignored.
3. Given no binding, then spawn picks as [ADR-0004](../decisions/0004-spawn-picks-its-adapter-at-session-start.md) says today, so existing setups keep working.
4. Given a resumed journey, then a spawn that started and never finished asks "Run it again / Pause" on every adapter.

## INVEST
Needs the map. One adapter per plugin; each can ship alone.

## Check
`test/spawn.test.ts` per adapter with fakes; one SDLC rail run with each binding in a real session.
