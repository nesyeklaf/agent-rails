# release-prep rail: briefs

## test

Run the tests with `node --test`. Change nothing. `failures`: one entry per failing test, with its name, its file and
the assertion's message (what was expected and what came). Every test passes: an empty list.

## fixTests

These tests fail:

$failures

Find the bug in `src/` behind each failure and fix it there; do not change the tests. Run `node --test` until every
test passes. `fixes`: one entry per bug, with the file and what you changed, in one sentence a changelog can use.

## todos

List every TODO comment in the files under `src/`. Read only. `todos`: one entry per TODO, with the file path, the
line number and the TODO's text.

## classify

These are the TODO comments under `src/`:

$todos

Classify each one. `kind` is `bug` when the code does something wrong today, `feature` when the TODO asks for
something new, `cleanup` when behaviour stays the same. Read the code around a TODO when its text alone does not tell.
Change nothing. Keep `file` and `line` as given; `text` is the TODO's request without the comment marker.

## fixTodos

Do what each of these TODOs asks, then delete the TODO comment:

$todos
$note
Change only what the TODOs ask for, and not the tests. `done`: one entry per TODO, with the file and what you changed,
in one sentence a changelog can use.

## retest

Run the tests with `node --test`. Change nothing. `passed` is true when every test passes; `failures` is the output of
the failing tests, empty when they all pass.

## bump

Set the version to $version in `package.json` and in `src/version.js`. Change nothing else.

## changelog

Add a section `## $version` to `CHANGELOG.md`, right below `## Unreleased`, with one line per change, as `- <change>`,
in the words a user of the package reads:

$changes

Leave the rest of the file as it is.

## review

Release $version is prepared. These changes were made:

$changes

Read the changed files and check that each change does what it says and nothing else changed: no TODO is left in
`src/`, the tests under `test/` are as they were, `package.json` and `src/version.js` say $version, and
`CHANGELOG.md` has a `## $version` section with a line per change. Read only. One finding per problem, with the
file; `blocker` when the release would ship broken or incomplete, `minor` otherwise. No problems: no findings.
