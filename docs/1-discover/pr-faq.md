# PR/FAQ: agent-rails

Working backwards: write the press release and FAQ before building. If the press release is not exciting to the target segment, change the idea, not the wording.

## Press release
- Headline: agent-rails 0.3.0 puts pi on autopilot: a rail's code calls tools, the model and subagents itself, and the agent works only where judgment pays.
- Problem: "What I originally wanted was to steer single tool calls directly, for example the ask-user tool" ([interview 1](interviews/interview-1.md)). Until now every tool call in a rail was a model turn over the whole session.
- Solution: two new station kinds. `tool` runs any tool the session has, with fixed arguments, through pi's own guards. `think` makes one model call without tools and returns a value checked against a schema. `spawn` runs through the active subagent plugin. Every call shows while it runs and stays in the logbook.
- Quote from a customer: none yet; the owner's own words are in [interview 1](interviews/interview-1.md). A real quote comes from the bench result and the first outside user.
- How to start: `pi install git:github.com/nesyeklaf/agent-rails`, link a rail, `/rail check move-37` to see every tool and model call before it runs.

Not yet read to anyone in the target segment besides the owner; that happens with the first interviews.

## External FAQ (customers)
1. Does a rail get around my permissions? — No. Every call the code makes goes through the same `tool_call` handlers as the model's, and a refused call fails the step with the reason.
2. What happens if the journey is interrupted? — Finished steps come from the logbook. A tool call that started but never finished pauses the journey and asks you; it never runs a write twice.
3. Do I need pi-subagents? — No. With it, spawn stations run as its subagents; without it, as a child pi.
4. Does it cost prompt cache? — No. Everything is registered at start; `pnpm e2e` checks it.
5. How many tokens does it save? — Only the [bench table](../../ROADMAP.md#m13-autopilot-release) says; the README states no number without it.

## Internal FAQ (us)
1. Why now? — 1x works in both hosts, the pi probes of 2026-12-05 showed the APIs exist, and the owner wants tool control first in pi, then Claude Code.
2. What will we not build? — No `j.agent` ([ADR-0002](../2-plan/decisions/0002-tool-and-think-are-station-kinds.md)), no daemon, no hosted service, no compiler (100x) and no visual editor until 10x has measured numbers.
3. What does it cost per user? — Nothing to run beyond the model calls; per `tool` stretch one carrier turn (about 80 output tokens on the cached prefix), per `think` about 840 tokens in the probe.
4. What would kill it? — [Kill criteria](../2-plan/hypothesis.md#kill-criteria).
