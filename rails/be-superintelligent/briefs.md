# be-superintelligent briefs

## diagnose

The task, plan, roadmap, backlog or estimate: $task

If it is empty, take the owner's most recent plan or task in this conversation. If there is none, submit with `task` empty and every other field short; the rail then asks for one.

$note

Look briefly at the relevant files, test suite, CI config or roadmap first.

1. **rung**: place the request on the ladder.
   - `2x`: same thing, faster (bottleneck: reviewing).
   - `5x`: parallel streams, no waiting on handoffs (bottleneck: coordinating).
   - `10x`: different things: 10 features instead of 3, a quarter's roadmap in weeks (bottleneck: automated checking).
   - `100x`: different questions: 20 experiments instead of 1 meeting, build the next product (bottleneck: judgment, taste and killing).
2. **anchor**: the owner's conservative anchor, the human-typing-era assumption capping scope or timeline.
3. **reflex**: your own conservative reflex, how an AI assistant would normally hedge or under-scope this exact ask.
4. **effort_days** and **effort_from**: the stated or implied timeline or effort in days, and where it comes from (stated, an estimate in a file, or your estimate of how the team would plan it). The rail divides it by 30.

Say the rung, the anchor and the reflex in your reply in a few lines; the owner reads along.

## upgrade

The diagnosis: $diagnosis
The ÷30 date ("why not tomorrow?"): $target. A diagnostic forcing function, not a promise.

$note

1. **Triage.** Ask what would have to be true to hit $target, and sort every blocker into three piles, each with its action:
   - **real**: external reviews (legal, security), physical migration runtime, customer notice windows, third-party dependencies. This is the real plan: start these in parallel today, before code is written.
   - **inherited**: multi-round design docs, "QA needs a week", sprint ceremonies, sequential handoffs, "the agent said it takes a week". Sized for human-speed work: cut or bypass them.
   - **verification**: "we wouldn't know if it worked", "nobody could review that much in a day", missing sandboxes, missing evals. Build these first: they are the true ceiling on speed.
2. **plays** and **play**: the sharpest play for this scope, or two combined, and how it applies here:
   - `collapse`: end-to-end collapse (one project or feature). Hand the agent the full outcome instead of a safe slice; a working prototype in a sandbox instead of a spec or wireframe.
   - `batching`: risk × verification batching (backlog, maintenance). Low-risk and easy-to-verify work goes to agents in batches, gated by automated checks, behind flags, zero meetings; high-risk and hard-to-verify work (pricing, core UX, trust boundaries) keeps human judgment.
   - `funnel`: experiment funnel (a debated decision or UX, when build time is less than meeting time). Build 5-10 working prototypes, dogfood all and kill half, 5-user test the survivors, small cohort or fake door, A/B test the finalist.
   - `kill-switch`: build to learn with a kill switch (an uncertain feature bet). Ship a decent guess flagged to a small cohort, with a written success threshold and a default kill date agreed before launch.
   - `competitor`: the 2-person AI-native competitor (roadmap, strategy; the Andy Grove test). What would two people with frontier agents build in 2 weeks to steal your users, what would they deliberately not build, what pain would they erase?
3. **harness**: the 4-layer anti-slop harness, concrete for this project (real commands, files, flags, metrics):
   - **spec**: the written "good": what separates a shippable result from plausible slop, stated before building.
   - **rejection**: the exact tests, evals, type checks, contract tests, visual diffs or performance budgets that reject bad output without line-by-line human review.
   - **exposure**: preview environment, feature flag, staged rollout, or instant rollback or kill switch.
   - **signal**: how real users or telemetry validate it, the metric that decides keep or kill, and the health signals to watch (revert rate as the slop meter, evidence-to-decision time, on-time kill rate).
   - **kill**: for an experiment, the success threshold and the default kill date.
4. **missing**: the verification checks that do not exist yet and must be built before the main build runs.
5. **prompt**: the unscripted superintelligence prompt the owner can run as it is, punchy and in the owner's voice and language, no fences. It contains: the superintelligent goal (unwatered scope and target); "Step 0: verification harness first" with the checks to build or confirm green; guardrails and blast-radius limits (what cannot break, flag or rollback, kill criteria for an experiment); a clear Definition of Done with objective evidence (tests, screenshots, benchmarks, telemetry), not "looks good"; no micromanaged steps; and the honest wall protocol: if the task cannot pass the checks without faking them, stop and log the attempt to IMPOSSIBLE.md with the root cause (underspecified, missing check or model ceiling).

Say the triage and the play in your reply in a few lines; the owner reads along. The rail shows the prompt and asks before anything runs. Do not start the task.

## log

What to log: $task

If that is empty, take it from this conversation: the ambitious run that just hit a wall or failed a check, or the run of an IMPOSSIBLE.md entry that just finished.

Entries already in IMPOSSIBLE.md:
$entries

$note

Choose **action**:
- `new`: a failed ambitious run that has no entry yet. Diagnose it honestly into one of:
  - `underspecified`: the goal or the "good" spec was vague, so the agent guessed.
  - `missing-check`: the agent lacked a runnable check, sandbox or feedback loop to verify its own work.
  - `model-ceiling`: goal and check were clear, and the current model genuinely could not clear the bar yet.
  Then fill **title** (short), **goal**, **prompt** (the exact or condensed prompt used), **context** (repo commit, key files, environment; `git rev-parse --short HEAD` helps), **failing_check** (the exact command, test, eval or criterion that failed, plus the observed result) and **next_try** (better input, tighter spec, or the missing check to add before rerunning).
- `solved`: a rerun of an existing entry passed all its checks. **entry** is its exact title, **note** says what unlocked it.
- `attempt`: a rerun still fails. **entry** is its exact title, **note** is the observed delta since last time.

**model**: the model and agent harness, if you know them; else "unknown". The rail writes the file in the exact format; do not edit IMPOSSIBLE.md yourself.

## sharpen

The OPEN entry to rerun, as it stands in IMPOSSIBLE.md:

$entry

$note

Read its Diagnosis and "Next time, try". Do not just rerun an underspecified prompt: sharpen the input, tighten the verification check, or name the missing check to build first, whatever the diagnosis calls for. Look at the project files the entry names.

- **prompt**: the upgraded rerun prompt the owner can run as it is, in the owner's voice and language, no fences.
- **check**: the exact command or criterion that decides pass or fail this time.
- **sharper**: in one or two sentences, what is sharper than last time.

Say what you changed in your reply in a few lines. The rail shows the prompt and asks before anything runs.
