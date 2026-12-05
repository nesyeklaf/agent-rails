# todo-fix autopilot rail: briefs

## classify

These TODO comments were found by grep, one per line as `<file>:<line> <comment>`:

$todos

Classify each one. `kind` is `bug` when the code does something wrong today, `feature` when the TODO asks for something
new, `cleanup` when behaviour stays the same. Keep `file` and `line` as given; `text` is the TODO's request without the
comment marker.

## fix

Do what each of these TODOs asks, then delete the TODO comment:

$todos

Change only what the TODOs ask for. `fixed` is the number of TODOs you fixed; `summary` says what changed, in one sentence.

## review

These TODOs were just fixed:

$todos

The fixer's summary: $summary

Read the files and check that each TODO is gone and that the code now does what it asked, and nothing else changed.
Read only. One finding per problem, with the file; `blocker` when a TODO's request is not met, `minor` otherwise. No
problems: no findings.
