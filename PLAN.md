# Plan: full autopilot with tool controls, first pi, then Claude Code

Goal: a rail's code calls tools, the model and subagents directly, step by step, under the host's guards. pi first, Claude Code with the same contract after. Milestones live in [docs/roadmap](docs/roadmap/README.md).

## What changed

**1. The old autopilot never called pi tools from code.** It's in `~/projects/sandy/extensions/pi/work/autopilot` (repo sandy-ade).
- `session.step` is our `drive`: one model turn, tools blocked outside the list. `session.exec` is our `run`.
- Its best piece is `autopilots/fix.ts`. The code gathers the context itself and makes **one** model call through `ctx.modelRegistry.streamSimple`, with a forced `submit_patch` tool as structured output. The code then checks the patch, writes it itself, runs the test, and loops. pi tools aren't involved at all.
- That is exactly the `think` step this plan needs, and it already ran in your setup.

**2. Direct tool calls from code exist in Fabric** (`pi/fabric`, `fabric_exec`). It calls `ctx.executeTool()` inside its own tool's `execute()`, and every `tool_call` handler still applies. That's the carrier pattern from my plan, and it has run on Pi 1.0+.

**3. pi-subagents has a proper seam for other extensions.** Its structured delegation API (`docs/extension-api.md`):
- runs one foreground agent per request;
- can be called from any event callback, so it needs no carrier;
- identifies each call by `ownerRunId` + `nodeId`;
- returns a schema-checked result plus tokens, cache reads and cost.

A request can't hand an agent arbitrary tools. But an extension can register its own agents at start (`pi-subagents:runtime-agent-register:v1`), and each agent carries its own tool list. Running children show up in its FleetView without extra work.

## How each step type runs in pi

| Step | Mechanism in pi | Precedent |
|---|---|---|
| `run` | as today | ✅ shipped |
| `ask` | as today, `ctx.ui` | ✅ shipped |
| `drive` | as today: brief, tools blocked outside the list | ✅ shipped, same as autopilot `session.step` |
| `think` | `ctx.modelRegistry.streamSimple` with a forced submit tool, value checked by `schema.ts`; no carrier | `fix.ts` |
| `tool` | `ctx.executeTool` inside a carrier tool `rail_step`; every `tool_call` handler applies | Fabric |
| `spawn` | **pi-subagents delegation**: one registered agent per spawn station with that station's tools; result and usage go into the logbook. Without a subagent plugin, the current child pi. | pi-subagents docs, not yet run by us |

## What "clean" means here

1. **Each concept lives in one place.** `tool` and `think` become station kinds like `run`. No `j.agent`: `drive` plus a loop in `run()` covers it.
2. **The engine stays host-free.** `journey.ts` only knows `Executors`.
3. **Spawn goes through one port.** `Executors.spawn` picks the active subagent plugin when the session starts. pi-subagents is the first adapter, and the current child pi becomes the fallback adapter. The rail never knows which one ran.
4. **The host's guards hold.** Every code-made tool call goes through pi's `tool_call` handlers. Spawned agents get exactly their station's tools, enforced by pi-subagents.
5. **Replay never repeats a side effect.** Finished steps come from the logbook. A step that was started but never finished pauses the journey. For spawn, `ownerRunId` = journey id and `nodeId` = station plus step number, so pi-subagents itself refuses a second run of the same step.
6. **The prompt cache is untouched.** `rail_step` and the spawn agents are registered at start. `pnpm e2e` proves it, now with pi-subagents loaded too.
7. **One contract suite** runs against pi, and later against Claude Code.

A rail on autopilot would look like this:

```js
stations: {
  find:   tool("grep"),
  sort:   think(["Classify each TODO as bug, debt or note"], { output: { ... } }),
  pick:   ask("Which ones should I fix?"),
  fix:    drive(["Fix the picked TODOs"], { tools: ["read", "edit"] }),
  review: spawn(["Review the fix"], { tools: ["read", "grep"], output: { ... } }),
},
run: async (j) => {
  const hits   = await j.tool("find", { pattern: "TODO", path: "src" });
  const sorted = await j.think("sort", { hits });
  const chosen = await j.ask("pick", { choices: sorted.bugs });
  await j.drive("fix", { chosen });
  return j.spawn("review", { chosen });
}
```

## Steps

**0. Clean the floor (~1 h)**
- [x] Commit the roadmap, with the pi row "native subagents" changed from "not planned" to "via the active subagent plugin".
- [x] Add CI for `pnpm test` and `typecheck`.
- [x] One script for the version number.
- [ ] Done when CI is green. (Waits for the first push of `autopilot`; pushing needs the owner's OK.)

**1. Prototype to learn (½ day, throwaway, outside the repo)**
- [x] `think`: port the `streamSimple` plus forced-tool call from `fix.ts` to pi 1.8.0. Record tokens and whether the schema holds.
- [x] `tool`: a carrier calls `read`, an MCP tool, and a tool our guard blocks via `executeTool`. Check that our guard sees `parentToolCallId`. Measure how reliably the model calls the carrier and what that turn costs.
- [x] `spawn`:
  - [x] register a runtime agent at start with a tool list;
  - [x] send a delegation request from our journey with a schema;
  - [x] read the result, the usage and a cancel;
  - [x] check whether skills can travel with the agent or must go into the task text;
  - [x] check that the prompt cache holds with these agents registered;
  - [x] check what we see when pi-subagents isn't loaded.
- [x] Done when the results are in `docs/development.md`.

**2. Decide (½ page)**
- [x] **Carrier for `tool`:** A first (`rail_step`, one path for every way a journey starts). B only if the bench says the extra turn matters (`rail_submit` and `rail_board` also carry). C in parallel: propose an upstream `pi.executeTool` outside tool calls.
- [x] **Spawn port:** pi-subagents adapter first. Spawn stations that need MCP tools go through pi-subagents' async RPC, because foreground children don't load MCP tools.

Decided after the probes ([docs/development.md](docs/development.md#autopilot-in-pi-what-the-probes-found)):

- **Only `tool` needs a carrier.** `think` and `spawn` run from wherever the journey runs, command handler included.
- **The carrier is a lease.** When the journey reaches a `tool` step without a tool context, it asks the model to call `rail_step` once. While `rail_step` runs, the journey keeps going inside it through every step that needs no model turn (`tool`, `think`, `run`, `ask`, `spawn`). The lease ends at the next `drive` or at the end, and `rail_step` returns with `terminate: true`. A rail with ten tool steps in a row costs one carrier turn, not ten.
- **The executor returns what the tool returned.** `j.tool` gives the rail `{ ok, text, details }`. A blocked or unknown tool is `ok: false` with the reason; the rail decides, the engine never retries a tool.
- **Spawn picks its adapter once, at session start.** If the runtime-agent register comes back `ok`, spawn delegates; otherwise it runs the child pi as today. One runtime agent per spawn station, named `rail-<rail>-<station>`, carries the station's tools. `ownerRunId` is the journey id, `nodeId` is `<station>#<seq>`.
- **C is a draft only.** Proposing `pi.executeTool` upstream is posting externally, so it waits for the owner.

**3. Tracer bullet in pi (1–2 days)**
- [ ] The rail above, end to end, including logbook, progress widget, `/rail check` and FleetView.
- [ ] Tests first, red before green:
  - [ ] a tool call runs; a blocked one fails the step with the reason;
  - [ ] a `think` answer the schema refuses is retried once, then fails;
  - [ ] a resumed journey does not write or spawn again; an interrupted write pauses;
  - [ ] with pi-subagents unloaded, spawn falls back to the child pi.

**4. Measure (the go/kill gate)**
- [ ] The same task as a plain `drive` rail versus the tracer, 3 runs each. Tokens include cache reads, and spawn usage comes from pi-subagents.
- [ ] At ≥ 70 % fewer tokens with the same result: continue. At 50–70 %: drop the claim. Below 50 %: keep the steps for the control they give, drop the savings goal.

**5. Harden**
- [ ] A saboteur per invariant: break it on purpose, and the suite must go red.
- [ ] A property test: random interrupts replay to the same state.
- [ ] Every code-made call shows in the widget and `/rail log`.

**6. Ship pi 0.3.0**
- [ ] Port one shipped rail, for example the `rfc` discovery.
- [ ] Docs in `authoring.md`. Retire `RAILS_SPAWN_EXTENSIONS` wherever the plugin path covers it.

**7. Claude Code, same contract**
- [ ] Probe first: `$.tool.check` before `$.tool.call`, `$.model.complete` with a schema, spawn as today's native subagents.
- [ ] Done when the step-3 contract suite is green there too, and the bench is repeated.

## Still uncertain

- Whether the model calls the carrier reliably, and what that turn costs.
- Whether skills can travel with a runtime agent.
- Whether registering agents leaves the cache alone. The tool declaration doesn't change, but the agent list appears in the guide reply.
- The Claude Code APIs are still known only from their types.
- The 70 % is a target to test.

