# Problem: agent-rails

## Target segment
- Who: developers who run long, multi-step agent skills in pi or Claude Code (a design doc, an RFC, a change across many files, with gates and questions on the way); first the owner, who uses both hosts every day.
- Reach them via: the owner directly; then the GitHub repo nesyeklaf/agent-rails, `pi install git:github.com/nesyeklaf/agent-rails, and the Claude Code plugin marketplace, where users of the shipped rails' skills already look.

Nobody besides the owner has been contacted yet ([assumption 5](assumptions.md)). The five problem interviews the discovery card asks for are not planned: the owner decided on 2026-12-05 that discovery rests on him alone.

## Privacy and legal
Personal data involved: yes, whatever a session holds. Logbooks keep task text, tool arguments and results, in pi's session files and in Claude Code's plugin data folder, on the owner's machine. There is no telemetry; model calls go only where the host already sends them, spawned agents included. Bench results committed to this repo can carry task text and are read before each commit. Licenses: MIT; the four rails ported from Dan McAteer's skills keep his MIT notice. Review needed by: the owner, before any telemetry or shared results; started on 2026-12-05.

## Job to be done
When developers run a long, multi-step skill with an agent, they want to fix the course and the routine calls in code, so they can get the same process every time, see every call that ran, and pay model tokens only where judgment pays.

## What it costs them today
- Every tool call the model makes is a model turn over the whole session: in the pi probe, one short turn read a cached prefix of about 18k tokens to write about 80 ([development.md](../development.md#autopilot-in-pi-what-the-probes-found)).
- Tokens per routine task are not measured yet. The owner remembers about 90 % fewer with his earlier Autopilot project; that is a memory until the baseline bench ([M8](../../ROADMAP.md#m8-baseline-bench)).
- A host's own limits can strand a run: 2 of 5 rail journeys in Claude Code (2026-12-04 to 12-05) failed at a station whose tool limit blocked REPL, the only tool the agent had ([interview 1](interviews/interview-1.md)).
- Skipping steps is not the cost for short skills: 0 of 20 runs of a plain skill skipped a step ([skip-bench](../../bench/skip-bench/README.md)).

## Evidence
- [Interview 1](interviews/interview-1.md): the owner wanted to steer single tool calls with their parameters, such as the question to the user, and found the rails leave almost every tool call to the agent.
- [Interview 1](interviews/interview-1.md): the owner built Autopilot (1,992 lines, sandy-ade) before this project to run routine work from code.
- [skip-bench](../../bench/skip-bench/README.md): opus in pi and gpt-6.1 in codex followed a short skill in 20 of 20 runs.
