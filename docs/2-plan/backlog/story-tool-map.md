# Story: Role bindings per rail, repository and user

- Milestone: [M13 Autopilot release](../../../ROADMAP.md#m13-autopilot-release)
- Epic: [Tool map](epic-tool-map.md)

As a user, I want to bind the roles a rail needs to my own tools, once for all rails or for one rail or one repository, so that rails work with my setup without editing them.

## Acceptance criteria
1. Given a rail whose station names a role (for example `tool.role("issues")`), when a binding for that role exists in the user's, the repository's and the rail's map, then the rail's wins over the repository's, which wins over the user's.
2. Given `/rail check <rail>`, then it shows each role, the tool it is bound to, and which map the binding came from.
3. Given a role with no binding, or a binding to a tool the session does not have, when the rail would start, then it is refused with the role, the missing tool and the file to fix.
4. Given a binding whose argument mapping does not fit the tool's parameter schema from the catalog, then `/rail check` refuses it with the parameter that does not fit.
5. Given a binding to an MCP tool, then the rail's call goes through the host's guards like any other tool call (invariant 3).
6. Given the same rail and two maps in two repositories, then each repository's journey uses its own binding.

## INVEST
Needs the RFC for file format and role names. Testable in the engine with fake executors.

## Check
`test/toolmap.test.ts`; a real pi run where a repository map rebinds `issues` to an MCP tool.
