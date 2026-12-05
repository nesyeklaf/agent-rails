---
name: to-questionnaire
description: Turn a decision you can't fully answer into a questionnaire for someone else to fill in. Use when the answers live in one other person's head (a client, a domain expert, an exec, a colleague on another team) and not with the owner.
disable-model-invocation: true
---

# To questionnaire

`to-questionnaire` turns a decision you can't settle on your own into a **questionnaire**: a Markdown document you hand to the one person who holds what you're missing, for them to fill in async or for the two of you to work through in a meeting.

Turn something the owner can't answer alone into a **questionnaire**: a Markdown document they hand to one person to fill in async, or fill out together over a meeting. The recipient holds knowledge the owner lacks; the questionnaire pulls it out of them.

**Grill the send, not the subject.** Interview the owner only about the _send_, which they can always answer: who it goes to, and what they need back. It grills you about the **send**, never the subject. So it asks the two things you can always answer (who this is going to, and what you need back from them) and aims every question in the document at the **gap** between the two. The questions in the document then target the **gap** between what the recipient knows and what the owner needs. An interview about the topic is pointless, because not knowing the topic is why the owner is writing to someone else.

## Where it fits in zen's workflow

This is for questions for someone other than the owner. Zen's [Generation](../zen/playbooks/generation.md) asks the owner once, in the one proposal, and [grill](../grill/SKILL.md) may question the owner in rounds in Frame. Neither can get an answer out of a third person. When Frame stalls on something that isn't the owner's to decide, run `/to-questionnaire` to take those questions offline.

- You invoke this by typing `/to-questionnaire`; the [agent](https://www.aihero.dev/ai-coding-dictionary/agent) won't reach for it on its own.
- Run it in the same conversation as the grilling. What makes it work after a grilling session is that you run it in the **same conversation**, so the [session](https://www.aihero.dev/ai-coding-dictionary/session) is already in [context](https://www.aihero.dev/ai-coding-dictionary/context) and the drafting can draw on it. The session is already in context, so the drafting can draw on it. If it starts in a fresh session, it knows nothing about the grilling, and the owner supplies the topic again when they answer "what do you need back?".
- It writes a Markdown file in the current directory and tells the owner the path. Delivery is yours: paste it into a [ticket](https://www.aihero.dev/ai-coding-dictionary/ticket), drop it in a Slack thread, attach it to an email, or open it on a shared screen and work through it live. People have done all four by hand. It sends nothing anywhere.
- The generation doesn't wait for the answers. The proposal says which decisions are blocked on the questionnaire and what the plan does until they come back. The answers return as input to a new grilling round, or into [grill](../grill/SKILL.md) and the next proposal if the work is heading for a build.

## When to reach for it

Reach for it when a decision is blocked on knowledge that lives in one other person's head: a client, a domain expert, an exec who owns the business rules, a colleague on a team you don't sit with. Which skill you want depends on where the answers are:

| The answers are in… | Reach for |
| --- | --- |
| Your own head, unsharpened | [grill-me](https://aihero.dev/skills-grill-me) (zen: [grill](../grill/SKILL.md)) |
| The codebase | [grill-with-docs](https://aihero.dev/skills-grill-with-docs) (zen: [grill](../grill/SKILL.md), which reads the docs and the code before asking) |
| Someone else's head | `to-questionnaire` |
| Nobody's head yet, the question needs something to react to | [prototype](https://aihero.dev/skills-prototype) (zen: [prototype](../zen/playbooks/prototype.md)) |

The common case is a [grilling](https://www.aihero.dev/ai-coding-dictionary/grilling) session that stalls because some of the questions it raised aren't yours to answer. Run `/to-questionnaire` in that same conversation to take those questions offline, then bring the answers back and carry on. You use it where your own knowledge ends and the next move is to ask another person, not to run another skill. That is most often mid-flow, when planning has stalled on something that isn't yours to decide.

## Process

The interview is two exchanges, and then it stops. If it asks about the subject itself, the skill has gone wrong.

1. **Who is it going to?** Ask, in one exchange, the recipient's role, expertise, and relationship to the owner. This fixes the questionnaire's tone and how much context it must carry. An outside client needs orienting; a teammate does not. Done when you know who the recipient is and what they know that the owner doesn't.

2. **What do you need back?** Ask, in one exchange, the specific decisions or facts the owner can't resolve alone and needs from this person. This becomes the checklist for the finished document: every item named gets a question aimed at it. Done when you have a concrete list of what the owner must walk away able to do or decide.

3. **Write the questionnaire.** Draft questions aimed at the gap from steps 1–2, following the Document structure below. Write it to `to-questionnaire-<slug>.md` in the current directory (slug from the topic) and report the path. There is no setup, no workspace, and nothing to configure. Done when the file exists and every item the owner named in step 2 is covered by a question.

## Document structure

The document is a **discovery questionnaire**, because you lack the context and the recipient has it. Frame the document as a **discovery questionnaire**: the owner lacks context, the recipient holds it. Order questions most-important-first, since async means you may only get one pass, and group them under `##` headings by theme once there are more than a handful. Write it using the template below.

The document has these parts:

- A purpose line naming the decision that depends on it, and a short context section for a recipient who knows none of the owner's background.
- Questions ordered **most-important-first** and grouped under themed headings, because async means you may only get one pass.
- One idea per question, never compound, with an answer stub beneath it and a *why this matters* line only where a question could be misread.
- Explicit permission to answer "I don't know", because a flagged uncertainty is useful and a confident guess that reads like a fact is not.
- A closing catch-all: anything we didn't ask that we should know?

The document is deliberately not two things. It isn't **branching**. The questions are a flat, grouped list, not a tree that skips section D if you answered A. It isn't **multi-recipient** either. One run produces one document for one person. If three people hold three parts of the answer, run it three times, once per person.

<questionnaire-template>

# <Questionnaire title>

**Purpose:** why this questionnaire exists and the decision riding on it.

**From:** <the owner>, **To:** <the recipient>, **How your answers will be used:** <where they go>

## Context

One paragraph orienting a recipient who wasn't in the owner's head. Enough to answer well, not a page.

## How to answer

Deadline and rough effort. Partial answers and "I don't know" are useful: flag anything you're unsure of rather than skipping it.

## <Theme heading>

One `##` section per theme. Under each, its questions, most-important-first. Every question is one idea, never compound, with an answer stub directly beneath, and a one-line _why this matters_ only where the question could be misread or invite a throwaway answer.

<question-example>
### What load is the system expected to handle at launch?

_Why this matters: it decides whether we provision for burst traffic now or defer it._

>
</question-example>

## Anything else?

A closing catch-all: anything we didn't ask that we should know?

</questionnaire-template>

## Common questions

**Does it read my grilling session and extract the questions from it?**
Not as a step of its own. The skill has no ingest phase. It asks about the send, then drafts. What makes it work after a grilling session is that you run it in the **same conversation**, so the session is already in context.

**The missing answers don't all live with the same person. Can it split them by recipient?**
No. Step one asks for *the* recipient, singular, and the skill pitches the tone and context of the whole document at them. People have asked for one document that routes questions by discipline or role, but that did not ship.

**Are the questions dependent: does it skip sections based on earlier answers?**
No. The dependent-question design was explored and did not ship. The output is a static document: themed groups, most-important-first, every question live. The objection to it is fair. A model that plans more than two or three questions ahead of a real answer plans badly, and a branching document has to plan all of them ahead of every answer.

**What if the recipient doesn't know either?**
The document tells them to say so. It explicitly asks for "I don't know" and partial answers. A flagged uncertainty is worth more than a guess, because a vague answer and a confidently wrong one look identical once they're back in your context.

**Does it send it anywhere (Slack, an issue tracker, email)?**
No. It writes a Markdown file in the current directory and tells the owner the path. People have pasted it into a ticket, dropped it in a Slack thread, attached it to an email, and opened it on a shared screen, all by hand.

**Isn't this just `/grill` in batch mode?**
No. Grilling already asks in **rounds**. It asks the whole frontier of open questions at once, then recomputes it from the owner's answers, so it already meets the "give me all the questions at once" need. `to-questionnaire` differs on another axis. It is about whose head the answers are in, not how the questions are delivered. To answer them yourself faster, use `/grill`. To get them out of someone else, use this.

**Couldn't I just ask the agent for this without a skill?**
Yes, and plenty of people did before it existed: `OPEN_QUESTIONS.md` files, spreadsheets sent to clients, a "needs more info" ticket per unanswered question. The skill buys you two things: the interview never drifts onto the subject, and the document comes out in a shape a non-technical recipient can fill in. If you already have a house format that works, you don't need this.

## It's working if

- It asks about the recipient and about what the owner needs back, then stops asking.
- Every item the owner named as "what I need back" is traceable to a question in the file.
- The questions read as aimed at what the *recipient* knows, not as the owner's own open questions copied down verbatim.
- You could hand the file to someone who wasn't in the conversation and they would know why they got it and by when to reply.
- The answers that come back are usable input for a new grilling round, rather than a fresh set of questions.

Its neighbour is grilling, and the two differ on where the answers live. Grilling gets the answers from you; a questionnaire gets them from someone else. Feed what comes back into another grilling round, or into [grill-with-docs](https://aihero.dev/skills-grill-with-docs) or [to-spec](https://aihero.dev/skills-to-spec) if the work is heading for a build (in zen, [grill](../grill/SKILL.md) and the proposal in [Generation](../zen/playbooks/generation.md)). When you're unsure which skill fits the moment, [ask-matt](https://aihero.dev/skills-ask-matt) routes you, which in zen is [zen-help](../zen-help/SKILL.md).
