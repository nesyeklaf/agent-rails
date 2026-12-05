# Epic: SDLC bench

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts; the Claude Code half of [M8](../../roadmap/claude-code.md#m8-baseline-bench)
- Outcome: the owner knows, for five kinds of software work, what a routine task costs with a plain rail and with an autopilot rail, in pi and in Claude Code, at the same result; the token claim rests on the whole suite, not on the task it fits best.
- Stories: [rules and per-station usage](story-bench-rules.md), [Claude Code host](story-bench-claude-host.md), the ten [SDLC rails](epic-sdlc-rails.md) as tasks.
- Exit criteria: ten tasks in five categories, each run twice per rail and host, in the bench table; the token claim judged on it ([hypothesis](../hypothesis.md#success-metric)).

## The suite (owner, 2026-12-05)

Ten tasks, two per category, each somewhat longer than release-prep, each category a different kind of work. Each runs twice per rail and host: the same task can come out differently from run to run.

| Category | Tasks |
|---|---|
| Requirements engineering & research | [interview-synthesis](story-rail-interview-synthesis.md), [tech-selection](story-rail-tech-selection.md) |
| Planning, shaping, architecture & ticket slicing | [prd-to-stories](story-rail-prd-to-stories.md), [adr-with-impact](story-rail-adr-with-impact.md) |
| Code implementation, testing & review | [feature-from-spec](story-rail-feature-from-spec.md), [pr-review-and-fix](story-rail-pr-review-and-fix.md) |
| Documentation & PR closing | [docs-sync](story-rail-docs-sync.md), [pr-close-out](story-rail-pr-close-out.md) |
| Release, deployment & operations | [release-and-deploy](story-rail-release-and-deploy.md), [incident-response](story-rail-incident-response.md) |

40 runs per host (10 tasks × 2 rails × 2 runs). todo-fix, slug-tests and timeout-ms stay as they are: todo-fix as the record of the first decision, the other two as holdouts.

## Why not a public benchmark

Public suites ask whether an agent can solve a task once: SWE-bench Pro and DeepSWE for repository changes, Terminal-Bench for terminal work, DevEval for design to tests, DevOps-Gym and CI-Repair-Bench for builds and CI, FDE-Bench for deployment, ITBench and SREGym for incidents, DepBench for dependency upgrades, SWE-PRBench for review (found by a web search on 2026-12-05, not yet read one by one). This bench asks something else: the same procedure, run again on new input, costs how much when code makes its fixed steps. The suites lend the grading rules (a check the agent cannot see, run in a clean copy) and later, fixtures cut from their instances where the license allows.

## Rules for every task

1. **Registered before measuring.** The task list, each task's rails and the token count are committed before the first run; every registered task is reported, none dropped after the fact.
2. **New input.** Each task has fixture A, which the rails are written against, and held-out fixtures B and C of the same procedure. Runs use B; C stays for a later check that rails were not tuned to B.
3. **A plain rail a competent author would write**, reviewed for that before the first run: same stations as the autopilot rail, as `drive` steps, no busywork fields.
4. **Plain first.** The plain rail is benched before the autopilot rail; both are frozen, and the result file names the commit.
5. **Same check, outside the rail**, that fails on the untouched fixture and on a known-wrong result.
6. **Usage per station in the result file** (turns, tokens, cost; think and spawn apart), so every table is rebuilt from committed files.
7. **Count:** input + output + cache reads, subagents included; cost and cache writes shown next to it. Model `claude-haiku-5-5` at thinking `high` in pi; the matching Claude Code model in Claude Code.
8. **Offline.** No network, no cloud account; tools on the bench machine: node, git, bash, python3, kubectl (client only), docker.

## Open questions for the owner

1. How the claim is judged over the suite: at least 70 % on every task, or a median of at least 70 % with every category reported? Recommendation: the median, with each category's number in the README.
2. The kill date 2026-12-19 was set for three tasks in pi. Does the claim keep that date for ten tasks in two hosts, or get a new one?
