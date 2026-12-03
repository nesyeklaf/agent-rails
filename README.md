# pi-rails

Rails for [pi](https://pi.dev): skills whose course is a program. A rail's code drives the session station by station; the agent does the work inside each station and cannot skip, reorder or declare one done. Every station is written to a logbook, so every journey can be checked afterwards and resumed after a crash.

| Thing | Control is held by | Scope |
|---|---|---|
| Skill | the agent | one session |
| **Rail** | code | its own session |
| Workflow | code | many sessions |

**How to build a rail: [docs/authoring.md](docs/authoring.md).** The words used here: [docs/domain-model.md](docs/domain-model.md).

## Install

```bash
pi install git:github.com/nesyeklaf/pi-rails
mkdir -p ~/.pi/agent/rails && ln -s <checkout>/rails/rfc ~/.pi/agent/rails/rfc
```

Rails are found in `<project>/.pi/rails/<name>/rail.js` (only in projects pi trusts) and `~/.pi/agent/rails/<name>/rail.js`.

## Use

| Command | What it does |
|---|---|
| `/rail list` | the installed rails |
| `/rail check <name>` | every station, its tools, skills and commands, before you run anything |
| `/rail <name> <input>` | starts a journey; input is JSON, or plain text for the first input field |
| `/rail log [journey]` | the logbook of the latest or a named journey |
| `/rail resume [journey]` | continues an unfinished journey |
| `/rail abort` | stops the running journey, or closes an unfinished one |
| `/rail docs` | puts the link to the authoring guide into the conversation |
| `/rail new <name>` | creates `.pi/rails/<name>` to start from, and puts the guide's link into the conversation |

## Cache safety

pi-rails is built so that installing it costs no prompt cache.

- **Installed, no journey running:** pi's requests are byte-identical to pi without pi-rails. It registers no tools, adds no prompt lines, and its hooks change nothing.
- **During a journey:** the system prompt, the tool list, the model and the thinking level stay exactly as they were. Every request only appends to the one before. Station tool limits are enforced by blocking calls, not by switching tools, and station answers come as JSON in the reply, not through a tool.
- **The authoring guide:** `/rail docs` and `/rail new` append the link at the end of the conversation, where it costs nothing.

`npm run e2e` proves both: it compares the first request with and without pi-rails byte for byte, and checks every request of a full journey against the one before.

One opt-in changes the prefix: `RAILS_AGENT=1` registers the `rail_board` tool, so the agent can start rails itself and always has the guide's path in context. The tool is there from the session's first request and never changes after that, so the cache stays warm within a session, but the prefix is no longer the same as without pi-rails.

## How a journey runs

1. `/rail rfc ...` loads the rail, checks that its tools and skills exist, and writes a `start` entry.
2. `run(j, input)` runs. Every `j` call is one numbered step.
3. A `drive` step sends one prompt: the station header, the principles, the station's skills, its brief with the values filled in, the usable tools and the output schema. The `tool_call` guard blocks every other tool. The agent ends the turn with its JSON answer, which is checked against the schema.
4. Each finished step is written as a `call` entry with its result: the logbook. The journey ends with an `end` entry, or a `pause` entry when it can continue.
5. `/rail resume` runs the code again; steps already in the logbook return their recorded results, so it continues where it stopped.

## Limits

- The `vm` context keeps a rail deterministic, but it is not a security boundary: a rail runs with pi's permissions. Install rails you trust; project rails need a project pi trusts.
- `run` stations use bubblewrap when `bwrap` is on the PATH (root read-only, project writable, network only with `net: true`). Without it they run unsandboxed. Force it with `RAILS_SANDBOX=bwrap`, turn it off with `RAILS_SANDBOX=off`.
- `ask` needs a person: it works in the TUI and over RPC. In print mode the journey pauses there.
- Without `RAILS_AGENT=1`, only you start rails, with `/rail`.

## Tests

```bash
npm test                                                                  # schema, briefs, loader, replay and resume, the rfc rail against scripted stations
PI_CLI=node_modules/@earendil-works/pi-coding-agent/dist/cli.js npm run e2e   # cache comparison, then the rfc rail in real pi over RPC with a scripted model and real subagents
```
