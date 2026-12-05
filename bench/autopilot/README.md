# autopilot bench

What does a routine task cost in pi today, in tokens and time, and does the work pass a check the rail cannot see?
This bench runs a task's rail several times and records both, so a later rail for the same task is measured against it.

## Run it

```bash
pnpm bench:autopilot --host pi --task todo-fix --runs 3 [--rail autopilot] [--fixture a|b|c] [--model anthropic/claude-haiku-5-5] [--thinking high]
pnpm bench:autopilot table
```

Each run:

- copies the task's fixture ([rules](#rules)) into a fresh temp folder, so no run sees another run's files;
- starts pi over RPC there, like `e2e/run.ts`, with its own agent dir: the owner's `auth.json` and `models.json` linked,
  the thinking level from `--thinking` or else the owner's default, the task's `rail/` as the only rail, agent-rails as
  the only extension (plus those in `RAILS_SPAWN_EXTENSIONS`; with an Anthropic subscription, point it at
  pi-claude-code-use);
- types `/rail <task> <input from task.json>` and answers the rail's questions (see below);
- ends when the journey's outcome is out and the agent is idle (20 minutes at most);
- writes the journey's result to `rail-result.json` in the run's folder and runs `node check.mjs <folder>`;
- writes `results/pi/<task>/<start time>.json`.

The model is `--model`, or the owner's default model from `~/.pi/agent/settings.json`. pi is `PI_CLI`, or the one in
`node_modules`.

A result file holds the input, output, cache-read and cache-write tokens, summed from the provider usage of every
assistant message in the RPC events, with the usage of subagents added (the `usage` of the spawn records in the
session's logbook, also kept apart as `subagentUsage`); the wall time; the model; the thinking level; the pi version;
the journey's outcome; the questions and answers; and the check's exit code and output. Pi's compactions are paid too:
the `usage` of each `compaction` entry in the session file is added to `usage` once. Since the
[rules](#rules), it also holds `fixture` (the folder the run started from), `railCommit` (the last commit that changed the
rail's folder, `-dirty` when it changed since), `stations` and `cost`. `stations` automates the split the
[release-prep section](#release-prep-on-haiku) took by hand from the session `.jsonl`: per station its turns, tokens
(input, output, cache read, cache write) and dollars, `where` it was paid. `session`: the main session's assistant
messages and compactions since the previous `rail` call record, given to that record's station (a compaction counts
no turn; messages after the last record go to station `(none)`); `think` and `spawn`: the `usage` of a think or spawn call record, an entry of its own. The stations
add up to `usage`; `cost` is their sum. `thinkingObserved` is the thinking level pi's session file logged
(`thinking_level_change` entries and the assistant messages' `thinkingLevel`, each level once, in order), next to
`thinking`, the level the bench asked for. `sessionIds` holds pi's session ids, from the `session` header of each
session file. Older result files lack these fields and still load; the nine release-prep
files got `thinkingObserved` later from their session logs, named in `thinkingObservedFrom`.

## Rules

The [epic's rules](../../docs/2-plan/backlog/epic-sdlc-bench.md#rules-for-every-task), as the bench enforces them:

- **Registered.** `suite.json` lists the categories and the registered tasks: the [epic's](../../docs/2-plan/backlog/epic-sdlc-bench.md)
  ten SDLC tasks, two per category, which are the claim; the four tasks benched before the suite, marked `earlier`
  (release-prep, todo-fix, review, rfc-discovery); and the holdouts. The bench refuses a task that is not registered,
  and `table` prints every registered task, `not run` where no result file exists.
- **New input.** A task may have `fixture-a/` (the rails are written against it), `fixture-b/` and `fixture-c/`. Without
  `--fixture` a run uses B; a task with only `fixture/` uses that. Only runs on the task's registered fixture count
  towards the savings: its `fixture` in `suite.json`, which every task names (`fixture-b` for the ten SDLC tasks,
  `fixture` for the earlier tasks and the holdouts, which have only that one); a result file without `fixture`, from
  before the field, ran in `fixture`. `table` never looks at the task folders, so adding or removing a fixture folder
  changes no number. Runs on another fixture show in the first table, marked `registered fixture-b (not counted)`.
- **One model.** `suite.json`'s `model` and `thinking` (`anthropic/claude-haiku-5-5` at `high`, the epic's rule 7)
  are the suite's model. Only runs whose result file records that model, that thinking level as asked for and the same
  level as `thinkingObserved` count towards the savings; a file without `thinking` or `thinkingObserved` does not.
  Other runs still show in the first table, their model cell marked `not the suite's model` or `not counted` with the
  observed level.
- **Excluded runs.** `suite.json`'s `excluded` names result files (path under `results/`) with a reason; a name that does
  not exist is an error, and so is one that leaves `results/`. Paths are compared normalized, so `./pi/…` and
  `pi/…` name the same file. An exclusion holds for the run, not the file name: a copy of the file under another
  name is excluded too (see the next rule). The first table shows them, marked `(excluded)` and counted apart in `passed`, and lists each
  reason under it; they stay out of the medians and the savings. The three release-prep autopilot runs that ran in
  parallel with the plain rail are excluded: the [runs after the plain baseline](#rerun-after-the-plain-baseline-and-the-agreed-token-count) decide.
- **One run, one count.** A run's identity is what it recorded itself: host, task, rail and `sessionIds`, whatever
  its `startedAt`. A result file from before `sessionIds` takes the session id from the log named in its
  `thinkingObservedFrom` (`<time>_<session id>.jsonl`), so it and a copy carrying that id are one run; without either,
  its `startedAt` (to the millisecond) tells it apart. Copies of one run that recorded the same result (apart from the
  file name, `startedAt` and `sessionIds`) count once, as the copy whose path sorts first; `table` lists the others
  under the first table as copies. Copies of one run that disagree, such as one check passing and one failing, count
  nowhere: `table` lists their files as conflicting copies, and their task shows `conflicting copies` instead of a
  saving.
- **From committed files only.** `table` reads nothing but `suite.json` and the result files. Its first table has one row per task, rail,
  model and thinking: the passing runs out of those not excluded, each run's agreed count (input + output + cache read,
  subagents included; a failed or excluded run marked), and the medians of the passing runs: agreed count, with cache
  writes, the four token counts, main-session turns, the agreed count of think and of spawn stations, cost and time. `–`
  where no run passed or a result file has no per-station data. A run whose check exits non-zero counts as failed and
  stays out of the medians and the savings.
- **The claim** (owner, 2026-12-05). A task's saving is one minus the mean agreed count of its `autopilot` rail's runs
  divided by the mean agreed count of its plain rail's runs (not the mean of per-pair savings); the same with cache
  writes. Only runs that count (the suite's model, thinking asked for and observed, the registered fixture, not
  excluded) take part, and a task is shown only with at least two of them per rail and every one of them passing its
  check. The second table gives each of the ten SDLC tasks' saving: a positive percentage of fewer tokens, or with −
  more; `not run` without such runs of both rails, `not run (1 of 2 runs)` with fewer than two, `failed check` when
  one of them failed. The third table gives each category's median saving and the suite's, the median over the shown
  tasks: `k of 10 tasks` when all ten are shown, else `not judged: k of 10` (with the median of the shown ones when
  k > 0); one column by the agreed count, one with cache writes. Holdouts are left out; the earlier tasks get a table of
  their own under the same rules, outside the suite median. release-prep gives 71.8 %
  (340311 → 95890), the mean of each rail's runs as the epic's claim counts it; the 72.8 % below is the medians'
  (342335 → 93003), from the same files.

### What the table guards against

Honest mistakes: copies of a result file, stray fixture folders, runs on another model or thinking level, runs on the
wrong fixture, failed checks. Not forged files: anyone who edits a result file can change its token counts, and the
table cannot tell. The git history of `results/` is the audit trail.

## Autopilot rails

`--rail <variant>` runs the task's `rail-<variant>/` instead of its plain `rail/`, installed under the task's name, with
the same input, answers and check. `tasks/todo-fix/rail-autopilot/` is the tracer: code finds the TODOs with `grep` (a
`tool` station), the model classifies them (`think`), the owner is asked "Fix these TODOs?" as before, the model fixes
them (`drive`) and a subagent reviews the fix with read-only tools (`spawn`). `tasks/release-prep/rail-autopilot/` is
the tracer for the ten-step release: see [its story](../../docs/2-plan/backlog/story-bench-release-prep.md).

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
| `release-prep` | ships 1.5.0 of a small package in ten steps: fixes two failing tests, does three TODOs, asks "Release 1.5.0?", bumps the version, writes the changelog, reviews | `node --test` green, tests unchanged, no TODO, the two bug fixes and two TODO behaviours, the dead code gone, 1.5.0 in `package.json` and `src/version.js`, a `## 1.5.0` changelog section of three lines or more |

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

## release-prep on haiku

Measured 2026-12-05, pi 1.8.0, `anthropic/claude-haiku-5-5` with `--thinking high`, three runs of each rail of the
ten-step [release-prep](../../docs/2-plan/backlog/story-bench-release-prep.md) task; all six runs ended done and passed
the check, the first time. Both rails ran in parallel from 12:53:46, both written and frozen before either ran, and no
rail changed after: this deviates from the [hypothesis'](../../docs/2-plan/hypothesis.md#kill-criteria) wording that
the plain rail is benched first. Tokens are input + output + cache read + cache write; dollars are pi's reported cost.

How the split was taken, from each run's session `.jsonl`: main session = the `usage` of its assistant messages;
think and review (spawn) = the `usage` of the logbook's `rail` call records of kind `think` and `spawn`. The plain
rail's review is a `drive` in the main session: its tokens are the assistant messages after the `changelog` call
record up to the `review` call record. They are inside "main session" and shown again under "review". Total = main
session + think + spawn, which is the result file's `usage`; total without review leaves out the review station.

| rail | main turns | main session | think | review | total | total without review | cost | cost without review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| plain `release-prep` (median) | 23 | 365952 | – | 51092 (drive) | 365952 | 316061 | $0.0116 | $0.0097 |
| tracer (median) | 9 | 90687 | 3602 | 28578 (spawn) | 124119 | 94289 | $0.0086 | $0.0054 |
| change | −14 | −75 % | | −44 % | −66 % | −70 % | −26 % | −44 % |

Per run (main turns, main session, think, review, total, total without review, cost, cost without review):

| run | turns | main | think | review | total | without review | cost | cost without review |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| plain 1 | 23 | 368613 | – | 51092 | 368613 | 317521 | $0.0117 | $0.0097 |
| plain 2 | 24 | 365952 | – | 49891 | 365952 | 316061 | $0.0114 | $0.0093 |
| plain 3 | 22 | 360189 | – | 51361 | 360189 | 308828 | $0.0116 | $0.0097 |
| tracer 1 | 9 | 90687 | 3602 | 29830 | 124119 | 94289 | $0.0086 | $0.0054 |
| tracer 2 | 9 | 89318 | 3896 | 28578 | 121792 | 93214 | $0.0080 | $0.0051 |
| tracer 3 | 10 | 107932 | 3145 | 27608 | 138685 | 111077 | $0.0089 | $0.0055 |

Wall time, median: plain 67 s, tracer 52 s. Most of the plain rail's tokens are cache reads: every drive station is
more turns over the same growing context, and `test`, `todos`, `retest`, `bump` and `changelog` are five of them.
In the tracer those are code (`tool`) or a one-shot `think`, and the main session does the two fixes only. The cost
falls less than the tokens because cache reads are the cheapest tokens and the tracer's `think` and `spawn` calls
pay for fresh context. The plain review found one `minor` problem in each run (the changelog's wording about the
removed helper or the tie order); the tracer's review found none in any run.

Against the [kill criteria](../../docs/2-plan/hypothesis.md#kill-criteria), review counted in both: the tracer saves
66 % of the tokens, between 50 % and 70 %.

### Rerun after the plain baseline, and the agreed token count

A cross-family review (2026-12-05) found two gaps in the numbers above: the rails ran in parallel, and the hypothesis
counts tokens as input + output + cache reads, subagents included, without cache writes
([hypothesis](../../docs/2-plan/hypothesis.md#hypothesis)), while the table above adds cache writes. So the tracer ran
three more times at 13:05, after all plain runs, with both rails unchanged since cd9e287; all three ended done and passed
the check. Medians from the result files' `usage`:

| count | plain | tracer, parallel (12:53) | saving | tracer, after plain (13:05) | saving |
| --- | --- | --- | --- | --- | --- |
| input + output + cache read (agreed) | 342335 | 101588 | 70.3 % | 93003 | **72.8 %** |
| plus cache write | 365952 | 124119 | 66.1 % | 117056 | 68.0 % |

Per run, agreed count: plain 342653, 342335, 335944; tracer after plain 93003, 108146, 86521.
The runs after the plain baseline decide; the parallel runs stay for the record. On todo-fix the agreed count gives
25194 → 24559, a saving of 2.5 %. The output tokens alone fall about 11 % on release-prep: the saving is turns that
re-read a growing context, not shorter answers. Open findings of that review are in the
[harden epic](../../docs/2-plan/backlog/epic-harden-autopilot.md), item 6.

Holdouts at the same model and thinking, rail and check unchanged (`pnpm bench:autopilot table`, medians of three
runs, all 3/3 passed):

| task | rail | model | passed | input | output | cache read | cache write | time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| slug-tests | slug-tests | anthropic/claude-haiku-5-5 | 3/3 | 10 | 6073 | 17397 | 8913 | 30s |
| timeout-ms | timeout-ms | anthropic/claude-haiku-5-5 | 3/3 | 10 | 1730 | 15220 | 4296 | 11s |
