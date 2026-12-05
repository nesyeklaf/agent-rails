---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: the coding agent (probes of 2026-12-05)
informed: everyone working in this repo, agents included
---

# `tool` and `think` are station kinds; there is no `j.agent`

## Context and Problem Statement

The 10x stage lets a rail's code call tools and the model itself instead of asking the agent to. The roadmap first named three free functions, `j.tool(name, args)`, `j.think(prompt, opts)` and `j.agent(goal, opts)`. Where does such a call live in `rail.js`, so that the owner can see before a run what a rail will do, and replay can recognize each call again?

## Decision Drivers

* `/rail check` must show every tool and every model call a rail can make before anything runs
* Replay finds a finished step by its station and sequence number; a call needs a stable name
* Each concept lives in one place: `run` is already a declared station kind
* The host's permissions must hold for code-made calls the same way they hold for the model's

## Considered Options

* Station kinds: `tool("grep")` and `think([brief], { output })` declared in `stations`, called as `j.tool(station, args)` and `j.think(station, vars)`
* Free functions without declarations: `j.tool(name, args)`, `j.think(prompt, opts)`, `j.agent(goal, opts)`
* Nothing new: `drive` briefs ask the agent to call the tool

## Decision Outcome

Chosen option: "Station kinds", because a declared station shows up in `/rail check` with its tool, can be checked against the session's tools before the run, and gives replay a stable key, exactly like `run`.

Rejected "free functions", because a tool name or prompt chosen at run time is invisible to `/rail check`, and `j.agent` would repeat `drive`: `drive` plus a loop in `run()` already lets the agent work until a check passes. The check itself becomes `gated()` in the engine as `drive`'s done check (milestone M11 merges into M6).

Rejected "nothing new", because every tool call stays a model turn over the whole session, which is the cost the 10x stage exists to cut.

### Consequences

* Good, because the owner reads every possible tool and model call in `/rail check`
* Good, because one name per call keys the logbook, the progress widget and `/rail log`
* Bad, because a rail that calls the same tool for different purposes needs one station per purpose
* Bad, because a tool name cannot be computed at run time

### Confirmation

The tracer's contract tests ([epic](../backlog/epic-autopilot-tracer.md)) call `tool` and `think` stations by name, and `/rail check` lists them.

## More Information

[PLAN.md](../../../PLAN.md) as approved on 2026-12-05; [roadmap M9 to M11](../../../ROADMAP.md#m9-tool-primitive).
