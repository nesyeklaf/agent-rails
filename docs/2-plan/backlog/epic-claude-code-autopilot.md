# Epic: Autopilot in Claude Code

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), the Claude Code half, with the Claude Code side of [M6](../../../ROADMAP.md#m6-close-1x), [M7](../../roadmap/claude-code.md#m7-host-probes), [M9](../../roadmap/claude-code.md#m9-tool-primitive), [M10](../../roadmap/claude-code.md#m10-think-primitive) and [M12](../../roadmap/claude-code.md#m12-visibility)
- Outcome: a Claude Code user gets every feature the pi plugin has: rails whose code calls tools, the model and subagents itself, under Claude Code's permissions, visible to the owner. Most people use Claude Code (owner, 2026-12-05), so this moved from Next to Now.
- Stories, in order:
  1. [Host probes](story-claude-probes.md)
  2. [The guard lets the module's native spawn through](story-claude-native-spawn-refused.md), a bug in 0.2.0 ([the hand-back bug](story-claude-spawn-handback.md) did not reproduce)
  3. [`tool` station](story-claude-tool-station.md)
  4. [`think` station](story-claude-think-station.md)
  5. [`spawn` at parity](story-claude-spawn-parity.md)
  6. [The 1x features pi has](story-claude-1x-parity.md)
  7. [Code-made calls visible](story-claude-visibility.md)
- Exit criteria: every row of the roadmap's [coverage table](../../../ROADMAP.md#coverage) that is ✅ for pi is ✅ for Claude Code, the [SDLC bench](epic-sdlc-bench.md) runs in Claude Code, and `/rails:rail check` refuses a rail whose stations need the module when it is not loaded.

## Constraint

The engine runs in command hooks, the `$` APIs in the long-lived module (`hooks/rails-ui.tsx`); `tool` and `think` follow the pattern native spawns already use: the engine writes a waiting step, the module runs it and records the result ([Claude Code roadmap](../../roadmap/claude-code.md#what-claude-code-gives-us)). `$.tool.call` alone ignores deny rules and turns "ask" into "allow", so every call runs `$.tool.check` first (invariant 3).
