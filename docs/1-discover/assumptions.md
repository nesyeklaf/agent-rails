# Assumptions

Ranked by risk: the first row is the leap-of-faith assumption. Test the riskiest one first, as cheaply as possible.

| # | Assumption | If false | Cheapest test | Result |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Moving routine steps from model turns into code (`tool`, `think`) cuts tokens per task by ≥ 70 % with the same result | The 10x stage has no savings claim; the station kinds stay only for control | The M8 baseline, then the same task as a tracer rail, 3 runs each ([epic](../2-plan/backlog/epic-baseline-bench.md)) | open; the 90 % is a memory ([interview 1](interviews/interview-1.md)); baseline measured 2026-12-05: todo-fix in pi with opus-5-5 takes a median 16 input, 1179 output, 23991 cache-read and 3809 cache-write tokens ([baseline](../../bench/autopilot/README.md#baseline-in-pi)) |
| 2 | Users want to fix which tool runs with which arguments, not only the order of steps | Rails stay a 1x tool; 10x is built for nobody | 5 problem interviews outside the owner | open, 1 self-interview ([interview 1](interviews/interview-1.md)) |
| 3 | pi lets code call tools under its own guards | No `tool` station in pi | Probe a carrier tool with `ctx.executeTool` | held, 2026-12-05 ([development.md](../development.md#autopilot-in-pi-what-the-probes-found)) |
| 4 | The model calls a carrier tool reliably and cheaply | Each `tool` stretch can stall | Probe the carrier call with haiku | held: 8 of 8 calls, about 80 output tokens per turn ([development.md](../development.md#autopilot-in-pi-what-the-probes-found)) |
| 5 | Others than the owner have the problem of interview 1 | A tool for one person | 5 interviews with pi and Claude Code skill users | accepted risk: the owner decided on 2026-12-05 that discovery rests on him alone |
| 6 | Claude Code lets code call tools without getting around deny rules | Claude Code gets autopilot only through the agent | Probe `$.tool.check` and `$.tool.call` ([Claude Code M7](../roadmap/claude-code.md#m7-host-probes)) | open, known from the types only |
| 7 | Agents skip steps of skills, which rails prevent | Rails must earn their keep elsewhere | skip-bench, 20 runs of a short skill | failed for short skills, 0 of 20 skipped ([skip-bench](../../bench/skip-bench/README.md)); rails target long runs and hard gates |
