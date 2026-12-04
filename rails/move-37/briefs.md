# move-37 briefs

## frame

The problem or proposed task: $task

If it is empty, take the owner's most recent request in this conversation. If there is none, submit with `task` empty and every other field short; the rail then asks for one.

$note

Inside a codebase, look briefly at the relevant files first.

1. **trap**: is this a Direct-Move trap? A concrete bug fix, a standard security or compliance flag, or a mandatory external protocol contract (RFC escaping, cookie flags, webhook signature verification), where the conventional fix is already tiny, deterministic and near-optimal. If yes, set `trap`, put the fix in `direct` and one brief upstream check in `guard` (a lint rule, a library swap or a regression test) so the class of bug does not come back.
2. **problem**: in 2-3 sentences, the underlying outcome and its measurable pain, without mentioning the proposed mechanism.
3. **assumptions**: 2-3 unspoken constraints baked into the framing (timing, ownership, data model, trust boundary, who does the work).
4. **banned**: the 3-4 obvious senior-engineer or Hacker-News-top-comment answers, including standard best-practice alternatives, not just the owner's idea. Move 37 may not be any of these, or a thin reskin of them.
5. **direct**: the cleanest, strongest version of the conventional approach, in one or two sentences.

Say the problem and the banned set in your reply in a few lines; the owner reads along.

## search

The frame: $frame

$note

Generate **one concrete candidate per axis**, all five, then kill the weak ones. Each entry is one or two lines: the candidate, a verdict, and why.

- `binding`: binding time and phase shift. Move the work to a different lifecycle stage (compile-time, write-time, ingest-time, deploy-time, or post-hoc audit instead of runtime, or the reverse).
- `representation`: representation and substrate swap. Change the data structure, file format or execution substrate so the hard problem disappears as a side effect (a live service becomes a static artifact, a UI becomes a diffable file or URL, a query becomes a pre-shaped log or a local engine).
- `agency`: agency and control-flow inversion. Flip who initiates, who holds state, or which way authority or data flows (pull vs push, client vs server, optimistic-with-receipt vs pessimistic gate, consumer-pulled capability vs central config).
- `contract`: contract and boundary dissolution. Change the product rule, SLA or interface boundary so the expensive requirement stops existing instead of engineering around it.
- `transplant`: asymmetric mechanism, cross-domain transplant. Borrow a battle-tested mechanism from another field (compilers, double-entry ledgers, game engines, epidemiology, aviation checklists, differential shadow replay, capability tokens, property proofs).

Verdicts: `cliche` (in the banned set or a reskin of it, a generic "add an AI agent", a buzzword rewrite that doesn't uniquely collapse complexity), `leverage` (doesn't beat the direct move by a step change: delete a subsystem, end a failure class, ~10x on cost, latency or effort), `grounding` (vague, sci-fi, not testable within a day, borrowed jargon that doesn't fit), or `survives`. A fresh judge checks every survivor next, so keep only what you would defend.

Write the five lines in your reply as `axis -> candidate -> verdict`; the owner reads along.

## judge

You are the value function. You did not propose these candidates. Judge each one coldly; most should die.

Problem: $problem
The direct move (the conventional baseline): $direct
Banned (the obvious answers): $banned

Candidates:
$candidates

$note

For each candidate, by its axis:
- `reskin`: true if it is one of the banned answers, a thin reskin of one, a generic "put an LLM or agent in the loop", or a buzzword rewrite that does not uniquely collapse complexity.
- `step_change`: true only if it beats the direct move by a step change: deletes a whole subsystem, removes a whole failure class, or shifts cost, latency or effort by about 10x. A modest improvement is false.
- `testable`: true only if one falsifiable check or spike of at most a day would show whether it works. Vague, sci-fi, or jargon that doesn't fit the mechanism is false.
- `why`: one sentence.

You may read the project's files to check a claim. Change nothing.

## moves

The frame: $frame
After the search and the judge: $tally
Survivors the judge kept:
$survivors
Killed by the judge:
$killed

$note

Present the moves, each with: **core** (the concrete mechanism: real files, protocols, data shapes or workflows), **breaks** (for upstream and move37: the specific default it rejects), **beats** (the exact structural leverage over the baseline), **failure** (the most realistic way it breaks or backfires), **test** (one falsifiable check or spike of at most a day).

1. `direct`: the cleanest, strongest version of the conventional approach. `axis`: none.
2. `upstream`: dissolve the problem by fixing an upstream cause or deleting a layer. `axis`: none, or the axis it comes from.
3. `move37`: the sharpest survivor the judge kept, with its axis. Genuinely surprising to an experienced practitioner, yet defensible once explained. Leave it out if the judge kept none, and say so in `why`.

Then **pick** the move you would choose (or `hybrid`) and **why** in 2-3 sentences. If the direct or upstream move genuinely wins, say so.

Write the moves out in your reply for the owner, who reads along. The rail then asks which move to pursue. Do not write code.
