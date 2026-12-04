// Rail: rfc. Writes one RFC of the right size, with the right content, and proves its structure.
// Code decides order, size, lenses and every gate; the agent decides only inside a station. See the rails README.

const READ = ["read", "grep", "find", "ls"];
const WRITE = [...READ, "edit", "write"];

const SIZES = {
  lite: {
    words: 900,
    summary: 80,
    sections: ["Summary", "Problem", "Goals and non-goals", "Options", "Recommendation", "Risks", "Open questions"],
    lenses: ["skeptic", "reader"],
  },
  full: {
    words: 2500,
    summary: 120,
    sections: ["Summary", "Context", "Problem", "Goals and non-goals", "Options", "Recommendation", "Design", "Rollout", "Risks", "Open questions"],
    lenses: ["skeptic", "reader", "ops"],
  },
};
const ORDER = ["none", "lite", "full"];

const LENSES = {
  skeptic: { skills: ["principle-attack-the-premise"] },
  reader: { skills: ["technical-writing"] },
  ops: { skills: ["blast-radius"] },
  security: { skills: [], when: ["data", "auth", "network"] },
  cost: { skills: ["principle-explain-the-number"], when: ["money", "infra"] },
  migration: { skills: ["principle-migrate-callers-then-delete-legacy-apis"], when: ["data", "api"] },
  user: { skills: ["principle-experience-first"], when: ["ui", "api"] },
  domain: { skills: ["domain-modeling"], when: ["terms"] },
};

const Frame = {
  goal: "text",
  decision: "text",
  deciders: "text[]",
  reversible: "two-way | one-way",
  teams: "number",
  blast: "local | service | platform",
  cost_days: "number",
  novel: "bool",
  already_decided: "bool",
  touches: "(data | auth | network | money | infra | api | ui | terms)[]",
  prior: "text[]",
};
const Findings = {
  facts: [{ claim: "text", source: "text" }],
  numbers: [{ what: "text", value: "text", source: "text", limit: "text" }],
  constraints: "text[]",
  stakeholders: "text[]",
};
const Problem = {
  problem: "text",
  goals: "text[]",
  non_goals: "text[]",
  success: [{ measure: "text", target: "text" }],
};
const Options = {
  options: [{ name: "text", kind: "baseline | change", summary: "text", pros: "text[]", cons: "text[]", cost_days: "number", reversible: "two-way | one-way" }],
  unknowns: [{ question: "text", blocks: "bool", settle: "prototype | person | open" }],
};
const Learned = { question: "text", learned: "text", evidence: "text" };
const Review = { findings: [{ severity: "blocker | major | minor", section: "text", claim: "text", fix: "text" }] };
const Rejected = { rejected: [{ claim: "text", why: "text" }] };

export default rail({
  description: "Write an RFC of the right size: frame and size the decision, gather sourced facts, agree the problem, lay out options with a baseline, draft, prove the structure, review through lenses, publish.",
  modelInvocation: true,
  input: { question: "text", author: "text?", dir: "text?" },

  stations: {
    frame: drive("frame", { tools: READ, skills: ["in-your-own-words", "why"], output: Frame }),
    "confirm-size": ask("confirm-size"),
    discover: drive("discover", { tools: [...READ, "bash"], skills: ["why", "principle-explain-the-number"], output: Findings }),
    problem: drive("problem", { tools: READ, skills: ["domain-modeling"], output: Problem }),
    "confirm-problem": ask("confirm-problem"),
    options: drive("options", { tools: READ, skills: ["principle-exhaust-the-design-space", "principle-subtract-before-you-add"], output: Options }),
    prototype: drive("prototype", { tools: [...WRITE, "bash"], skills: ["principle-exhaust-the-design-space"], output: Learned }),
    questionnaire: drive("questionnaire", { tools: WRITE, skills: ["to-questionnaire"] }),
    recommend: ask("recommend"),
    whoami: run(["git", "config", "user.name"]),
    list: run(["ls", "-1"]),
    draft: drive("draft", { tools: WRITE, skills: ["technical-writing", "unslop", "principle-one-home-per-fact", "principle-explain-the-number"] }),
    check: run(["node", "$rail/check-rfc.mjs"]),
    "fix-structure": drive("fix-structure", { tools: WRITE, skills: ["technical-writing"] }),
    ...Object.fromEntries(Object.entries(LENSES).map(([name, lens]) => [`lens-${name}`, spawn(["review", `lenses.md#${name}`], { tools: READ, skills: lens.skills, output: Review })])),
    revise: drive("revise", { tools: WRITE, skills: ["technical-writing", "unslop", "principle-subtract-before-you-add"], output: Rejected }),
    publish: ask("publish"),
    status: run(["sed", "-i", "s/^Status: Draft$/Status: Discussion/"]),
    stage: run(["git", "add", "--"]),
    commit: run(["git", "commit", "-m"]),
  },

  async run(j, input) {
    const frame = await j.drive("frame", { question: input.question });
    const sized = sizeOf(frame);
    let size = sized.size;
    if (size !== "none") {
      const answer = await j.ask("confirm-size", {
        text: `Size: ${size} (score ${sized.score}: ${sized.why.join(", ")}).`,
        choices: [
          { label: "ok", description: "write an RFC of this size" },
          { label: "smaller", description: "one size down" },
          { label: "bigger", description: "one size up" },
        ],
      });
      size = ORDER[clamp(ORDER.indexOf(size) + { ok: 0, smaller: -1, bigger: 1 }[answer], 0, 2)];
    }
    if (size === "none") {
      return { size, score: sized.score, why: sized.why, next: "No RFC needed: decide in the PR, or record the decision as an ADR (domain-modeling)." };
    }
    const spec = SIZES[size];

    const found = await gated(2, (note) => j.drive("discover", { frame, note }), discoverProblems);

    let problem;
    let feedback = "";
    let agreed = false;
    for (let round = 0; round < 3 && !agreed; round++) {
      problem = await gated(2, (note) => j.drive("problem", { frame, found, feedback, note }), problemProblems);
      const reply = await j.ask("confirm-problem", {
        text: problem.problem,
        choices: [
          { label: "ok", description: "agree; the agent lays out the options next" },
          { label: "change", description: "say what to change; the agent redoes the problem" },
        ],
        comment: true,
      });
      agreed = reply.choice === "ok";
      feedback = reply.comment ?? "";
    }
    if (!agreed) throw new Error("The problem was not agreed after 3 rounds. An RFC without an agreed problem is not written.");

    const options = await gated(2, (note) => j.drive("options", { frame, found, problem, note }), optionsProblems);

    const learned = [];
    const spikes = options.unknowns.filter((u) => u.blocks && u.settle === "prototype").slice(0, size === "full" ? 2 : 1);
    for (const unknown of spikes) learned.push(await j.drive("prototype", { question: unknown.question, options: options.options }));

    const dir = input.dir ?? "docs/rfcs";
    const listing = await j.run("list", [dir]);
    const number = nextNumber(listing.ok ? listing.stdout : "");
    const path = `${dir}/${number}-${slug(frame.decision)}.md`;

    const forPeople = options.unknowns.filter((u) => u.settle === "person");
    const questions = forPeople.length ? path.replace(/\.md$/, ".questions.md") : "";
    if (questions) await j.drive("questionnaire", { path: questions, questions: forPeople.map((u) => u.question) });

    const pick = await j.ask("recommend", {
      text: "Which option does the RFC recommend?",
      choices: [
        ...options.options.map((o) => ({ label: o.name, description: o.summary })),
        { label: "no recommendation yet", description: "the RFC lays out the options without picking one" },
      ],
    });

    const author = input.author ?? ((await j.run("whoami")).stdout.trim() || "unknown");
    await j.drive("draft", { path, number, size, spec, frame, found, problem, options, learned, questions, pick, author, today: await j.today() });
    const check = () => j.run("check", [path, String(spec.words), String(spec.summary), ...spec.sections]);
    const structure = async () => {
      for (let i = 0; i < 3; i++) {
        const result = await check();
        if (result.ok) return result.stdout.trim();
        await j.drive("fix-structure", { path, spec, problems: result.stdout });
      }
      const last = await check();
      if (!last.ok) throw new Error(`The structure check still fails:\n${last.stdout}`);
      return last.stdout.trim();
    };
    let stats = await structure();

    const lenses = [...new Set([...spec.lenses, ...Object.keys(LENSES).filter((name) => (LENSES[name].when ?? []).some((t) => frame.touches.includes(t)))])];
    let open = lenses;
    let unresolved = [];
    let rejected = [];
    let rounds = 0;
    while (open.length && rounds < 2) {
      rounds++;
      const reviews = await Promise.all(open.map((name) => j.spawn(`lens-${name}`, { path, frame, problem, size })));
      const findings = reviews.flatMap((review, i) => review.findings.map((f) => ({ lens: open[i], ...f })));
      const blocking = findings.filter((f) => f.severity !== "minor");
      unresolved = blocking;
      if (!blocking.length) break;
      const revision = await j.drive("revise", { path, spec, findings: blocking, minor: findings.filter((f) => f.severity === "minor") });
      rejected = [...rejected, ...revision.rejected];
      stats = await structure();
      open = [...new Set(blocking.map((f) => f.lens))];
    }

    const decision = await j.ask("publish", {
      text: `${path}: ${stats}. Lenses: ${lenses.join(", ")}. ${unresolved.length} findings from the last round, ${rejected.length} rejected by the author agent.`,
      choices: [
        { label: "publish", description: "commit the RFC to git" },
        { label: "keep as draft", description: "leave it uncommitted for you to edit" },
      ],
    });
    let commit = "";
    if (decision === "publish") {
      await j.run("status", [path]);
      await j.run("stage", questions ? [path, questions] : [path]);
      const committed = await j.run("commit", [`rfc ${number}: ${frame.decision}`, "--", ...(questions ? [path, questions] : [path])]);
      commit = /^\[[^\]]*?([0-9a-f]{7,})\]/m.exec(committed.stdout)?.[1] ?? "";
    }
    // The receipt reads the plain fields in this order: what a person checks first comes first.
    return { path, published: decision === "publish", commit, size, score: sized.score, rounds, lenses, unresolved, rejected };
  },
});

function sizeOf(f) {
  if (f.already_decided) return { size: "none", score: 0, why: ["already decided"] };
  let score = 0;
  const why = [];
  const add = (points, reason) => {
    if (!points) return;
    score += points;
    why.push(`${reason} +${points}`);
  };
  add(f.reversible === "one-way" ? 2 : 0, "one-way door");
  add(f.teams > 3 ? 2 : f.teams > 1 ? 1 : 0, `${f.teams} teams`);
  add({ local: 0, service: 1, platform: 2 }[f.blast], `${f.blast} blast radius`);
  add(f.cost_days > 20 ? 2 : f.cost_days > 5 ? 1 : 0, `~${f.cost_days} days`);
  add(f.novel ? 1 : 0, "new ground");
  return { size: score >= 4 ? "full" : score >= 2 ? "lite" : "none", score, why };
}

async function gated(max, attempt, problemsOf) {
  let note = "";
  for (let i = 0; i < max; i++) {
    const value = await attempt(note);
    const problems = problemsOf(value);
    if (!problems.length) return value;
    note = `Fix these before anything else:\n- ${problems.join("\n- ")}`;
  }
  throw new Error(`Gate still failing after ${max} tries.\n${note}`);
}

function discoverProblems(found) {
  return [
    ...found.facts.filter((f) => !f.source.trim()).map((f) => `fact without source: ${f.claim}`),
    ...found.numbers.filter((n) => !n.source.trim()).map((n) => `number without source: ${n.what}`),
    ...found.numbers.filter((n) => !n.limit.trim()).map((n) => `number without what limits it: ${n.what}`),
  ];
}

const SOLUTION_WORDS = /\b(we will|we should|we propose|the solution|should be replaced|switch to)\b/i;

function problemProblems(p) {
  return [
    SOLUTION_WORDS.test(p.problem) ? "the problem names a solution" : "",
    p.goals.length ? "" : "no goals",
    p.non_goals.length ? "" : "no non-goals",
    p.success.length ? "" : "no success measures",
    ...p.success.filter((s) => !s.target.trim()).map((s) => `success measure without target: ${s.measure}`),
  ].filter(Boolean);
}

function optionsProblems(o) {
  const names = o.options.map((x) => x.name.trim().toLowerCase());
  return [
    o.options.length >= 2 ? "" : "fewer than two options",
    o.options.length <= 4 ? "" : "more than four options: merge or drop",
    o.options.filter((x) => x.kind === "baseline").length === 1 ? "" : "exactly one baseline option (do nothing or keep today's way) is required",
    new Set(names).size === names.length ? "" : "two options share a name",
    ...o.options.filter((x) => !x.cons.length).map((x) => `option without a downside: ${x.name}`),
  ].filter(Boolean);
}

function nextNumber(listing) {
  const used = listing.split("\n").map((line) => /^(\d{4})-/.exec(line.trim())?.[1]).filter(Boolean).map(Number);
  return String((used.length ? Math.max(...used) : 0) + 1).padStart(4, "0");
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "rfc";
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
