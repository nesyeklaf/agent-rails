# Story: `spawn` in Claude Code at parity with pi

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M6 in Claude Code](../../roadmap/claude-code.md#m6-close-1x)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As a rail author, I want a `spawn` station to behave the same in both hosts, so that a review or a research step needs no host-specific code.

## Acceptance criteria
1. Given a station with a model, when it spawns, then the native agent runs on that model through `$.agent.spawn` (the probes saw `model: "sonnet"` resolve to `claude-sonnet-5-5`).
2. Given the station's tools, then the agent gets exactly those.
3. Given the agent's answer, then it is checked against the station's schema, and its usage is in the logbook.
4. Given a spawn that started and never finished, when the journey resumes, then the owner is asked "Run it again / Pause", as in pi.

Probe facts (${probes}): tools come with an agent type from `$.agent.register`, which held the agent to exactly its tools; the answer and usage arrive in the agent's `turn.complete`. Needs [the native spawn fix](story-claude-native-spawn-refused.md) first. If the agent type is registered with a tool list, check for a `SubagentHandback` call the guard would deny ([closed story](story-claude-spawn-handback.md)).

## INVEST
Independent of `tool` and `think`. Contract tests shared with pi's spawn.

## Check
`test/spawn.test.ts` cases run against the Claude Code executor; a real run with a chosen model.
