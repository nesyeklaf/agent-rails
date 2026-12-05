# Domain modeling: the guide

This page explains the [domain-modeling](../SKILL.md) skill to people: what it does, when to reach for it, and what to do when the glossary goes wrong. The skill's own rules live in [SKILL.md](../SKILL.md).

## What it does

`domain-modeling` builds and sharpens a project's **ubiquitous language** while you are designing. It challenges a term that conflicts with the glossary, asks for a precise word where you used a vague one, and tests a relationship against a concrete scenario until the boundaries are exact.

It is the **active** discipline, not the passive one. Any skill can read `GLOSSARY.md` to borrow its vocabulary. This skill is for when you are *changing* the model, which is why it interrupts you. It writes a term into `GLOSSARY.md` at the moment you settle it, in the middle of the conversation, rather than producing a glossary at the end. A glossary written at the end is a summary of a [session](https://www.aihero.dev/ai-coding-dictionary/session); the inline version is the session's output.

## When to reach for it

Type `/domain-modeling` (`/skill:domain-modeling` on Pi), or the agent reaches for it automatically when a task fits. In practice, automatic invocation is the weakest part of the skill. When the [grill](../../grill/SKILL.md) skill's grill-with-docs mode or the [Wayfinding](../../zen/playbooks/wayfinding.md) playbook (wayfinder) say to load it, [models](https://www.aihero.dev/ai-coding-dictionary/model) often load grilling and skip this one. If a [grilling](https://www.aihero.dev/ai-coding-dictionary/grilling) session runs and `GLOSSARY.md` is unchanged at the end, that is what happened. Invoke it by name alongside the other skill.

Reach for it when the *words* are the problem:

| The situation | The move |
| --- | --- |
| Two people mean different things by "cancellation" | `domain-modeling`: pick the canonical term, list the other under `_Avoid_` |
| "Account" is doing three jobs in three files | `domain-modeling`: split it into Customer and User |
| You just made a hard-to-reverse architectural choice | `domain-modeling`: it offers an ADR, if the choice clears the bar |
| The module's *shape* is the problem: where the seam goes, how deep the interface is | [architect](../../architect/SKILL.md) (codebase-design) |
| You want the whole plan interrogated before you build | [grill](../../grill/SKILL.md) in its grill-with-docs mode, which drives this skill underneath |
| You want a term looked up, not changed | Nothing. Read `GLOSSARY.md`. It is a file. |
| The conversation already happened and the glossary never kept up | the [extract mode](ubiquitous-language.md) (ubiquitous-language) |

## Prerequisites

None up front. The skill writes into two places and creates both lazily:

- **`GLOSSARY.md`** at the repo root. The skill creates it when you settle the first term. In a repo with a `GLOSSARY-MAP.md` at the root, terms go into the per-context `GLOSSARY.md` the map points at instead. A repo's own glossary stays where it is.
- **The decisions folder**: `docs/decisions/` in zen, or the repo's own `docs/adr/`. The skill creates it with the first ADR that clears the bar.

Nothing needs to exist before you start, and the skill creates nothing in advance. In a shared repository with no convention for these homes, the skill asks you first.

## Two artifacts, two bars

The glossary and the ADR have different bars. Most of the trouble with this skill comes from mixing them up.

| | `GLOSSARY.md` | `docs/decisions/NNNN-slug.md` (or `docs/adr/`) |
| --- | --- | --- |
| Holds | Terms. What a thing **is**, in one or two sentences, with rejected synonyms under `_Avoid_` | One decision, in one to three sentences: context, choice, reason |
| Bar to write | A vague term became canonical | **All three**: hard to reverse, surprising without context, the result of a real trade-off |
| Written | Inline, the moment the term is settled | Offered, not assumed: a draft the owner says yes to, in a generation in the proposal |
| Never holds | Implementation details, a [spec](https://www.aihero.dev/ai-coding-dictionary/spec), a scratch pad, general programming concepts | A diary of every choice made this session |
| When it changes | Rewritten to say what is true now | Never edited or deleted: a new ADR supersedes it |

Miss any one of the ADR's three tests and there is no ADR. An easily-reversed decision will just get reversed; an unsurprising one is nobody's question; one with no real alternative records that you did the only possible thing.

The `GLOSSARY.md` rule matters most, because it is the one that breaks in practice. **It is a glossary and nothing else.** Left unchecked, models treat "write to `GLOSSARY.md`" as permission to persist every answer you give, and the file turns into a running spec. This is the most-reported problem with the skill, across several models. In zen the running spec has its own home, `.work/goal.md`, so an answer that is not a term goes there.

## Cross-referencing, and where it stops

When you state how something works, the skill checks the code and points out any contradiction. *"Your code cancels entire Orders, but you just said partial cancellation is possible, which is right?"* The skill makes the language and the code agree, out loud, before it changes either.

It cross-references **code** and the committed `GLOSSARY.md` and ADRs, and in zen also `.work/backlog/`, `.work/memory.md` and the newest `lineage/` file, which Generation step 1 reads. It does not search your issue tracker, an optional mirror of `.work/backlog/` in zen. If your team argued out a naming collision and settled it in a closed issue months ago, the skill raises it again as if it were new. There is [an open request](https://github.com/mattpocock/skills/issues/717) to fix this upstream. Until then, the workaround is to put the instruction in your own agent docs: Matt's set reads `docs/agents/domain.md`, and zen reads `AGENTS.md` and the pages `docs/README.md` names. Or record the settled name in the glossary under `_Avoid_`, where the skill already looks.

## Common questions

**My `GLOSSARY.md` is 500 lines. 1,000. 3,000. What do I do?**
The size is a symptom. The cause is that the file has taken in implementation detail and decisions that never belonged in a glossary. The fix is a direct instruction: `/grill-with-docs make my GLOSSARY.md more concise and remove any implementation details from it`. Run it against a bloated file and most of it goes. Move a decision you remove to a decision record only if it clears the ADR bar; descriptive pages lose their false or misplaced sentences in the same edit, per [Layout](../../zen/references/layout.md). Only split it with a `GLOSSARY-MAP.md` once the file is lean and still covers two domains that a reader would not want to hold at once. Splitting a bloated file gives you several bloated files. The skill's guidance here is not yet strong enough to prevent the growth in the first place, and the issue tracking that is still open. Layout's rule holds meanwhile: a page past the size the repository sets gets a warning in the result, never an automatic edit.

**Why is it `GLOSSARY.md` and not `CONTEXT.md`?**
It was `CONTEXT.md` (and `CONTEXT-MAP.md`) until Matt's 1.3.0. The file is a glossary and nothing else, so `GLOSSARY.md` says so, and, as one reader put it, "with ai agents everything is [context](https://www.aihero.dev/ai-coding-dictionary/context)". If your repo still has a `CONTEXT.md`, Matt's `/setup-matt-pocock-skills` offered to `git mv` the file and update `docs/agents/domain.md`; in zen, [zen-setup](../../zen-setup/SKILL.md) offers that setup. Every skill in the set looks for `GLOSSARY.md`, so keeping the old name means patching all of them, or naming the file as the glossary home in `docs/README.md`.

**Where did `/ubiquitous-language` go?**
It was removed, and it was not deprecated. Its job moved into `domain-modeling`, which maintains the whole model continuously rather than dumping a glossary out of one conversation. Vocabulary enforcement now matters more, not less. It runs underneath grilling, triage and mapping rather than as a separate pass you have to remember. zen keeps the one-pass version as the [extract mode](ubiquitous-language.md), for a conversation the glossary did not keep up with.

**How do I get a glossary for a codebase that has none?**
Ask for it explicitly rather than waiting for it to accumulate. `/grill-with-docs help me scaffold my existing repo with a GLOSSARY.md` is the documented route; in zen it is the generation [Layout](../../zen/references/layout.md) describes under "Starting without these homes". Expect a long interrogation. One user reported more than 50 questions before the file was in shape. Incidental use builds the glossary far too slowly on a brownfield repo.

**Can I keep the domain model and use my own ADR format?**
Not cleanly in Matt's set. The glossary half and the ADR half ship in one skill, so a team with an established ADR convention (different template, different location, different naming) gets instructions that conflict with its house style. Splitting the two apart is [an open request](https://github.com/mattpocock/skills/issues/557). In zen the repo's convention wins: [Layout](../../zen/references/layout.md) says a repository that already has its own homes keeps them, and `docs/README.md` names them. In Matt's set the current options are to copy the skill locally and edit it, or to override the ADR conventions in your repo's own agent docs. In zen, take the second: override them in `AGENTS.md`, and never edit a copy of the skill.

**Does a glossary actually earn its keep? It is one more artifact to review, and it can go stale.**
Sometimes it does not. DDD gets less useful the closer it gets to the implementation. The payoff is upstream, in naming and concept alignment, not in aggregates and layer ceremony. Synonym control matters at naming boundaries: module names, table names, status enums, issue titles, CLI commands. It matters much less in ordinary prose. There is also an objection that domain terms compress communication *between humans* who already share them, and that an agent responds the same way to the plain-English description. On that reading, the glossary's value is keeping you and your reviewers aligned with what the agent is doing, not making the agent better. On a one-day build, skip it. And an unreviewed, agent-authored glossary is worse than none: it fills with confident claims that later sessions treat as true. In a generation, the glossary's diff is part of what the reviewer and the owner read.

**Can it turn my vague requests into domain language for me?**
No, and there is no plan for a skill that does. A domain language you do not understand yourself is meaningless once written down. This skill enforces precision once you have the understanding; it does not invent vocabulary you do not have. The other trap is using domain words without doing the modelling. The right nouns on top of the wrong concepts produce output that reads as correct and is not.

## It's working if

- It stops you mid-sentence to ask which of two things you meant, instead of picking one and moving on.
- `GLOSSARY.md` changes **during** the conversation, not in a burst at the end.
- It refuses to write an ADR for something you could undo tomorrow, and says which of the three tests failed.
- New entries define what a thing *is* in one or two sentences and name the words you are giving up under `_Avoid_`.
- It quotes your code back at you when your code and your sentence disagree.
- `GLOSSARY.md` gets shorter as often as it gets longer.
- A changed decision arrives as a new ADR that names the one it supersedes, and the old file is still there.

## Where it fits

`domain-modeling` is a **model-invoked reference** that runs *underneath* other skills more often than it runs on its own. The [grill](../../grill/SKILL.md) skill's grill-with-docs mode drives it through a grilling session in Generation step 2, Frame; the [Wayfinding](../../zen/playbooks/wayfinding.md) playbook (wayfinder) loads it while charting a map, the [Triage](../../zen/playbooks/triage.md) playbook (triage) uses it to keep [tickets](https://www.aihero.dev/ai-coding-dictionary/ticket) in the project's own words, and the [Refactoring](../../zen/playbooks/refactoring.md) playbook (improve-codebase-architecture) calls it as decisions settle. Its closest sibling is [architect](../../architect/SKILL.md) (codebase-design). Together they are the vocabulary layer under everything else, this one for the *domain*, that one for the module's *shape*. It is also reachable directly, when you want the discipline without committing to the steps of whatever skill would normally load it. When you are unsure which skill fits, [zen-help](../../zen-help/SKILL.md) (ask-matt) routes you.
