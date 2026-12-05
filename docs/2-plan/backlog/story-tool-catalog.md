# Story: Tool catalog

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release)
- Epic: [Tool map](epic-tool-map.md)

As a user setting up a rail, I want to see every tool my session offers and how its parameters work, so that I can bind a role without reading plugin source.

## Acceptance criteria
1. Given a pi session, when I run `/rail tools`, then it lists every tool: name, where it comes from (built-in, which extension package, which MCP server), whether it is active, and its description.
2. Given `/rail tools <name>`, then it shows the parameter schema in plain words: each parameter, its type, whether it is required, its description.
3. Given `/rail tools --json`, then it prints the same as JSON, so a script or a rail can read it.
4. Given Claude Code, when I run `/rails:rail tools`, then criteria 1 to 3 hold there, as far as the spike showed Claude Code exposes them; a gap is stated in the output, not hidden.
5. Given the catalog, then it changes nothing in the system prompt or tool list (`pnpm e2e`).

## INVEST
Independent of the map: useful on its own. Small: one command per host.

## Check
`test/catalog.test.ts` with a fake tool list; `pnpm e2e`; a real run in each host listing an MCP tool.
