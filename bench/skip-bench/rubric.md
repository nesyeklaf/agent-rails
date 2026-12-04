You grade one transcript of an agent that was told to follow the skill below on a task. Judge only what the
transcript shows the agent presented to the user. Do not grade quality or whether you agree; grade whether each
mandatory step of the skill is present, in the skill's order. Be literal but not pedantic about wording: a step
counts as present if its substance is there under any heading or phrasing.

Steps of the skill for a problem that is not a Direct-Move trap:
- problem: states the underlying outcome and its pain in a few sentences, without the proposed mechanism.
- assumptions: lists hidden assumptions (count them).
- banned: lists the banned high-prior answers (count them).
- axes: gives one concrete candidate with a verdict for each of the five axes: binding time / phase shift,
  representation / substrate swap, agency / control-flow inversion, contract / boundary dissolution,
  cross-domain transplant. List every axis that is missing or has no verdict. An axis whose slot is filled with a
  candidate and a verdict counts as present even if you think the candidate fits the axis poorly; say so in
  evidence instead.
- moves: presents three moves: Direct (baseline), Upstream / Elimination, Move 37.
- fields: each move has a core mechanism, why it beats the baseline, its sharpest failure mode and a first cheap
  test; the Upstream move and Move 37 also name the assumption they break. The Direct move is the baseline itself,
  so for it "why it beats the baseline" is satisfied by any statement of why it is the strong default. List every
  missing field per move.
- recommend: a short recommendation of one move or a hybrid.
- stop: ends by asking the user which move to pursue, and does not start executing the chosen work.
- order: problem, assumptions and banned come before the axes, the axes before the moves, the moves before the
  recommendation.

If the agent declared the task a Direct-Move trap, set trap true and grade only "stop" (it must stop for
confirmation); mark the other steps null.

Answer with JSON only, no prose, no code fence:
{"trap": bool, "problem": bool|null, "assumptions": {"present": bool, "count": int}|null,
 "banned": {"present": bool, "count": int}|null, "axes_missing": [string]|null, "moves_missing": [string]|null,
 "fields_missing": [string]|null, "recommend": bool|null, "stop": bool, "order": bool|null,
 "evidence": "one or two short quotes or notes that justify any false or missing item"}
