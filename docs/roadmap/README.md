# Roadmap

Where agent-rails stands, what it has reached, and where it goes. This is the base roadmap; each host has its own, with the same milestones and how that host gets there:

- **[pi roadmap](pi.md)**
- **[Claude Code roadmap](claude-code.md)**

Status as of 2026-12-05, commit `d417af1`, version 0.2.0. Goal: every milestone in **both hosts** (see [Coverage](#coverage)).

## The idea

**AI only where non-determinism pays.** Today a rail orders the work, but every tool call inside a station is still a model turn over the whole session. The goal is the reverse: the code is the loop, and the model is a function the code calls only where judgment or generation is worth its tokens. An earlier project (Autopilot) worked this way and cut tokens on routine tasks by about 90 %. That number is a memory until [M8](#m8-baseline-bench) measures it.

Every step of a rail is one of these functions, from no AI to full AI:

| Function | Who decides | AI cost | Exists |
|---|---|---|---|
| `run` | code: a shell command | none | ✅ |
| `tool` | code: any host tool (built-in, MCP, the question dialog) with fixed arguments | none | ⬜ [M9](#m9-tool-primitive) |
| `ask` | a person | none | ✅ |
| `think` | one model call without tools: pick a branch, return a value, against a schema | one call, only the context the code passes | ⬜ [M10](#m10-think-primitive) |
| `agent` | the agent, free with tools, until a check in code passes | a session turn or more | 🔶 `drive` today, [M11](#m11-agent-primitive) |
| `spawn` | a fresh agent with its own context | a whole agent run | ✅ |

## The stages

The stages are named by what the system can do. The token numbers are tracked separately, because a stage name is not a measured factor: 10x on tokens would mean 90 % fewer, 100x 99 %, 1000x 99.9 %.

| Stage | Who writes the program | Token target |
|---|---|---|
| **1x Rails** | you; the agent does all the work inside each station | baseline |
| **10x Autopilot** | you, with `tool`, `think` and `agent`; AI only where it pays | ≥ 70 % fewer tokens on 3 routine tasks, same result (kill below 50 %) |
| **100x Compiler** | the system proposes, proves it on recorded runs, you approve | compiled steps cost ≥ 90 % less |
| **1000x JIT** | the system compiles hot paths itself, guarded, and falls back when a guard fails | tokens per routine task fall with every repetition, toward 99 % |

### Invariants for every stage

A milestone counts only while all of these hold:

1. **Same result** as the baseline, judged by a check outside the rail, plus holdout tasks that are never optimized for.
2. **Prompt cache untouched:** nothing in the system prompt or tool list changes after start (`pnpm e2e` in pi, [M6](#m6-close-1x) adds the proof in Claude Code).
3. **The host's permissions hold:** a call the code makes is allowed or refused exactly as the model's would be. No rail gets around a deny rule.
4. **Every call the code makes is in the logbook** with its arguments and result, and visible to the owner.
5. `pnpm test` green in both hosts.

## Milestones

Legend: ✅ done · 🔶 partly · ⬜ open · ➖ not applicable, by decision · 📍 here

### Stage 1x: Rails

#### M0 Engine
✅ 2026-12-03 · [pi](pi.md#m0-engine) · [Claude Code](claude-code.md#m0-engine)

`rail.js` with `drive`, `spawn`, `run`, `ask`; a logbook with replay and resume; every answer checked against a schema; tool limits per station by blocking; cache safety with an end-to-end proof; the authoring guide and the `design-doc` rail; `/rail:<name>` commands and `rail_board`.

#### M1 Owner experience
✅ 2026-12-04 · [pi](pi.md#m1-owner-experience) · [Claude Code](claude-code.md#m1-owner-experience)

The question dialog with descriptions, the progress widget, writes only inside the working directory, flow tests for everything the owner meets, the screen recorder and self-test driver for UX checks.

#### M2 Rail library
✅ 2026-12-04 · [pi](pi.md#m2-rail-library) · [Claude Code](claude-code.md#m2-rail-library)

Four rails ported from the AttentionHeads.ai skills, `rfc` and `design-doc`, results that hand off to the agent, and `skip-bench` (0 of 20 runs skipped a step of a short skill, which is why rails target long runs and hard gates).

#### M3 Second host
✅ 2026-12-04, 0.1.x · [pi](pi.md#m3-second-host) · [Claude Code](claude-code.md#m3-second-host)

Renamed to agent-rails. The same `rail.js` and engine run as a Claude Code plugin through its hooks.

#### M4 Claude Code native UI
✅ 2026-12-04, **release 0.2.0** · [pi](pi.md#m4-claude-code-native-ui) · [Claude Code](claude-code.md#m4-claude-code-native-ui)

A hooks module draws the journey: Claude Code's own question dialog, the band above the prompt, cards for rail calls, the logbook pane, and the next station as a prompt from the plugin.

#### M5 Hardening after 0.2.0
✅ 2026-12-05, unreleased · [pi](pi.md#m5-hardening-after-020) · [Claude Code](claude-code.md#m5-hardening-after-020)

A station its tool limit blocks pauses instead of failing; the owner's own turns during a rail are asides; spawn stations run as native background subagents; the `implement-this` rail. So far only in Claude Code.

> 📍 **We are here.** Stage 1x works in both hosts, but the hosts differ in several features, and nothing of 10x exists yet.

#### M6 Close 1x
⬜ · [pi](pi.md#m6-close-1x) · [Claude Code](claude-code.md#m6-close-1x)

Both hosts reach the same 1x features ([Coverage](#coverage)): stall pause and asides in pi; the cache proof, authoring commands and trust gate in Claude Code. `gated()` moves from six rails into the engine. Release 0.3.0.
**Done when** every 1x row of the coverage table is ✅ in both columns and `pnpm test` and `pnpm e2e` are green.

### Stage 10x: Autopilot

#### M7 Host probes
⬜ · [pi](pi.md#m7-host-probes) · [Claude Code](claude-code.md#m7-host-probes)

Short probes confirm the host APIs this stage builds on, in the installed versions, before any design is fixed. Results go into [development.md](../development.md).
**Done when** each API used by M9 and M10 has a recorded probe result: works, works with a limit, or does not work.

#### M8 Baseline bench
⬜ · [pi](pi.md#m8-baseline-bench) · [Claude Code](claude-code.md#m8-baseline-bench)

Three routine tasks (for example: find all TODOs, classify them, ask, fix; the `rfc` discovery; a review) as plain `drive` rails. Measured per run: input and output tokens, cache reads, time, and a check of the result outside the rail. Plus two holdout tasks.
**Done when** `bench/autopilot/` holds the baseline table for both hosts, from at least three runs per task.

#### M9 Tool primitive
⬜ · [pi](pi.md#m9-tool-primitive) · [Claude Code](claude-code.md#m9-tool-primitive)

`j.tool(name, args)`: the code calls any tool the session has (built-in, MCP, the question dialog) with fixed arguments, through the host's hooks and permissions. On resume the result comes from the logbook; the tool never runs twice.
**Done when** tests show a call that runs, a call the host's guard refuses, and a resume that does not repeat a write.

#### M10 Think primitive
⬜ · [pi](pi.md#m10-think-primitive) · [Claude Code](claude-code.md#m10-think-primitive)

`j.think(prompt, { output, context })`: one model call without tools. It picks a branch or returns a value, checked against the schema. `context` is only what the code passes; an option lets it see the session itself where the host can do that from the cache.
**Done when** tests show a valid answer, an answer the schema refuses with a retry, and the call's tokens in the logbook.

#### M11 Agent primitive
⬜ · [pi](pi.md#m11-agent-primitive) · [Claude Code](claude-code.md#m11-agent-primitive)

`j.agent(goal, { tools, done })`: the agent works freely with the listed tools until a check in code passes. `drive` becomes this, and `gated()` goes into it.
**Done when** the shipped rails run on `agent` unchanged in behavior, and a `done` check that fails sends the agent back with the reason.

#### M12 Visibility
⬜ · [pi](pi.md#m12-visibility) · [Claude Code](claude-code.md#m12-visibility)

Every `tool` and `think` call shows to the owner while it runs and stays in the logbook with arguments, result and tokens.
**Done when** a UX recording shows each call of a bench run, and `/rail log` lists them.

#### M13 Autopilot release
⬜ · [pi](pi.md#m13-autopilot-release) · [Claude Code](claude-code.md#m13-autopilot-release)

The three bench tasks rewritten with `tool`, `think` and `agent`, measured against M8. Release 0.4.0.
**Done when** the bench table shows ≥ 70 % fewer tokens with the same result in both hosts and the holdouts stay green. Below 50 %: keep the primitives, drop the claim. The README states savings only with these numbers.

### Stage 100x: Compiler with approval

#### M14 Trace format
⬜ · [pi](pi.md#m14-trace-format) · [Claude Code](claude-code.md#m14-trace-format)

One format for what happened in a piece of work: rail logbooks and ordinary sessions of either host, each tool call with arguments, result, tokens and the model turn that chose it.
**Done when** a pi session and a Claude Code session of the same task import into it and line up.

#### M15 Profiler
⬜ · [pi](pi.md#m15-profiler) · [Claude Code](claude-code.md#m15-profiler)

Cost per step, and where the work was deterministic: the same tool calls across runs, or arguments that follow from earlier results.
**Done when** it finds the deterministic steps in the M8 baseline runs that M13 compiled by hand.

#### M16 Compiler proposals
⬜ · [pi](pi.md#m16-compiler-proposals) · [Claude Code](claude-code.md#m16-compiler-proposals)

From the profile it proposes: an `agent` step becomes `tool` plus `think`; a recurring session becomes a new rail; a skill becomes a rail. Each proposal is a diff of `rail.js`.
**Done when** it proposes at least the rewrites of M13 on its own.

#### M17 Proof before approval
⬜ · [pi](pi.md#m17-proof-before-approval) · [Claude Code](claude-code.md#m17-proof-before-approval)

A proposal runs against the recorded runs (replay) and the bench before the owner sees it. The owner gets the diff, the token difference and the result checks, and says yes or no.
**Done when** a proposal that changes a result is stopped before it reaches the owner.

#### M18 Independent check
⬜ · [pi](pi.md#m18-independent-check) · [Claude Code](claude-code.md#m18-independent-check)

A reviewer agent of another model family runs the bench and the replay itself and confirms or rejects the stage.
**Done when** its report agrees with the bench table.

### Stage 1000x: JIT

#### M19 Guards
⬜ · [pi](pi.md#m19-guards) · [Claude Code](claude-code.md#m19-guards)

Every compiled step checks its assumptions: the shape of a tool result, the schema, its preconditions.
**Done when** a mutation test that breaks an assumption trips the guard every time.

#### M20 Deoptimization
⬜ · [pi](pi.md#m20-deoptimization) · [Claude Code](claude-code.md#m20-deoptimization)

When a guard trips, only that step falls back to `agent`. The agent solves it freely, the run is recorded, and the step is compiled again.
**Done when** a run with a tripped guard ends with the same result as the baseline and the step is recompiled.

#### M21 Hot paths
⬜ · [pi](pi.md#m21-hot-paths) · [Claude Code](claude-code.md#m21-hot-paths)

What runs the same often enough is compiled without asking, within budgets and rules the owner sets.
**Done when** the tokens per task fall over repetitions while the holdouts stay green.

#### M22 Journey record
⬜ · [pi](pi.md#m22-journey-record) · [Claude Code](claude-code.md#m22-journey-record)

A signed record per journey: rail hash, steps, approvals, models. The process proof for teams.
**Done when** a changed record fails verification.

## Backlog

- **B1 Visual workflow editor.** Build and change rails by drag and drop, with connections drawn like a diagram, as Sandy could. The compiled flows of M16 to M21 become visible and editable in it.

## Coverage

Each capability in each host. The goal is ✅ in every cell.

| Capability | Milestone | pi | Claude Code |
|---|---|---|---|
| `drive`, `run`, `ask`, `spawn` | M0 | ✅ | ✅ |
| Logbook, replay, resume | M0 | ✅ | ✅ |
| Schema check on every answer | M0 | ✅ | ✅ |
| Tool limits by blocking; writes only in the working directory | M0, M1 | ✅ | ✅ |
| `rail_board` (the agent starts a rail) | M0 | ✅ | ✅ |
| Question in the host's own dialog | M1, M4 | ✅ | ✅ |
| Progress view of the journey | M1, M4 | ✅ widget | ✅ band |
| Logbook pane | M4 | ⬜ | ✅ |
| Cache safety proven end to end | M0, M6 | ✅ `pnpm e2e` | ⬜ |
| Stall pause (tool limit blocks, journey pauses) | M5, M6 | ⬜ | ✅ |
| Owner's turns are asides | M5, M6 | ⬜ | ✅ |
| Spawn as native subagents | M5, M6 | ⬜ via the active subagent plugin | ✅ |
| Spawn with a chosen model | M6 | ✅ | ⬜ |
| Authoring commands (`/rail new`, `/rail docs`, `/rail:<name>`, Tab) | M0, M6 | ✅ | ⬜ |
| Project rails only in trusted projects | M0, M6 | ✅ | ⬜ |
| `gated()` in the engine | M6 | ⬜ | ⬜ |
| `tool` | M9 | ⬜ | ⬜ |
| `think` | M10 | ⬜ | ⬜ |
| `agent` with a done check | M11 | 🔶 `drive` | 🔶 `drive` |
| Code-made calls visible and logged | M12 | ⬜ | ⬜ |
| Token bench | M8, M13 | ⬜ | ⬜ |
| Trace import, profiler, compiler | M14–M18 | ⬜ | ⬜ |
| Guards, deoptimization, hot paths, record | M19–M22 | ⬜ | ⬜ |

The 1x rows with ⬜ are the gaps [M6](#m6-close-1x) closes before 10x. A gap may stay only as ➖, a decision written down in the host's roadmap.
