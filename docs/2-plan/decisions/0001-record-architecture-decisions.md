---
status: "accepted"
date: 2026-12-05
decision-makers: aemon
consulted: nobody
informed: everyone working in this repo, agents included
---

# Record architecture decisions as MADR files

## Context and Problem Statement

Decisions get lost in chat and commits, and agents reopen debates that were already settled. How do we keep decisions findable for people and agents?

## Decision Drivers

* Agents start every session without memory
* A decision must stay readable after the people who made it moved on

## Considered Options

* ADRs in MADR format in docs/2-plan/decisions/
* Decisions in the tracker only
* No record

## Decision Outcome

Chosen option: "ADRs in MADR format", because the files live next to the code, agents read them, and MADR also records the rejected options.

Rejected "tracker only", because agents and clones without tracker access cannot read it.

### Consequences

* Good, because agents check settled decisions before proposing a change
* Bad, because each one-way-door decision costs a few minutes of writing

### Confirmation

AGENTS.md tells agents to read this folder before changing anything it covers.

## More Information

[Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) by Michael Nygard; [MADR](https://adr.github.io/madr/).
