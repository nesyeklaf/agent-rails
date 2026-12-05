---
name: domain-modeling
description: "Build and sharpen a project's domain model: challenge terms against the glossary, sharpen fuzzy words, stress-test relationships with scenarios, and write the glossary and decision records the moment they settle. Use when discussing codebase terminology, writing or editing a GLOSSARY.md, recording or editing an ADR or decision record, extracting a ubiquitous language from a conversation, or in the grill skill's grill-with-docs mode."
---

# Domain Modeling

Actively build and sharpen the project's domain model as you design. This is the *active* discipline: challenging terms, inventing edge-case scenarios, and writing the glossary and decisions down the moment they crystallise. (Merely *reading* `GLOSSARY.md` for vocabulary is not this skill: that's a one-line habit any skill can do. This skill is for when you're changing the model, not just consuming it.)

It runs underneath other work more often than on its own: the [grill](../grill/SKILL.md) skill's grill-with-docs mode drives it in [Generation](../zen/playbooks/generation.md) step 2, Frame. Its code-side sibling is the **principle-model-the-domain** skill, which encodes the model in types and structures once the words are settled. [The guide](references/guide.md) says when to reach for it and what to do when it goes wrong.

## Where the files live

zen's [Layout](../zen/references/layout.md) is the one page that says where a project's knowledge lives, and this skill follows it. The glossary is a descriptive page: it says what the words mean now, and the generation that changes the model updates it. Decision records are prescriptive pages and records: a decision changes only with the owner's yes, and a record is never edited.

Most repos have a single context:

```
/
├── GLOSSARY.md
├── docs/
│   └── decisions/
│       ├── 0001-event-sourced-orders.md
│       └── 0002-postgres-for-write-model.md
└── src/
```

If a `GLOSSARY-MAP.md` exists at the root, the repo has multiple contexts. The map points to where each one lives:

```
/
├── GLOSSARY-MAP.md
├── docs/
│   └── decisions/                    ← system-wide decisions
├── src/
│   ├── ordering/
│   │   ├── GLOSSARY.md
│   │   └── docs/decisions/           ← context-specific decisions
│   └── billing/
│       ├── GLOSSARY.md
│       └── docs/decisions/
```

- **Glossary.** A repository's own `GLOSSARY.md` (or `GLOSSARY-MAP.md`) is the home and stays where it is. A glossary under another name that `docs/README.md` names, such as an older `CONTEXT.md` or `UBIQUITOUS_LANGUAGE.md`, is the home too: write there, and rename it only through the owner's yes. Without one, the home is `GLOSSARY.md` at the root.
- **Decision records.** Use the repository's own decisions home when it has one, such as `docs/adr/`, which Matt's set uses and [ADR-FORMAT.md](references/ADR-FORMAT.md) names. Otherwise use `docs/decisions/`, zen's default.

Create files lazily: only when you have something to write. If no `GLOSSARY.md` exists, create one when the first term is resolved. If no decisions folder exists, create it when the first ADR is needed. In a shared repository with no convention for a glossary or decisions home, the first file is a new home and needs the owner's yes ([Layout](../zen/references/layout.md), "Starting without these homes"): put it to the owner as a question in the next grilling round, with yes as your recommendation.

## During the session

### Challenge against the glossary

When the owner uses a term that conflicts with the existing language in `GLOSSARY.md`, call it out immediately. "Your glossary defines 'cancellation' as X, but you seem to mean Y. Which is it?"

### Sharpen fuzzy language

When the owner uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account': do you mean the Customer or the User? Those are different things."

### Discuss concrete scenarios

When domain relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the owner to be precise about the boundaries between concepts.

### Cross-reference with code

When the owner states how something works, check whether the code agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible. Which is right?"

Cross-reference the committed glossary and decision records too, and what the generation already read in step 1: `.work/backlog/`, `.work/memory.md` and the newest `lineage/` file. A naming question settled there is not raised again as new. The issue tracker, an optional mirror of `.work/backlog/`, is not searched.

### Update GLOSSARY.md inline

When a term is resolved, update `GLOSSARY.md` right there. Don't batch these up: capture them as they happen. Use the format in [GLOSSARY-FORMAT.md](references/GLOSSARY-FORMAT.md).

`GLOSSARY.md` should be totally devoid of implementation details. Do not treat `GLOSSARY.md` as a spec, a scratch pad, or a repository for implementation decisions. It is a glossary and nothing else. In a generation, the spec is `.work/goal.md`: an answer that is not a term goes there as a promise, a Not doing line or a plan step.

### Offer ADRs sparingly

Only offer to create an ADR when all three are true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will wonder "why did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

If any of the three is missing, skip the ADR, and say which test failed. Use the format in [ADR-FORMAT.md](references/ADR-FORMAT.md). A decision that misses the bar but still matters is sized as [Layout](../zen/references/layout.md) sizes records: an easy-to-reverse, local decision is a line in the log, here the plan or `## Not doing` in `.work/goal.md`.

The offer is the owner's to accept. In a generation, write the ADR as a draft on the branch and show it to the owner as a diff in the one proposal; it stands once the owner says yes. Outside a generation, show the draft and write it on the owner's yes. The ADR names the owner as its approver.

### When a decision changes

[ADR-FORMAT.md](references/ADR-FORMAT.md) is Matt's file, kept verbatim, and its "When a decision changes" section says to delete the old ADR. That section is the history of Matt's rule, not a writing step. zen's rule wins: a decision record is never edited or deleted. Write a new ADR for the new decision, list the old approach in its Considered Options ("we did this, and dropped it, because..."), and link the old ADR from it as superseded. Leave the old file in place and untouched: the link runs from the new record only, and a reader finds the successor by searching for links to the old one. An ADR that fails the bar stays too, and the next decision on its subject supersedes it.

## Extract mode: a ubiquitous language from the conversation

When the owner asks to define domain terms, build a glossary, harden terminology, create a ubiquitous language, or mentions "domain model" or "DDD" (domain-driven design) after the conversation already happened, run the [extract mode](references/ubiquitous-language.md): scan the conversation, flag the ambiguities, and write the canonical terms to the glossary in one pass. It was Matt's `/ubiquitous-language` skill; its job moved here.
