# Roadmap: agent-rails

Outcome roadmap by horizon (Now-Next-Later). Every milestone in Now is a bet that ends in a go/kill decision on its kill date; decided milestones move to "Done or killed". M0 to M5 were finished before the project followed the PDLC, so they carry no decision line. Only "Now" is broken into [epics and stories](docs/2-plan/backlog/). Each host has its own roadmap with the same milestones and how that host reaches them:

- **[pi roadmap](docs/roadmap/pi.md)**
- **[Claude Code roadmap](docs/roadmap/claude-code.md)**

Status as of 2026-12-05, branch `autopilot`, version 0.2.0. Goal: every milestone in **both hosts** (see [Coverage](#coverage)). The bet behind "Now", its metric and its kill date are in the [hypothesis](docs/2-plan/hypothesis.md).

## The idea

**AI only where non-determinism pays.** Today a rail orders the work, but every tool call inside a station is still a model turn over the whole session. The goal is the reverse: the code is the loop, and the model is a function the code calls only where judgment or generation is worth its tokens. An earlier project (Autopilot) worked this way and cut tokens on routine tasks by about 90 %. That number is a memory until [M8](#m8-baseline-bench) measures it.

Every step of a rail is one of these station kinds, from no AI to full AI ([ADR-0002](docs/2-plan/decisions/0002-tool-and-think-are-station-kinds.md)):

| Station kind | Who decides | AI cost | Exists |
|---|---|---|---|
| `run` | code: a shell command | none | ✅ |
| `tool` | code: any host tool (built-in, MCP, the question dialog) with fixed arguments | none | ⬜ [M9](#m9-tool-primitive) |
| `ask` | a person | none | ✅ |
| `think` | one model call without tools: pick a branch, return a value, against a schema | one call, only the context the code passes | ⬜ [M10](#m10-think-primitive) |
| `drive` | the agent, free with the station's tools; a check in code may send it back | a session turn or more | ✅, the check in the engine: [M6](#m6-close-1x) |
| `spawn` | a fresh agent with its own context | a whole agent run | ✅ |

## The stages

The stages are named by what the system can do. The token numbers are tracked separately, because a stage name is not a measured factor: 10x on tokens would mean 90 % fewer, 100x 99 %, 1000x 99.9 %.

| Stage | Who writes the program | Token target |
|---|---|---|
| **1x Rails** | you; the agent does all the work inside each station | baseline |
| **10x Autopilot** | you, with `tool` and `think` next to `drive`; AI only where it pays | ≥ 70 % fewer tokens on the SDLC suite (10 tasks, 5 categories, 2 runs each), same result (kill below 50 %) |
| **100x Compiler** | the system proposes, proves it on recorded runs, you approve | compiled steps cost ≥ 90 % less |
| **1000x JIT** | the system compiles hot paths itself, guarded, and falls back when a guard fails | tokens per routine task fall with every repetition, toward 99 % |

### Invariants for every stage

A milestone counts only while all of these hold:

1. **Same result** as the baseline, judged by a check outside the rail, plus holdout tasks that are never optimized for.
2. **Prompt cache untouched:** nothing in the system prompt or tool list changes after start (`pnpm e2e` in pi, [M6](#m6-close-1x) adds the proof in Claude Code).
3. **The host's permissions hold:** a call the code makes is allowed or refused exactly as the model's would be. No rail gets around a deny rule.
4. **Every call the code makes is in the logbook** with its arguments and result, and visible to the owner.
5. `scripts/check.sh` green, and the contract suite green in every host that claims the milestone.

Legend: ✅ done · 🔶 partly · ⬜ open · ➖ not applicable, by decision · 📍 here

## Now

### M13: Autopilot release
⬜ · [pi](docs/roadmap/pi.md#m13-autopilot-release) · [Claude Code](docs/roadmap/claude-code.md#m13-autopilot-release)

**Outcome: autopilot in pi and Claude Code.** A rail's code calls tools, the model and subagents itself, under the host's guards; the owner sees every call; users bind the tools a rail needs to the plugins and MCP servers they have; ten ready rails cover routine software work; a routine task costs at least 70 % fewer tokens with the same result. Claude Code moved into Now on 2026-12-05 because most people use it (owner).

- Exit criteria: the bench table shows at least 70 % fewer tokens (input, output and cache reads, subagents included) than the plain rails on the [SDLC suite](docs/2-plan/backlog/epic-sdlc-bench.md): 10 tasks in 5 categories, each run twice per rail, in pi and in Claude Code, the same result by the outside check, and both holdouts green; every ✅ pi row of the [coverage table](#coverage) is ✅ for Claude Code; released (version by the [release rules](docs/4-release/release.md)). Below 50 %: keep the station kinds for the control they give and drop the claim; the README states savings only with these numbers.
- Kill date: 2026-12-19 ([kill criteria](docs/2-plan/hypothesis.md#kill-criteria))
- Epics, in this order:
  1. [Baseline bench](docs/2-plan/backlog/epic-baseline-bench.md): step M8 in pi
  2. [Autopilot tracer](docs/2-plan/backlog/epic-autopilot-tracer.md): steps M9, M10 and spawn through pi-subagents, then the go/kill measurement
  3. [Harden autopilot](docs/2-plan/backlog/epic-harden-autopilot.md): step M12 and the invariants' saboteurs
  4. [Ship autopilot in pi](docs/2-plan/backlog/epic-ship-autopilot-pi.md): the pi half of M13, 0.3.0
  5. [Autopilot in Claude Code](docs/2-plan/backlog/epic-claude-code-autopilot.md): the pi features in Claude Code, from the probes on
  6. [Tool map](docs/2-plan/backlog/epic-tool-map.md): see every tool, bind roles to them per rail, repository or user; spike and RFC first
  7. [SDLC rails](docs/2-plan/backlog/epic-sdlc-rails.md): ten configurable autopilot rails, two per category
  8. [SDLC bench](docs/2-plan/backlog/epic-sdlc-bench.md): the ten rails measured in both hosts, two runs each

M13 is the one bet in Now; it gets its go/kill decision here, as a 'Decision:' line, on or before the kill date ([go/kill measurement](docs/2-plan/backlog/story-tracer-measured.md)). Its steps are the 10x milestones M7 to M12 below in both hosts, and from [M6](#m6-close-1x) the 1x features Claude Code lacks and pi has, and spawn through the active subagent plugin ([ADR-0004](docs/2-plan/decisions/0004-spawn-picks-its-adapter-at-session-start.md)). The pi half came first (epics 1 to 4); the Claude Code half was in Next until 2026-12-05.

Decision: change, 2026-12-05. On todo-fix the tracer saved 35 % without its review step and cost 3 % more with it, below the 50 % bar ([table](bench/autopilot/README.md#tracer-against-baseline-todo-fix-in-pi)). The owner chose to measure again on a larger routine task with more steps, on `claude-haiku-5-5` at thinking `high`, before the kill date ([story](docs/2-plan/backlog/story-bench-release-prep.md)). Thresholds and kill date are unchanged.

Decision: go, 2026-12-05. On release-prep (`claude-haiku-5-5`, thinking `high`, run after the plain baseline) the tracer saved 72.8 % of the tokens by the agreed count (input, output and cache reads, subagents included), with the same outside check passing and both holdouts green; on todo-fix, a 5-turn task, 2.5 % ([bench](bench/autopilot/README.md#rerun-after-the-plain-baseline-and-the-agreed-token-count)). Above the 50 % bar: keep building. The 70 % claim stands only once 3 routine tasks show it, as the exit criteria say; until then the README states savings only with these numbers and tasks. More tasks: [SDLC bench](docs/2-plan/backlog/epic-sdlc-bench.md).

> 📍 **We are here.** The bench harness, the baseline and the `tool`, `think` and `spawn` stations are done (2026-12-05); the tracer passed the go bar on release-prep. Next: Claude Code to the same features, the tool map, and ten SDLC rails measured in both hosts (owner, 2026-12-05). ADR-0002 to ADR-0005 are accepted.

#### M7 Host probes
🔶 pi: probes 1 to 3 done, 4 open · ⬜ Claude Code (Next) · [pi](docs/roadmap/pi.md#m7-host-probes) · [Claude Code](docs/roadmap/claude-code.md#m7-host-probes)

Short probes confirm the host APIs this stage builds on, in the installed versions, before any design is fixed. Results go into [development.md](docs/development.md#autopilot-in-pi-what-the-probes-found).
**Done when** each API used by M9 and M10 has a recorded probe result: works, works with a limit, or does not work.

#### M8 Baseline bench
⬜ · [pi](docs/roadmap/pi.md#m8-baseline-bench) · [Claude Code](docs/roadmap/claude-code.md#m8-baseline-bench)

Three routine tasks (for example: find all TODOs, classify them, ask, fix; the `rfc` discovery; a review) as plain `drive` rails. Measured per run: input and output tokens, cache reads, time, and a check of the result outside the rail. Plus two holdout tasks.
**Done when** `bench/autopilot/` holds the baseline table from at least three runs per task: pi in Now, Claude Code in Next.

#### M9 Tool primitive
⬜ · [pi](docs/roadmap/pi.md#m9-tool-primitive) · [Claude Code](docs/roadmap/claude-code.md#m9-tool-primitive)

`j.tool(station, args)`: the code calls any tool the session has (built-in, MCP, the question dialog) with fixed arguments, through the host's hooks and permissions. On resume the result comes from the logbook; the tool never runs twice. In pi through the carrier `rail_step` ([ADR-0003](docs/2-plan/decisions/0003-rail-step-is-a-lease.md)).
**Done when** tests show a call that runs, a call the host's guard refuses, and a resume that does not repeat a write.

#### M10 Think primitive
⬜ · [pi](docs/roadmap/pi.md#m10-think-primitive) · [Claude Code](docs/roadmap/claude-code.md#m10-think-primitive)

`j.think(station, vars)`: one model call without tools. It picks a branch or returns a value, checked against the station's schema. Its context is only what the code passes; an option lets it see the session itself where the host can do that from the cache.
**Done when** tests show a valid answer, an answer the schema refuses with a retry, and the call's tokens in the logbook.

#### M12 Visibility
⬜ · [pi](docs/roadmap/pi.md#m12-visibility) · [Claude Code](docs/roadmap/claude-code.md#m12-visibility)

Every `tool` and `think` call shows to the owner while it runs and stays in the logbook with arguments, result and tokens.
**Done when** a UX recording shows each call of a bench run, and `/rail log` lists them.

## Next

- **M6, the rest of closing 1x**: what pi lacks and Claude Code has (stall pause, asides, logbook pane) and `gated()` in the engine; after Now because none of it blocks the bet.

### M6: Close 1x
🔶 spawn through the subagent plugin is in Now · [pi](docs/roadmap/pi.md#m6-close-1x) · [Claude Code](docs/roadmap/claude-code.md#m6-close-1x)

Both hosts reach the same 1x features ([Coverage](#coverage)): stall pause and asides in pi; the cache proof, authoring commands and trust gate in Claude Code. `gated()` moves from six rails into the engine as `drive`'s done check: a failed check sends the agent back with the reason (this was M11, [ADR-0002](docs/2-plan/decisions/0002-tool-and-think-are-station-kinds.md)).
**Done when** every 1x row of the coverage table is ✅ in both columns and `scripts/check.sh` and `pnpm e2e` are green.

## Later

**Stage 100x: Compiler with approval**, once 10x has measured numbers in both hosts.

### M14: Trace format
⬜ · [pi](docs/roadmap/pi.md#m14-trace-format) · [Claude Code](docs/roadmap/claude-code.md#m14-trace-format)

One format for what happened in a piece of work: rail logbooks and ordinary sessions of either host, each tool call with arguments, result, tokens and the model turn that chose it.
**Done when** a pi session and a Claude Code session of the same task import into it and line up.

### M15: Profiler
⬜ · [pi](docs/roadmap/pi.md#m15-profiler) · [Claude Code](docs/roadmap/claude-code.md#m15-profiler)

Cost per step, and where the work was deterministic: the same tool calls across runs, or arguments that follow from earlier results.
**Done when** it finds the deterministic steps in the M8 baseline runs that M13 compiled by hand.

### M16: Compiler proposals
⬜ · [pi](docs/roadmap/pi.md#m16-compiler-proposals) · [Claude Code](docs/roadmap/claude-code.md#m16-compiler-proposals)

From the profile it proposes: an `agent` step becomes `tool` plus `think`; a recurring session becomes a new rail; a skill becomes a rail. Each proposal is a diff of `rail.js`.
**Done when** it proposes at least the rewrites of M13 on its own.

### M17: Proof before approval
⬜ · [pi](docs/roadmap/pi.md#m17-proof-before-approval) · [Claude Code](docs/roadmap/claude-code.md#m17-proof-before-approval)

A proposal runs against the recorded runs (replay) and the bench before the owner sees it. The owner gets the diff, the token difference and the result checks, and says yes or no.
**Done when** a proposal that changes a result is stopped before it reaches the owner.

### M18: Independent check
⬜ · [pi](docs/roadmap/pi.md#m18-independent-check) · [Claude Code](docs/roadmap/claude-code.md#m18-independent-check)

A reviewer agent of another model family runs the bench and the replay itself and confirms or rejects the stage.
**Done when** its report agrees with the bench table.

**Stage 1000x: JIT**

### M19: Guards
⬜ · [pi](docs/roadmap/pi.md#m19-guards) · [Claude Code](docs/roadmap/claude-code.md#m19-guards)

Every compiled step checks its assumptions: the shape of a tool result, the schema, its preconditions.
**Done when** a mutation test that breaks an assumption trips the guard every time.

### M20: Deoptimization
⬜ · [pi](docs/roadmap/pi.md#m20-deoptimization) · [Claude Code](docs/roadmap/claude-code.md#m20-deoptimization)

When a guard trips, only that step falls back to `agent`. The agent solves it freely, the run is recorded, and the step is compiled again.
**Done when** a run with a tripped guard ends with the same result as the baseline and the step is recompiled.

### M21: Hot paths
⬜ · [pi](docs/roadmap/pi.md#m21-hot-paths) · [Claude Code](docs/roadmap/claude-code.md#m21-hot-paths)

What runs the same often enough is compiled without asking, within budgets and rules the owner sets.
**Done when** the tokens per task fall over repetitions while the holdouts stay green.

### M22: Journey record
⬜ · [pi](docs/roadmap/pi.md#m22-journey-record) · [Claude Code](docs/roadmap/claude-code.md#m22-journey-record)

A signed record per journey: rail hash, steps, approvals, models. The process proof for teams.
**Done when** a changed record fails verification.

### B1: Visual workflow editor
⬜ · backlog, no host plan yet

Build and change rails by drag and drop, with connections drawn like a diagram, as Sandy could. The compiled flows of M16 to M21 become visible and editable in it.

## Done or killed

### M0: Engine
✅ 2026-12-03 · [pi](docs/roadmap/pi.md#m0-engine) · [Claude Code](docs/roadmap/claude-code.md#m0-engine)

`rail.js` with `drive`, `spawn`, `run`, `ask`; a logbook with replay and resume; every answer checked against a schema; tool limits per station by blocking; cache safety with an end-to-end proof; the authoring guide and the `design-doc` rail; one `/rail:` command per rail and `rail_board`.

### M1: Owner experience
✅ 2026-12-04 · [pi](docs/roadmap/pi.md#m1-owner-experience) · [Claude Code](docs/roadmap/claude-code.md#m1-owner-experience)

The question dialog with descriptions, the progress widget, writes only inside the working directory, flow tests for everything the owner meets, the screen recorder and self-test driver for UX checks.

### M2: Rail library
✅ 2026-12-04 · [pi](docs/roadmap/pi.md#m2-rail-library) · [Claude Code](docs/roadmap/claude-code.md#m2-rail-library)

Four rails ported from the AttentionHeads.ai skills, `rfc` and `design-doc`, results that hand off to the agent, and `skip-bench` (0 of 20 runs skipped a step of a short skill, which is why rails target long runs and hard gates).

### M3: Second host
✅ 2026-12-04, 0.1.x · [pi](docs/roadmap/pi.md#m3-second-host) · [Claude Code](docs/roadmap/claude-code.md#m3-second-host)

Renamed to agent-rails. The same `rail.js` and engine run as a Claude Code plugin through its hooks.

### M4: Claude Code native UI
✅ 2026-12-04, **release 0.2.0** · [pi](docs/roadmap/pi.md#m4-claude-code-native-ui) · [Claude Code](docs/roadmap/claude-code.md#m4-claude-code-native-ui)

A hooks module draws the journey: Claude Code's own question dialog, the band above the prompt, cards for rail calls, the logbook pane, and the next station as a prompt from the plugin.

### M5: Hardening after 0.2.0
✅ 2026-12-05, unreleased · [pi](docs/roadmap/pi.md#m5-hardening-after-020) · [Claude Code](docs/roadmap/claude-code.md#m5-hardening-after-020)

A station its tool limit blocks pauses instead of failing; the owner's own turns during a rail are asides; spawn stations run as native background subagents; the `implement-this` rail. So far only in Claude Code.

### M11: Agent primitive
➖ merged into [M6](#m6-close-1x) on 2026-12-05 · [pi](docs/roadmap/pi.md#m11-agent-primitive) · [Claude Code](docs/roadmap/claude-code.md#m11-agent-primitive)

`j.agent(goal, { tools, done })` would have repeated `drive`. `drive` plus a loop in `run()` covers it, and the done check is `gated()` moved into the engine ([ADR-0002](docs/2-plan/decisions/0002-tool-and-think-are-station-kinds.md)).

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
| Spawn as native subagents | M5, M6 | ⬜ via the active subagent plugin (Now) | ✅ |
| Spawn with a chosen model | M6 | ✅ | ⬜ |
| Authoring commands (`/rail new`, `/rail docs`, one `/rail:` command per rail, Tab) | M0, M6 | ✅ | ⬜ |
| Project rails only in trusted projects | M0, M6 | ✅ | ⬜ |
| `drive` with a done check (`gated()` in the engine) | M6 | ⬜ | ⬜ |
| `tool` | M9 | ⬜ | ⬜ |
| `think` | M10 | ⬜ | ⬜ |
| Code-made calls visible and logged | M12 | ⬜ | ⬜ |
| Token bench | M8, M13 | 🔶 release-prep, todo-fix | ⬜ |
| Tool catalog (`/rail tools`, MCP included) | M13 | ⬜ | ⬜ |
| Tool map: roles bound per rail, repository, user | M13 | ⬜ | ⬜ |
| Ten SDLC autopilot rails | M13 | ⬜ | ⬜ |
| Trace import, profiler, compiler | M14–M18 | ⬜ | ⬜ |
| Guards, deoptimization, hot paths, record | M19–M22 | ⬜ | ⬜ |

The 1x rows with ⬜ are the gaps [M6](#m6-close-1x) closes. A gap may stay only as ➖, a decision written down in the host's roadmap.
