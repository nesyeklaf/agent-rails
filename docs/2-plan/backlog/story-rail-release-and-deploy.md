# Story: release-and-deploy, an SDLC autopilot rail

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release), both hosts
- Epic: [SDLC rails](epic-sdlc-rails.md); measured by the [SDLC bench](epic-sdlc-bench.md)
- Category: 5 Release, deployment & operations

As a release manager, I want a release cut, built and rolled out to the manifests with a rollback plan, so that shipping is one rail from version to deployable artifact.

## The task
Input: a package with conventional commits since the last tag, a Dockerfile and Kubernetes manifests. Output: the next version from the commits, the bump, the changelog, a local tag, the built artifact, the manifests on the new image, a rollout and rollback plan. Extends the `release-prep` bench task.

- Code does: run the tests, compute the version from the commits, bump, tag, build, set the image tag, validate with `kubectl apply --dry-run=client`.
- The model does: the changelog text, the rollout plan.

## Acceptance criteria
1. Given fixtures A (the rails are written against it), B and C (held out), when `check.mjs` runs, then it passes on `known-correct/` and fails on `known-wrong/` and on each untouched fixture. It requires: the version follows from the commits by semver; the tag exists and points at the release commit; the manifests validate and name the new image; the plan's rollback command names the previous tag.
2. Given the rail in `rails/release-and-deploy/`, when an owner runs it on their own repository, then commands, paths and templates come from the rail's input and the tool map, with defaults that fit the fixture; `/rail check release-and-deploy` shows every setting and which tool each role is bound to.
3. Given a plain rail with the same stations as `drive` steps, reviewed as one a competent author would write before its first run, when each rail runs twice on fixture B on `claude-haiku-5-5` at thinking `high` (plain first), then all runs end done with the check passing, and each result file records the model, the commit and the usage per station.
4. Given the same rails in Claude Code, when they run as in criterion 3, then the same holds (after the [Claude Code autopilot](epic-claude-code-autopilot.md) epic).

## INVEST
Independent of the other nine tasks. Needs the [tool map](epic-tool-map.md) only for criterion 2's role bindings; until it lands, the rail takes tool names in its input. Small: one fixture set, two rails, one check. Testable: the check validates itself against known-correct and known-wrong.

## Check
`node bench/autopilot/tasks/release-and-deploy/check.mjs <dir>` on known-correct, known-wrong and the fixtures; `pnpm bench:autopilot --host pi --task release-and-deploy --runs 2` for both rails; `pnpm bench:autopilot table` rebuilds the numbers from the result files.
