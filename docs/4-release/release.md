# Release

## Rules
1. Ship the smallest version a real user uses. The first user is the owner, in both hosts.
2. New behaviour is off unless asked for. A new station kind runs only in rails that declare it, so every other rail behaves as before. A change to every journey gets an environment switch that brings the old path back (like `RAILS_SANDBOX=off`), removed one release later.
3. Canary: the owner runs the branch in his own sessions for at least a day before it merges (pi: `pi -e ./src/index.ts`; Claude Code: `claude --plugin-dir .`). Then main, then the version.
4. Rollback: revert the merge on main and release the next patch version (for example `node --experimental-strip-types scripts/version.ts 0.3.1`), because Claude Code fetches new plugin code only when the version changes; pi users run `pi update`. Not rehearsed yet: release 0.3.0 rehearses it first.
5. Release cadence: no faster than users can try what shipped. So far 0.1.1 and 0.2.0 came on one day (2026-12-04); from 0.3.0 on, at most one release a week, after the owner used the previous one.
6. Irreversible steps need the owner's go: pushing, tags, GitHub releases, the marketplace entry, and posting outside the repo (such as an upstream proposal to pi).
7. Decommission: every shipped feature has kill criteria too. The token claim follows the [kill criteria](../2-plan/hypothesis.md#kill-criteria); `RAILS_SPAWN_EXTENSIONS` goes once the subagent plugin covers its use. Remove what misses its criteria, with its switch, and say so in the [changelog](../../CHANGELOG.md).

## Current release
- Milestone: M13 Autopilot release, the pi half, as version 0.3.0
- Toggle: per rail. The new station kinds `tool` and `think` run only in rails that declare them, so every other rail behaves as before. Spawn through pi-subagents changes every spawn station, so the spawn story adds the switch `RAILS_SPAWN_VIA=child` back to a child pi, removed one release later (rule 2).
- Rollback: revert the merge on main and release 0.3.1 with `node --experimental-strip-types scripts/version.ts 0.3.1`; pi users run `pi update`. Rehearsed on the branch before 0.3.0 ships (rule 4).
- Audience: the owner first, as the canary in his own pi sessions for at least a day (rule 3); then pi users who install from GitHub.
- Channel: the CHANGELOG and the GitHub release of nesyeklaf/agent-rails; anything posted outside the repo needs the owner's go (rule 6).
- Launch date: 2026-12-19, planned, and only after a "go" on M13 in the [roadmap](../../ROADMAP.md#m13-autopilot-release).

## Decommissioned
Nothing removed yet. Planned: `RAILS_SPAWN_EXTENSIONS` once the subagent plugin covers its use (rule 7).
