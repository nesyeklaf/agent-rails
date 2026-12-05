# Metrics

## North Star metric
Rail journeys finished per week, across both hosts (`pnpm north-star`): a journey that ends done is a task the owner handed to a rail and got back. Baseline on 2026-12-05 for ISO week 2026-W49 (2026-12-03 to 12-05): pi 3 started, 3 done; Claude Code 5 started, 3 done, 2 failed. Counted from pi's session files and Claude Code's `rails-agent-rails` plugin data; development runs (`rails-inline`) are left out.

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
Decisions only the owner can make, open now: 3 (push the `autopilot` branch so CI runs; accept the kill criteria in [hypothesis.md](../2-plan/hypothesis.md#kill-criteria); accept [ADR-0003](../2-plan/decisions/0003-rail-step-is-a-lease.md) after the tracer). Limit: 3 per day. Over the limit, agents queue work instead of asking.

## Feedback
Learnings go back into [problem.md](../1-discover/problem.md) and [ROADMAP.md](../../ROADMAP.md).
