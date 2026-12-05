# release-prep autopilot rail: briefs

## fixTests

These tests fail:

$failures

Find the bug in `src/` behind each failure and fix it there; do not change the tests. Run `node --test` until every
test passes. `fixes`: one entry per bug, with the file and what you changed, in one sentence a changelog can use.

## classify

These TODO comments were found by grep under `src/`, one per line as `<file>:<line> <comment>`:

$todos

Classify each one. `kind` is `bug` when the code does something wrong today, `feature` when the TODO asks for
something new, `cleanup` when behaviour stays the same. Keep `file` and `line` as given; `text` is the TODO's request
without the comment marker.

## fixTodos

Do what each of these TODOs asks, then delete the TODO comment:

$todos
$note
Change only what the TODOs ask for, and not the tests. `done`: one entry per TODO, with the file and what you changed,
in one sentence a changelog can use.

## changelog

Write the changelog lines for release $version, one line per change below, in the words a user of the package reads:

$changes

`lines`: the lines in the order given, without a leading dash.

## review

Release $version is prepared. These changes were made:

$changes

Read the changed files and check that each change does what it says and nothing else changed: no TODO is left in
`src/`, the tests under `test/` are as they were, `package.json` and `src/version.js` say $version, and
`CHANGELOG.md` has a `## $version` section with a line per change. Read only. One finding per problem, with the
file; `blocker` when the release would ship broken or incomplete, `minor` otherwise. No problems: no findings.
