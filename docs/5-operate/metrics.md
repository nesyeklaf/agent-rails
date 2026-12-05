# Metrics

## North Star metric
- Metric: rail journeys finished per week, across both hosts (`pnpm north-star`). A journey that ends done is a task the owner handed to a rail and got back.
- Baseline: 6 done (pi 3 of 3 started, Claude Code 3 of 5 started, 2 failed) in ISO week 2026-W49, counted on 2026-12-05
- Latest: 6 done in ISO week 2026-W49, counted on 2026-12-05

Counted from pi's session files and Claude Code's `rails-agent-rails` plugin data; development runs (`rails-inline`) and bench runs (their own agent folder) are left out.

## Events
Tracking plan: the events the success metric and the North Star need. They are the logbook's records, written on the owner's machine only; there is no telemetry.

| Event | Fires when | Feeds |
| :--- | :--- | :--- |
| `start` | a journey starts (`/rail`, a `/rail:` command or `rail_board`) | North Star: journeys started |
| `end` | a journey ends; its `outcome` is done, failed or aborted | North Star: journeys done per week |
| `call` | a step finishes; spawn records carry the child's `usage`, and `think` calls will too | Success metric: tokens per routine task in `bench/autopilot` |
| `pause` | a journey pauses (a blocked tool, an unfinished step, an unscripted question) | Error budget: journeys stopped by the engine or a host |

## Baseline
Every change is measured against:
- Tokens per routine task: `bench/autopilot/`, from the [baseline bench](../2-plan/backlog/epic-baseline-bench.md) (not measured yet).
- Step compliance of a plain skill: [skip-bench](../../bench/skip-bench/README.md), 0 of 20 runs skipped a step (2026-12-04).
- Prompt cache: `pnpm e2e` in pi.

## Delivery health (DORA)
| Metric | Now |
| :--- | :--- |
| Deployment frequency | 3 versions in 2 days (0.1.0, 0.1.1, 0.2.0); 5 merged pull requests unreleased since 0.2.0 |
| Lead time for changes | median 28 minutes from pull request opened to merged (17 pull requests, longest 166 minutes; from `gh pr list --state merged --json createdAt,mergedAt` on 2026-12-05); release lag not measured |
| Change failure rate | not measured; 0.1.1 shipped no code change, only a version bump so Claude Code fetched 0.1.0's fixes |
| Failed deployment recovery time | not measured; no rollback needed yet |

## Error budget
No service, so no SLO. The budget is for journeys: a journey that fails because of the engine or a host integration (not the task) is a bug, and while one is open it comes before new features. Open now: none known; the 2 failed Claude Code journeys of 2026-12-04 and 12-05 came from the tool limit blocking REPL, fixed by #6 and #13.

## Attention budget
Decisions only the owner can make, open now: 3 (the five discovery interviews the PDLC asks for, against his decision that discovery rests on him alone; accept [ADR-0003](../2-plan/decisions/0003-rail-step-is-a-lease.md) after the tracer; the go for 0.3.0). Limit: 3 per day. Over the limit, agents queue work instead of asking.

## Feedback
Learnings go back into [problem.md](../1-discover/problem.md) and [ROADMAP.md](../../ROADMAP.md).
