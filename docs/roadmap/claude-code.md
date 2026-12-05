# Roadmap in Claude Code

How agent-rails reaches each milestone of the [base roadmap](README.md) in Claude Code. Same milestones, same headings; the other host: [pi roadmap](pi.md).

Status as of 2026-12-05, commit `d417af1`, tested with Claude Code 2.1.336. Legend: ✅ done · 🔶 partly · ⬜ open · ➖ not applicable, by decision · 📍 here

## What Claude Code gives us

The plugin has two halves: **command hooks** (`src/claude/hook.ts`, a short `node` process per event that replays the journey) and a **hooks module** (`hooks/rails-ui.tsx`, long-lived, with the `$` API). The APIs this roadmap needs are on `$`, so they run in the module.

| Need | Claude Code API | Checked |
|---|---|---|
| Run any tool with fixed arguments | `$.tool.call({ tool, ...args })`: the event `tool.call`, the hooks, the permission check, then the tool, under its own `tool_use_id` | types only |
| ⚠ Permissions of that call | **every "ask" becomes "allow", and deny rules do not apply** (they bind only the model). `$.tool.check` returns the session's real verdict without running anything | types only |
| An MCP tool directly | `$.mcp.call(server, tool, args)` | types only |
| A model call without tools | `$.model.complete({ model, prompt, system, schema, effort })`; `isSchemaApplied` says whether the schema held | types only |
| A model call over the session, from the cache | `$.model.fork({ prompt })`: the main thread's last request with the prompt after it, every tool denied | types only |
| Pick one label | `$.model.classify(text, labels)` | types only |
| Ask the owner | `$.ui.ask` | in use |

"Types only" means read in `.claude-plugin/types/claude-code/index.d.ts`, not run. [M7](#m7-host-probes) runs them.

**The main constraint:** the engine runs in command hooks, the APIs in the module. The module already runs work for the engine this way (native subagents: `hook.ts spawns`, then `hook.ts spawned`), and `tool` and `think` follow that pattern. **Without the module** (`claude -p`, older Claude Code) there is no `$`; see [M9](#m9-tool-primitive).

## Stage 1x: Rails

### M0 Engine
✅ · [Base](README.md#m0-engine) · [pi](pi.md#m0-engine)

The same engine through hooks: briefs through the Stop hook and `additionalContext` at UserPromptSubmit, PreToolUse refuses tools outside the station's list. `rail_board` and `rail_submit` come from the plugin's MCP server (`src/claude/mcp.ts`).

### M1 Owner experience
✅ · [Base](README.md#m1-owner-experience) · [pi](pi.md#m1-owner-experience)

Came with [M4](#m4-claude-code-native-ui); without the module the question and the next step show in the chat.

### M2 Rail library
✅ · [Base](README.md#m2-rail-library) · [pi](pi.md#m2-rail-library)

All seven rails run; skills are also found in installed plugins.

### M3 Second host
✅ 0.1.0, 0.1.1 · [Base](README.md#m3-second-host) · [pi](pi.md#m3-second-host)

The plugin, pnpm without peer dependencies, the version bump that `/plugin update` needs, a README and demo for the first run, REPL and Poll let through under Code Mode.

### M4 Claude Code native UI
✅ 0.2.0 · [Base](README.md#m4-claude-code-native-ui) · [pi](pi.md#m4-claude-code-native-ui)

Status line, the ask in Claude Code's own dialog, the band, toasts, the next station as a prompt from the plugin, rail calls as cards, `list`, `check` and `log` without the model, the logbook pane.

### M5 Hardening after 0.2.0
✅ unreleased · [Base](README.md#m5-hardening-after-020) · [pi](pi.md#m5-hardening-after-020)

Stall pause, owner asides, spawn as native background subagents, the `implement-this` rail.

> 📍 **Claude Code is here.** Ahead of pi in owner experience; behind it in the cache proof and authoring commands. No 10x API has been run yet.

### M6 Close 1x
⬜ · [Base](README.md#m6-close-1x) · [pi](pi.md#m6-close-1x)

- **Cache proof:** an end-to-end check like pi's `pnpm e2e`: over a full journey, the cache reads per request show no break. The plugin adds prompts and context, never tools, so this should hold; today it is unproven.
- **Authoring commands:** `/rails:rail new` and `/rails:rail docs`; Tab completion and one command per rail where Claude Code allows it.
- **Trust gate** for project rails, or a documented decision why the plugin relies on Claude Code's own.
- **Spawn with a chosen model:** check whether `$.agent.spawn` takes a model.
- **`gated()` in the engine**, shared with pi.
- Release 0.3.0 (`version` in `.claude-plugin/plugin.json`, `package.json`, `src/claude/mcp.ts`).

### M7 Host probes
⬜ · [Base](README.md#m7-host-probes) · [pi](pi.md#m7-host-probes)

A probe module in a scratch plugin, against the installed Claude Code:

1. `$.tool.call` with `Read`, an MCP tool and `AskUserQuestion`: the result, whether it shows in the transcript, whether our PreToolUse guard sees it.
2. A tool a deny rule refuses: confirm `$.tool.call` runs it anyway and `$.tool.check` says `deny`.
3. `$.model.complete` with a schema; `$.model.fork` after a few turns: tokens and cache reads of each.
4. Whether the module runs under `claude -p`.

### M8 Baseline bench
⬜ · [Base](README.md#m8-baseline-bench) · [pi](pi.md#m8-baseline-bench)

`claude -p --output-format stream-json` per run; tokens and cache reads from the usage of each message.

### M9 Tool primitive
⬜ · [Base](README.md#m9-tool-primitive) · [pi](pi.md#m9-tool-primitive)

- The engine writes a waiting tool step; at the end of the turn the module reads it (`hook.ts tools`), runs **`$.tool.check` first**, then `$.tool.call`, and records the result (`hook.ts tool-done`). The next step follows as with spawns.
- **Permissions:** `deny` fails the step with the reason; `ask` opens the owner's dialog before the call, as Claude Code would have; `allow` runs it. This keeps invariant 3 of the base roadmap, since `$.tool.call` alone would get around deny rules.
- **Without the module:** fail the rail at `/rails:rail check` with the reason, or fall back to the agent calling the tool with the arguments rewritten in PreToolUse (`updatedInput`, to probe). Decide after M7.

### M10 Think primitive
⬜ · [Base](README.md#m10-think-primitive) · [pi](pi.md#m10-think-primitive)

`think` with `context` runs `$.model.complete` with the schema; with the session option it runs `$.model.fork`, whose prefix comes from the cache. A choice between labels can use `$.model.classify`. The result still passes `schema.ts`, since a provider may not apply the schema.

### M11 Agent primitive
⬜ · [Base](README.md#m11-agent-primitive) · [pi](pi.md#m11-agent-primitive)

`drive` with a `done` check in the hook that records `rail_submit`; a failed check answers the call with the reason.

### M12 Visibility
⬜ · [Base](README.md#m12-visibility) · [pi](pi.md#m12-visibility)

Each code-made call as a card in the chat (`$.session.append`, as the ask card does) and in the band while it runs; the logbook pane lists it.

### M13 Autopilot release
⬜ · [Base](README.md#m13-autopilot-release) · [pi](pi.md#m13-autopilot-release)

Bench in Claude Code against M8, once with `think` through `complete` and once through `fork`.

## Stage 100x: Compiler with approval

### M14 Trace format
⬜ · [Base](README.md#m14-trace-format) · [pi](pi.md#m14-trace-format)

Import from rail logbooks and Claude Code transcripts (JSONL under `~/.claude/projects`).

### M15 Profiler
⬜ · [Base](README.md#m15-profiler) · [pi](pi.md#m15-profiler)

Host independent once traces are imported.

### M16 Compiler proposals
⬜ · [Base](README.md#m16-compiler-proposals) · [pi](pi.md#m16-compiler-proposals)

Proposals shown in a pane like the logbook, with the diff.

### M17 Proof before approval
⬜ · [Base](README.md#m17-proof-before-approval) · [pi](pi.md#m17-proof-before-approval)

Replay through `claude -p`; approval in Claude Code's dialog.

### M18 Independent check
⬜ · [Base](README.md#m18-independent-check) · [pi](pi.md#m18-independent-check)

The reviewer as a native subagent; another model family needs a pi or external run.

## Stage 1000x: JIT

### M19 Guards
⬜ · [Base](README.md#m19-guards) · [pi](pi.md#m19-guards)

Host independent: checks in the engine around each compiled step.

### M20 Deoptimization
⬜ · [Base](README.md#m20-deoptimization) · [pi](pi.md#m20-deoptimization)

The fallback `agent` step uses the `Next station` prompt path.

### M21 Hot paths
⬜ · [Base](README.md#m21-hot-paths) · [pi](pi.md#m21-hot-paths)

Budgets and rules in the plugin's settings.

### M22 Journey record
⬜ · [Base](README.md#m22-journey-record) · [pi](pi.md#m22-journey-record)

Signed from the logbook; the same format in both hosts.
