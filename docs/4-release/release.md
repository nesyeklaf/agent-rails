# Release rules

1. Ship the smallest version a real user uses. The first user is the owner, in both hosts.
2. New behaviour is off unless asked for. A new station kind runs only in rails that declare it, so every other rail behaves as before. A change to every journey gets an environment switch that brings the old path back (like `RAILS_SANDBOX=off`), removed one release later.
3. Canary: the owner runs the branch in his own sessions for at least a day before it merges (pi: `pi -e ./src/index.ts`; Claude Code: `claude --plugin-dir .`). Then main, then the version.
4. Rollback: revert the merge on main and release the next patch version (for example `node --experimental-strip-types scripts/version.ts 0.3.1`), because Claude Code fetches new plugin code only when the version changes; pi users run `pi update`. Not rehearsed yet: release 0.3.0 rehearses it first.
5. Release cadence: no faster than users can try what shipped. So far 0.1.1 and 0.2.0 came on one day (2026-12-04); from 0.3.0 on, at most one release a week, after the owner used the previous one.
6. Irreversible steps need the owner's go: pushing, tags, GitHub releases, the marketplace entry, and posting outside the repo (such as an upstream proposal to pi).
7. Decommission: every shipped feature has kill criteria too. The token claim follows the [kill criteria](../2-plan/hypothesis.md#kill-criteria); `RAILS_SPAWN_EXTENSIONS` goes once the subagent plugin covers its use. Remove what misses its criteria, with its switch, and say so in the [changelog](../../CHANGELOG.md).
