# Story: The 1x features pi has, in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M6 in Claude Code](../../roadmap/claude-code.md#m6-close-1x)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As a Claude Code user, I want the rail features pi users have, so that neither host is the lesser one.

## Acceptance criteria
1. Given a full journey in Claude Code, when an end-to-end check reads the cache reads per request, then no request after the first shows a cache break (like pi's `pnpm e2e`).
2. Given `/rails:rail new <name>` and `/rails:rail docs`, then they do what `/rail new` and `/rail docs` do in pi, and each rail has its own command where Claude Code allows it.
3. Given a project rail in a project Claude Code does not trust, when it would start, then it is refused, or a decision in the Claude Code roadmap says why Claude Code's own trust covers it.

## INVEST
Three small parts that can split if one grows. Each has its own check.

## Check
`pnpm e2e:claude` for criterion 1; flow tests for 2 and 3.
