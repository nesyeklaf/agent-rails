# rfc-discovery rail: briefs

## discover

Collect what a decider needs to know about this question, and nothing more.

Question: $question

- `facts`: how things are today. Each one has a source.
- `numbers`: each with its source and what limits it. A latency without the load it was measured under is not a number yet.
- `constraints`: deadlines, budgets, contracts, regulations, promised compatibility.
- `stakeholders`: who decides, who builds, who operates, who is affected.

A source is `path:line` in this codebase, the line that says it. Use `bash` only to read and measure, never to change anything. Drop what you can't source.
