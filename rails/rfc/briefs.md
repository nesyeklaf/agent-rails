# RFC rail: briefs

One `##` section per station. `$name` is a value the rail hands over. `principles.md` is in front of each of these.

## frame

Say in your own words what this RFC must decide, before anything else.

Question: $question

- `goal`: the outcome the owner wants, one sentence.
- `decision`: the one thing a decider says yes or no to. If you find two, take the one the other depends on and name the other in `goal`.
- `deciders`: who says yes or no.
- `prior`: earlier RFCs, ADRs and tickets on this topic. Search `docs/rfcs`, `docs/adr` and the code.

Fill the sizing fields honestly. The rail computes the RFC's size from them; you don't choose it.

- `reversible`: `one-way` when undoing it later costs more than doing it now: data migrations, public APIs, contracts, deleted systems.
- `teams`: teams whose work or on-call changes.
- `blast`: what breaks when it goes wrong. `local` is one module, `service` one service, `platform` many services or customers.
- `cost_days`: rough person-days to deliver.
- `novel`: no precedent in this codebase or team.
- `already_decided`: the decision is made and only needs recording.
- `touches`: any of `data`, `auth`, `network`, `money`, `infra`, `api`, `ui`, `terms`.

Read only. Change nothing.

## discover

Collect what a decider needs to know, and nothing more.

Frame: $frame

$note

- `facts`: how things are today. Each one has a source: `path:line`, a link, a command and its output, or a person.
- `numbers`: each with its source and what limits it. A latency without the load it was measured under is not a number yet.
- `constraints`: deadlines, budgets, contracts, regulations, promised compatibility.
- `stakeholders`: who decides, who builds, who operates, who is affected.

Use `bash` only to read and measure, never to change anything. Drop what you can't source.

## problem

Write the problem, not the solution.

Frame: $frame

Findings: $found

The owner's feedback on your last version: $feedback

$note

- `problem`: three to six sentences. What hurts, for whom, how we know (cite the findings), what happens if nothing changes. Name no solution.
- `goals`: outcomes, not features.
- `non_goals`: what a reader might expect that this RFC won't do.
- `success`: measures, each with a target that someone can check later.

Use the terms the codebase and its glossary already use. Define a new term once.

## options

Lay out the real choices.

Frame: $frame

Findings: $found

Problem: $problem

$note

- Exactly one option has `kind: baseline`: do nothing, or keep today's way, with its honest cost.
- Two to four options in total. At least one removes or simplifies something instead of adding.
- Each option has a summary, pros, at least one real downside under `cons`, a cost in days, and whether it is reversible.
- `unknowns`: what you couldn't settle. `blocks: true` when the choice depends on it. `settle`: `prototype` when running code can answer it, `person` when one specific person knows, `open` otherwise.

## prototype

Answer one question with the smallest throwaway code.

Question: $question

Options: $options

Work under `.scratch/rfc/` only. Report what running it showed (`learned`) and the command and the output that show it (`evidence`). Change nothing outside `.scratch/`.

## questionnaire

Write the questions only specific people can answer to `$path`, one section per person, each question with your best guess at the answer.

Questions: $questions

## draft

Write RFC $number to `$path`.

Size: $size. At most $spec.words words, a summary of at most $spec.summary words.

Start with this block:

```text
# RFC $number: <the decision, as a short title>
Status: Draft
Author: $author
Date: $today
Deciders: <from the frame>
```

Then exactly these `##` sections, in this order: $spec.sections

- **Summary**: the decision, the recommendation, and why. A decider who reads only this can say yes or no.
- **Context** (full only): what a newcomer needs to follow the rest. Link earlier RFCs and ADRs; don't retell them.
- **Problem**: from the agreed problem. No solution words.
- **Goals and non-goals**: two lists.
- **Options**: one `###` per option, the baseline first as `### Baseline: <name>`. Each has a `Pros:` line, a `Cons:` line and its cost.
- **Recommendation**: $pick, and why it beats the baseline on the success measures. If there is no recommendation yet, say what the decision depends on.
- **Design** (full only): the shape of the chosen option: parts, data, interfaces. Draw a mermaid diagram where structure matters.
- **Rollout** (full only): the steps, how to undo each one, and how we'll know it worked.
- **Risks**: each with likelihood, impact and mitigation.
- **Open questions**: each with who can answer it. Link `$questions` if it is set.

Facts and numbers come from the findings, with their sources inline: $found

Prototype results: $learned

Frame: $frame

Problem: $problem

Options: $options

## fix-structure

The structure check failed for `$path`:

$problems

Fix exactly these. Keep the content otherwise. Stay within $spec.words words.

## review

You are a fresh reviewer. You haven't seen how this RFC was written. Read `$path` through one lens only: the one below.

Report only what you can point to in the text, with its section.

- `blocker`: a decider couldn't decide, or would decide wrong.
- `major`: a real gap a human reviewer will raise.
- `minor`: wording and polish.

Give a concrete fix for each finding. No praise, no summary. Change nothing.

## revise

Reviewers found these in `$path`:

$findings

Minor findings, to take where they make the text shorter or clearer: $minor

Fix every blocker and major. Stay within $spec.words words: cut before you add. When a finding is wrong, leave the text as it is and list the finding under `rejected` with the reason. The owner sees every rejection.
