# Epic: SDLC bench

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release) for slice 1 (pi); the Claude Code half of [M8](../../../ROADMAP.md#m8-baseline-bench) and [M13](../../../docs/roadmap/claude-code.md#m13-autopilot-release) for slices 2 and 3
- Outcome: the owner knows, for each phase of building and running software, what a routine task costs with a plain rail and with an autopilot rail, in pi and in Claude Code, at the same result; the token claim rests on the whole suite, not on the task it fits best.
- Stories: refined just in time, slice by slice. Story map below.
- Exit criteria: slice 1 settles the 70 % claim of M13 in pi before 2026-12-19; slice 3 has one task per phase of the story map, benched in both hosts.

## Why not a public benchmark

Public suites ask whether an agent can solve a task once: SWE-bench Pro and DeepSWE for repository changes,
Terminal-Bench for terminal work, DevEval for design to tests, DevOps-Gym and CI-Repair-Bench for builds and CI,
FDE-Bench for deployment, ITBench and SREGym for incidents, DepBench for dependency upgrades, SWE-PRBench for review
(found by a web search on 2026-12-05, not yet read one by one). This bench asks something else: the same procedure, run
again and again on new input, costs how much when code makes its fixed steps. So the tasks are routine procedures with a
fixture, and the suites lend three things: the phases (backbone below), the grading rules (a check the agent cannot see,
run in a clean copy), and later, fixtures cut from their instances where the license allows.

## Rules for every task

1. **Registered before measuring.** The task list, each task's rails and the token count are committed before the first
   run; every registered task is reported, none dropped after the fact.
2. **New input, not the fixture the rail was written on.** Each task has a fixture A the rails are written against and
   two held-out fixtures B and C of the same procedure (another repository, other failures). Runs use B and C, so a rail
   tuned to one fixture fails its check.
3. **A plain rail a competent author would write**, reviewed for that before the first run: same stations and briefs as
   the autopilot rail where both let the model work, no busywork fields.
4. **Plain first.** The plain rail is benched before the autopilot rail runs; both are frozen, and the result file names
   the commit.
5. **Same check, outside the rail**, that fails on the untouched fixture and on a known-wrong result.
6. **Per-station usage in the result file** (turns, tokens, cost, think and spawn apart), so every table is rebuilt from
   committed files ([harden epic](epic-harden-autopilot.md), item 6).
7. **Count:** input + output + cache reads, subagents included ([hypothesis](../hypothesis.md#hypothesis)); cost
   and cache writes shown next to it. Model `claude-haiku-5-5` at thinking `high`, 3 runs per fixture.
8. **Offline.** No network, no cloud account; tools that are on the bench machine: node, git, bash, shellcheck, python3
   with PyYAML, kubectl (client only), docker.

## Story map

Backbone: the phases a routine task comes from. Under each, the task; ✅ exists, ⬜ to build.

| Phase | Task (a routine procedure) | Fixed steps code can make |
|---|---|---|
| Plan | **issue-triage**: label new issues, find duplicates, ask, write a plan per issue | list issues, dedupe by text match, write labels |
| Design | ✅ rfc-discovery; **adr-from-issue**: draft an ADR from an issue and the code | read the template, number the file, check the links |
| Build | ✅ todo-fix, ✅ slug-tests; **feature-from-spec**: acceptance criteria to failing tests to code | run the tests, map criteria to test names |
| Test | **flaky-hunt**: run the suite 10 times, find the flaky tests, fix them | the 10 runs and the diff of their failures |
| Review | ✅ review; **pr-review**: a multi-file diff with seeded bugs | git diff, run linters, collect findings into the template |
| CI | **ci-repair**: lint, typecheck and test failures of a local CI script and its workflow file | run CI, parse failures, validate the YAML |
| Dependencies | **dep-upgrade**: a vendored package moves a major version with a breaking API | bump, install offline, run tests, grep old API |
| Security | **audit-fix**: advisories as a JSON file against a lockfile | match advisories to versions, bump, re-audit |
| Release | ✅ release-prep | test, grep, bump, write the changelog |
| Deploy | **deploy-config**: Dockerfile, compose and Kubernetes manifests with seeded faults | lint, `kubectl --dry-run=client`, rule checks |
| Operate | **incident**: logs and metrics of an outage, find the cause, hotfix, postmortem | grep the logs, run the repro, fill the postmortem template |
| Maintain | **api-migration**: rename an API across a repository, deprecate the old name | grep every use, run the tests, check none is left |
| Document | **docs-sync**: docs out of date after an API change | diff the API, list the stale passages, check links |

## Slices

1. **Settle the claim in pi (Now, by 2026-12-19).** The rules above as one story (registration, held-out fixtures,
   per-station usage, the leaner plain rail), then **ci-repair** and **dep-upgrade**: long, routine and mostly fixed steps.
   release-prep moves to the same rules and is benched again. M13's "3 routine tasks" are these three.
2. **Claude Code on the bench (Next).** `run.ts --host claude`: `claude -p --plugin-dir` with `--output-format
   stream-json` for usage per message and `--input-format stream-json` for the answers, in a temp copy as in pi
   ([Claude Code M8](../../roadmap/claude-code.md#m8-baseline-bench)). The plain rails of slice 1 get their Claude Code
   baseline first; their autopilot rails follow once `tool` and `think` run there (Claude Code M9, M10).
3. **Every phase (Next, then Later).** One task per remaining row, in the order of the table, in both hosts.

## Open questions for the owner

1. With a suite, does the 70 % claim mean "at least 70 % on 3 registered tasks", as the exit criteria say today, or "a
   median of at least 70 % over all registered tasks"? Changing it needs a written reason (kill criteria).
2. Slice 2 before 0.3.0 or after it? Before it breaks the one-bet-in-Now limit; after it keeps "first pi, then Claude".
