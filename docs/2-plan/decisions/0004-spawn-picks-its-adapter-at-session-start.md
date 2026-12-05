---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: the coding agent (probes of 2026-12-05)
informed: everyone working in this repo, agents included
---

# In pi, `spawn` picks its adapter once at session start: the active subagent plugin, else a child pi

## Context and Problem Statement

A `spawn` station starts a fresh agent. In pi it runs a child `pi` process today, without extensions. The owner runs pi-subagents and wants spawn to use whatever subagent plugin is active, so children show in its fleet view and load the extensions every child gets (pi-claude-code-use). pi-subagents is optional; the rail must not know which path ran.

## Decision Drivers

* Use the native subagents when a plugin provides them
* Work without any subagent plugin
* Replay must never spawn the same step twice
* A spawn station's tool list must hold for the child
* No new dependency in `package.json`

## Considered Options

* One port, two adapters, picked at session start: pi-subagents' structured delegation when its runtime-agent register answers, the child pi otherwise
* Child pi only (today)
* pi-subagents only

## Decision Outcome

Chosen option: "one port, two adapters", because it uses the native subagents where they exist and keeps today's path where they do not. One runtime agent per spawn station, named `rail-<rail>-<station>`, carries the station's tools. `ownerRunId` is the journey id and `nodeId` is `<station>#<seq>`, so pi-subagents itself refuses a second run of the same step (`duplicate_node`).

Rejected "child pi only", because children would stay invisible to the subagent plugin and miss the extensions it gives every child.

Rejected "pi-subagents only", because it makes an optional plugin a dependency of every rail.

### Consequences

* Good, because the probes showed structured results, usage (tokens, cache, cost, turns), cancel and the agent's tool list all working through delegation, with the prompt cache unchanged
* Good, because the event-based API needs no import of pi-subagents
* Bad, because two code paths need the same contract tests
* Bad, because foreground children load no MCP tools; a spawn station that needs MCP goes through pi-subagents' async RPC
* Bad, because the adapter follows pi-subagents' versioned event names (`:v1`)

### Confirmation

Contract tests in the tracer epic run with pi-subagents loaded and unloaded; a resumed journey does not spawn again.

## More Information

Probe results: [development.md](../../development.md#autopilot-in-pi-what-the-probes-found). pi-subagents: [github.com/nicobailon/pi-subagents](https://github.com/nicobailon/pi-subagents), `docs/extension-api.md`.
