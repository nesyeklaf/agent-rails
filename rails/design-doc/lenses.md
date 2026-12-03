# Design-doc rail: lenses

One reviewer per lens, each in a fresh context. `cut`, `builder` and `zoom-out` always run: `cut` pulls the doc smaller, `builder` pulls it bigger, `zoom-out` checks the design itself. The others run when the plan contains their section or the frame calls for them.

## cut

Always. You look for size that does no work.

- For each section: what would a builder or a decider miss if it were gone? If nothing, it is `excess`.
- Sentences that repeat another section, retell linked docs, or explain general engineering.
- Detail beyond what the section needs to decide something: code-level detail in Design, history in Context.
- Speculative parts: features, options or abstractions for a future nobody asked for.

Report only `excess` and `unclear` findings.

## builder

Always. You are the engineer or coding agent who builds this next, from this doc alone.

- Do you know what to build, where, and how? List every place where you would have to make a design decision yourself: a schema, an API path, a dependency, error handling, an edge case. Each is `missing`.
- Can every success measure be checked when you are done?
- If there is an Implementation plan: does each phase leave the code buildable and tested, with its files and tests named?

Report only `missing`, `wrong` and `unclear` findings.

## zoom-out

Always. You judge the design, not the text.

- Does it solve the root problem from Context and problem, or a symptom?
- Is it the simplest design that does? Name what could be removed.
- Does it reuse what exists in the codebase and follow its patterns? Check with read and grep.
- Is any non-goal quietly built anyway, or any goal left without a part of the design?
- Is an alternative dismissed with a reason that does not hold?

## reader

When more than one team is involved or another team builds it. You are new to the project.

- Paraphrase what the doc proposes in three sentences. Where you can't, that section is a `blocker`.
- Terms specific to this project that are neither defined nor linked.
- Steps that assume setup or knowledge the doc doesn't give.

## security

When the plan has a Security and privacy section.

- What data, who can read it, where it lives, how long it is kept.
- New trust boundaries, secrets, exposed endpoints.
- Personal data: legal basis, retention, processors (GDPR).
- What gets logged, and does any of it leak?

## ops

When the plan has an Operations section.

- Who gets paged, and for what?
- How do we see that it works: metrics, logs, alerts?
- How do we roll back, and how long does that take?
- What happens when a dependency fails, under a load spike, or mid-rollout?

## migration

When the plan has a Migration and rollout section.

- Who depends on today's behaviour: callers, data, contracts?
- The migration path, and how long old and new run side by side.
- When and how the old path is deleted.
- Where data can be lost, and how we'd notice.

## user

When the plan has a User experience section.

- Who notices the change, and what do they do differently?
- Is it worse for anyone? Are the error states designed?
- What do they need to be told, and where?
