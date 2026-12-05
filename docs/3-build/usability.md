# Usability tests

Watch people from the target segment try one task each; don't help. Three to five sessions per release find most problems.

So far the only participant is the owner, and the sessions below are read from the logbooks of his real journeys, not watched live. Each autopilot release adds sessions on its own tasks, starting with the tracer rail.

| Date | Participant | Task | Completed | What we saw |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-03 | owner, developer who runs long skills | write this plugin's design doc with the `design-doc` rail in pi | yes | 33 steps in 18 minutes, two review rounds of five lenses each, no pause |
| 2026-12-04 | owner, developer who runs long skills | make the README clearer with `be-ambitious` in Claude Code | no | the station's tool limit blocked REPL, the agent's only tool, so it could not call `rail_submit` and the journey failed after 20 seconds (fixed by pull requests 6 and 13) |
| 2026-12-05 | owner, developer who runs long skills | find a Move 37 for the repo with `move-37` in Claude Code | partly | the first try failed the same way at `frame` after 26 seconds; the second, after the fix, finished all five steps in 14 minutes |
| 2026-12-05 | owner, developer who runs long skills | implement a small change with `implement-this` in Claude Code | yes | 24 steps in 23 minutes, three brainstorm and two review agents as background subagents, two questions answered in Claude Code's own dialog |
