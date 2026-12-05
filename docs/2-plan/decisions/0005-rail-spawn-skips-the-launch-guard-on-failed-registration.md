---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: the coding agent; a cross-family review (gpt-6.2-sol) of the spawn work, 2026-12-05
informed: everyone working in this repo, agents included
---

# In pi, a rail's spawn skips the owner's subagent launch guard when the child extensions failed to register; accepted for now

## Context and Problem Statement

Since [ADR-0004](0004-spawn-picks-its-adapter-at-session-start.md), a `spawn` station in pi hands its run to pi-subagents
through its delegation event (`src/spawn.ts`, the emit to pi-subagents' `executeDelegated`), not through a `subagent` tool
call. The owner's setup registers pi-claude-code-use and a codemode-only guard as required child extensions
(`~/.pi/agent/extensions/subagents-claude-code-use.ts`). When that registration succeeds, pi-subagents loads both into
every child, the rail's children included (seen in the wave-1 runs). When it fails, the same file refuses every `subagent`
tool call, but a rail's delegation is no tool call, so nothing refuses it: the child starts without those extensions.
That breaks invariant 3 of the [roadmap](../../../ROADMAP.md#invariants-for-every-stage) ("the host's guards hold for every
call the code makes") in one failure case. pi has no way to ask its `tool_call` handlers about a call without making it.

## Decision Drivers

* Invariant 3: the host's guards hold for every call a rail's code makes
* The checked, structured answer and usage that delegation gives (ADR-0004)
* The gap needs a failed registration, which pi reports as an error at session start
* No change to an outside project without the owner's OK

## Considered Options

* Accept the gap, document it, and keep the possible fixes below on the backlog
* Ask pi upstream for a dry-run guard check now
* Rebuild spawn on the `subagent` tool, which reverses ADR-0004

## Decision Outcome

Chosen option: "accept the gap", because it needs a failed registration that pi already shows at startup, and every fix
either needs an outside project or gives up what ADR-0004 bought.

Rejected "ask pi upstream now", because writing to an outside project needs the owner's OK and the fix would not land
before the M13 kill date; it stays possible fix 4.

Rejected "rebuild spawn on the `subagent` tool", because it drops the schema-checked answer, the usage and the
`duplicate_node` refusal on replay; it stays possible fix 5.

### Consequences

* Good, because spawn keeps the structured answer, usage and replay safety of ADR-0004
* Good, because with a working registration every child gets the required extensions, rail children included
* Bad, because one failure case breaks invariant 3: a rail's child can start without pi-claude-code-use and the
  codemode-only guard while the model's own `subagent` calls are refused
* Bad, because the guard lives in the owner's setup, so the rail cannot tell a missing registration from one nobody asked for

### Possible fixes

Ordered from least to most change outside this repo; each closes the gap when it lands.

1. **Check pi-subagents' admission before delegating (this repo).** pi-subagents exports
   `resolveRequiredChildExtensions(sessionId)` and `assertRequiredChildExtensionsAdmitted`
   (`src/shared/required-child-extensions.ts`). Before each delegation, spawn reads the session's snapshot and pauses the
   journey with the reason when an admission check fails. Closes the gap only if a failed registration leaves a marker
   there; a probe must show that first. Cost: one import path into an optional plugin, which ADR-0004 avoided.
2. **Let the owner's guard see rail spawns (the owner's setup).** `src/spawn.ts` emits a `rails:spawn:before` event with
   the station, agent and tools before it delegates, and waits for a refusal; the owner's extension refuses it when
   registration failed, as it refuses `subagent` calls. Small, but a new public event, so it needs the owner's OK
   (AGENTS.md, "Ask first").
3. **Fail closed in pi-subagents (upstream).** When `registerRequiredChildExtensions` throws, pi-subagents refuses every
   launch in that session, delegated ones included. Fixes the gap for every caller, not only rails.
4. **A dry-run guard check in pi (upstream).** `pi.checkToolCall(name, args)` runs the `tool_call` handlers without
   running the tool. Spawn asks it about an equivalent `subagent` call first, as Claude Code's `$.tool.check` comes
   before `$.tool.call`. Also lets `tool` stations drop the carrier turn later.
5. **Spawn through the carrier (this repo).** Run the spawn as a `subagent` tool call through `rail_step`, as `tool`
   stations run (ADR-0003), so every `tool_call` handler sees it, and parse its answer against the station's schema.
   Reverses ADR-0004's main choice and costs a carrier turn per spawn.

### Confirmation

Today: the gap is named in the [harden epic](../backlog/epic-harden-autopilot.md), item 5. A fix counts once a test
breaks the registration on purpose and the rail's spawn is refused or the journey pauses (a saboteur, harden epic item 2).

## More Information

Found by the cross-family review of the spawn work on 2026-12-05. pi-subagents' required child extensions:
`docs/agents.md`, "Keep a guard in every child". Supersedes nothing; ADR-0004 stays accepted.
