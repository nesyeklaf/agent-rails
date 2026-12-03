# pi-rails

Rails for [pi](https://pi.dev): skills whose course is a program. A rail's code drives the session station by station; the agent does the work inside each station and cannot skip, reorder or declare one done. Every station is written to a logbook, so every journey can be checked afterwards and resumed after a crash.

| Thing | Control is held by | Scope |
|---|---|---|
| Skill | the agent | one session |
| **Rail** | code | its own session |
| Workflow | code | many sessions |

## Install

```bash
pi install ./pi-rails          # or: pi -e ./pi-rails/src/index.ts
mkdir -p ~/.pi/agent/rails && ln -s "$PWD/pi-rails/rails/rfc" ~/.pi/agent/rails/rfc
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

The agent can start a rail itself with the `rail_board` tool. The journey starts when the agent's turn ends, and its result comes back as a message that starts the agent's next turn.

## A rail

```text
rails/rfc/
  rail.js         the program: stations and run(j, input)
  briefs.md       one "## name" section per station: what the agent does there
  lenses.md       more briefs, referenced as "lenses.md#skeptic"
  principles.md   put in front of every drive and spawn prompt
  check-rfc.mjs   anything a run station calls, referenced as $rail/check-rfc.mjs
```

```js
export default rail({
  description: "What it does, for /rail list and the agent.",
  input: { task: "text", check: "text?" },
  stations: {
    plan:   drive("plan",   { tools: ["read", "grep"], skills: ["why"], output: { steps: "text[]" } }),
    step:   drive("step",   { tools: ["read", "edit", "write", "bash"] }),
    review: spawn("review", { tools: ["read", "grep"], output: { findings: [{ claim: "text", severity: "blocker | minor" }] } }),
    test:   run(["npm", "test"], { timeout: 600 }),
    ship:   ask("Ship it?"),
  },
  async run(j, input) {
    const plan = await j.drive("plan", { task: input.task });
    for (const step of plan.steps) await j.drive("step", { step });
    const test = await j.run("test");
    if (!test.ok) return { passed: false, output: test.stdout };
    const reviews = await Promise.all([1, 2].map(() => j.spawn("review", { task: input.task })));
    const answer = await j.ask("ship", { text: "Tests green. Ship?", choices: ["ship", "stop"] });
    return { passed: true, shipped: answer === "ship", findings: reviews.flatMap((r) => r.findings) };
  },
});
```

| Station | `j` call | What happens |
|---|---|---|
| `drive(brief, { tools, skills, output })` | `await j.drive(name, vars)` | one turn of this session's agent; tools outside the list are blocked; with `output`, the agent must answer through `rail_submit` and the value is checked |
| `spawn(brief, { tools, skills, output })` | `await j.spawn(name, vars)` | a fresh pi subprocess with only these tools and no extensions; answers JSON; parallel with `Promise.all` |
| `run(argv, { net, timeout })` | `await j.run(name, args)` | a command without a shell; `args` are appended as separate words; `{ ok, code, stdout, stderr }` |
| `ask(title)` | `await j.ask(name, { text, choices, comment })` | a question to you; with `comment: true`, any choice but the first also asks for a comment |
| | `await j.today()` | today's date, recorded |

Shapes for `input` and `output`: `"text"`, `"number"`, `"bool"`, `"a | b"`, a list with `[]` or `[{ ... }]`, objects with `{ ... }`, optional with `?`.

Briefs use `$name` and `$name.field` for the values the code passes. A brief that names a value the code did not pass fails the station instead of sending a hole to the agent.

## How a journey runs

1. `/rail rfc ...` loads the rail, checks that every tool and skill it names exists, activates the tools it needs once, and writes a `start` entry.
2. `run(j, input)` runs. Every `j` call is one numbered step.
3. A `drive` step sends one prompt: the station header, the principles, the station's skills, its brief with the values filled in, the allowed tools, and the output schema. The `tool_call` guard blocks every other tool while the step runs. When the agent ends without a valid `rail_submit`, it gets one reminder; then the step fails.
4. Each finished step is written as a `call` entry with its result. That is the logbook.
5. The journey ends with an `end` entry, or a `pause` entry when it stopped and can continue.

**Resume.** `/rail resume` runs `run(j, input)` again from the start. Every step already in the logbook returns its recorded result instead of running again, so the code arrives where it stopped. That only works because a rail is deterministic: it gets no `Date`, no `Math.random`, no `import`, and nothing but the `j` calls to reach the outside. When the rail's files changed since the journey started, resume asks first. When the rail's steps no longer line up with the logbook, it refuses.

**You, the agent and the code.** While a journey runs, what you type does not go into the running station. It waits for the next station boundary, where you choose: pass it to the next station as a note, pause the journey and talk, or abort. Escape during a station pauses the journey; `/rail resume` runs that station again.

**Prompt cache.** Model, thinking level and the active tool list stay the same for the whole journey. Station tool limits are enforced by blocking calls, not by switching tools, so every station reads the session's context from the cache.

## Limits

- The `vm` context keeps a rail deterministic, but it is not a security boundary: a rail runs with pi's permissions. Install rails you trust; project rails need a project pi trusts.
- `run` stations use bubblewrap when `bwrap` is on the PATH: the root read-only, the project writable, the network off unless the station says `net: true`. Without bwrap they run unsandboxed. Force it with `RAILS_SANDBOX=bwrap`, turn it off with `RAILS_SANDBOX=off`.
- `ask` needs a person: it works in the TUI and over RPC (Zend shows it as a question). In print mode the journey pauses there.
- Spawned subagents start with `--no-extensions --no-skills`; their skills are put into their prompt.

## Tests

```bash
npm test         # schema, briefs, loader, replay and resume, the rfc rail against scripted stations
PI_CLI=node_modules/@earendil-works/pi-coding-agent/dist/cli.js npm run e2e   # the rfc rail in real pi over RPC, scripted mock model, real subagents
```
