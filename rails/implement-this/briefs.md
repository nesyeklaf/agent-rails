## brainstorm

Brainstorm how to implement this idea, through one lens.

Idea: $idea

Your lens is **$lens**:
- smallest: the least change that delivers the idea; what can be left out.
- sturdy: what breaks it (edge cases, errors, concurrency, existing callers) and the design that survives that.
- user: what the person using it sees and does, and what would surprise them.

Read the code the idea touches first, so your options fit what is there. Then write your note to `$path` with these sections:

- `## Idea`: the idea in your own words, and what done looks like.
- `## Options`: two or three ways to build it, each with the files it touches and what it costs.
- `## Recommendation`: the option you would build, and why, through your lens.
- `## Risks`: what could go wrong with it, and how to see it early.

Answer with the note's path and a one-sentence summary.

$note

## plan

Plan the implementation of this idea.

Idea: $idea

Subagents brainstormed it through three lenses; their notes are $brainstorms. Read them and the code they name. Then pick one approach and split it into at most three tasks that subagents build side by side, each in its own git worktree. Tasks must touch disjoint files, or they conflict when merged. One task is fine when the change is small: do not split for the sake of it. Every task carries its own tests.

The check command proves the change; the rail runs it after the merge. Given by the owner: "$check". If that is empty, propose one (the project's test and typecheck commands).

What the owner said about the last plan, if anything: $owner

Write the plan to `$path` with these sections:

- `## Goal`: what is done when this is done.
- `## Approach`: the chosen approach, and why over the others in the brainstorm.
- `## Tasks`: per task its id, what to build, the files, the tests, and what it must not touch.
- `## Check`: the command, and what it proves.
- `## Out of scope`: what this change leaves alone.

Answer with the note's path, a summary of two or three sentences, the tasks (id, title, files) and the check command.

$note

## implement

Build one task of a plan, in your own git worktree.

Idea: $idea
Task $task.id: $task.title
Files: $task.files
The plan, with the details of your task: $plan

Work only in the worktree `$worktree` (branch `$taskBranch`). Edit files there, not in the project folder around it. Run commands there: `cd $worktree && ...`, or `git -C $worktree ...`. Touch only your task's files; other tasks change the rest at the same time.

Write the tests the plan names, run them in the worktree (the check is `$check`; run the part of it that covers your task), and commit your work on `$taskBranch` with a message that says what and why. Commit nothing else.

Then write your note to `$path` (this path is in the project folder, outside your worktree) with these sections:

- `## Task`: the task and what done means.
- `## Changes`: per file what changed and why.
- `## Commits`: the commit hashes and messages on your branch.
- `## Tests`: what you ran and the result.
- `## Open points`: what you did not do or are unsure of.

Answer with the note's path, a one-sentence summary and the number of commits.

$note

## resolve

Some task branches did not merge into `$branch` by themselves. The merge note is $merged.

Branches without commits: $empty
Branches with conflicts: $conflicts
All worktrees: $trees

For a conflict, merge that branch yourself (`git merge --no-ff <branch>`) and resolve the conflicts so both tasks' intent survives; read the tasks' notes next to $merged to know that intent. For a branch without commits, read its task in the plan and build it here on `$branch`, then commit. Leave no conflict markers and an unfinished merge behind.

Write your note to `$path` with these sections:

- `## Merges`: what you merged and how.
- `## Conflicts`: per conflict, the files and how you resolved them.
- `## State`: the branch's state now (`git log --oneline` since the merges).

Answer with the note's path and a one-sentence summary.

$note

## review

Review a change through one lens. It was planned, built by subagents in worktrees and merged into `$branch`.

Idea: $idea
The plan: $plan
The whole diff: $diff
The check (passed: $passed): $checked

Your lens is **$lens**:
- correctness: bugs, missed edge cases, broken callers, tests that do not test what they claim.
- fit: does it do what the plan says and no more; does it read like the code around it; docs that now lie.

Read the diff and the code around it. A blocker is something that must change before it ships: a bug, a missing test for new behaviour, a failing check. Everything else is minor.

Write your note to `$path` with these sections:

- `## Scope`: what you reviewed.
- `## Findings`: each with blocker or minor, file and line, what is wrong, and the fix.
- `## Verdict`: ship, or fix first.

Answer with the note's path and the number of blockers and of minor findings.

$note

## fix

Fix what the review found, in one round, on `$branch`.

The reviews: $reviews
The check (passed: $passed): $checked

Fix every blocker and make the check pass. Fix a minor finding when the fix is small and clearly right; leave the others. Run `$check` before you finish, and commit your fixes.

Write your note to `$path` with these sections:

- `## Findings handled`: each blocker and minor you fixed, and how.
- `## Changes`: per file what changed.
- `## Left open`: findings you did not fix, and why.

Answer with the note's path and a one-sentence summary.

$note

## close

Close the work: docs, commit, push, pull request. The owner said to open the pull request.

Idea: $idea
The plan: $plan
The notes of every station: $notes
The check (`$check`) passes: $passed

1. Update the docs the change makes wrong or incomplete (README, docs/, comments that describe behaviour). Nothing else.
2. Commit what is not committed yet on `$branch`, with a message that says what and why.
3. Push `$branch` and open a pull request against `$defaultBranch` with `gh pr create`; when one exists for the branch, update its description with `gh pr edit`. The description says what changed and why, how it was checked, and what is open (from the notes). Write it to `$notes/pr-body.md` and pass that file with `--body-file`: files outside the project are blocked, and the body stays with the notes. Do not merge it.

Write your note to `$path` with these sections:

- `## Pull request`: its URL and title.
- `## Docs`: the docs you changed, or why none.
- `## Summary`: the change in a few sentences, for the owner.

Answer with the note's path, the pull request's URL and the summary.

$note
