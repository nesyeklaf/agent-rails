# Story: The guard lets the module's native spawn through

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); a bug in 0.2.0
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

Status: done 2026-12-05, commits `a2f6d3b` and `63649d7`, checked by an Opus review (OK; its one finding, abort with a torn logbook, fixed in `63649d7`) after two reviews rejected the token design of `511e4c9`. AC1 and AC4 observed in two real TUI runs (`spawned agent …`, `spawn-done … (native)`, no `claude -p`); AC2 observed for the model's own `Agent` call with a wrong journey id, a copy with the right one only in a unit test; AC3 inferred from the probe ids (`toolu_plugin_…` on 8 of 8 `$.agent.spawn` calls). Open: another installed plugin also gets `toolu_plugin_` ids; aside and resume untested in the TUI.

As a Claude Code user, I want a `spawn` station to run as a native agent, so that it costs no second Claude Code process and shows in the session like other agents.

Found 2026-12-05 in a real TUI run (Claude Code 2.1.337, haiku, rail with one `spawn` station). The module's `$.agent.spawn` reaches PreToolUse as a main-loop `Agent` call; `pre()` in `src/claude/host.ts` denies it ("The rail continues when your turn ends. End your turn now.") because the journey is at a spawn step; the module then turns native spawns off and the Stop hook runs `claude -p`. Trace: `pre deny Agent …`, `native native spawns off`, `stop spawn lens start`. The logbook has no `agent` record. `test/claude.test.ts` calls the `spawned` and `spawn-done` commands directly, so it never sends this call. With the call let through, the native agent ran and its answer passed the schema on the first try.

## Acceptance criteria
1. Given a journey waiting at a spawn station, when the module's `Agent` call reaches PreToolUse, then the guard allows it, and the logbook gets an `agent` record.
2. Given the same journey, when the model itself calls `Agent` (any `subagent_type`, `rails:station` included), then the guard still denies it.
3. Given the module's call, then the guard tells it apart by something the model cannot produce (Claude Code's own call id: calls a plugin makes carry `toolu_plugin_…`, the model's own carry `toolu_01…`; a one-time token was tried in `511e4c9` and failed review, see `a2f6d3b`), not by `subagent_type` alone.
4. Given a real TUI run of a rail with a spawn station, then the trace shows `spawned agent …` and `spawn-done … (native)`, and no `claude -p` run.

## INVEST
Small: the guard and the module's spawn call, with tests. Blocks [spawn at parity](story-claude-spawn-parity.md).

## Check
A failing test in `test/claude.test.ts` that sends the module's `Agent` PreToolUse while a journey waits at a spawn station (criteria 1 to 3); the real TUI run for 4, before and after.
