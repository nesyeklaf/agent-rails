# Design: pi-rails: a pi extension that runs skills as programs
Status: Review
Author: falk.eysen
Date: 2026-12-03
Moved from `docs/design/` on 2026-12-05. Its `AGENTS.md` pointer now lives in [AGENTS.md](../../../AGENTS.md#invariants); the guards of its implementation plan that were never built are in the [harden epic](../backlog/epic-harden-autopilot.md).

## Summary

This change adds this doc, a repo-root `AGENTS.md` that points coding agents to it, and three tests. The doc lists pi-rails' five invariants with reason, enforcer and test. Two tests guard the invariants untested today. The third checks that the doc's table matches the code. One doc, not ADRs, gives a single checklist.

## Context and problem

Most reasons are already written down. The cache rule is in README "Cache safety". Never switching tools is in authoring.md "Stations". Replay is in authoring.md "Resume and changes". Trust is in README "Limits". The gaps:

- Nothing loaded automatically tells a coding agent which rules it must not break.
- Trust is tested only through command registration ("session start registers /rail:<name>, lists open rails, and rail_board refuses closed ones"). One journey per session has no test.
- The reasons for deferring `rail_board` and for one journey per session are written nowhere.

The next builder, a coding agent facing 1,395 lines of `src/` (wc -l), can break a rule without anything failing.

## Goals and non-goals

Goals: agents change pi-rails without breaking an unknown invariant. Each invariant has a reason, an enforcer and a test.

Non-goals: features, a security sandbox, changing `src/` or existing docs, publishing.

Success: 5 of 5 invariants are guarded, and the doc-check test passes. In a fresh pi session, an agent answers at least 9 of 10 questions that aemon writes and scores. Review finds no passages copied from README, authoring.md or domain-model.md.

## Design

From here on, the doc describes the existing plugin as reference. The change adds no runtime behaviour. Terms are defined in [domain-model.md](../../domain-model.md). References name functions and test titles, which survive edits.

```mermaid
flowchart LR
  U[user: /rail, /rail:name] --> I[index.ts: commands, rail_board, begin]
  A[agent: rail_board] --> I
  I --> R[registry.ts findRail + define.ts loadRail]
  I --> J[journey.ts createJourney: seq, replay]
  J --> X{executors in index.ts}
  X -->|drive| S[session.ts installSession]
  X -->|spawn| P[spawn.ts runChild]
  X -->|run| E[exec.ts sandboxed]
  X -->|ask| UI[ctx.ui.select]
  J --> L[(pi session entries)]
```

**The five invariants.**

| Invariant | Why | Enforced in | Guarded by |
|---|---|---|---|
| No prompt-cache cost | README "Cache safety"; history in commits 539aa8a, 97eaf38, 1c6b09e | `registerRailCommands` and `agentRails` are fixed in `session_start`. `before_agent_start` writes the same `railsSection` on every turn. | "changed the system prompt or the tools" |
| Deterministic replay | authoring.md "Resume and changes". A `call` is logged only after its step finishes, so the step that was cut off runs again. | `evaluate`, `PRELUDE`, `createJourney` | "a rail cannot import, use the clock or randomness"; "an interrupted journey resumes from its logbook without redoing finished stations"; "a rail that changed shape refuses to replay a logbook it no longer matches" |
| Block, never switch, tools | authoring.md "Stations" | `installSession` (`tool_call`, `baseName`, `codemode` allowed); `usable` drops inactive tools | "the guard blocked bash in the frame station" |
| Trust before project rails | README "Limits" | `findRail`, `knownRails` | "session start registers /rail:<name>, lists open rails, and rail_board refuses closed ones" |
| One journey at a time per session | the session has one agent and one input stream, so two journeys would interleave their turns and held input | `begin` (`if (active)`), `rail_board`, `tool_call` | "a second journey is refused while one runs" |

**Why `rail_board` defers.** It only sets `pendingBoard` and ends the turn. `agent_settled` starts the journey, because a drive turn needs an idle session.

**Pointer.** pi loads `AGENTS.md` from the working directory and its parents, trusted or not (pi docs configuration.md "Context files", security.md). The file reads:

```text
Before changing src/, test/ or e2e/, read docs/2-plan/rfcs/pi-rails-a-pi-extension-that-runs-skills-as-prog.md.
If a change would break or remove an invariant there, stop and ask aemon. Only the "Enforced in" column may follow a rename.
Check: npm test, npm run typecheck, PI_CLI="$PWD/node_modules/@earendil-works/pi-coding-agent/dist/cli.js" npm run e2e.
```

**Reused.** pi's context-file loading, and the fake `pi` and `ctx` from "session start registers /rail:<name>, lists open rails, and rail_board refuses closed ones".

## Data model

No change. The record shapes are in [src/journal.ts](../../../src/journal.ts).

## Interfaces

- **The invariant table to `test/design.test.ts`:** the table has four columns. Each backticked name in "Enforced in" must occur in `src/*.ts`. Each double-quoted text in "Guarded by" must occur exactly once across `test/*.ts` and `e2e/*.ts`. Quotes are full titles, never cut short.
- **`rail_board`, as the new tests rely on it:** it returns `isError` with /does not trust/ for an untrusted project rail and /is running/ while a journey runs. The other errors are in `parseInput` and `findRail`.

## User experience

Nothing changes at runtime; see README "Use". For coding agents:

1. pi puts `AGENTS.md` in the context of every session in this repo, including rail children (`runChild` sends no `--no-context-files`). It only asks for something before a change, so read-only reviewers can ignore it.
2. Before an edit to `src/`, `test/` or `e2e/`, the agent reads the table.
3. If a name drifts, `npm test` fails on "the design doc names only code and tests that exist", listing the missing name.

README's relative `PI_CLI` still fails for humans; `AGENTS.md` has the working form.

## Alternatives

### Tests plus an AGENTS.md table, no doc
Why not: `AGENTS.md` enters every session and every rail child in the repo. A table with reasons, the size of this doc's, would cost tokens every time; the doc is read only before a change. The chosen design gives up: it adds one more file that can drift.

### Six ADRs (one per invariant, one for the `rail_board` deferral)
Why not: there is no single checklist. The chosen design gives up superseding one decision without editing a shared file.

## Operations

No runtime change and nobody is paged. Blast radius: the three lines of `AGENTS.md` enter every pi session in this repo and its rail children. e2e runs in a temp dir and is unaffected. Rollback: `git revert` the phase commits, which takes minutes. It applies at the next session start, and there is no stored data to migrate.

## Risks

- **The doc drifts from the code.** Likely, medium impact. The doc-check test fails on drifted names. Review catches drifted reasons.
- **An agent ignores the pointer, or runs with `--no-context-files`.** Medium likelihood, high impact. The tests and e2e still guard the behaviour.
- **The never-ending test rail leaks.** Low likelihood, low impact. Node exits regardless.

## Implementation plan

**Phase 1: the two missing guards.** File: `test/units.test.ts`.

- Move the setup of "session start registers /rail:<name>, lists open rails, and rail_board refuses closed ones" into a file-scope `wire()` that returns `{ handlers, commands, toolsByName, records, ctx, done }`:
  - the rail dirs, the fake `pi` and the `ctx`;
  - the `PI_CODING_AGENT_DIR` swap;
  - `appendEntry` pushing into `records`;
  - `done()` restoring the env.

  Add a user rail `agent/rails/forever` with `modelInvocation: true` and `async run() { await new Promise(() => {}); }`. The existing test calls `wire()` and keeps its assertions.
- Extend that test. `findRail(work, "local", false)` throws /does not trust/, and `rail_board` with `{ rail: "local" }` returns `isError` matching /does not trust/.
- Add the test "a second journey is refused while one runs":
  - board `forever`, call `handlers.get("agent_settled")({}, ctx)`, then `await new Promise((r) => setTimeout(r, 0))`;
  - a second `rail_board` with `{ rail: "open" }` gives `isError` matching /is running/;
  - `handlers.get("tool_call")({ toolName: "rail_board" }).block` is `true`;
  - `await commands.get("rail:open").handler("", ctx)` leaves exactly one `t: "start"` record.

Check: `npm test` 22 of 22 and `npm run typecheck` clean.

**Phase 2: doc, pointer and doc check.** Files: this doc, `AGENTS.md` (the text above), `test/design.test.ts` with the test "the design doc names only code and tests that exist". The test applies the rules in Interfaces and lists every miss. Check: `npm test` 23 of 23, typecheck clean, and e2e with the absolute `PI_CLI`. No file in `src/` changes.

## Open questions

- Scope: the plan assumes the whole plugin. If aemon wants only commit ddae4be, drop the replay, tools and one-journey rows and the one-journey test. aemon.
- A `pendingBoard` survives a `/rail` journey and starts after it. Is that intended? aemon.

## Glossary

- **`pendingBoard`:** a rail that `rail_board` accepted. The next `agent_settled` starts it.
- **`agentRails`:** the rails with `modelInvocation: true`, fixed in `session_start`.
- **doc check:** the test "the design doc names only code and tests that exist".
