# How to build a rail

A rail is a skill whose course is a program. Its code decides which station comes next, which branch to take and whether a gate opens. The agent works inside one station at a time and cannot skip, reorder or declare a station done. You start a rail with `/rail <name>` or `/rail:<name>` in pi, `/rails:rail <name>` in Claude Code; the agent can start it itself with `rail_board` when the rail sets `modelInvocation: true`. Every finished station goes into the session's logbook.

Use a rail when the order of steps matters and must be checkable afterwards. Use a skill when the agent may decide how to get there.

## A rail's folder

```text
.pi/rails/<name>/          or ~/.pi/agent/rails/<name>/
  rail.js                  the program
  briefs.md                one "## <brief>" section per drive or spawn station
  principles.md            optional: put in front of every drive and spawn prompt
  <other>.md               more briefs, referenced as "<other>.md#<brief>"
  skills/<skill>/SKILL.md  optional: a skill the rail carries, with its whole folder
  <anything else>          files run stations call, referenced as $rail/<file>
```

Claude Code looks in `.claude/rails/<name>/` and `~/.claude/rails/<name>/` first, then in the two pi folders, then in the rails the plugin ships. A station's `tools` use pi's names in both; in Claude Code `read` means Read, `bash` Bash, `edit` Edit, MultiEdit and NotebookEdit, `write` Write, `grep` Grep, `find` and `ls` Glob, and any other name (an MCP tool, say) passes as it is. Skills a station names come from `.claude/skills/<name>/SKILL.md` and `~/.claude/skills/<name>/SKILL.md`.

`/rail new <name>` creates a starting point in `.pi/rails/<name>`. `/rail check <name>` lists every station, its tools, skills and commands before anything runs.

### Skills the rail carries

A rail can bring the skills its stations name: copy the skill's whole folder to `skills/<skill>/` in the rail's folder. A station then gets that copy, in pi and in Claude Code, also when the session has the skill switched off or a different version installed: the rail's copy wins over an installed skill of the same name. Its references are relative to `skills/<skill>/` in the rail. A bundle is plain files: a link anywhere under `skills/` keeps the rail from loading. Neither host loads a rail's `skills/` as session skills, and every file in it counts toward the rail's hash, so a changed copy is a changed rail.

`/rail check <name>` (`/rails:rail check <name>` in Claude Code) shows each skill as bundled, installed or missing, and for a bundled skill whose installed namesake has other files, that installed copy's folder. Nothing updates the copy; you do that by hand.

A bundled copy keeps its source's license notice. Bundling copies the skill's text into the rail: publishing the rail publishes the skill, also one from a private source.

## rail.js

```js
export default rail({
  description: "One sentence: what the rail does and when to use it.",
  modelInvocation: true,
  input: { task: "text", check: "text?" },
  stations: {
    plan:   drive("plan",   { tools: ["read"], skills: ["why"], output: { steps: "text[]" } }),
    step:   drive("step",   { tools: ["read", "edit", "write", "bash"] }),
    test:   run(["npm", "test"], { timeout: 600 }),
    review: spawn("review", { tools: ["read", "grep"], output: { findings: [{ claim: "text", severity: "blocker | minor" }] } }),
    ship:   ask("Ship it?"),
  },
  async run(j, input) {
    const plan = await j.drive("plan", { task: input.task });
    for (const step of plan.steps) await j.drive("step", { step });
    for (let attempt = 0; attempt < 3; attempt++) {
      const test = await j.run("test");
      if (test.ok) break;
      if (attempt === 2) return { passed: false, output: test.stdout };
      await j.drive("step", { step: `Make the tests pass:\n${test.stdout.slice(-3000)}` });
    }
    const reviews = await Promise.all([1, 2].map(() => j.spawn("review", { task: input.task })));
    const answer = await j.ask("ship", { text: "Tests green. Ship?", choices: ["ship", "stop"] });
    return { passed: true, shipped: answer === "ship", findings: reviews.flatMap((r) => r.findings) };
  },
});
```

`rail`, `drive`, `spawn`, `run` and `ask` are globals. `rail.js` is a script, not a module: no `import`, no `require`, no `Date`, no `Math.random`. The reason is resume (below): the same logbook must lead the code down the same path every time.

`description` is what the `/` list and the agent see, so say when to use the rail. `modelInvocation: true` opens the rail to the agent: pi lists it in the agent's prompt, read once at session start, and `rail_board` starts it. Leave it out for rails only a person should start; `rail_board` refuses them.

For editor checks, start `rail.js` with `// @ts-check` and `/// <reference path="./rails.d.ts" />`, next to a copy of [types/rails.d.ts](../types/rails.d.ts). `/rail new` does both. Only the editor reads them; pi runs `rail.js` unchanged.

## Stations

| Declared with | Called as | What happens |
|---|---|---|
| `drive(brief, { tools, skills, output })` | `await j.drive(name, vars)` | One turn of this session's agent. Calls to tools outside `tools` are blocked, and so are `write` and `edit` outside the working directory. With `output`, the agent answers through `rail_submit`, which checks the value against it; one reminder, then the station fails. In Claude Code, a station whose limit blocked 3 calls pauses instead: the owner fixes the cause and runs `/rails:rail resume` or `/rails:rail abort`. Tool limits bind the rail's turns, not the owner's: when the owner writes something of their own in between, that turn has no limits, and the station waits for `/rails:rail resume`. Without `output` you get `{ said }`. |
| `spawn(brief, { tools, skills, output })` | `await j.spawn(name, vars)` | In Claude Code, a native subagent in the background when the session has background agents: the session stays free while it works, and `Promise.all` spawns run side by side. In pi, a pi-subagents runtime agent with only `tools` when pi-subagents is loaded (`RAILS_SPAWN_VIA=child` turns that off). Otherwise, a fresh process with only `tools`, no extensions and no session. Extensions the provider call needs, such as pi-claude-code-use for an Anthropic subscription, go in `RAILS_SPAWN_EXTENSIONS` (paths, separated like `PATH`). Answers JSON like a drive station. Independent spawns can run together with `Promise.all`. |
| `run(argv, { net, timeout })` | `await j.run(name, args)` | A command without a shell, in the project folder. `args` are appended as separate words, so a value can never become shell code. Returns `{ ok, code, stdout, stderr }`. Sandboxed with bubblewrap when installed; network only with `net: true`. |
| `ask(title)` | `await j.ask(name, { text, choices, comment })` | A question to the person. A choice is a label or `{ label, description }`; the description says in a few words what picking it does. Returns the label. With `comment: true` it returns `{ choice, comment }` and asks for a comment on every choice but the first. |
| | `await j.today()` | Today's date, recorded so it replays. |

`brief` is a section name in `briefs.md`, `"<file>.md#<section>"`, or a list of them, joined in order.

Station `tools` must be active in the session. A rail never changes the active tools after pi started, because that would change the request prefix and cost the prompt cache. A tool that isn't active is left out of the station, and `/rail <name>` says so when the journey starts. `rail_submit` needs no listing: a station with `output` allows it.

## Shapes

`input` and every `output` use the same shorthand:

| Shape | Means |
|---|---|
| `"text"`, `"number"`, `"bool"` | a value of that kind |
| `"a \| b \| c"` | one of these words |
| `"text[]"`, `"(a \| b)[]"` | a list |
| `[{ name: "text" }]` | a list of objects |
| `{ goal: "text", note: "text?" }` | an object; `?` marks an optional field |

Keep outputs small: only what the code needs to decide the next station. Everything else belongs in files the agent writes.

## Briefs

A brief is what the agent reads in a station. Write it like skill content: what to do, what to leave alone, what done looks like.

- `$name` and `$name.field` insert values from the `vars` the code passes. Text is inserted as is, lists of text as `a, b, c`, objects and lists of objects as an indented block.
- A brief that names a value the code did not pass fails the station. Pass `""` for values that may be empty.
- The prompt also carries a header (`[rail <name> · station <station> · journey <id>]`), the principles, the station's skills, the usable tools and the output schema. Don't repeat those in the brief.

## Rules that make a rail work

1. **Code decides, the agent judges.** Order, branches, loops, counts and gates are code. The agent gets the parts that need judgment.
2. **Proofs come from the rail, never from the agent.** Test commands, check scripts and what counts as green are in `run` stations or in the input. An agent that chooses its own test can choose an easy one.
3. **Every loop has a bound.** `for (let i = 0; i < 3; i++)`, then fail or ask.
4. **A gate is code that reads an output.** Check it, and on a problem call the station again with the problem as a note:

   ```js
   async function gated(max, attempt, problemsOf) {
     let note = "";
     for (let i = 0; i < max; i++) {
       const value = await attempt(note);
       const problems = problemsOf(value);
       if (!problems.length) return value;
       note = `The rail checked your last answer and sent it back. Fix these, then submit again:\n- ${problems.join("\n- ")}`;
     }
     throw new Error(`gate still failing after ${max} tries:\n${note}`);
   }
   ```

5. **One station, one job.** A station that plans and builds can't be gated between the two.
6. **Choose skills per station.** A station's skills are inserted into its prompt every time it runs, so they cost tokens on every call.
7. **Ask with real choices.** Put the evidence in `text`; keep `choices` to the decisions that change the path.
8. **Return what the caller needs.** The return value of `run` is the journey's result, shown to the person and kept in the logbook. A text in its `handoff` field goes to the agent when the journey ends, as its next task: use it when the person chose, in an `ask`, to go on with what the rail produced (for example "run this prompt now"). The free work after the rail then happens outside it, where the person can steer.

## Resume and changes

Every finished `j` call is a numbered step in the logbook. `/rail resume` runs `run(j, input)` again from the top; each step already in the logbook returns its recorded value instead of running, so the code arrives where it stopped and the interrupted station runs again.

- Keep the code deterministic. Decide only from `input` and the values `j` calls return.
- Changing a rail while a journey is open is allowed, but resume asks first, and it refuses when the steps no longer line up with the logbook (for example, a station removed before the point where the journey stopped).

## While a journey runs

- What the person types waits for the next station boundary. There they choose: pass it to the next station as a note, pause the journey and talk, or abort.
- Escape during a station pauses the journey. `/rail resume` runs that station again.
- `/rail log` shows the logbook; `/rail abort` stops the journey.

## Test a rail without a model

`createJourney` from `src/journey.ts` runs a rail against any executors. Give it scripted ones that return fixed outputs per station, and assert the path the rail takes, its gates and its result. `test/journey.test.ts` does this for the `rfc` rail, including an interrupted journey that resumes.

## Example

`rails/rfc` writes an RFC of the right size: the code computes the size from five facts the agent estimates, gates sources, problem statement and options, lets you approve the problem and pick the recommendation, proves the structure with `check-rfc.mjs`, and runs lens reviews as parallel subagents.
