# Hypothesis

Written: 2026-12-05. A new bet after every go/kill decision gets a new date.

We believe developers who run long, multi-step skills in pi (first the owner) will run their routine tasks as autopilot rails, because code-made tool and model calls keep the course exact and cost far fewer tokens than model turns over the whole session ([problem](../1-discover/problem.md), [interview 1](../1-discover/interviews/interview-1.md)).

## Success metric
Tokens saved per routine task in pi against the M8 baseline: from 0% to 70% by 2026-12-19

Tokens are input, output and cache reads, subagents included; the M8 baseline is measured first ([epic](backlog/epic-baseline-bench.md)). It counts only with the same result by a check outside the rail, on 3 routine tasks, with both holdouts green.

## Unit economics
- Cost per task: not measured for plain `drive` yet (M8 measures it). From the pi probes of 2026-12-05 with haiku, one carrier turn per stretch of code steps is about 80 output tokens on a cached prefix of about 18k, one `think` call about 840 tokens, one small spawned agent (two turns, one word back) $0.00035 in 3.8 s ([development.md](../development.md#autopilot-in-pi-what-the-probes-found)).
- Price or value per user: price $0 (free, MIT); the value is the tokens saved per task, at least 70 % of the baseline if the bet holds, and every call the owner can see and refuse.

## Kill criteria
Stop on 2026-12-19 if the tracer, measured against the M8 baseline on the same task with the same result, saves less than 50 % of the tokens. Then the savings goal is dropped: the README makes no token claim, `tool` and `think` stay only if the owner uses them for control, and the stages 100x and 1000x leave the roadmap. Between 50 % and 70 %: keep building, drop the 70 % claim. Decided before building and accepted by the owner on 2026-12-05; changing it needs a written reason.

Change, 2026-12-05 (owner): the measurement moves to a larger task, [release-prep](backlog/story-bench-release-prep.md), on `claude-haiku-5-5` at thinking `high`. Reason: todo-fix takes 5 to 6 turns, so the fixed cost of each turn hides what code-made steps save; a routine task in daily use has more steps. The 50 % and 70 % thresholds and the kill date stay. Against picking a task to win: both rails of the new task have the same stations in the same order, the plain rail is benched before the tracer runs, its review is counted in both, and both holdouts must stay green on the same model.

Change, 2026-12-05 (owner): the go bar passed (ROADMAP.md, M13), and the 70 % claim is now judged on the [SDLC suite](backlog/epic-sdlc-bench.md): 10 tasks in 5 categories (requirements and research; planning and architecture; code, tests and review; docs and PR closing; release, deployment and operations), each task run twice per rail, in pi and in Claude Code. Reason: a claim from three tasks rests on the tasks it fits best, and the same task can come out differently from run to run; the people this is for do every kind of software work, and most of them in Claude Code. Thresholds unchanged. Aggregation (owner): the median saving over the ten tasks, each task's saving 1 − the mean agreed count of its autopilot runs over the mean of its plain runs (at least two runs per rail on the suite's model, thinking and fixture, all passing their check; otherwise not shown), every category's number reported in the README. The date 2026-12-19 holds (owner); what is not measured by then counts as not shown.

## Pre-mortem
It is 2026-12-19 and this failed. Why?
- The baseline was never measured, so nothing could be compared → the bench comes first, before any autopilot code ([ROADMAP](../../ROADMAP.md#now), epic order).
- The carrier turn ate the savings: with codemode on, each `rail_step` costs two turns → the bench counts carrier turns, and option B of [ADR-0003](decisions/0003-rail-step-is-a-lease.md) stays ready.
- The bench tasks were picked to win → two holdout tasks are fixed before the tracer runs and never tuned for.
- A code-made call slipped past a guard, so the owner stopped trusting it → a saboteur test per invariant ([harden epic](backlog/epic-harden-autopilot.md)).
- Replay ran a write twice after an interruption → the tracer's contract tests include an interrupted write that must pause.
- The work drifted to Claude Code or to the compiler before pi was done → pi came first (epics 1 to 4 of M13, done 2026-12-05); Claude Code joined Now only after that, the compiler stays Later.
- Ten rails and two hosts were too much for the date → the suite has an order (the two rebuilt tasks first), and the date stays and unmeasured tasks count as not shown ([SDLC bench](backlog/epic-sdlc-bench.md#how-the-claim-is-judged-owner-2026-12-05)).
