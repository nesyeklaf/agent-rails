# Story: Claude Code host probes

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M7 in Claude Code](../../roadmap/claude-code.md#m7-host-probes)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

Status: done 2026-12-05, commit f5b5f94, checked by the lead against the probe output in /tmp/cc-probe (deny rule: `check` said deny, `call` returned the file; `SubagentHandback` calls logged). Not probed: a rule that makes `check` answer "ask" (moved to the [`tool` station](story-claude-tool-station.md)). Findings folded into the station stories and a [bug story](story-claude-spawn-handback.md).

As the developer of the Claude Code half, I want each `$` API the stations need run once against the installed Claude Code, so that the design rests on what the APIs do, not on their types.

## Acceptance criteria
1. Given a probe module in a scratch plugin, when it calls `$.tool.call` with `Read`, an MCP tool and `AskUserQuestion`, then development.md records the result, whether the call shows in the transcript, and whether our PreToolUse guard sees it.
2. Given a deny rule on a tool, when the probe calls `$.tool.check` and `$.tool.call`, then the record says what each returned.
3. Given `$.model.complete` with a schema and `$.model.fork` after a few turns, then the record has tokens, cache reads and whether the schema held.
4. Given `claude -p`, then the record says whether the module runs.
5. Given the module, then the record says whether it can list the session's tools with their parameter schemas, MCP tools included (for the [tool map](epic-tool-map.md)).

## INVEST
A spike: time-boxed to a day, code thrown away, results kept. Each answer is works, works with a limit, or does not work.

## Check
The probe results in [development.md](../../development.md), each with the Claude Code version and the command that produced it.
