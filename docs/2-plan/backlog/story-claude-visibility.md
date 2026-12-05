# Story: Code-made calls visible in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release); [M12 in Claude Code](../../roadmap/claude-code.md#m12-visibility)
- Epic: [Autopilot in Claude Code](epic-claude-code-autopilot.md)

As the owner, I want every `tool` and `think` call a rail makes to show while it runs and stay in the logbook, so that I can trust code-made calls as much as the model's.

## Acceptance criteria
1. Given a running call, then a card in the chat (`$.session.append`) and the band show it.
2. Given a finished journey, then the logbook pane lists each call with arguments, result and tokens.

## INVEST
Needs the `tool` and `think` stations. Mirrors item 1 of the [harden epic](epic-harden-autopilot.md) in pi.

## Check
A UX recording of one SDLC bench run in Claude Code.
