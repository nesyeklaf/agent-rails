# Story: The tracer rail end to end

As the owner, I want one rail that uses `tool`, `think`, `ask`, `drive` and `spawn` to run in real pi, so that I see the whole path work before anything is hardened or measured.

## Acceptance criteria
1. Given the tracer rail (find TODOs, classify, ask which to fix, fix, review), when I run `/rail check`, then all five stations show with their tools, schema and kind.
2. Given a real pi session with haiku, when I run the rail on a fixture with three TODOs, then it ends done, the logbook lists every code-made call, and the progress widget showed each step.
3. Given pi-subagents is loaded, when the review step runs, then its fleet view shows the child.
4. Given `pnpm e2e` with the tracer's tools registered, when it runs, then it reports no prompt-cache break.

## INVEST
Depends on the three station stories by design: it is the tracer through them. Small: one rail and one recorded run. Testable through the real entry point.

## Check
`pnpm e2e` plus a recorded run of the rail in real pi, its output kept in the pull request.
