---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: the coding agent
informed: everyone working in this repo, agents included; rail authors through docs/authoring.md
---

# A rail carries the skills its stations name, and its own copy wins over installed skills

## Context and Problem Statement

A `drive` or `spawn` station names skills, and the rail pastes each skill's text into that station's prompt. Today the skill is looked up only among the skills the host has loaded for the session: in pi the skills in the system prompt options, in Claude Code `.claude/skills` and the installed plugins' skills. Owners switch skills off to keep their system prompt short. On 2026-12-05 the rfc rail did not start in the owner's pi session: 9 of its 14 skills were switched off in `~/.pi/agent/settings.json` or not loaded, although all 14 were on disk. On another machine the same rail would find other versions of its skills, or none.

## Decision Drivers

* A rail behaves the same on every machine and in both hosts
* The owner's session skill list stays the owner's choice; a rail needs no skill loaded session-wide
* The rail's version (its hash) covers every text its agents read
* No new dependency, no network at start
* Rails that bundle nothing keep working

## Considered Options

* Bundle: a rail carries `skills/<name>/` (the skill's whole folder); a station's skill is looked up in the rail first, then among the installed skills
* Look up switched-off skills on disk: scan the host's skill folders whatever the session loaded
* Declare sources: the rail names a git URL and revision per skill and fetches it
* Keep today's lookup

## Decision Outcome

Chosen option: "Bundle", because it makes a rail self-contained in both hosts with one shared lookup, and the rail's hash already covers every file in its folder, so a bundled skill becomes part of the rail's version. The owner decided on 2026-12-05:

* The bundled copy wins over an installed skill of the same name.
* When an installed skill of the same name differs from the bundled copy, `/rail check` reports it. Nothing updates the copy; the author does that by hand.

Rejected "look up switched-off skills on disk", because the rail would still run with whatever version the machine has, and the folders differ per host.

Rejected "declare sources", because it needs the network at start and turns rails into a package manager.

Rejected "keep today's lookup", because it is the failure above.

### Consequences

* Good, because a rail runs with the owner's skills switched off, and the bench measures the exact skill text the rail used
* Good, because pi and Claude Code use the same lookup
* Bad, because a bundled copy falls behind its original; `/rail check` shows the difference, nothing more
* Bad, because a rail grows by its skills' files
* Bad, because bundling copies the skill's text into the rail's repository: a skill from a private source becomes public when the rail is published, and a bundled skill keeps its source's license notice. Bundling into a shipped rail needs the owner's OK per source.
* Bad, because a rail's `skills/` folder must never be loaded as session skills by either host; a test checks it

### Confirmation

Tests in both hosts: a station whose skill is only bundled starts and gets the bundled text; a bundled copy wins over an installed one; changing a bundled file changes the rail's hash; `/rail check` marks each skill bundled, installed or missing and names a differing installed copy. A real pi run of the rfc rail with its skills switched off.

## More Information

Story: [Rails carry their skills](../backlog/story-rail-bundled-skills.md). Lookup today: `src/index.ts` (`learnSkills`, `problemsOf`), `src/claude/host.ts` (`claudeSkills`), `src/prompt.ts` (`skillBlock`), `src/define.ts` (`preflight`, `hashDir`).
