# autopilot bench

What does a routine task cost in pi today, in tokens and time, and does the work pass a check the rail cannot see?
This bench runs a task's rail several times and records both, so a later rail for the same task is measured against it.

## Run it

```bash
pnpm bench:autopilot --host pi --task todo-fix --runs 3 [--rail autopilot] [--model anthropic/claude-haiku-5-5]
pnpm bench:autopilot table
```

Each run:

- copies the task's `fixture/` into a fresh temp folder, so no run sees another run's files;
- starts pi over RPC there, like `e2e/run.ts`, with its own agent dir: the owner's `auth.json` and `models.json` linked,
  the owner's default thinking level, the task's `rail/` as the only rail, agent-rails as the only extension (plus
  those in `RAILS_SPAWN_EXTENSIONS`; with an Anthropic subscription, point it at pi-claude-code-use);
- types `/rail <task> <input from task.json>` and answers the rail's questions (see below);
- ends when the journey's outcome is out and the agent is idle (20 minutes at most);
- writes the journey's result to `rail-result.json` in the run's folder and runs `node check.mjs <folder>`;
- writes `results/pi/<task>/<start time>.json`.

The model is `--model`, or the owner's default model from `~/.pi/agent/settings.json`. pi is `PI_CLI`, or the one in
`node_modules`.

A result file holds the input, output, cache-read and cache-write tokens, summed from the provider usage of every
assistant message in the RPC events, with the usage of subagents added (the `usage` of the spawn records in the
session's logbook, also kept apart as `subagentUsage`); the wall time; the model; the pi version; the journey's outcome;
the questions and answers; and the check's exit code and output.

`table` prints one row per task, rail and model: the passing runs out of all, and the median tokens and time of the
passing runs. A run whose check exits non-zero counts as failed and stays out of the medians.

## Autopilot rails

`--rail <variant>` runs the task's `rail-<variant>/` instead of its plain `rail/`, installed under the task's name, with
the same input, answers and check. `tasks/todo-fix/rail-autopilot/` is the tracer: code finds the TODOs with `grep` (a
`tool` station), the model classifies them (`think`), the owner is asked "Fix these TODOs?" as before, the model fixes
them (`drive`) and a subagent reviews the fix with read-only tools (`spawn`).

A tool station's tool that pi does not activate by default (`grep` here) is added to the run's pi `defaultTools` in
its `settings.json`, and the result file names it in `addedTools`. The tracer pays for that: the tool's definition is
in its system prompt, so in its input and cache tokens on every turn. The plain rail and the holdouts run with the
settings they always had. A variant's result file has `rail` set to the variant and `-<variant>` in its file name, so
`table` shows the two rails of a task on separate rows.

## Answering questions

A bench run has nobody at the keyboard. `task.json` lists `answers`: a rail question whose title contains `question`
gets the option labelled `choice`. A question without a scripted answer is cancelled, which pauses the journey; the run
then shows outcome `paused` and the check judges whatever was done. `todo-fix` is the task that asks: its one question,
"Fix these TODOs?", is answered "Fix all".

## Tasks

Every task is a folder under `tasks/` with `fixture/` (the codebase the run starts in), `rail/` (a plain `drive` rail,
named after the task), `task.json` (the rail's input and the answers) and `check.mjs` (judges a run's folder from
outside and exits 0 when the work is right). `known-correct/` and `known-wrong/` are run folders the check must pass
and fail; `test/bench.test.ts` holds it to that.

| Task | What the rail does | What the check wants |
| --- | --- | --- |
| `todo-fix` | finds the TODOs, asks whether to fix them, fixes them | no TODO left; `total()` and `discount()` do what the TODOs asked |
| `rfc-discovery` | the `rfc` rail's discovery step: sourced facts and numbers for one question | every source a real `path:line`; the lines with 412 lost mails, the in-memory queue and the single node cited; nothing changed |
| `review` | reviews a diff with three planted bugs | each bug found at its file and line, at most five findings; nothing changed |
| `timeout-ms` | renames a setting and changes its unit, in code and README | no `timeoutSecs` left; milliseconds end to end |
| `slug-tests` | writes tests for an untested module | the tests pass, and fail on each of three broken versions of the module |

## Holdouts

`timeout-ms` and `slug-tests` are the holdouts. They are fixed before any autopilot rail exists. When the tracer rails
are written, the holdouts' rail and check stay unchanged: they measure whether a gain on the three routine tasks
carries to tasks nobody tuned for.

## Baseline in pi

The M8 baseline: the five tasks, three runs each, in pi 1.8.0 with the owner's default model `anthropic/claude-opus-5-5`
(thinking `high`, from the owner's pi settings), on 2026-12-05. Every run ended `done` and passed its check, so the
table covers all 15 runs. The result files are in [results/pi/](results/pi/). Each median is over the passing runs;
tokens are summed over the session and its subagents.

| task | rail | model | passed | input | output | cache read | cache write | time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| review | review | anthropic/claude-opus-5-5 | 3/3 | 8 | 745 | 10084 | 3022 | 10s |
| rfc-discovery | rfc-discovery | anthropic/claude-opus-5-5 | 3/3 | 8 | 2296 | 10347 | 3432 | 24s |
| slug-tests | slug-tests | anthropic/claude-opus-5-5 | 3/3 | 10 | 2540 | 15803 | 5134 | 26s |
| timeout-ms | timeout-ms | anthropic/claude-opus-5-5 | 3/3 | 10 | 854 | 14498 | 3204 | 10s |
| todo-fix | todo-fix | anthropic/claude-opus-5-5 | 3/3 | 16 | 1179 | 23991 | 3809 | 15s |

## Tracer against baseline: todo-fix in pi

Measured 2026-12-05, pi 1.8.0, `anthropic/claude-opus-5-5` (thinking `high`), three runs of each rail; every run
ended done and passed the check. Tokens are input + output + cache read + cache write; dollars are pi's reported cost.
The split comes from each run's session file: the main session's assistant messages and the `usage` of the logbook's
think and spawn records.

| rail | main turns | main session | think | review (spawn) | total | total without review | cost | cost without review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| plain `todo-fix` (median) | 6 | 29003 | – | – | 29003 | 29003 | $0.0484 | $0.0484 |
| tracer (median) | 4 | 17587 | 1249 | 10878 | 29745 | 18836 | $0.0645 | $0.0357 |
| change | −2 | −39 % | | | +3 % | −35 % | +33 % | −26 % |

Per run, plain: 23626, 29039, 29003 tokens; tracer: 29772, 29495, 29745 (without review 18894, 18801, 18836).
The review step is work the plain rail does not do: a child pi with its own system prompt, about 10.9k tokens.
Neither number reaches the 50 % of the [kill criteria](../../docs/2-plan/hypothesis.md#kill-criteria).
