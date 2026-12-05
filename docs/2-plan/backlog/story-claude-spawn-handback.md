# Story: A native spawn's hand-back is not denied

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); a bug in 0.2.0
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As a rail author, I want a `spawn` station's native agent to return its answer the way Claude Code expects, so that the station gets clean JSON and the owner is not shown a denied tool three times.

Found by [the Claude Code probes](../../development.md#autopilot-in-claude-code-what-the-probes-found): in the TUI, an agent registered with a tool list ended with a `SubagentHandback` tool call. The station guard in `src/claude/host.ts` allows only `ALWAYS` and the station's tools, so it would deny that call; the probe agent then retried three times and ended with prose around its JSON. Inferred for real rails, not yet seen.

## Acceptance criteria
1. Given a rail with a `spawn` station that has a tool list, run in the Claude Code TUI, when the agent finishes, then the logbook records whether it called `SubagentHandback` and whether the guard denied it (the reproduction, before any fix).
2. Given that call, then the guard lets it through, and the station's answer passes its schema on the first try.
3. Given the hand-back, then the main loop's extra turn it starts is recorded in the logbook's usage, or the story says why it cannot be.
4. Given any other tool outside the station's list, then the guard still denies it.

## INVEST
Small: one allow-list and its tests. Independent of the new stations.

## Check
A failing test in `test/claude-host.test.ts` (or the file that tests the guard) first; one real TUI run of a rail with a spawn station, before and after.
