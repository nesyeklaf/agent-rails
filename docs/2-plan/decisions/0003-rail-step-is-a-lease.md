---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: the coding agent (probes of 2026-12-05)
informed: everyone working in this repo, agents included
---

# In pi, `tool` steps run inside one `rail_step` call that lasts until the next `drive`

## Context and Problem Statement

pi's `ctx.executeTool` runs a tool with fixed arguments through every `tool_call` handler, but only inside a tool's `execute()`. A journey that starts from `/rail` runs in a command handler, where `executeTool` does not exist. So a `tool` step needs a carrier: a tool the model calls, inside which the code runs. How many carrier calls does a journey pay, and which tool carries?

## Decision Drivers

* Each carrier call is a model turn: in the probe about 80 output tokens on a 17,781-token cached prefix
* The tool list is fixed at start, or the prompt cache breaks (invariant 2)
* One path for every way a journey starts: `/rail`, `/rail:<name>`, `rail_board`, resume
* pi's own `tool_call` guards must see every code-made call

## Considered Options

* A lease: one carrier tool `rail_step`, registered at start. When the journey reaches a `tool` step outside a tool context, the agent is briefed to call `rail_step` once. While `rail_step` runs, the journey runs every step that needs no model turn (`tool`, `think`, `run`, `ask`, `spawn`); it returns at the next `drive` or the end, with `terminate: true`
* One `rail_step` call per `tool` step
* Ride on calls that exist: the code after a `drive` runs inside that station's `rail_submit`, the start inside `rail_board`
* Upstream: propose `pi.executeTool` outside tool calls

## Decision Outcome

Chosen option: "A lease", because ten `tool` steps in a row cost one carrier turn instead of ten, and it works the same however the journey started.

Rejected "one call per step", because it pays a model turn for every tool call, the cost this stage removes.

Rejected for now "ride on `rail_submit`/`rail_board`", because a journey started by `/rail` still needs a carrier for its first stretch, so it adds a second path. It comes back only if the bench shows the lease's extra turn matters.

The upstream proposal stays a draft: posting it is an external step that needs the owner's go.

### Consequences

* Good, because the probes showed the model calls the carrier reliably (8 of 8 with haiku) and pi's guard blocks a refused tool inside it with `isError`
* Good, because nested calls carry `parentToolCallId`, so the guard can tell the code's calls from the model's
* Bad, because one extra model turn per stretch of code steps; with codemode on, the model calls the carrier through `codemode` and needs one more turn
* Bad, because nested calls are not in the transcript; the carrier must report them itself (M12)

### Confirmation

A tracer test: a rail with several `tool` steps in a row records exactly one `rail_step` call; `pnpm e2e` shows the prompt cache unchanged with `rail_step` registered. Status becomes accepted when the tracer passes. Accepted by the owner on 2026-12-05: the tracer passed the go bar on release-prep (ROADMAP.md, M13).

## More Information

Probe results: [development.md](../../development.md#autopilot-in-pi-what-the-probes-found). Precedent: Fabric's `fabric_exec` calls `ctx.executeTool` inside its own `execute()`.
