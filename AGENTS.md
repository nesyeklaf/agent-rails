# Rules for agents in agent-rails

## Work
- Read [PDLC.md](PDLC.md) first; it says where each kind of artifact lives. The current goal is "Now" in [ROADMAP.md](ROADMAP.md).
- Work from a story with acceptance criteria ([backlog](docs/2-plan/backlog/)). No story, no code: ask for one.
- Turn the acceptance criteria into failing tests before writing code.
- Done means `scripts/check.sh` exits 0 and the acceptance criteria are shown to hold through the real entry point: `/rail` in a real pi or Claude Code session, or `pnpm e2e`. A green test run is not installed behaviour.
- Report each result as observed, inferred or untested.
- pnpm only; never commit `package-lock.json`.

## Invariants
These hold for every change; the [roadmap](ROADMAP.md#invariants-for-every-stage) says why. If a change would break one, stop and ask.
- The prompt cache is untouched: nothing in the system prompt or tool list changes after session start. Check: `pnpm e2e`.
- The engine (`src/journey.ts`) knows no host; hosts plug in through `Executors`.
- The host's guards hold for every call the code makes: pi's `tool_call` handlers, Claude Code's `$.tool.check` before `$.tool.call`.
- Replay never repeats a side effect; a step that started and never finished pauses the journey.
- One journey at a time per session; project rails only in projects the host trusts.
- The version has one home: change it only with `scripts/version.ts`.
- Before changing `src/`, `test/` or `e2e/`, read the [design doc](docs/2-plan/rfcs/pi-rails-a-pi-extension-that-runs-skills-as-prog.md).

## Decisions
- Read [docs/2-plan/decisions/](docs/2-plan/decisions/) before changing anything a decision there covers.
- Two-way door (cheap to reverse): decide, no document.
- One-way door (hard to reverse): write an ADR from [the template](docs/2-plan/decisions/_template.md).
- One-way door with several real options or other people affected: write an [RFC](docs/2-plan/rfcs/_template.md) first; it ends in an ADR.
- An open question only an experiment answers: run a spike (time-boxed, thrown away, outside the repo) and record the result in [docs/development.md](docs/development.md).

## Changes
- One observable behaviour per pull request, about 400 changed lines at most.
- New behaviour is off unless a rail asks for it, or has a switch back ([release rules](docs/4-release/release.md)).
- Update [CHANGELOG.md](CHANGELOG.md) under Unreleased in the same pull request.
- Both hosts: a feature counts for a host only when its row in the roadmap's [coverage table](ROADMAP.md#coverage) says so.

## Ask first
- New dependencies, schema or public API changes (`rail.js` functions, station kinds, tool names), auth changes.
- Anything hard to undo: pushing, tags, releases, deleting, force pushing, messages to people or upstream projects.

## When it can't be done
- If a target only passes with a faked check, stop and add an entry to [IMPOSSIBLE.md](IMPOSSIBLE.md) with the cause: underspecified, missing-check or model-ceiling.
