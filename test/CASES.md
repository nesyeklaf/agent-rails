# What the owner meets, and the test that pins it

Every user-facing or user-affecting case, with the test that checks it. `flows` is test/flows.test.ts (agent-rails driven
through test/harness.ts like pi would), `ux`, `units`, `journey`, `design-doc` are the other files in test/, `e2e` is
e2e/run.ts on a real pi with a real model. A new behavior gets a line here and a test; a case without a test is listed
under Not tested, with the reason.

## Starting a journey

| Case | Test |
|---|---|
| `/rail <name> text` fills the first input field; the journey ends with its result | flows: /rail <name> text fills… |
| `/rail:<name>` and JSON input with several fields | flows: /rail:<name> starts the same journey… |
| Input of the wrong shape, broken JSON, missing field: refused with the shape, nothing starts | flows: input of the wrong shape… |
| Unknown rail, a path as name: refused | flows: an unknown rail is refused by name |
| A second journey while one runs: warned; the agent cannot board one either | flows: a second journey does not start… |
| Missing tool or skill: does not start, names what is missing | flows: a rail whose tool or skill is missing… |
| A skill the rail carries in `skills/`: starts the rail, wins over an installed one, `/rail check` says bundled, installed or missing | flows: a rail brings the skills its stations name… · units: /rail check marks each station skill… |
| pi's empty skill list is known: a later station's missing skill keeps the rail from starting; before pi lists its skills, check says not known yet | flows: pi's empty skill list is a known list… |
| A bundle is plain files with a valid folder name, else the rail does not load; a file named `skills` is an ordinary file | units: a bundle must be plain files… · units: a regular file named skills… |
| A station gets the skill text the start hash covers; Claude Code pauses before the next brief when the rail changed | flows: a station gets the bundled skill text… · claude: a rail that changes mid-journey… |
| Tool present but not active: named, station goes without it | flows: a tool that exists but is not active… |
| Untrusted project: its rails stay closed, user rails run | flows: an untrusted project's rails stay closed… |
| A rail that does not load stays listed with its error | flows: a rail that does not load… |
| Unfinished journey announced at session start | flows: an unfinished journey from earlier… · units: session start registers… |
| Agent boards a rail: starts after the turn, result wakes the agent; closed rails refused | flows: the agent boards a rail… · units: session start registers… |
| Rails section lists only rails open to the agent | units: the rails section lists only… |
| `/rail` completion: subcommands, rails, journeys | units: /rail completes subcommands… |

## While it runs

| Case | Test |
|---|---|
| A typed message waits; passed on, it reaches the next station as a note | flows: a message typed during a journey waits… |
| Pause at the boundary sends it normally; Abort ends the journey | flows: pausing at the boundary… |
| A message typed in the last station is sent after the end | flows: a message typed during the last station… |
| A note passed on with no agent station left is sent after the end (was dropped) | flows: a note passed on when no agent station follows… |
| Without a UI a held message becomes a note, no question | flows: without a UI a held message… |
| Station blocks unlisted tools and writes outside cwd; free again after | flows: a drive station blocks tools… · units: a drive station writes only inside… · e2e |
| Wrong value rejected with reason, submit again | flows: a wrong value is rejected… |
| Forgot to submit: one reminder; JSON in the text counts | flows: an agent that forgets to submit… |
| Never submits: journey fails, says why, error notice | flows: an agent that never submits… |
| Model call fails: journey pauses with the model's error (was a misleading failure) | flows: a failed model call in a drive station… |
| Escape in a drive station: paused; resume runs only what is left | flows: Escape during a drive station… · journey: an interrupted journey resumes… |
| Subagent value; prose asked again once | flows: a subagent's value comes back… |
| Subagent fails, crashes, wrong shape: journey fails with the reason | flows: a subagent that fails, crashes… |
| `/rail abort` stops a running subagent | flows: /rail abort stops a running subagent… |
| Command exit code, output, timeout, long output, `$rail` | flows: a command's exit code… · units: the sandbox wraps a command… |
| Question in the TUI: dialog, answer + comment reach the rail, shown | flows: a question in the TUI… · ux: the ask dialog … (6 tests) |
| Escape on a question pauses; resume asks again | flows: Escape on a question… |
| No one to answer: paused; no choices: failed | flows: a question without anyone to answer… |
| RPC: list with descriptions, unique labels, comment, status line, JSON end | flows: over RPC a question… · ux: RPC list entries are unique… |
| `/rail abort` during a question closes it, leaves a receipt | units: /rail abort closes an open question… |
| Progress widget: who runs, rounds, quiet, actions, receipt | ux: progress … (8 tests) |
| Journal cannot be written: widget goes, session freed | units: a journal that cannot be written… |

## After it ends

| Case | Test |
|---|---|
| done / failed / paused / aborted messages and journal end | flows (each outcome above) |
| A result's `handoff` wakes the agent with that text; without it the owner's journey wakes nobody | flows: a result with a handoff… |
| The ported rails (move-37, be-delusional, be-ambitious, be-superintelligent): gates send weak answers back, the question, run hands the prompt over, IMPOSSIBLE.md log/rerun | attention-rails (9 tests) · real runs: ux/scenarios/{move-37,be-*}.json |
| `/rail resume`: nothing open, changed rail asks first, Cancel, no UI refuses | flows: /rail resume: nothing to resume… |
| A rail that changed shape refuses its old logbook | journey: a rail that changed shape… |
| `/rail abort` with nothing open; closes an earlier unfinished journey | flows: /rail abort with nothing open… |
| `/rail list`, `check`, `log`, `docs` | flows: /rail list, check, log and docs… |
| `/rail new` scaffolds a rail that loads | units: /rail new scaffolds… |

## Rails themselves

| Case | Test |
|---|---|
| A rail cannot import, use the clock or randomness | units: a rail cannot import… |
| Missing brief refused at load; `modelInvocation` must be boolean | units |
| rfc rail loads; drives a lite RFC end to end | units · e2e |
| design-doc sizing, scope, no-doc outcome | design-doc (5 tests) |

## Decisions the tests pin

- Escape on the boundary question passes the message on, it is not lost.
- A drive station without an output schema accepts an empty reply: such a station has nothing to check.
- A failed model call pauses rather than fails: the cause is outside the rail, and resume runs the station again.

## Not tested

- How the TUI draws `/rail:` completions after `/reload`: pi's own code. Checked by hand.
- bwrap sandbox on a host that has it: units checks the command line, not a real bwrap run.
- Real models following briefs: e2e covers rfc; ux/smoke.ts covers the widget and dialog on screen (manual, about a minute).
