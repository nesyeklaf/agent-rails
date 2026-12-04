// @ts-check
// Rail: move-37. Port of the move-37 skill by Dan McAteer (github.com/DannyMac180/skills, MIT: NOTICE.md).
// The skill's mechanism, as stations: frame the real problem and ban the high-prior answers, search one candidate per
// structural axis, let a fresh subagent judge the survivors (the value function: reskin of a banned answer? step
// change over the direct move? testable in a day?), then present the three moves and stop for the owner's pick.
// A Direct-Move trap skips the search. The pick hands the chosen move to the agent when the journey ends.

const READ = ["read", "grep", "find", "ls"];
const AXES = ["binding", "representation", "agency", "contract", "transplant"];
const AXIS = "binding | representation | agency | contract | transplant";

const Frame = {
  task: "text",
  trap: "bool",
  problem: "text",
  assumptions: "text[]",
  banned: "text[]",
  direct: "text",
  guard: "text?",
};
const Search = { candidates: [{ axis: AXIS, candidate: "text", verdict: "survives | cliche | leverage | grounding", why: "text" }] };
const Judged = { verdicts: [{ axis: AXIS, reskin: "bool", step_change: "bool", testable: "bool", why: "text" }] };
const Moves = {
  moves: [{ kind: "direct | upstream | move37", axis: `${AXIS} | none`, core: "text", breaks: "text?", beats: "text", failure: "text", test: "text" }],
  pick: "direct | upstream | move37 | hybrid",
  why: "text",
};

export default rail({
  description: "Find a Move 37 before building: state the real problem, ban the obvious answers, search five structural axes, let an independent judge kill weak candidates, then present the direct, upstream and low-prior moves and stop for your pick. For 'give me a Move 37', 'reframe this', 'what am I missing'.",
  modelInvocation: true,
  input: { task: "text?" },
  stations: {
    frame: drive("frame", { tools: READ, output: Frame }),
    trap: ask("A Direct-Move trap"),
    search: drive("search", { tools: READ, output: Search }),
    judge: spawn("judge", { tools: READ, output: Judged }),
    moves: drive("moves", { tools: READ, output: Moves }),
    choose: ask("Which move?"),
  },
  async run(j, input) {
    const frame = await gated(2, (note) => j.drive("frame", { task: input.task ?? "", note }), frameProblems);
    if (!String(frame.task ?? "").trim()) return { stopped: "No problem given: start it with /rail:move-37 <problem>." };

    if (frame.trap) {
      const answer = await j.ask("trap", {
        text: [`This is a Direct-Move trap: the conventional fix is small, deterministic and near-optimal.`, `Problem: ${frame.problem}`, `Direct fix: ${frame.direct}`, `So the class of bug doesn't come back: ${frame.guard}`].join("\n"),
        choices: [
          { label: "direct", description: "do the direct fix and the guard now" },
          { label: "search", description: "search for a Move 37 anyway" },
          { label: "stop", description: "end here; nothing runs" },
        ],
      });
      if (answer === "direct") return { problem: frame.problem, chosen: "direct", handoff: `Do the direct fix for: ${frame.task}\n\nFix: ${frame.direct}\nThen add the guard so it doesn't come back: ${frame.guard}` };
      if (answer === "stop") return { problem: frame.problem, chosen: "none", direct: frame.direct };
    }

    const search = await gated(2, (note) => j.drive("search", { frame, note }), searchProblems);
    const proposed = search.candidates.filter((c) => c.verdict === "survives");
    let survivors = [];
    let judged = [];
    if (proposed.length) {
      const verdicts = await gated(2, (note) => j.spawn("judge", { problem: frame.problem, direct: frame.direct, banned: frame.banned, candidates: proposed.map(({ axis, candidate }) => ({ axis, candidate })), note }), (v) => judgeProblems(v, proposed));
      judged = verdicts.verdicts;
      survivors = proposed.filter((c) => {
        const v = judged.find((x) => x.axis === c.axis);
        return v && !v.reskin && v.step_change && v.testable;
      });
    }
    const tally = `${AXES.length} axes searched, ${proposed.length} survived the search, the judge kept ${survivors.length}`;
    const killed = judged.filter((v) => !survivors.some((s) => s.axis === v.axis)).map((v) => ({ axis: v.axis, why: v.why }));

    const moves = await gated(2, (note) => j.drive("moves", { frame, survivors, killed, tally, note }), (m) => movesProblems(m, survivors));
    const byKind = Object.fromEntries(moves.moves.map((m) => [m.kind, m]));
    const line = (m) => `${m.kind}: ${m.core}\n  first test: ${m.test}`;
    const answer = await j.ask("choose", {
      text: [tally + ".", `Recommended: ${moves.pick}. ${moves.why}`, "", ...moves.moves.map(line)].join("\n"),
      choices: [
        ...moves.moves.map((m) => ({ label: m.kind, description: m.core })),
        ...(moves.pick === "hybrid" ? [{ label: "hybrid", description: moves.why }] : []),
        { label: "stop", description: "end here; nothing runs" },
      ],
      comment: true,
    });
    const result = { problem: frame.problem, tally, chosen: answer.choice, note: answer.comment };
    if (answer.choice === "stop") return result;
    const chosen = byKind[answer.choice];
    const body = chosen
      ? [`Core move: ${chosen.core}`, `First cheap test, do this before anything else: ${chosen.test}`, `Sharpest failure mode to watch: ${chosen.failure}`]
      : [`The recommended hybrid: ${moves.why}`, ...moves.moves.map((m) => `${m.kind}: ${m.core} (first test: ${m.test})`)];
    return { ...result, handoff: [`Pursue the ${answer.choice} move for: ${frame.task}`, "", ...body, ...(answer.comment ? ["", `Owner's note: ${answer.comment}`] : [])].join("\n") };
  },
});

function frameProblems(f) {
  if (!String(f.task ?? "").trim()) return [];
  const problems = [];
  if (f.assumptions.length < 2 || f.assumptions.length > 3) problems.push(`assumptions: name 2-3 hidden assumptions (got ${f.assumptions.length})`);
  if (f.banned.length < 3 || f.banned.length > 4) problems.push(`banned: list the 3-4 obvious answers (got ${f.banned.length})`);
  if (f.trap && !String(f.guard ?? "").trim()) problems.push("guard: a trap needs one upstream check so the class of bug doesn't come back");
  if (!String(f.direct ?? "").trim()) problems.push("direct is empty");
  return problems;
}

function searchProblems(s) {
  const problems = [];
  for (const axis of AXES) {
    const n = s.candidates.filter((c) => c.axis === axis).length;
    if (n !== 1) problems.push(`axis ${axis}: exactly one candidate (got ${n})`);
  }
  return problems;
}

function judgeProblems(v, proposed) {
  return proposed.filter((c) => v.verdicts.filter((x) => x.axis === c.axis).length !== 1).map((c) => `judge the ${c.axis} candidate exactly once`);
}

function movesProblems(m, survivors) {
  const problems = [];
  const kinds = m.moves.map((x) => x.kind);
  const want = survivors.length ? ["direct", "upstream", "move37"] : ["direct", "upstream"];
  for (const kind of want) if (kinds.filter((k) => k === kind).length !== 1) problems.push(`moves: exactly one ${kind} move`);
  if (!survivors.length && kinds.includes("move37")) problems.push("moves: no candidate survived the judge, so there is no move37; say so in why");
  if (!survivors.length && m.pick === "move37") problems.push("pick: there is no move37");
  for (const move of m.moves) {
    if (move.kind !== "direct" && !String(move.breaks ?? "").trim()) problems.push(`${move.kind}: say which assumption it breaks`);
    if (move.kind === "move37" && !survivors.some((s) => s.axis === move.axis)) problems.push(`move37: must come from a survivor (${survivors.map((s) => s.axis).join(", ")}), got ${move.axis}`);
    for (const key of ["core", "beats", "failure", "test"]) if (!String(move[key] ?? "").trim()) problems.push(`${move.kind}.${key} is empty`);
  }
  return problems;
}

async function gated(max, attempt, problemsOf) {
  let note = "";
  for (let i = 0; i < max; i++) {
    const value = await attempt(note);
    const problems = problemsOf(value);
    if (!problems.length) return value;
    note = `The rail checked your last answer and sent it back. Fix these, then submit again:\n- ${problems.join("\n- ")}`;
  }
  throw new Error(`gate still failing after ${max} tries:\n${note}`);
}
