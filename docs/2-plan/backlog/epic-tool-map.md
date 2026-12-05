# Epic: Tool map

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Outcome: a rail names what it needs (a subagent, a question to the owner, the issue tracker, a search), and each user binds that to the tools they actually have: which subagent plugin, which MCP server, with which arguments. They see every tool their pi or Claude Code offers, with its parameters, and set the binding per rail, per repository or globally.
- Stories, in order:
  1. [Spike: what the hosts can list and how subagent tools differ](story-tool-map-spike.md)
  2. RFC "tool map", ending in an ADR: written after the spike with the [rfc rail](../../../rails/rfc/)
  3. [Tool catalog](story-tool-catalog.md)
  4. [Role bindings per rail, repository and user](story-tool-map.md)
  5. [Subagent adapters](story-subagent-adapters.md)
- Exit criteria: one SDLC rail runs unchanged with two different subagent plugins in pi and with Claude Code's native agents, chosen only by the map, and `/rail tools` lists every tool of the session, MCP tools included, with its parameters.

## Why

People install many plugins. In pi alone there are at least two subagent tools with different parameters and answers (pi-subagents' `subagent` and pi's example `subagent` extension); Claude Code has its own agents; MCP servers bring more tools under other names. A rail that hard-codes one of them works only for people with that setup. [ADR-0004](../decisions/0004-spawn-picks-its-adapter-at-session-start.md) solved this once, for spawn, in code; the map makes it a setting, for every role.

## Door

One-way door: the map's file format and role names become public API that rails and users depend on ([door card](../../../AGENTS.md#decisions): not cheap to undo, an open question only a spike answers, several options, other people affected). So: spike, then RFC, then ADR, then the stories 3 to 5. The RFC decides the file names and places, the role names, how a binding maps arguments and answers, and the order of precedence (assumed: rail over repository over user).
