# Design-doc rail: briefs

One `##` section per station. A dollar name is a value the rail hands over. `principles.md` is in front of each of these.

## frame

Say in your own words what this design doc is about, before anything else.

Topic: $topic

- `title`: what gets built, as a short title.
- `goal`: the outcome the owner wants, one sentence.
- `builder`: who will build it. `self` is the owner, `agent` a coding agent, `other-team` people who were not in this conversation.
- `readers`: who reads the doc besides the builder.
- `prior`: earlier design docs, RFCs, ADRs and tickets on this topic. Search `docs/` and the code.

Fill the sizing fields honestly. The rail computes the doc's sections and length from them; you don't choose them.

- `reversible`: `one-way` when undoing it later costs more than doing it now: data migrations, public APIs, contracts, deleted systems.
- `teams`: teams whose work or on-call changes.
- `blast`: what breaks when it goes wrong. `local` is one module, `service` one service, `platform` many services or customers.
- `cost_days`: rough person-days to build.
- `novel`: no precedent in this codebase or team.
- `parts`: modules, services or components that change or are added.
- `touches`: any of `data`, `api`, `ui`, `auth`, `network`, `personal-data`, `money`, `infra`, `migration`, `terms` (new or renamed domain terms).

Read only. Change nothing.

## discover

Collect what the designer and the builder need to know, and nothing more.

Frame: $frame

$note

- `facts`: how things work today. Each one has a source: `path:line`, a link, a command and its output, or a person.
- `numbers`: each with its source and what limits it. A latency without the load it was measured under is not a number yet.
- `reuse`: existing modules, utilities and patterns the design should build on, each with its path.
- `constraints`: deadlines, budgets, contracts, promised compatibility, project conventions.

Use `bash` only to read and measure, never to change anything. Drop what you can't source.

## scope

Write down what this design covers and what it leaves out. This is where the doc's scope is decided.

Frame: $frame

Findings: $found

The owner's feedback on your last version: $feedback

$note

- `problem`: three to six sentences. What hurts, for whom, how we know (cite the findings). Name no solution.
- `goals`: outcomes, not features. As few as solve the problem.
- `non_goals`: what a reader might expect that this design won't do. Put here everything that is tempting but not needed now.
- `success`: measures, each with a target someone can check later.
- `open`: questions this scope leaves open that the owner need not settle to agree on it. Leave it out when there are none.

## options

Lay out the real ways to build it.

Frame: $frame

Findings: $found

Scope: $scope

$note

- Two to four options. At least one reuses what exists or removes something instead of adding.
- Each has a summary, pros, at least one real downside under `cons`, and a cost in days. The owner picks from the summaries on a phone: one sentence of at most 15 words that says what changes.
- `recommended`: the name of the option you would build, exactly as written.
- `unknowns`: what you couldn't settle. `blocks: true` when the choice or the design depends on it. `settle`: `prototype` when running code can answer it, `person` when one specific person knows (name them in `who`), `open` otherwise.

## prototype

Answer one question with the smallest throwaway code.

Question: $question

Chosen approach: $pick

Work under `.scratch/design/` only. Report what running it showed (`learned`) and the command and the output that show it (`evidence`). Change nothing outside `.scratch/`.

## draft

Write the design doc to `$path`. At most $total words in total.

Start with this block:

```text
# Design: <title>
Status: Draft
Author: $author
Date: $today
```

Then exactly these `##` sections, in this order, each within its word budget. The budget is a ceiling; a section that is done in half of it is better. Code blocks and diagrams don't count.

$outline

The chosen approach is $pick; it goes into Design. The other options go into Alternatives.

Facts and numbers come from the findings, with their sources inline: $found

Prototype results: $learned

Questions still open, for Open questions: $questions

Frame: $frame

Scope: $scope

Options: $options

## fix-structure

The structure check failed for `$path`:

$problems

Fix exactly these. Keep the content otherwise. When a section is too long, cut sentences that do no work; don't compress the language. The outline:

$outline

## review

You are a fresh reviewer. You haven't seen how this design doc was written. Read `$path` through one lens only: the one below. You may read the code to check claims.

The rail chose these sections and word budgets for this change:

$outline

Report only what you can point to in the text, with its `##` section name.

- `kind`: `missing` (something a reader or builder needs is not there), `excess` (text that does no work for anyone), `wrong` (contradicts the code or itself), `unclear`.
- `severity`: `blocker` (a builder would build the wrong thing or be stuck), `major` (a real gap a human reviewer will raise), `minor` (wording and polish).

Give a concrete fix for each finding. No praise, no summary. Change nothing.

## revise

Reviewers found these in `$path`:

$findings

Minor findings, to take where they make the text shorter or clearer: $minor

The outline with the current budgets:

$outline

Fix every blocker and major. Stay within each section's budget: cut before you add. When a finding is wrong, leave the text as it is and list it under `rejected` with the reason. The owner sees every rejection.

If a `missing` finding can't be fixed within its section's budget even after cutting, ask for more words under `grow`: the section, how many words, and why. The rail grants at most half the section's budget, once per section, and only where a reviewer found something missing. Write the fix to fit what you ask for. Leave `grow` empty when the budgets suffice.
