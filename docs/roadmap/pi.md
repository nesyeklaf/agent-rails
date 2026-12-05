# Roadmap in pi

How agent-rails reaches each milestone of the [base roadmap](../../ROADMAP.md) (Now-Next-Later) in pi. Same milestones, same headings; the other host: [Claude Code roadmap](claude-code.md).

Status as of 2026-12-05, branch `autopilot`, pi 1.8.0. Legend: ✅ done · 🔶 partly · ⬜ open · ➖ not applicable, by decision · 📍 here

## What pi gives us

| Need | pi API | Checked |
|---|---|---|
| Run any tool with fixed arguments | `ctx.executeTool(name, args)`: argument validation, the `tool_call` and `tool_result` handlers, as a model call. **Only inside a tool's `execute()`**, not in commands or events. Reaches active `direct` tools, never model-only ones. | docs (`extensions.md`, Calling Other Tools) |
| Where nested calls show | events carry `parentToolCallId`; no transcript entries, only `nestedCalls` on the calling tool's result, without results, at most 256 | docs |
| A model call without tools | `ctx.model` and `ctx.modelRegistry.getApiKeyAndHeaders(model)` exist; the call itself through pi-ai (`completeSimple` or similar) | registry: types; pi-ai call: **not checked** |
| A model call over the session, from the cache | none known | **open** |
| Ask the owner | `ctx.ui` | in use |
| A tool or prompt part added after start | breaks the cache; everything is registered at start | `pnpm e2e` |

**The main constraint:** `executeTool` exists only inside a tool call. So a journey step that calls tools must run while some tool of ours is executing: a *carrier*. See [M9](#m9-tool-primitive).

## Stage 1x: Rails

### M0: Engine
✅ · [Base](../../ROADMAP.md#m0-engine) · [Claude Code](claude-code.md#m0-engine)

The engine runs in the extension process (`src/journey.ts`, `src/session.ts`). `drive` sends its brief with `sendUserMessage`; the `tool_call` handler blocks tools outside the station's list and writes outside the working directory. `rail_submit` and `rail_board` are registered at start; `pnpm e2e` proves the cache against a real pi.

### M1: Owner experience
✅ · [Base](../../ROADMAP.md#m1-owner-experience) · [Claude Code](claude-code.md#m1-owner-experience)

The ask dialog (`src/ask-dialog.ts`), the progress widget above the editor (`src/progress.ts`), the UX recorder and smoke rails in `ux/`.

### M2: Rail library
✅ · [Base](../../ROADMAP.md#m2-rail-library) · [Claude Code](claude-code.md#m2-rail-library)

All seven rails run in pi. `spawn` starts a child pi; extensions it needs come through `RAILS_SPAWN_EXTENSIONS`.

### M3: Second host
✅ · [Base](../../ROADMAP.md#m3-second-host) · [Claude Code](claude-code.md#m3-second-host)

Nothing to do in pi: it was the first host. The rename kept `/rail` and the `.pi/rails` folders.

### M4: Claude Code native UI
➖ · [Base](../../ROADMAP.md#m4-claude-code-native-ui) · [Claude Code](claude-code.md#m4-claude-code-native-ui)

Claude Code only. The pi counterpart of its logbook pane is open in [M6](#m6-close-1x).

### M5: Hardening after 0.2.0
⬜ · [Base](../../ROADMAP.md#m5-hardening-after-020) · [Claude Code](claude-code.md#m5-hardening-after-020)

Not ported yet; moved to [M6](#m6-close-1x).

> 📍 **pi is here.** 1x complete for what was built in pi; the Claude Code hardening of M5 is missing.

### M6: Close 1x
⬜ · [Base](../../ROADMAP.md#m6-close-1x) · [Claude Code](claude-code.md#m6-close-1x)

- **Stall pause:** a station whose tool limit blocked 3 calls pauses with the denied tools in the reason, as in Claude Code.
- **Asides:** what the owner types while a station waits is the owner's turn: no tool limit, no nudge, `/rail resume` hands the brief over again.
- **`gated()` in the engine** as `drive`'s done check (was M11), shared with Claude Code.
- **Logbook view:** `/rail log` as a navigable view, if pi's TUI allows it without new prompt parts.
- **Native subagents:** spawn stations run through the active subagent plugin ([pi-subagents](https://github.com/nicobailon/pi-subagents) first, its structured delegation API); a child pi stays the fallback when none is loaded. In Now: [epic](../2-plan/backlog/epic-autopilot-tracer.md), [ADR-0004](../2-plan/decisions/0004-spawn-picks-its-adapter-at-session-start.md).

### M7: Host probes
🔶 1 to 3 done 2026-12-05, 4 open · [Base](../../ROADMAP.md#m7-host-probes) · [Claude Code](claude-code.md#m7-host-probes)

1. A carrier tool calls `read`, an MCP tool and a tool our `tool_call` guard refuses through `ctx.executeTool`; record what comes back and what the session shows.
2. Our guard sees nested calls with `parentToolCallId`: confirm it can tell the code's calls from the model's.
3. A tool-less model call with the session's model and login (`getApiKeyAndHeaders` plus pi-ai); record tokens and whether a JSON schema is honoured.
Results: [development.md](../development.md#autopilot-in-pi-what-the-probes-found).

4. Is there any way to call the model over the session's own context so the prefix comes from the cache? If not, record it as a gap to [Claude Code's `$.model.fork`](claude-code.md#m10-think-primitive).

### M8: Baseline bench
⬜ · [Base](../../ROADMAP.md#m8-baseline-bench) · [Claude Code](claude-code.md#m8-baseline-bench)

Run through RPC like `e2e/run.ts`, with a real model. Tokens from the provider usage on each assistant message, cache reads included.

### M9: Tool primitive
⬜ · [Base](../../ROADMAP.md#m9-tool-primitive) · [Claude Code](claude-code.md#m9-tool-primitive)

Two designs. The tracer tries A as a lease ([ADR-0003](../2-plan/decisions/0003-rail-step-is-a-lease.md), accepted 2026-12-05 after the tracer passed): one `rail_step` call carries every step that needs no model turn, up to the next `drive` or the end. B waits for the bench.

- **A. A carrier tool `rail_step`,** registered at start (cache safe). When the journey reaches a `tool` step, the agent gets a one-line brief to call `rail_step`; its `execute()` runs the journey's `tool`, `think`, `run`, `ask` and `spawn` steps until the next `drive` or the end. Cost: one short model turn per stretch of tool steps.
- **B. Ride on the calls we already have.** The code after a `drive` runs inside that station's `rail_submit` call, and the start inside `rail_board`. No extra turn; a journey started by `/rail` still needs one carrier call for its first stretch.

Both: the code's calls go through our own `tool_call` guard and every other extension's; results are written to the logbook before the next step, so a resume replays them and never runs a write twice.

### M10: Think primitive
⬜ · [Base](../../ROADMAP.md#m10-think-primitive) · [Claude Code](claude-code.md#m10-think-primitive)

A direct call with the session's model and login, outside the transcript, no tools. Schema through the provider's structured output where it has one, and `schema.ts` either way. The session-context option depends on M7 probe 4.

### M11: Agent primitive
➖ merged into [M6](#m6-close-1x), [ADR-0002](../2-plan/decisions/0002-tool-and-think-are-station-kinds.md) · [Base](../../ROADMAP.md#m11-agent-primitive) · [Claude Code](claude-code.md#m11-agent-primitive)

No separate primitive: `drive` with `gated()` in the engine as its done check is part of M6.

### M12: Visibility
⬜ · [Base](../../ROADMAP.md#m12-visibility) · [Claude Code](claude-code.md#m12-visibility)

Nested calls are not in the transcript, so the carrier reports each through `onUpdate` and `details`, and the progress widget shows them as it shows a station's tool calls today.

### M13: Autopilot release
⬜ · [Base](../../ROADMAP.md#m13-autopilot-release) · [Claude Code](claude-code.md#m13-autopilot-release)

Bench in pi against M8. Count the carrier turns of design A in the result.

## Stage 100x: Compiler with approval

### M14: Trace format
⬜ · [Base](../../ROADMAP.md#m14-trace-format) · [Claude Code](claude-code.md#m14-trace-format)

Import from rail logbooks and pi session JSONL. Nested calls have no results in the session, so traces of code-made calls come from the logbook.

### M15: Profiler
⬜ · [Base](../../ROADMAP.md#m15-profiler) · [Claude Code](claude-code.md#m15-profiler)

Host independent once traces are imported.

### M16: Compiler proposals
⬜ · [Base](../../ROADMAP.md#m16-compiler-proposals) · [Claude Code](claude-code.md#m16-compiler-proposals)

Proposals as `/rail` subcommand output; pi skills turn into rails the same way.

### M17: Proof before approval
⬜ · [Base](../../ROADMAP.md#m17-proof-before-approval) · [Claude Code](claude-code.md#m17-proof-before-approval)

Replay runs on the RPC harness of `e2e/`; approval in the ask dialog.

### M18: Independent check
⬜ · [Base](../../ROADMAP.md#m18-independent-check) · [Claude Code](claude-code.md#m18-independent-check)

The reviewer runs as a `spawn` with another model family.

## Stage 1000x: JIT

### M19: Guards
⬜ · [Base](../../ROADMAP.md#m19-guards) · [Claude Code](claude-code.md#m19-guards)

Host independent: checks in the engine around each compiled step.

### M20: Deoptimization
⬜ · [Base](../../ROADMAP.md#m20-deoptimization) · [Claude Code](claude-code.md#m20-deoptimization)

The fallback `agent` step uses the same brief path as `drive`; no tool or prompt part changes, so the cache holds.

### M21: Hot paths
⬜ · [Base](../../ROADMAP.md#m21-hot-paths) · [Claude Code](claude-code.md#m21-hot-paths)

Budgets and rules in pi's settings for the extension.

### M22: Journey record
⬜ · [Base](../../ROADMAP.md#m22-journey-record) · [Claude Code](claude-code.md#m22-journey-record)

Signed from the logbook; the same format in both hosts.
