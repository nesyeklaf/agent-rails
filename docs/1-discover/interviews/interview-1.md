# Interview: the owner (aemon), 2026-12-05

A self-interview reconstructed from the record: the owner's chat messages of 2026-12-05 and the logbooks of his journeys. The owner builds this project, so this is the weakest kind of evidence. It shows the problem is real for one person, nothing more. Interviews with other users are open ([assumption 5](../assumptions.md)).

Rules (The Mom Test): ask about the past and specifics, not opinions on the idea. Don't pitch.

## Questions
1. When did the problem last happen? Walk me through it.
2. What did you do about it? What did that cost?
3. What have you tried already? Why did it fall short?
4. Who else deals with this?

## Facts heard
- 2026-12-05, on the rails as built: "Was ich ursprünglich wollte, war einzelne Tool-Calls direkt steuern zu können, zum Beispiel das Ask-User-Tool." (What I originally wanted was to steer single tool calls directly, for example the ask-user tool.) The review that day found the rails decide when something happens and what is allowed, while the agent still makes almost every tool call.
- Tried before: Autopilot, a pi plugin in sandy-ade (1,992 lines). Its `fix.ts` gathered context in code and made one model call with a forced submit tool. The owner remembers about 90 % fewer tokens on routine tasks; no measurement survives.
- Used: 3 rail journeys in pi (`design-doc`, `move-37`, `be-superintelligent`, 2026-12-03 to 12-05), all done; 5 in Claude Code (`be-ambitious` twice, `move-37` twice, `implement-this`), 3 done, 2 failed at a station whose tool limit blocked REPL.
- Wants both hosts: "also ich will halt für pi und claude 100% abdeckung." (I want 100 % coverage for pi and Claude Code.)
- Order: "my goal is for first pi, then claude to get the full autopilot with tool controls."
- Others: not asked yet.

## Commitment
Time: 52 commits and 17 merged pull requests in three days (2026-12-03 to 12-05), and two releases (0.1.1, 0.2.0).
