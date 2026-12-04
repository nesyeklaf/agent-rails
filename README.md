# agent-rails

**Agent skills that run as a program.** A skill is a page of instructions the model is asked to follow. A rail is a short `rail.js` that runs the session instead: your code decides the next step, the agent does the work inside it, and what the agent may touch changes from step to step.

```js
export default rail({
  description: "Plan, build, test, get a second opinion, ask before shipping.",
  input: { task: "text" },
  stations: {
    plan:   drive("plan",   { tools: ["read"], output: { steps: "text[]" } }),   // read-only while planning
    step:   drive("step",   { tools: ["read", "edit", "write", "bash"] }),
    test:   run(["npm", "test"]),
    review: spawn("review", { tools: ["read", "grep"], output: { findings: "text[]" } }), // a fresh agent
    ship:   ask("Ship it?"),                                                      // waits for you
  },
  async run(j, input) {
    const plan = await j.drive("plan", { task: input.task });
    for (const step of plan.steps) await j.drive("step", { step });
    if (!(await j.run("test")).ok) return { shipped: false };
    const review = await j.spawn("review", { task: input.task });
    const answer = await j.ask("ship", { text: review.findings.join("\n"), choices: ["ship", "stop"] });
    return { shipped: answer === "ship" };
  },
});
```

| In a skill, the model is asked to | In a rail, the code |
|---|---|
| do the steps in order | runs the steps in order; the agent cannot skip, reorder or declare one done |
| not write code while it plans | blocks every tool the step does not list |
| stop and ask you | pauses at `ask` until you answer |
| review its own work | starts a fresh agent with its own context and only the tools you give it |
| answer in the right shape | checks every answer against a schema |
| start over after a crash | continues at the next unfinished step (`/rail resume`) |

Today's frontier models follow a short skill well: in [bench/skip-bench](bench/skip-bench) neither Opus 5.5 nor GPT-6.1 skipped a step of Dan McAteer's five-step [move-37 skill](https://github.com/DannyMac180/skills/tree/e66d46a/move-37) in 20 runs. Rails are for when "well" is not enough: long runs, gates that must hold every time, and work someone has to check afterwards. Every step goes into a logbook (`/rail log`).

Rails run in [pi](https://pi.dev) and in [Claude Code](https://code.claude.com) (as a plugin). The same `rail.js` runs in both.

**How to build a rail: [docs/authoring.md](docs/authoring.md).** The agent always has the path in its system prompt, the way pi gives it pi's own docs. The words used here: [docs/domain-model.md](docs/domain-model.md).

## Install

In Claude Code (needs Node 22.6 or newer on `PATH`):

```
/plugin install rails --marketplace nesyeklaf/agent-rails
```

Before Claude Code 2.1.275 it takes two steps: `/plugin marketplace add nesyeklaf/agent-rails`, then `/plugin install rails@agent-rails`. The shipped rails are there at once; `/rails:rail list` shows them.

In pi:

```bash
pi install git:github.com/nesyeklaf/agent-rails
mkdir -p ~/.pi/agent/rails && ln -s <checkout>/rails/rfc ~/.pi/agent/rails/rfc
```

The repo ships two rails: `rfc` writes an RFC that decides one question; `design-doc` writes a design doc whose sections and word budgets follow from facts about the change (how far it reaches, whether it can be undone, who builds it), and grows a section only where a reviewer shows something is missing. Link either the same way.

Four more rails port skills from the [AttentionHeads.ai skills](https://github.com/DannyMac180/skills) by Dan McAteer (MIT; each folder's `NOTICE.md` has the source and license): `move-37` searches five structural axes for a non-obvious move and lets a fresh subagent kill weak candidates before you pick; `be-delusional` pushes a task 10x-100x on one axis, locked to an invariant and a proof; `be-ambitious` makes a task deeper, not bigger (open only to you, since a skill of that name is common); `be-superintelligent` divides the effort by 30 and writes a goal, guardrails and definition of done, and with `log` or `rerun` keeps `IMPOSSIBLE.md`. Each ends with a question; if you choose to run, the rail hands the prompt back to the agent.

Rails are found in `<project>/.pi/rails/<name>/rail.js` (only in projects pi trusts) and `~/.pi/agent/rails/<name>/rail.js`. Claude Code looks in `<project>/.claude/rails`, `~/.claude/rails`, then the two pi folders, then the rails the plugin ships; the first folder that has a name wins. `rfc` and `design-doc` name skills (`technical-writing`, `frame-the-problem` and others) that Claude Code finds in `.claude/skills` or `~/.claude/skills`; until they are installed, `/rails:rail list` says which are missing and the rail does not start.

## Use

| Command | What it does |
|---|---|
| `/rail list` | the installed rails |
| `/rail check <name>` | every station, its tools, skills and commands, before you run anything |
| `/rail <name> <input>` | starts a journey; input is JSON, or plain text for the first input field |
| `/rail:<name> <input>` | the same, one command per rail in the `/` list, marked `Rail ·` (like pi's `/skill:<name>`) |
| `/rail log [journey]` | the logbook of the latest or a named journey |
| `/rail resume [journey]` | continues an unfinished journey |
| `/rail abort` | stops the running journey, or closes an unfinished one |
| `/rail docs` | puts the link to the authoring guide into the conversation |
| `/rail new <name>` | creates `.pi/rails/<name>` to start from, with `rails.d.ts` so editors check `rail.js`, and puts the guide's link into the conversation |

In Claude Code the command is `/rails:rail` with `list`, `check <name>`, `<name> <input>`, `log`, `resume` and `abort`.

`/rail` completes subcommands, rail names and journeys with Tab. A rail with `modelInvocation: true` is open to the agent: it is listed in the agent's prompt, and the agent may start it with `rail_board`. Every other rail only starts when you start it. Both shipped rails are open.

## In Claude Code

The plugin runs the same engine through Claude Code's hooks. Each hook is a short `node` process that replays the session's journey from its logbook, so there is no daemon. What works differently from pi:

- **Tools are refused, not hidden.** A station's tool limit denies a call it does not list (also under `--permission-mode bypassPermissions`); the agent still sees every tool, so it sometimes tries one and is told no.
- **Each next step shows as "Stop hook reported a problem".** That is how Claude Code labels a Stop hook that keeps the agent working; the station's brief is printed below it. Nothing is wrong.
- **`ask` is a message.** The question and its numbered choices appear in the chat; your next message answers it, starting with a choice or its number, and anything after that is your comment.
- **`spawn` runs `claude -p`** with only the station's tools, no settings and no MCP servers, on the session's model. A station cannot switch the model.
- **The logbook does not follow `/rewind`.** It is one file per session in the plugin's data folder; `/rails:rail abort` closes a journey, `/rails:rail resume` hands the open station over again.
- **Project rails are not gated by trust.** A rail runs commands with Claude Code's permissions; install rails you trust.

## Cache safety

Using rails never breaks the prompt cache. Everything agent-rails adds to the prefix is fixed when pi starts:

- the tools `rail_submit` (a station's answer) and `rail_board` (the agent starts a rail),
- their lines in the system prompt,
- a `<rails>` section next to pi's own `<docs>`, with the paths to the [authoring guide](docs/authoring.md), the domain model and the example rail, and the rails with `modelInvocation: true`, read once at session start.

After that, nothing changes: starting, running, pausing or resuming a journey keeps the system prompt, the tool list, the model and the thinking level exactly as pi started with them, and every request only appends to the one before. Station tool limits are enforced by blocking calls, never by switching tools. Adding or editing rails mid-session changes nothing either: the list of open rails and the `/rail:<name>` commands are read at session start, and change only with `/reload` or a new session.

`pnpm run e2e` checks this: it shows that installing adds only the items above, then runs a full journey and checks that every request has the system prompt and tools of a freshly started pi, carries no system prompt patch, and appends to the request before it.

## How a journey runs

1. `/rail rfc ...` loads the rail, checks that its tools and skills exist, and writes a `start` entry.
2. `run(j, input)` runs. Every `j` call is one numbered step.
3. A `drive` step sends one prompt: the station header, the principles, the station's skills, its brief with the values filled in, the usable tools and the output schema. The `tool_call` guard blocks every other tool, and `write` or `edit` outside the working directory. The agent answers with `rail_submit`, which checks the value against the schema.
4. Each finished step is written as a `call` entry with its result: the logbook. The journey ends with an `end` entry, or a `pause` entry when it can continue.
5. `/rail resume` runs the code again; steps already in the logbook return their recorded results, so it continues where it stopped.

## Limits

- The `vm` context keeps a rail deterministic, but it is not a security boundary: a rail runs with pi's permissions. Install rails you trust; project rails need a project pi trusts.
- `run` stations use bubblewrap when `bwrap` is on the PATH (root read-only, project writable, network only with `net: true`). Without it they run unsandboxed. Force it with `RAILS_SANDBOX=bwrap`, turn it off with `RAILS_SANDBOX=off`.
- `spawn` stations start pi with no extensions. One the model call needs comes back through `RAILS_SPAWN_EXTENSIONS`, paths separated like `PATH`: for an Anthropic subscription, `RAILS_SPAWN_EXTENSIONS=/path/to/pi-claude-code-use`.
- `ask` needs a person: it works in the TUI and over RPC. In print mode the journey pauses there.

## Tests

```bash
pnpm install
pnpm test                                                                  # schema, briefs, loader, replay and resume, the rfc rail against scripted stations
PI_CLI=node_modules/@earendil-works/pi-coding-agent/dist/cli.js pnpm run e2e   # cache comparison, then the rfc rail in real pi over RPC with a scripted model and real subagents
```

pnpm is the default and `pnpm-lock.yaml` pins the versions. `npm install` and `bun install` work too (`npm test`, `bun run test`); their lockfiles stay out of git, because Claude Code installs dependencies into every plugin copy whose root has `package-lock.json` or `bun.lock`, and the plugin needs none at runtime.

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

## License

[MIT](LICENSE). The four rails ported from Dan McAteer's skills (`move-37`, `be-delusional`, `be-ambitious`, `be-superintelligent`) keep his MIT license; each folder's `NOTICE.md` has it.
