# Development

How a journey runs inside, and how to check a change: tests, the cache check, the UX recordings and the demo recording.

## How a journey runs

1. `/rail rfc ...` loads the rail, checks that its tools and skills exist, and writes a `start` entry.
2. `run(j, input)` runs. Every `j` call is one numbered step.
3. A `drive` step sends one prompt: the station header, the principles, the station's skills, its brief with the values filled in, the usable tools and the output schema. The `tool_call` guard blocks every other tool, and `write` or `edit` outside the working directory. The agent answers with `rail_submit`, which checks the value against the schema.
4. Each finished step is written as a `call` entry with its result: the logbook. The journey ends with an `end` entry, or a `pause` entry when it can continue.
5. `/rail resume` runs the code again; steps already in the logbook return their recorded results, so it continues where it stopped.

## Cache safety

Everything agent-rails adds to the prefix is fixed when pi starts:

- the tools `rail_submit` (a station's answer) and `rail_board` (the agent starts a rail),
- their lines in the system prompt,
- a `<rails>` section next to pi's own `<docs>`, with the paths to the [authoring guide](authoring.md), the domain model and the example rail, and the rails with `modelInvocation: true`, read once at session start.

After that, nothing changes: starting, running, pausing or resuming a journey keeps the system prompt, the tool list, the model and the thinking level exactly as pi started with them, and every request only appends to the one before. Station tool limits are enforced by blocking calls, never by switching tools. Adding or editing rails mid-session changes nothing either: the list of open rails and the `/rail:<name>` commands are read at session start, and change only with `/reload` or a new session.

`pnpm run e2e` checks this: it shows that installing adds only the items above, then runs a full journey and checks that every request has the system prompt and tools of a freshly started pi, carries no system prompt patch, and appends to the request before it.

## Tests

```bash
pnpm install
pnpm test                                                                  # schema, briefs, loader, replay and resume, the rfc rail against scripted stations, the Claude Code hooks, the README's claims
PI_CLI=node_modules/@earendil-works/pi-coding-agent/dist/cli.js pnpm run e2e   # cache comparison, then the rfc rail in real pi over RPC with a scripted model and real subagents
```

`test/readme.test.ts` runs the README's example rail and checks the README's table of shipped rails, the open rails and the skill folders against the code.

pnpm is the default and `pnpm-lock.yaml` pins the versions. `npm install` and `bun install` work too (`npm test`, `bun run test`); their lockfiles stay out of git, because Claude Code installs dependencies into every plugin copy whose root has `package-lock.json` or `bun.lock`, and the plugin needs none at runtime.

A release that Claude Code users should get with `/plugin update` raises the version with `node --experimental-strip-types scripts/version.ts <x.y.z>`, which sets `package.json` and `.claude-plugin/plugin.json`; the MCP server reads it from `plugin.json`, and `test/version.test.ts` fails when they disagree. CI (`.github/workflows/ci.yml`) runs `pnpm test` and `pnpm typecheck` on every push to `main` and every pull request.

## The hooks module in Claude Code

The engine runs in the command hooks (`src/claude/hook.ts`). What Claude Code draws for a journey comes from a hooks module, `hooks/rails-ui.tsx`, which `hooks/hooks.json` names under `modules` next to the command hooks. The module holds no journey state: it runs `hook.ts view`, which prints where the session's latest journey stands as JSON (`src/claude/view.ts` has the type) and writes nothing, and draws that. A Claude Code without hooks modules runs the command hooks alone, as before.

At an `ask`, the module draws the question:

1. At `session.start`, in a session with a person at the prompt (`isInteractive`), it runs `hook.ts attach`. That leaves a marker next to the logbook, and from then on the Stop hook no longer prints the question into the chat.
2. At `turn.complete` it appends the question as a `rails.ask` card, with the journey and step as the row's `data`, and opens `$.ui.ask` with the choices. The card draws from the band: while the band still waits at that step it says how to answer or abort, and after that it says the question is closed. With `comment`, every choice but the first asks a second time, for an optional note.
3. The answer goes in through `$.prompt.submit` as the owner's prompt, `change: <note>`. The UserPromptSubmit hook reads it the way it reads a typed answer.

The band above the prompt (`ui.render` on `AbovePrompt`) draws from two `$.state` values that `hooks/state.d.ts` declares: the journey at its station, and the time. While a station works, a `$.clock.every` timer moves the time each second. While a command or subagent runs, it also runs `hook.ts view` every three seconds, since the Stop hook holds the turn and no other event comes then. A subagent writes its `stream-json` events to a file next to the logbook, and `view` counts its tool calls from that file. Toasts come from the difference between two views of one journey. The view gives the station's place among the rail's stations, which the band shows as `3/6`. A journey that ends while the module watches keeps a band with its outcome until the owner's own next prompt; the module's own prompts (`Rail <rail> done`) leave it.

Between stations, the attached Stop hook does not block with the next brief, which Claude Code would label "Stop hook reported a problem". It lets the turn end, and at `turn.complete` the module submits `Next station: <rail> › <station>`. The UserPromptSubmit hook hands over a brief nobody has seen with whatever prompt comes next, so the owner's own message would carry it too. After an Esc the module submits nothing. The end of a journey goes the same way: the Stop hook writes a `held` entry instead of blocking with the result, the module submits `Rail <rail> done`, and the UserPromptSubmit hook hands the result over and writes `told`. The nudge for a station that ended without its value still blocks the stop. A station whose tool limit blocked `STALL_AFTER` (3) calls since its last resume does not get the nudge: the Stop hook writes a `stall` entry and pauses the journey, with the denied tools in the reason, since the limit may be what keeps the agent from answering. While paused, the station's limits are off and `rail_submit` is refused; `/rails:rail resume` writes `resume`, hands the brief over again and counts denials from zero. Rejected `rail_submit` values never count.

What the owner types while a journey waits at a step is an aside, unless it is the answer to the open question, one of the module's own prompts (`Next station: …`, `Rail … done`) or a `/rails:rail` command. The UserPromptSubmit hook writes an `aside` entry and tells the agent the turn is the owner's. Until the step is handed over again, no tool limit applies (skills such as `/bro` work), and a drive station that ends without its value is not nudged or failed: the Stop hook says it waits for `/rails:rail resume`, which writes `resume`, hands the brief over again and brings the limits back. The agent may still finish the station with `rail_submit` when the aside was about its work. At an ask, the question stays open and the module puts it again after the aside; the view's `asides` count makes that a new dialog. Claude Code's dialog takes four options, so the module shows more choices in pages of three with `More…`.

`rail_submit` and `rail_board` calls draw as a card (`ui.render` on `ToolUse`, and on `ToolGroup` when Claude Code folds them into one line): the station a value answered, which the module notes at `tool.call` in `$.state`, and the value in a few lines. The ctrl+o transcript shows the calls in full.

`/rails:rail list`, `check` and `log` need no model. A `command.run` hook answers them in place: it runs `hook.ts answer`, which prints the rails, a rail's stations or a journey's logbook as data (`Answer` in `src/claude/view.ts`), and draws them as text or, for `log`, in a pane (`ui.render` on `Pane`). The pane's rows and the steps unfolded in it are two more `$.state` values. Its Resume button runs `/rails:rail resume` through `$.command.run`; its Abort button runs `hook.ts answer abort`, which closes the journey as the command does. Starting a rail, `resume` and `abort` typed at the prompt still go to the command, whose prompt the UserPromptSubmit hook reads; so do all words in a session without a person.

The dialog is an AskUserQuestion call, which the PreToolUse guard refuses at an `ask`. So the module runs `hook.ts asking` just before the dialog, and the guard lets the next AskUserQuestion through once. When the dialog is dismissed, the owner answers with a message. A question with more than four choices goes in pages of three with a "More…" option. In `claude -p` the question stays in the chat.

Spawn stations run as native Claude Code subagents when the session can run agents in the background (`$.agent.limits().isBackgroundEnabled`). At session start the module registers the agent type `rails:station`, hidden from the model, and runs `hook.ts native`. That writes a marker next to the logbook, and from then on the Stop hook leaves spawn stations to the module. At the end of a turn the module reads the waiting stations with `hook.ts spawns` (all of a `Promise.all`, each with its prompt and tools), starts one background agent per station with `$.agent.spawn` and records it with `hook.ts spawned`. The turn ends and the owner keeps the session. The PreToolUse guard knows these agents by `agent_id` and holds each to its station's tools, with writes only inside the project. When an agent's run ends, its `turn.complete` brings the answer to `hook.ts spawn-done`. That records the value, starts a second attempt with the reason if the schema refused the answer, or fails the station after two attempts. Once nothing waits, the module moves the rail on: a `Next station` prompt for a brief, a command or the next spawn, or the dialog for a question. `/rails:rail resume` starts the waiting stations' agents again, and a late answer from an earlier agent no longer counts. Without background agents, without the module, or when a spawn is refused, the Stop hook runs `claude -p` as before and holds the turn until it is done.

```bash
pnpm test:ui        # the module's tests in Claude Code's test kit (claude plugin test), on a copy of the plugin
pnpm typecheck:ui   # needs .claude-plugin/types, which Claude Code lays when it loads the plugin from here:
claude --plugin-dir . --settings '{"enabledPlugins":{"rails@agent-rails":false}}'   # this checkout, the installed copy off
```

What Claude Code 2.1.336 does, found with a probe module (December 2026):

- `$.ui.ask` opens Claude Code's own question dialog from a hook; text typed under "Type something" comes back as the answer. It is an AskUserQuestion tool call, so command PreToolUse hooks see it and can refuse it. The options show labels only.
- A row appended with `$.session.append({ message: { type: "system", name: "rails.<kind>", ... } })` is drawn by a `ui.render` hook on `{ plugin, component: "<kind>" }`, Markdown included. The terminal refuses Markdown right above the question dialog.
- `$.prompt.submit` from `turn.complete` starts a turn and reaches the command hooks' UserPromptSubmit; from a `command.run` hook it is refused. A `prompt.submit` hook can attach `context` the model reads and the owner does not see.
- The "Stop hook reported a problem" label has no `ui.render` component, so no hook redraws it; the module avoids it by submitting the next prompt itself.
- MCP calls fold into a `ToolGroup` line ("Called plugin:rails:rails") together with other calls such as the ToolSearch that loads them. Unfolding a group marks each row `isExpanded`, so a module draws folded rail calls itself.
- A `command.run` hook that answers `{ text, isTextDisplayOnly: true }` without `next` runs no command and starts no turn: the text shows as the command's output under the plugin's name, and the model never reads it. A command a hook's own `$.command.run` raises skips that hook ("re-entry") and goes to the command.
- `$.ui.open` from a command the person typed places a pane on a terminal of 200 columns. Its Buttons take the keyboard after ctrl+x tab; a `hotkey` presses one while the pane holds the focus.
- The order at the end of a turn is `classic.Stop`, then `turn.complete`. `classic.Stop`'s `next(e)` answers the command hooks' block as `{ block }`.
- Under Code Mode (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE`), PreToolUse fires for `REPL` and again for each call inside it under its own name; `tool.call` hears only the inner calls.

## Autopilot in pi: what the probes found

A throwaway extension, run in real pi 1.8.0 with `anthropic/claude-haiku-5-5` (December 2026), tried the three ways a rail's code can act without a drive step. [PLAN.md](../PLAN.md) step 1.

**`think`: one model call from code.** `ctx.modelRegistry.streamSimple(model, { systemPrompt, tools: [submit], messages }, { reasoning, onPayload })` works from a command handler, so it needs no tool context. `await stream.result()` gives the message; the answer is the `submit` call's arguments.
- With thinking off, Anthropic models can be forced to call `submit`: `onPayload` returns the payload with `tool_choice: { type: "tool", name: "submit" }`.
- With thinking on, Anthropic refuses a forced tool. The model still called `submit` in every run, so the step checks the value with `schema.ts` and asks once more when it is missing or wrong.
- One classification took about 840 tokens and 1–2 s. Nothing of it enters the session, so the session's prompt cache is untouched.

**`tool`: a tool call from code.** `ctx.executeTool(name, args, { signal })` exists only inside a tool's `execute()`, so a carrier tool runs it.
- It never throws. It resolves to `{ toolCall, result: { content, details, structuredContent? }, isError, durationMs }`.
- The nested call passes every `tool_call` handler. Its id is `<carrier id>/<n>`, and the event carries `parentToolCallId`. A handler that blocks it yields `isError: true` with the reason; an unknown tool yields `isError: true`, "Tool x not found".
- An MCP tool registered with `pi.registerMcpServer` is callable the same way, with its arguments validated.
- The model called the carrier when told to in 8 of 8 runs. With Code Mode on (`codemode.mode: "only"`), it calls it through `codemode`, which adds one model turn. A carrier turn wrote about 80 tokens on a cached prefix of about 18k.

**`spawn`: one subagent through pi-subagents.** Its structured delegation (`prompt-template:subagent:request` → `…:started` → `…:response`, events from `pi-subagents/delegation`) works from a command handler, so it needs no carrier either.
- An agent registered at `session_start` with `pi-subagents:runtime-agent-register:v1` runs with exactly its `tools`: a task that asked for `bash` got none.
- A `result: { kind: "structured", schema }` comes back as `result.value`, checked. `usage` holds `input`, `output`, `cacheRead`, `cacheWrite`, `cost`, `turns`, `toolCalls`, `durationMs`; the basic haiku child (two turns, one word back) cost $0.00035 and took 3.8 s.
- A second request with the same `ownerRunId` and `nodeId` is refused with `duplicate_node`. A `…:cancel` after `…:started` ends the run with `status: "cancelled"`.
- Skills travel in the request's `skill` field.
- With the agent registered, the session's system prompt and tool list hash the same as without it.
- Without pi-subagents, the register request comes back without `result`: nobody owns the event, and the child pi stays the fallback.
- Foreground children load no ambient extensions. They get MCP servers only from Pi's `mcp.json` or from required child extensions; a station that needs another extension's MCP server has to run as a background child.

## Tool map: what the spike found

A throwaway probe for the [tool-map spike](2-plan/backlog/story-tool-map-spike.md), run outside the repo in December 2026: pi 1.8.0, pi-subagents 0.90.0 (`bee7e4b9`), pi's example `subagent` extension from the pi 1.8.0 package, `anthropic/claude-haiku-5-5` with thinking off. The extension `probe.ts` dumped `pi.getAllTools()` and `pi.getActiveTools()` from a command. A 20-line stdio MCP server offered one tool, `echo_upper(text, times?)`, twice: from the project's `.pi/mcp.json` as server `echo`, and registered by the probe with `pi.registerMcpServer("echo-ext", …)`.

```bash
pi --no-session --no-extensions -e builtin:mcp -e builtin:codemode -e <pi-subagents>/index.ts -e probe.ts -p /probe-dump   # 14 tools
pi --no-session -e probe.ts -p /probe-dump                                                                                 # the full user setup: 45 tools
```

**What `getAllTools()` returns.** It returns every registered tool, active or not, hidden ones included. Each tool has `name`, `description`, `parameters` (JSON Schema), `promptGuidelines`, `exposure` (`direct`, `model-only`, `deferred`, `codemode`, `hidden`) and `sourceInfo`. MCP tools also have `namespace` and `annotations`. `getActiveTools()` gives names only. Trimmed:

```
read                       active  direct      builtin:read
powershell                 -       direct      builtin:powershell
subagent                   active  direct      git:github.com/nicobailon/pi-subagents  …/pi-subagents/index.ts
subagent_launch            -       deferred    git:github.com/nicobailon/pi-subagents
mcp__echo__echo_upper      -       deferred    builtin:mcp  namespace mcp__echo, aliases [echo], "echo server from the project mcp.json"
mcp__echo_ext__echo_upper  -       deferred    builtin:mcp  namespace mcp__echo_ext
codemode                   active  model-only  builtin:codemode
```

- MCP tools are in the list as `mcp__<server>__<tool>`; a `-` in a server name becomes `_`. `parameters` is the server's `inputSchema`, and `readOnlyHint` shows up in `annotations`. MCP tools are `deferred` and inactive by default. They appear only after their server connects; the probe waited for them (under a second here).
- Telling the source: `sourceInfo.source` names the package (`git:…`, `npm:…` or a local path) and `sourceInfo.path` names the file. Built-in tools have `source: "builtin"` and `path: "builtin:<tool>"`. Every MCP tool has `path: "builtin:mcp"`, so the server comes from `namespace` (name, aliases, description, instructions). `pi.getMcpServers()` names the extension that registered a server.
- A name can mislead: in the full setup, pi-claude-code-use adds `mcp__subagents__subagent`, `mcp__rails__rail_board` and 18 more. These are proxies sourced from that package, not MCP tools.
- A schema can be opaque: pi-subagents' `subagent` declares only `{ args: object }` with `additionalProperties: true`. Its real fields are documented only in its guide and docs. The example extension and the MCP tools declare full schemas.
- Two extensions cannot both register `subagent`. Loading pi-subagents and the example extension together stops pi with `Tool "subagent" conflicts with …`, in either order.
- Reading leaves the prompt alone. In a two-turn haiku run, the probe called `getAllTools()` 20 times at each `turn_start`. Compared with a run without those calls, the system prompt and tool list sent to the provider hashed the same (`f7ec066a6640`, `cd113a996fe8`), and the second turn read 14,025 cached tokens in both.
- `pi.getSettings()` returns unknown keys too. A `railsToolMap` key in the project's `.pi/settings.json` came back merged with the user's settings (project wins), but nothing says which file a value came from. Project settings load only in trusted projects (pi's `docs/configuration.md`).
- A tool's `execute()` ran the deferred MCP tool with `ctx.executeTool("mcp__echo__echo_upper", { text: "hi", times: 2 })`. It returned `HIHI` with `details: { server, tool }` and passed the probe's `tool_call` handler, which blocked a second call (`isError`, "probe guard"). pi refused wrong arguments before the call: "text: missing; times: expected integer, got string".

**Subagent tools compared.** Each ran once from `pi -p` with haiku and the task "Reply with the word pong and nothing else.". The agent was `echo-haiku` in the project's `.pi/agents/echo-haiku.md`, with `tools: read` and `model: anthropic/claude-haiku-5-5`.

| | pi-subagents `subagent` | pi's example `subagent` | plain child `pi` |
|---|---|---|---|
| Parameters | declares `{ args }`; reads `agent, task, cwd, context, model, async, output, label, worktree, workflow, action, id, message` at top level or in `args`, the rest (`outputSchema`, `skill`, `acceptance`, `timeoutMs`, …) under `options` | `agent, task`; `tasks[]` (parallel); `chain[]` (sequential, `{previous}`); `agentScope` (`user` by default); `confirmProjectAgents`; `cwd` | flags: `-p`, `--mode json`, `--model`, `--thinking`, `--tools`, `--append-system-prompt`, `--no-session`, `--no-extensions` |
| Task | `task` | `task`, sent as "Task: …" | the prompt argument |
| Model | per call `model: "provider/id[:thinking]"`, else the agent file, else settings | only the agent file's `model`, else the parent's model and thinking | `--model`, `--thinking` |
| Tools | only the agent file or `subagents.agentOverrides`; no per-call field | only the agent file's `tools`, passed as `--tools` | `--tools` |
| cwd | `cwd` | `cwd`, relative to the session's | the process's |
| Agents | builtin < package < `~/.pi/agent/agents` < `.pi/agents`; project wins and is ignored in an untrusted project | `~/.pi/agent/agents` and the nearest `.pi/agents`, by `agentScope`; asks before project agents when there is a UI | none; the system prompt comes by flag |
| Sync or async | background by default; with `async: false` the call returned the answer | blocks until the child ends | the caller waits for the process |
| First call | returns the guide and holds the launch: "Not launched yet: this is the session's first subagent call…"; the same call again ran it | runs at once | - |
| Answer | `content`: "Run fan-out: 1/64 used…\npong\nMission: … (completed)" and a resume hint; `details.results[0]`: `finalOutput: "pong"`, `exitCode`, `usage`, `model`, artifact paths, `acceptance` | `content: [{ text: "pong" }]`; `details: { mode, results: [{ agent, agentSource, status, exitCode, messages, usage, model, stopReason }], isError }` | JSONL events; the answer is the last assistant `message_end`: `[{ text: "pong" }]`, `stopReason`, `usage` |
| Structured answer | `options.outputSchema`; the event API's `result: { kind: "structured" }` is what `src/spawn.ts` uses | none, text only | none, text only |
| The caller maps | fields into `args`; the held first call; the answer from `details.results[0].finalOutput`, not `content` | model and tools only through an agent file; the answer from `content[0].text` | argv, JSONL parsing, timeout and cancellation |
| This run | child $0.00048, 9 s including the guide turn; also wrote a mission file under `~/.pi/agent/missions` | child $0.0015, 4.6 s; the child ran with the user's default thinking (`high`) because the agent pins a model | $0.0014, 1.9 s |
| Claude Code native agents | see the Claude Code probes section | | |

**The RFC's open questions.**
- **File format and place: works with a limit.** pi has no per-extension config file. A key in `settings.json` is readable through `getSettings()`, but it comes back merged, so `/rail check` could not say which map a binding came from. Rails are already found in `.pi/rails/` and `~/.pi/agent/rails/`, with project rails refused in untrusted projects (`src/registry.ts`), so map files there can be read with their origin.
- **Role names: works.** Tool names are free strings, and pi refuses a second tool with the same name. A role cannot be a tool name: `subagent` names two different tools with different arguments and answers, and an MCP tool's name depends on the server name each user chooses.
- **Argument and answer mapping: works with a limit.** MCP and most extension tools have full JSON Schemas, pi validates arguments before the call, and `ctx.executeTool` keeps the guards. pi-subagents' schema is opaque, so its arguments cannot be checked from the catalog. The answers differ in place and shape (`details.results[0].finalOutput`, `content[0].text`, JSONL), and pi-subagents' first call returns a guide. A subagent binding needs adapter code, not only a field map.
- **Precedence, rail over repository over user: works with a limit.** pi and pi-subagents both put project over user and drop project config in an untrusted project. The rail level is pi-rails' own. pi's merged settings hide where a value came from, so pi-rails has to read the map files itself.
- **What the catalog can show: works.** It can show the name, description, parameter schema, whether the tool is active, its exposure, and its package or MCP server. Reading changes neither the prompt nor the tool list. The limits: MCP tools exist only once their server is connected; a schema can be opaque; a `mcp__` name can be a proxy; and "inactive" does not mean "uncallable", because `deferred` and `codemode` tools still run through `ctx.executeTool`.

## UX checks

Tests prove the code; they do not show what the owner sees. `ux/` records the screen instead:

```bash
node --experimental-strip-types ux/smoke.ts --out /tmp/ux-smoke                                 # under a minute: ux-ask, ux-progress and ux-fail side by side, one line each
node --experimental-strip-types ux/selftest.ts ux/scenarios/design-doc.json --out /tmp/ux-run   # pi in a detached 61x31 tmux pane, driven by the scenario, every screen recorded
node --experimental-strip-types ux/screen.ts record --herdr w5:p1 --out /tmp/live.jsonl        # record a live herdr pane while a person uses it
node --experimental-strip-types ux/screen.ts report /tmp/live.jsonl --out /tmp/report.md       # one screen per change below the chat, plus every stretch where nothing moved
```

The smoke rails in `ux/rails/` exist only for these checks: `ux-ask` (the dialog, no model), `ux-progress` (a drive, a failing check and its fix, two rounds of parallel spawns, a receipt) and `ux-fail` (a failed journey, no model). A scenario's `rails` links them into a fresh temp folder as project rails, so they never show up in a real session. Use the design-doc scenario (about 20 minutes) only when the change concerns long journeys. `ux/smoke.ts move-37 be-delusional be-ambitious be-superintelligent be-superintelligent-log` runs the ported rails with a real model (about 3 minutes side by side).

`ux/review.md` is the brief for a reviewer that reads a report as the owner would. Give it to a model of another family than the one that built the change.

## Demo recording

`docs/demo.tape` records the README's first run (`be-ambitious` in Claude Code) with [VHS](https://github.com/charmbracelet/vhs). It needs `vhs`, a logged-in `claude` and the plugin installed:

```bash
env -i HOME=$HOME PATH=$PATH TERM=xterm-256color LANG=C.UTF-8 vhs docs/demo.tape   # writes docs/demo.gif, about 40 s at double speed
```

`env -i` keeps the variables of a Claude Code session you run it from out of the recording. Point `HOME` at a home where only the rails plugin is installed, or your own rails show up. The run uses a real model, so the text differs from take to take; check the GIF before you commit it. The welcome screen shows the logged-in account's plan.
