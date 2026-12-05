# agent-rails

**Agent skills that run as a program.** A skill is a page of instructions the model is asked to follow. A rail is a short `rail.js` that runs the session instead: your code decides the next step, the agent does the work inside it, and what the agent may touch changes from step to step.

Use a rail instead of a skill when a step must not be skipped, a gate must hold every time, or someone has to check the work afterwards. Every step goes into a logbook, and a journey that crashed continues where it stopped. Rails run in [Claude Code](https://code.claude.com) (as a plugin) and in [pi](https://pi.dev); the same `rail.js` runs in both.

## Try it in a minute

In Claude Code (needs Node 22.6 or newer on `PATH`):

```
/plugin install rails --marketplace nesyeklaf/agent-rails
/rails:rail be-ambitious make the README of this project clearer
```

Before Claude Code 2.1.275 the install takes two steps: `/plugin marketplace add nesyeklaf/agent-rails`, then `/plugin install rails@agent-rails`.

`be-ambitious` needs no other skills. The agent names the field your task belongs to, says what a top professional would do, and rewrites your task as a prompt. Then the rail stops, shows the prompt and asks you in a dialog: `run` ends the journey and hands the prompt to the agent, which starts on it; `change` asks for a note and writes it again with it; `stop` ends with the prompt only in the result. Pick one with the arrow keys, or press Esc and answer with your next message. `/rails:rail log` opens the logbook in a pane: each step and its recorded result.

![be-ambitious in Claude Code: the agent rewrites the task, the rail asks run, change or stop, the logbook shows both steps](docs/demo.gif)

In pi, see [Install in pi](#install-in-pi).

## The rails in this repo

| Rail | What it does | Agent may start | Needs skills |
|---|---|---|---|
| `be-ambitious` | makes a task deeper, not bigger: the field, an expert's moves, the raw material, named methods and an external check; rewrites the prompt and asks before it runs | no | none |
| `be-delusional` | pushes a task 10x-100x on one axis, locked to an invariant and a proof | yes | none |
| `be-superintelligent` | divides the effort by 30 and writes a goal, guardrails and a definition of done; with `log` or `rerun` keeps `IMPOSSIBLE.md` | yes | none |
| `move-37` | searches five structural axes for a non-obvious move, lets a fresh subagent kill weak candidates, then stops for your pick | yes | none |
| `design-doc` | writes a design doc whose sections and word budgets follow from facts about the change, and grows a section only where a reviewer shows something is missing | yes | 8 |
| `rfc` | writes an RFC that decides one question: sourced facts, options with a baseline, review through lenses | yes | 14 |
| `implement-this` | takes an idea to a pull request in one round: subagents brainstorm, you approve the plan, subagents build each task in its own git worktree, the work is merged, checked, reviewed by subagents and fixed once; every station leaves a note in `.rails/implement/<slug>/` | yes | none |

The first four port skills from the [AttentionHeads.ai skills](https://github.com/DannyMac180/skills) by Dan McAteer (MIT; each folder's `NOTICE.md` has the source and license). `be-ambitious` is open only to you, since a skill of that name is common.

`design-doc` and `rfc` run only once their skills are installed. `/rails:rail list` names each missing one, `/rails:rail check <name>` shows which station needs it. Most of them come with the public [pstack](https://github.com/cursor/plugins/tree/main/pstack) plugin (`/plugin marketplace add cursor/plugins`, then `/plugin install pstack@cursor-plugins`); `frame-the-problem`, `prototype`, `domain-modeling`, `to-questionnaire` and `principle-one-home-per-fact` are not public yet.

## How a rail looks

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

Today's frontier models follow a short skill well: in [bench/skip-bench](bench/skip-bench) neither Opus 5.5 nor GPT-6.1 skipped a step of Dan McAteer's five-step [move-37 skill](https://github.com/DannyMac180/skills/tree/e66d46a/move-37) in 20 runs. Rails are for when "well" is not enough: long runs, gates that must hold every time, and work someone has to check afterwards.

**How to build a rail: [docs/authoring.md](docs/authoring.md).** The agent always has the path in its system prompt, the way pi gives it pi's own docs. The words used here: [docs/domain-model.md](docs/domain-model.md).

## Install in pi

```bash
pi install git:github.com/nesyeklaf/agent-rails
mkdir -p ~/.pi/agent/rails && ln -s ~/.pi/agent/git/github.com/nesyeklaf/agent-rails/rails/be-ambitious ~/.pi/agent/rails/be-ambitious
```

pi finds no rails until you link them; link any rail from the table the same way, then `/rail be-ambitious <task>`.

## Use

| pi | Claude Code | What it does |
|---|---|---|
| `/rail list` | `/rails:rail list` | the installed rails, and what keeps one from running |
| `/rail check <name>` | `/rails:rail check <name>` | every station, its tools, skills and commands, before you run anything |
| `/rail <name> <input>` | `/rails:rail <name> <input>` | starts a journey; input is JSON, or plain text for the first input field |
| `/rail:<name> <input>` | | the same, one command per rail in the `/` list, marked `Rail ·` (like pi's `/skill:<name>`) |
| `/rail log [journey]` | `/rails:rail log [journey]` | the logbook of the latest or a named journey |
| `/rail resume [journey]` | `/rails:rail resume` | continues an unfinished journey |
| `/rail abort` | `/rails:rail abort` | stops the running journey, or closes an unfinished one |
| `/rail docs` | | puts the link to the authoring guide into the conversation |
| `/rail new <name>` | | creates `.pi/rails/<name>` to start from, with `rails.d.ts` so editors check `rail.js`, and puts the guide's link into the conversation |

In pi, `/rail` completes subcommands, rail names and journeys with Tab. A rail with `modelInvocation: true` is open to the agent: it is listed in the agent's prompt, and the agent may start it with `rail_board`. Every other rail only starts when you start it. Six of the seven shipped rails are open; `be-ambitious` is not.

**Where rails are found.** pi looks in `<project>/.pi/rails/<name>/rail.js` (only in projects pi trusts) and `~/.pi/agent/rails/<name>/rail.js`. Claude Code looks in `<project>/.claude/rails`, `~/.claude/rails`, then the two pi folders, then the rails the plugin ships; the first folder that has a name wins.

**Where skills are found.** pi uses its own skills. Claude Code looks for `<name>/SKILL.md` in `<project>/.claude/skills`, `~/.claude/skills`, then the `skills/` folder of each installed plugin, by bare name (`why`, not `pstack:why`); the first one found wins.

## In Claude Code

The plugin runs the same engine through Claude Code's hooks. Each hook is a short `node` process that replays the session's journey from its logbook, so there is no daemon. A hooks module, `hooks/rails-ui.tsx`, draws the journey: the band, the dialog, the cards and the logbook pane below need a Claude Code with hooks modules (tested with 2.1.336, terminal); without them the rail works the same in plain text. What works differently from pi:

- **Tools are refused, not hidden.** A station's tool limit denies a call it does not list (also under `--permission-mode bypassPermissions`); the agent still sees every tool, so it sometimes tries one and is told no.
- **Each next station starts with a prompt from the plugin**, `Next station: move-37 › search`, which carries the station's brief to the agent; at the end, `Rail move-37 done` carries the result. A value the agent submits shows as a short card under its station. In `claude -p`, and in a Claude Code without hooks modules, the next step and the end show as "Stop hook reported a problem" instead: that is how Claude Code labels a Stop hook that keeps the agent working, and nothing is wrong.
- **`ask` is Claude Code's question dialog.** The rail's text shows as a card above it; every choice but the first asks for an optional note when the rail takes comments. Press Esc to answer with your next message instead: a choice or its number, then your note; `/rails:rail abort` ends the journey. Once the question is answered or the journey is over, its card says it is closed. A question with more than four choices, and every question in `claude -p` or in a Claude Code without hooks modules, appears in the chat with numbered choices, and your next message answers it.
- **A band above the prompt shows the journey.** The rail, the station and its place among the stations (`3/6`), how long it has run, the stations done, and while a subagent works its tool calls and when it last wrote. A toast says when a command or subagent is done and when the journey ends; a waiting question also raises a notification. When the journey ends, the band says how it ended until your next message.
- **`list`, `check` and `log` answer at once, without the model.** `list` marks the rails the agent may start and puts a rail's missing skills on one line; `check` draws the stations as a tree. `log` opens the logbook in a pane beside the chat, which follows the journey: Enter on a step unfolds the value it recorded, and an open journey has Resume (`r`) and Abort (`a`); press ctrl+x tab to reach the pane. On a terminal too narrow for a pane the logbook comes as text. In `claude -p`, and in a Claude Code without hooks modules, the agent shows the same outputs as plain text.
- **`spawn` runs `claude -p`** with only the station's tools, no settings and no MCP servers, on the session's model. A station cannot switch the model.
- **The logbook does not follow `/rewind`.** It is one file per session in the plugin's data folder; `/rails:rail abort` closes a journey, `/rails:rail resume` hands the open station over again.
- **Project rails are not gated by trust.** A rail runs commands with Claude Code's permissions; install rails you trust.
- **Updates follow the version.** `/plugin update rails@agent-rails` fetches new code only when `version` in `.claude-plugin/plugin.json` has changed.

## Cache safety

Using rails never breaks the prompt cache. Everything agent-rails adds to the prefix is fixed when pi starts: the tools `rail_submit` and `rail_board`, their lines in the system prompt, and a `<rails>` section with the paths to the authoring guide, the domain model and the example rail, and the open rails, read once at session start. Starting, running, pausing or resuming a journey keeps the system prompt, the tool list, the model and the thinking level exactly as pi started with them. Station tool limits are enforced by blocking calls, never by switching tools. `pnpm run e2e` checks this against a real pi; [docs/development.md](docs/development.md#cache-safety) has the details.

## Limits

- The `vm` context keeps a rail deterministic, but it is not a security boundary: a rail runs with the agent's permissions. Install rails you trust; in pi, project rails need a project pi trusts.
- `run` stations use bubblewrap when `bwrap` is on the PATH (root read-only, project writable, network only with `net: true`). Without it they run unsandboxed. Force it with `RAILS_SANDBOX=bwrap`, turn it off with `RAILS_SANDBOX=off`.
- `spawn` stations in pi run through pi-subagents when it is loaded, as runtime agents `rail-<rail>-<station>`; `RAILS_SPAWN_VIA=child` turns that off. Otherwise they start pi with no extensions. One the model call needs comes back through `RAILS_SPAWN_EXTENSIONS`, paths separated like `PATH`: for an Anthropic subscription, `RAILS_SPAWN_EXTENSIONS=/path/to/pi-claude-code-use`.
- `ask` needs a person: it works in the TUI and over RPC. In pi's print mode the journey pauses there.

## Development

Where the project stands and where it goes: [ROADMAP.md](ROADMAP.md), with one roadmap per host. How the project is run, from problem to release: [PDLC.md](PDLC.md); rules for coding agents: [AGENTS.md](AGENTS.md).

`pnpm install && scripts/check.sh` runs the typecheck and the unit and hook tests, as CI does. How a journey runs inside, the end-to-end cache check, the UX recordings and the demo recording are in [docs/development.md](docs/development.md).

## License

[MIT](LICENSE). The four rails ported from Dan McAteer's skills (`move-37`, `be-delusional`, `be-ambitious`, `be-superintelligent`) keep his MIT license; each folder's `NOTICE.md` has it.
