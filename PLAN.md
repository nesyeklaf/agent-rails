# Plan: full autopilot with tool controls, first pi, then Claude Code

This plan was approved on 2026-12-05 and now lives in the PDLC places. Its steps 0 to 2 are done.

- Goal and order: [ROADMAP.md](ROADMAP.md#now) "Now" (autopilot in pi), then [Next](ROADMAP.md#next) (Claude Code with the same contract).
- What the probes found (step 1): [docs/development.md](docs/development.md#autopilot-in-pi-what-the-probes-found).
- What was decided (step 2): [ADR-0002](docs/2-plan/decisions/0002-tool-and-think-are-station-kinds.md) station kinds, [ADR-0003](docs/2-plan/decisions/0003-rail-step-is-a-lease.md) the `rail_step` lease, [ADR-0004](docs/2-plan/decisions/0004-spawn-picks-its-adapter-at-session-start.md) spawn adapters.
- What "clean" means: the invariants in [AGENTS.md](AGENTS.md#invariants) and the [roadmap](ROADMAP.md#invariants-for-every-stage).
- Steps 3 to 6 are epics: [baseline bench](docs/2-plan/backlog/epic-baseline-bench.md) (moved first, to test the riskiest assumption first), [tracer](docs/2-plan/backlog/epic-autopilot-tracer.md), [harden](docs/2-plan/backlog/epic-harden-autopilot.md), [ship](docs/2-plan/backlog/epic-ship-autopilot-pi.md). Step 7 is the Claude Code half in Next.
- The go/kill gate of step 4: [kill criteria](docs/2-plan/hypothesis.md#kill-criteria).
- Still uncertain: [assumptions](docs/1-discover/assumptions.md).
- Step 0's "CI green" waits for the first push of `autopilot`, which needs the owner's go.
