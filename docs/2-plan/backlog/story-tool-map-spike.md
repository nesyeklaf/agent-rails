# Story: Spike, what the hosts can list and how subagent tools differ

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release)
- Epic: [Tool map](epic-tool-map.md)

Status: done 2026-12-05, commits a1f9afe, b4e465b (pi) and f5b5f94 (Claude Code, criterion 2), checked by the lead against the probe output in /tmp/toolmap-spike (prompt and tool-list hashes equal with and without `getAllTools()`, cache read 14025 in both). Claude Code lists names and descriptions, no parameter schemas. The findings go into the tool-map RFC.

As the author of the tool-map RFC, I want the facts the options depend on, so that the RFC compares designs the hosts can carry.

## Acceptance criteria
1. Given pi with pi-subagents, pi's builtin MCP and one MCP server loaded, when a probe extension calls `pi.getAllTools()`, then development.md records what it returns per tool (name, description, parameter schema, source), and whether MCP tools are in it.
2. Given Claude Code, then the record says how a plugin lists the session's tools with their schemas, MCP tools included (shared with the [Claude Code probes](story-claude-probes.md), criterion 5).
3. Given pi-subagents' `subagent`, pi's example `subagent` extension and Claude Code's agents, then a table in development.md compares their parameters, how a task, model and tool list are passed, and what the answer looks like.
4. Given the results, then each open question of the RFC is answered: works, works with a limit, or does not work.

## INVEST
A spike: at most a day, outside the repo, thrown away; only the record stays.

## Check
The section in [development.md](../../development.md), with versions and commands.
