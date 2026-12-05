# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each entry names the toggle and the rollback for new behaviour ([release rules](docs/4-release/release.md)). Entries up to the current Unreleased section predate these rules: they are reconstructed from the git history, have no toggle, and roll back by installing the previous version. There are no git tags yet.

## [Unreleased]
### Added
- Claude Code: a station its tool limit blocks pauses the journey with the denied tools in the reason, instead of failing (#13).
- Claude Code: the owner's own turns during a rail are asides, without the station's tool limit (#14).
- Claude Code: spawn stations run as native background subagents (#15).
- pi: with pi-subagents loaded, spawn stations run through its structured delegation as runtime agents `rail-<rail>-<station>` with the station's tools (plus `codemode` when the session has it), and `/rail log` shows each step's usage (ADR-0004). A spawn step that started and never finished asks on resume to run it again or pause, like a tool step. A delegated subagent gets no `contact_supervisor` tool. A station pi-subagents refused, two stations whose agent names collide, and a station whose tools changed since session start pause the journey before the step starts, naming the station and the cause (`/reload`, then `/rail resume`, or `RAILS_SPAWN_VIA=child`), instead of running as a child pi without the extensions pi-subagents gives every child; refusals and collisions are also warned at session start, also without a UI. On resume, a step that started is offered to run again only when the rail still has the same step there; otherwise the journey fails as for a changed rail. Toggle and rollback: `RAILS_SPAWN_VIA=child` runs every spawn station as a child pi as before, removed one release later; without pi-subagents loaded they run as a child pi anyway.
- The `implement-this` rail: an idea to a pull request in one round (#16).
- A rail carries the skills its stations name in `skills/<skill>/SKILL.md`, in pi and Claude Code; its copy wins over an installed skill of the same name, and neither host loads it as a session skill (ADR-0006). A bundle is plain files: a link under `skills/`, a `SKILL.md` that is no regular file or a folder name other than letters, digits, `_`, `.` and `-` keeps the rail from loading; a folder starting with `.` is no bundle. Every file under `skills/`, dotfiles too, counts toward the rail's hash; a rail without a `skills/` folder keeps its hash. pi reads a bundled `SKILL.md` when the rail loads, so a station gets the text the journey's hash covers; Claude Code pauses a journey before a station's brief goes out when the rail changed since it started (bundled skills and `briefs.md` alike), and `/rails:rail resume` goes on with the new version. `/rail check` and `/rails:rail check` show each skill as bundled, installed or missing (`not known yet` in pi before pi has listed its skills), and name an installed namesake that differs, with the reason when the two cannot be compared. Toggle: only rails with a `skills/` folder use it. Rollback: remove the rail's `skills/` folder, or install 0.2.0.
- pi: `tool` stations call one tool through pi's guards (`ctx.executeTool`), a refusal is `ok:false` with its reason, a write or edit outside the working directory is refused, and `/rail abort` stops a tool step still waiting for `rail_step`; `/rail check` lists what keeps such a rail from running, `rail_step` not active included; `think` stations ask the model once, without tools, and check the answer against `output`. `/rail log` shows each think step's tokens, cost, turns and time. Toggle: only rails that declare these stations use them; Claude Code refuses such rails until its half is built. Rollback: install 0.2.0.
- `scripts/check.sh`, the one command CI and agents run; a test that every relative Markdown link and anchor resolves; `pnpm north-star` counts journeys per week and host.
- `scripts/version.ts` sets the version in `package.json` and `.claude-plugin/plugin.json` together.
- `pnpm bench:autopilot`: runs a bench task's rail in pi over RPC and records tokens, time and an outside check per run; five tasks with fixtures, plain `drive` rails and checks, two of them holdouts ([bench/autopilot](bench/autopilot/README.md)).
- `pnpm bench:autopilot --rail autopilot` runs a task's tracer rail; `todo-fix` has one that uses `tool` (grep), `think`, `ask`, `drive` and a read-only `spawn` review. Tools its tool stations need beyond pi's defaults are added for that run only and named in the result file's `addedTools`. `/rail check` shows each station's output shape for rails with `tool` or `think` stations; other rails' text is unchanged. Toggle: only `--rail autopilot` and rails with these stations. Rollback: install 0.2.0.
- `pnpm bench:autopilot --thinking <level>` sets the run's thinking level (default: the owner's) and every result file records it as `thinking`; the `release-prep` task, a ten-step release with a plain and a tracer rail, measured on haiku in the [bench README](bench/autopilot/README.md#release-prep-on-haiku). Toggle: bench only. Rollback: leave out `--thinking`.
- Bench rules ([bench README](bench/autopilot/README.md#rules)): `bench/autopilot/suite.json` registers the ten SDLC tasks of the claim by category, the four earlier tasks and the holdouts, and the bench refuses an unregistered task; `--fixture a|b|c`, B by default for tasks with held-out fixtures, `fixture/` for the others; result files record `fixture`, `railCommit`, `cost`, `thinkingObserved` (the level pi's session logged) and usage per station (turns, tokens, cost; think and spawn apart; pi's compactions counted once, in their station and the total); `table` prints every registered task (`not run` without results), each run's agreed count, the medians, each task's saving (1 − mean autopilot count over mean plain count; positive is fewer tokens), counting only runs on the suite's `model`, requested and observed `thinking` and the fixture `suite.json` registers for the task (no task folder is read), each run once (copies of a result file share its identity: host, task, rail and pi's session ids, recorded as `sessionIds`; older files the session id of the log in `thinkingObservedFrom`, else the start time; copies of one run that recorded different results count nowhere and their task shows `conflicting copies`), and leaving out the runs `suite.json` lists as `excluded` with a reason (shown, marked; paths compared normalized, one leaving `results/` an error; a copy under another name excluded too); a task needs two such runs per rail, all passing (else `not run (1 of 2 runs)` or `failed check`); the category medians and the suite median (`not judged: k of 10` until all ten are shown), each by the agreed count and with cache writes, and the earlier tasks' savings in a table of their own. Older result files still load, `–` for what they lack. Toggle: bench only. Rollback: revert the commit; result files keep loading.
- The PDLC layout: [PDLC.md](PDLC.md), [ROADMAP.md](ROADMAP.md), discovery, hypothesis, backlog and decision records under `docs/`.
### Changed
- Claude Code: `hook.ts` prints its usage and exits 2 on an unknown command (#17).
- The roadmap moved from `docs/roadmap/README.md` to [ROADMAP.md](ROADMAP.md) as Now-Next-Later; M11 merged into M6.
### Removed
### Fixed
- Claude Code: the tool guard lets the rails-ui module's `Agent` call through, so a spawn station runs as a native subagent again instead of falling back to `claude -p`. The guard knows the call by the `toolu_plugin_` id Claude Code gives a plugin's calls and by the brief's first line, which names the journey and a station not yet started. The model's own `Agent` calls at a spawn step, `rails:station` and copies of the brief included, stay denied. A Claude Code that sends no `tool_use_id` falls back to `claude -p`. A guard that throws while a journey is open now denies the call; before, the call went through.
- pi: a spawn station run as a child pi (without pi-subagents, or with `RAILS_SPAWN_VIA=child`) logs the child's token usage, so `/rail log` and the bench's `subagentUsage` count it; before, it logged none.
- A value with a number JSON cannot hold (such as `1e999`) is refused instead of stored as null.

## [0.2.0] - 2026-12-04
### Added
- Claude Code hooks module: the journey in the status line, a band above the prompt, toasts and a notification at a question (#7, #9).
- Claude Code: a rail's `ask` in Claude Code's own dialog, the question as a Markdown card (#8).
- Claude Code: the next station as a prompt from the plugin, rail calls as cards (#10).
- Claude Code: `list`, `check` and `log` answer without the model; the logbook in a pane (#11).
- A README for a first run and a demo GIF (#4, #5).
### Changed
- Code Mode: `REPL` and `Poll` pass the tool limit, since each call inside them is checked by name (#6).
- Claude Code: the journey's end no longer shows as a Stop hook problem (#12).

## [0.1.1] - 2026-12-04
### Changed
- Version bump only: Claude Code caches plugins by version, so `/plugin update` fetches new code only when the version changes (#3).
- Claude Code: stations find skills in installed plugins too (#2).

## [0.1.0] - 2026-12-04
### Added
- pi extension (first commit 2026-12-03): `rail.js` with `drive`, `spawn`, `run`, `ask`; logbook with replay and resume; schema check on every answer; tool limits by blocking; no prompt-cache cost, proven by `pnpm e2e`; `/rail:<name>`, Tab completion, `rail_board`; the authoring guide.
- Rails: `design-doc`, `rfc`, and four ported from Dan McAteer's skills (`move-37`, `be-delusional`, `be-ambitious`, `be-superintelligent`).
- Owner experience: the question dialog with descriptions, the progress widget, writes only inside the working directory, flow tests, the screen recorder for UX checks.
- Claude Code plugin: the same `rail.js` and engine through hooks (#1). Renamed from pi-rails to agent-rails.
