# Epic: SDLC rails

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Outcome: someone who builds and runs software finds a ready autopilot rail for ten routine procedures, from interviews to incidents, sets it up for their repository without editing `rail.js`, and runs it in pi or Claude Code.
- Stories: one per rail, below; each rail is also a task of the [SDLC bench](epic-sdlc-bench.md), so the rail people install is the rail that was measured.
- Before the first rail: [rails carry their skills](story-rail-bundled-skills.md) ([ADR-0006](../decisions/0006-a-rail-carries-its-skills.md)), so each rail runs whatever skills the session has loaded.
- Exit criteria: all ten rails ship in `rails/`, each passes its check on held-out fixture B in both hosts, and `/rail check <name>` shows every setting and role binding.

## The rails, by category

| Category | Rails |
|---|---|
| Requirements engineering & research | [interview-synthesis](story-rail-interview-synthesis.md), [tech-selection](story-rail-tech-selection.md) |
| Planning, shaping, architecture & ticket slicing | [prd-to-stories](story-rail-prd-to-stories.md), [adr-with-impact](story-rail-adr-with-impact.md) |
| Code implementation, testing & review | [feature-from-spec](story-rail-feature-from-spec.md), [pr-review-and-fix](story-rail-pr-review-and-fix.md) |
| Documentation & PR closing | [docs-sync](story-rail-docs-sync.md), [pr-close-out](story-rail-pr-close-out.md) |
| Release, deployment & operations | [release-and-deploy](story-rail-release-and-deploy.md), [incident-response](story-rail-incident-response.md) |

## What "full, configurable" means

- **Full:** every step of the procedure is a station: `tool` and `run` for what code can do, `think` for one judgment with a schema, `drive` only where the model must work with tools, `ask` where the owner decides, `spawn` for an independent review.
- **Configurable:** commands (test, lint, build), paths, templates and limits come from the rail's input with defaults; the tools a station needs are roles (`subagent`, `ask`, `issues`, `search`) bound through the [tool map](epic-tool-map.md), so a rail runs with whatever subagent plugin or MCP server the user has.
- **Same rail, both hosts:** no host-specific code in `rail.js`.

## Order

The two rebuilt from existing bench tasks first (`release-and-deploy` from release-prep, `pr-review-and-fix` from review), then one per remaining category, then the second of each.
