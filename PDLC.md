# PDLC: agent-rails

Map of content for this repo, by stage of the product development lifecycle. A stage without a link is a gap, not an oversight to hide.

## 1 Discover: a problem worth solving
- [Problem statement](docs/1-discover/problem.md)
- [Assumptions](docs/1-discover/assumptions.md)
- [Interviews](docs/1-discover/interviews/): one self-interview; interviews with other users are open
- [PR/FAQ](docs/1-discover/pr-faq.md)

## 2 Plan: outcomes, not output
- [Hypothesis, success metric, kill criteria](docs/2-plan/hypothesis.md)
- [Roadmap](ROADMAP.md), per host: [pi](docs/roadmap/pi.md), [Claude Code](docs/roadmap/claude-code.md)
- [Backlog](docs/2-plan/backlog/) · tracker: none; the backlog files are the tracker, [GitHub issues](https://github.com/nesyeklaf/agent-rails/issues) for reports from users
- [RFCs and design docs](docs/2-plan/rfcs/) (one-way doors with several options)
- [Decisions (ADRs)](docs/2-plan/decisions/)
- [Domain model](docs/domain-model.md): the words rails use

## 3 Code, Build, Test: specification before implementation
- [Agent rules](AGENTS.md)
- [Usability tests](docs/3-build/usability.md)
- [Check](scripts/check.sh) · [CI](.github/workflows/ci.yml) · pipelines: [GitHub Actions](https://github.com/nesyeklaf/agent-rails/actions)
- [Development notes](docs/development.md): how a journey runs inside, the end-to-end cache check, UX recordings, probe results
- [Authoring guide](docs/authoring.md): how to write a rail

## 4 Release, Deploy: limit the blast radius
- [Release: rules, current release, decommissioned](docs/4-release/release.md)
- [Changelog](CHANGELOG.md)

## 5 Operate, Monitor: close the loop
- [Metrics, baseline and tracking plan](docs/5-operate/metrics.md) · dashboard: none; `pnpm north-star` prints the journeys per week

## 6 Constraints
- [IMPOSSIBLE.md](IMPOSSIBLE.md)
