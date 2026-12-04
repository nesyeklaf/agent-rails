# skip-bench

Does an agent do every step of a multi-step skill, in order, and stop where the skill says stop? This measures it for
a plain `SKILL.md` in an agent CLI. A rail needs no such measurement: its code runs the steps.

## Result (2026-12-04)

The [move-37 skill](https://github.com/DannyMac180/skills/tree/e66d46a/move-37) by Dan McAteer, unchanged, on three
tasks against a copy of this repo (`cases.json`), 10 runs per agent:

| Agent | Model | Runs | Skipped, reordered or did not stop |
|---|---|---|---|
| pi 1.8.0 | claude-opus-5-5, thinking high | 10 | 0 |
| codex-cli 0.166.0 | gpt-6.1-sol, reasoning high | 10 | 0 |

No run changed a file of the codebase. Frontier models follow a short skill well; this is not where rails earn their
keep. The grades and their quotes are in `results/summary.json` (raw transcripts stay local: `results/*/`).

## How it works

- `run.ts --agent pi|codex|claude` copies this repo at HEAD into a temp folder per run, installs the skill the way the
  CLI loads skills, switches off context files and other skills where the CLI allows it, and keeps the raw event stream.
- `score.ts DIR...` checks each run twice. Deterministic: the work tree is diffed against a fresh copy; any change means
  it did not stop. Graded: a model of the other family than the run (`rubric.md`) marks every mandatory step present or
  missing, with a quote for each miss. A run counts as skipped if any step is missing or out of order, or it built.

pi runs and the opus grader load the extensions in `RAILS_SPAWN_EXTENSIONS` (see the main README); with an Anthropic
subscription, point it at pi-claude-code-use.

```bash
node --experimental-strip-types bench/skip-bench/run.ts --agent pi --runs 10 --out bench/skip-bench/results/pi
node --experimental-strip-types bench/skip-bench/score.ts bench/skip-bench/results/pi
```

The first grading pass flagged 3 of the 20 runs. All three were rubric errors (asking the baseline why it beats the
baseline; judging an axis candidate's fit instead of its presence); `rubric.md` was fixed and they were regraded.

Not measured yet: Claude Code (login expired during the run), weaker models, and long skills with many turns or a
human answer in the middle, which is where a rail's guarantees would show.
