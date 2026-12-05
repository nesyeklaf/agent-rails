# Rails: domain model

A **Rail** is a skill whose course is a program. It is loaded like a skill and runs inside the session that loaded it. The code decides what happens next; the agent does the work inside each step but cannot leave the track.

## The one distinction: who holds control

| Thing | Control is held by | Scope | It tells… |
|---|---|---|---|
| **Skill** | the agent | one session | the agent *how* to do something |
| **Rail** | code | its own session | the session *what happens next* |
| **Workflow** | code | many sessions | many sessions *who does what* |

## Terms

**Rail**
A skill whose course is a program. Loaded like a skill, called with inputs, returns outputs. Runs in the session that loaded it; control never leaves that session.

**Driver**
The agent in the session. Drives the train (does the work, uses judgement) but cannot choose the track.

**Station**
One step of a Rail. Has an input, a **brief** for the driver (prose, written like skill content) and an output. The driver decides only inside a station.

**Station kind**
Who does a station's work. `drive`: the driver, with the station's tools. `spawn`: a fresh agent. `run`: a shell command. `ask`: a person. Planned: `tool`, the code calls one host tool with fixed arguments; `think`, one model call without tools that returns a checked value ([ADR-0002](2-plan/decisions/0002-tool-and-think-are-station-kinds.md)).

**Carrier**
A tool the driver calls only so the code can run inside it, where the host lets code call tools. In pi, `rail_step` carries every `tool` step up to the next `drive` ([ADR-0003](2-plan/decisions/0003-rail-step-is-a-lease.md)).

**Junction**
A branch between routes (A or B). Decided by code, from station outputs and checks, never by the driver.

**Gate**
The release between two stations. Opens only with **proof**.

**Proof**
The evidence a gate requires: a command that ran and its result, a check that passed, a value read back. "It builds" is not proof.

**Journey**
One execution of a Rail, from its first station to its end, with its inputs, its outputs and its logbook.

**Logbook**
The record of a journey: for every station its input, output, proof and outcome. Every journey can be checked afterwards from its logbook alone.

**Workflow**
Code that controls many sessions: a fresh agent per stage, handoffs between them (plan → implement → review → close). The dispatcher of many trains, not a train on a track.

## Model

```mermaid
classDiagram
  direction LR
  class Rail {
    inputs
    outputs
  }
  class Station {
    input
    brief
    output
  }
  class Junction {
    condition
  }
  class Gate {
    required proof
  }
  class Journey {
    position
    state
  }
  class Logbook
  class Driver
  class Session

  Rail "1" *-- "1..*" Station : stations
  Rail "1" *-- "0..*" Junction : junctions
  Station "1" --> "1" Gate : leaves through
  Junction ..> Station : routes to
  Session "1" o-- "0..*" Journey : runs
  Journey "*" --> "1" Rail : follows
  Journey "1" *-- "1" Logbook : records into
  Driver "1" --> "1" Session : works in
```

## Rules

1. **A Rail stays in its session.** Control never leaves the session that loaded it. A station may start subagents; it is still a Rail, not a Workflow.
2. **Code owns order.** The sequence of stations and every junction are decided by code. The driver decides only inside a station.
3. **The driver cannot skip.** Only the Rail's code can route around a station, and the logbook records why.
4. **No proof, no departure.** A journey passes a gate only with the proof that gate requires.
5. **Everything is logged.** Every station writes its logbook entry before the journey moves on.
6. **State is persisted, not suspended.** A journey's position and state are written after every station, so any session can resume it. Nothing depends on a paused continuation in memory.

## What a Rail is not

- **Not a script inside a skill.** The program *is* the skill; the prose lives in the stations' briefs.
- **Not a Workflow.** One session, one driver, one track.
- **Not a suggestion.** A skill can be ignored; a Rail cannot.

## Names considered and not used

| Name | Why not |
|---|---|
| Flow, Workflow | Workflow already means multi-agent orchestration. |
| Protocol | Collides with MCP, ACP and the harness's `PROTOCOL.md`. |
| Script | Exactly what a Rail is not. |
| Playbook | Already zen's term for procedures written in prose. |
| Choreography | In distributed systems it means the opposite: no central control. |
| Routine | Already taken for scheduled tasks. |
| Signal (for Gate) | zgx uses signals for reactivity. |
| Switch (for Junction) | Collides with `switch` statements and Zend's account switching. |
