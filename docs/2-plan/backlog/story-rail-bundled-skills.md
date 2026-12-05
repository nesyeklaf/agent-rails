# Story: Rails carry their skills

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md)
- Decision: [ADR-0006](../decisions/0006-a-rail-carries-its-skills.md)

As someone who runs a rail, I want it to bring the skills its stations name, so that it starts and behaves the same whatever skills my session has loaded.

Found 2026-12-05: the rfc rail did not start in the owner's pi session because 9 of its 14 skills were not loaded, although all were on disk.

## Acceptance criteria
1. Given a rail with `skills/<name>/SKILL.md` and a station naming `<name>`, and no installed skill of that name, when the rail starts in pi or Claude Code, then it starts, and the station's prompt holds the bundled skill's text with its location in the rail's folder and references relative to that folder.
2. Given a skill that is both bundled and installed, then the station's prompt holds the bundled text.
3. Given a station naming a skill that is neither bundled nor installed, then the rail does not start and the message names the station and the skill, as today.
4. Given `/rail check <name>` in pi or `/rails:rail check <name>` in Claude Code, then each skill of each station shows as bundled, installed or missing, and a bundled skill whose installed namesake differs shows that installed path. The check changes no file.
5. Given a change to any file under a rail's `skills/`, then the rail's hash changes.
6. Given a rail with a `skills/` folder, in a project, a user folder or shipped with the plugin, then neither pi's nor Claude Code's session skill list contains its skills.
7. Given a real pi session with the rfc rail's skills switched off and a local copy of the rfc rail in `~/.pi/agent/rails/rfc` that bundles them, when the owner runs `/rail check rfc` and then `/rail rfc`, then every skill shows as bundled and the first station runs.
8. Given a real Claude Code session and a project rail whose one station names a skill bundled only in the rail, when the owner runs `/rails:rail <name>`, then the station runs with that skill.

## INVEST
Small: one lookup in `src/define.ts` used by both hosts, `/rail check` output, docs. Bundling skills into the shipped `rails/rfc` is not part of it: their sources are private, and publishing them needs the owner's OK.

## Check
Failing tests first in `test/` for criteria 1 to 6 in both hosts; real sessions for 7 and 8.
