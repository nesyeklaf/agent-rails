# RFC rail: lenses

One reviewer per lens, each in a fresh context. The rail always runs the lenses of the RFC's size and adds the others when the frame says the decision touches their area.

## skeptic

Always.

- Does the problem exist as stated? Is the evidence enough to act on?
- Does the recommended option beat the baseline on the RFC's own success measures?
- Which premise, if false, sinks the recommendation? Is it tested or assumed?
- Is any option a strawman, written only to lose?

## reader

Always.

- Read only the Summary. Can you say yes or no? If not, what is missing?
- Does every section earn its place at this size?
- Terms, acronyms or numbers without explanation or source?
- Sentences that do no work.

## ops

Full RFCs.

- Who gets paged, and for what?
- How do we see that it works: metrics, logs, alerts?
- How do we roll back, and how long does that take?
- What happens when a dependency fails, under a load spike, or mid-rollout?

## security

When the decision touches data, auth or network.

- What data, who can read it, where it lives, how long it is kept.
- New trust boundaries, secrets, exposed endpoints.
- Personal data: legal basis, retention, processors (GDPR).
- What gets logged, and does any of it leak?

## cost

When the decision touches money or infra.

- One-time and running cost: people, infrastructure, licences. Who pays?
- Does each number say what limits it?
- Was a cheaper option left out?

## migration

When the decision touches data or an API.

- Who depends on today's behaviour: callers, data, contracts?
- The migration path, and how long old and new run side by side.
- When and how the old path is deleted.
- Where data can be lost, and how we'd notice.

## user

When the decision touches the UI or an API.

- Who notices the change, and what do they do differently?
- Is it worse for anyone?
- What do they need to be told, and where?

## domain

When the decision introduces or renames terms.

- Are the terms the ones the glossary and the code use?
- Is one thing named two ways, or are two things given one name?
- Is each new term defined once?
