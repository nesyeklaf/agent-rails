# Story: `tool` station in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M9 in Claude Code](../../roadmap/claude-code.md#m9-tool-primitive)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As a rail author, I want `tool` stations to run in Claude Code as they do in pi, so that one `rail.js` makes its routine calls without model turns in both hosts.

## Acceptance criteria
1. Given a station `find: tool("Grep")`, when the rail calls `j.tool("find", args)`, then the module runs `$.tool.check`, then `$.tool.call`, and the rail gets `{ ok: true, text, details }`.
2. Given a deny rule for the tool, when the rail calls it, then the rail gets `ok: false` with the reason and the tool does not run.
3. Given a check that returns "ask", when the rail calls the tool, then the owner's dialog opens before the call, and a "no" is `ok: false`.
4. Given an MCP tool, when the rail calls it, then it runs through the same check, by `$.mcp.call` or `$.tool.call` as the probes decide.
5. Given a write that finished before an interruption, when the journey resumes, then the result comes from the logbook and the tool does not run again; a call that started and never finished pauses the journey.
6. Given no module (`claude -p` or an older Claude Code, per the probes), when `/rails:rail check` runs a rail with a `tool` station, then it refuses with the reason.

## INVEST
Needs the probes. Same contract tests as pi's `tool` station, run against the Claude Code executor.

## Check
`test/claude-tool.test.ts` with a fake `$`; a real Claude Code run with a deny rule and with an MCP tool.
