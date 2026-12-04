// Rail: design-doc. Writes one design doc whose sections and length follow from facts about the change.
// Code decides the sections, every word budget, the lenses and every gate; the agent decides only inside a station.
// The size is a ceiling per section, computed from the frame, adjusted by the owner, and grown only when a reviewer
// shows that something a builder needs is missing.

const READ = ["read", "grep", "find", "ls"];
const WRITE = [...READ, "edit", "write"];

// Every section a design doc can have, in document order. Calibration: score 0 with one part and only the core
// sections is about 620 words, a medium change (score 3, three parts) about 1900, a large one (score 8) about 4500. when(f) returns why this change needs the section, or ""
// (no when: always). words(f) is its word budget before rounding and the owner's scale. f is the frame plus score and depth.
const SECTIONS = [
  { name: "Summary", words: (f) => 60 + 8 * f.score, says: "what gets built, the chosen approach and why. A reader who stops here knows what changes." },
  { name: "Context and problem", words: (f) => 100 * f.depth, says: "how things work today (cite the findings) and what hurts, for whom. No solution words." },
  { name: "Goals and non-goals", words: (f) => 60 + 15 * f.score, says: "two lists from the agreed scope, and the success measures with their targets." },
  { name: "Design", words: (f) => (100 + 60 * Math.min(f.parts, 8)) * f.depth, says: "the chosen approach: parts, how data and control flow between them, what is reused (with paths). A mermaid diagram when there are three or more parts." },
  { name: "Data model", when: (f) => (has(f, "data") ? "touches data" : ""), words: (f) => 100 * f.depth, says: "entities, fields and types, ownership, what changes in stored data." },
  { name: "Interfaces", when: (f) => (has(f, "api") ? "touches an API" : f.teams > 1 ? f.teams + " teams" : f.parts >= 3 ? f.parts + " parts" : ""), words: (f) => 100 * f.depth, says: "every contract between parts or teams: signatures, messages, errors, versioning." },
  { name: "User experience", when: (f) => (has(f, "ui") ? "touches the UI" : ""), words: (f) => 100 * f.depth, says: "what the user sees and does differently, step by step, including the error states." },
  { name: "Alternatives", words: (f) => 80 * f.depth, says: "one ### per option not chosen, each with a 'Why not:' line. Name what the chosen design gives up against it." },
  { name: "Security and privacy", when: (f) => (["auth", "network", "personal-data"].filter((t) => has(f, t)).join(", ") ? "touches " + ["auth", "network", "personal-data"].filter((t) => has(f, t)).join(", ") : ""), words: (f) => 80 * f.depth, says: "trust boundaries, secrets, who can read which data, what gets logged, retention." },
  { name: "Operations", when: (f) => (f.blast !== "local" ? f.blast + " blast radius" : has(f, "infra") ? "touches infra" : ""), words: (f) => 80 * f.depth, says: "how we see it works (metrics, logs, alerts), who gets paged, what happens when a dependency fails." },
  { name: "Cost", when: (f) => (has(f, "money") ? "touches money" : ""), words: (f) => 60 * f.depth, says: "one-time and running cost, each number with what limits it, and who pays." },
  { name: "Migration and rollout", when: (f) => (f.reversible === "one-way" ? "one-way door" : has(f, "migration") ? "migrates something" : f.blast === "platform" ? "platform blast radius" : ""), words: (f) => 100 * f.depth, says: "the steps, how each one is undone, how long old and new run side by side, how we know it worked." },
  { name: "Risks", words: (f) => 60 * f.depth, says: "each risk with likelihood, impact and mitigation." },
  { name: "Implementation plan", when: (f) => (f.builder !== "self" ? "built by " + f.builder : f.cost_days > 5 ? "~" + f.cost_days + " days" : ""), words: (f) => (100 + 30 * Math.min(f.parts, 8)) * f.depth, says: "phases that each leave the code buildable and tested; per phase the files and the tests. No design choice left to the builder." },
  { name: "Open questions", words: (f) => 40 * f.depth, says: "each with who can answer it. 'None.' when there are none." },
  { name: "Glossary", when: (f) => (has(f, "terms") ? "introduces terms" : ""), words: () => 80, says: "each new term in one line, matching the code's names." },
];

// One fresh reviewer per lens. Always-lenses pull the size both ways (cut: too much, builder: too little);
// the others follow the sections the plan contains.
const LENSES = {
  cut: { skills: ["principle-subtract-before-you-add"] },
  builder: { skills: [] },
  "zoom-out": { skills: ["principle-attack-the-premise"] },
  reader: { skills: [], when: (f) => f.teams > 1 || f.builder === "other-team" },
  security: { skills: [], section: "Security and privacy" },
  ops: { skills: [], section: "Operations" },
  migration: { skills: ["principle-migrate-callers-then-delete-legacy-apis"], section: "Migration and rollout" },
  user: { skills: ["principle-experience-first"], section: "User experience" },
};

const SCALE = { ok: 1, smaller: 0.75, bigger: 1.33 };
const PLAN_CHOICES = {
  ok: "write the doc with this plan",
  smaller: "cut every budget to three quarters",
  bigger: "raise every budget by a third",
  stop: "end here; no doc is written",
  "none-ok": "agree; no doc is written",
  "none-write one anyway": "plan a doc despite the low score",
};
// A change with score 0 and at most two parts needs no design doc, unless it touches one of these.
const RISKY = ["data", "api", "auth", "network", "personal-data", "migration"];
const HEADER_WORDS = 60;

const Frame = {
  title: "text",
  goal: "text",
  builder: "self | agent | other-team",
  readers: "text[]",
  reversible: "two-way | one-way",
  teams: "number",
  blast: "local | service | platform",
  cost_days: "number",
  novel: "bool",
  parts: "number",
  touches: "(data | api | ui | auth | network | personal-data | money | infra | migration | terms)[]",
  prior: "text[]",
};
const Findings = {
  facts: [{ claim: "text", source: "text" }],
  numbers: [{ what: "text", value: "text", source: "text", limit: "text" }],
  reuse: [{ what: "text", where: "text" }],
  constraints: "text[]",
};
const Scope = {
  problem: "text",
  goals: "text[]",
  non_goals: "text[]",
  success: [{ measure: "text", target: "text" }],
  open: "text[]?",
};
const Options = {
  options: [{ name: "text", summary: "text", pros: "text[]", cons: "text[]", cost_days: "number" }],
  recommended: "text",
  unknowns: [{ question: "text", blocks: "bool", settle: "prototype | person | open", who: "text?" }],
};
const Learned = { question: "text", learned: "text", evidence: "text" };
const Review = { findings: [{ severity: "blocker | major | minor", kind: "missing | excess | wrong | unclear", section: "text", claim: "text", fix: "text" }] };
const Revised = { rejected: [{ claim: "text", why: "text" }], grow: [{ section: "text", words: "number", why: "text" }] };

export default rail({
  description: "Write a design doc of the right scope and size: frame the change, compute which sections it needs and how long each may be, agree the scope, pick the approach, draft, prove the structure, review from both sides (too much, too little), publish.",
  modelInvocation: true,
  input: { topic: "text", author: "text?", dir: "text?" },

  stations: {
    frame: drive("frame", { tools: READ, skills: ["frame-the-problem"], output: Frame }),
    "confirm-plan": ask("confirm-plan"),
    discover: drive("discover", { tools: [...READ, "bash"], skills: ["principle-explain-the-number"], output: Findings }),
    scope: drive("scope", { tools: READ, output: Scope }),
    "confirm-scope": ask("confirm-scope"),
    options: drive("options", { tools: READ, skills: ["principle-exhaust-the-design-space", "principle-subtract-before-you-add"], output: Options }),
    approach: ask("approach"),
    prototype: drive("prototype", { tools: [...WRITE, "bash"], skills: ["prototype"], output: Learned }),
    whoami: run(["git", "config", "user.name"]),
    list: run(["ls", "-1"]),
    draft: drive("draft", { tools: WRITE, skills: ["principle-subtract-before-you-add"] }),
    check: run(["node", "$rail/check-design.mjs"]),
    "fix-structure": drive("fix-structure", { tools: WRITE }),
    ...Object.fromEntries(Object.entries(LENSES).map(([name, lens]) => ["lens-" + name, spawn(["review", "lenses.md#" + name], { tools: READ, skills: lens.skills, output: Review })])),
    revise: drive("revise", { tools: WRITE, skills: ["principle-subtract-before-you-add"], output: Revised }),
    publish: ask("publish"),
    status: run(["sed", "-i", "s/^Status: Draft$/Status: Review/"]),
    stage: run(["git", "add", "--"]),
    commit: run(["git", "commit", "-m"]),
  },

  async run(j, input) {
    const frame = await j.drive("frame", { topic: input.topic });
    const weight = scoreOf(frame);
    let scale = 1;
    let plan = planOf(frame, weight, scale);
    for (let round = 0; ; round++) {
      const last = round === 3;
      const text = plan.none
        ? "No design doc needed (" + plan.none + "): put the plan into the issue or PR description. Score " + weight.score + "."
        : "Plan: " + plan.total + " words (score " + weight.score + ": " + (weight.why.join(", ") || "nothing raises it") + ").\n" + budgetsOf(plan) + "\n\nWhat each section says:\n" + outlineOf(plan);
      const choices = (plan.none ? ["ok", "write one anyway"] : last ? ["ok", "stop"] : ["ok", "smaller", "bigger", "stop"]).map((label) => ({ label, description: PLAN_CHOICES[plan.none ? "none-" + label : label] }));
      const answer = await j.ask("confirm-plan", { text, choices });
      if (answer === "stop" || (plan.none && answer === "ok")) {
        const outcome = answer === "stop" ? "stopped at the plan, no doc written" : "no design doc needed: the plan goes into the issue or PR";
        return { outcome, path: "", plan: summaryOf(plan, weight), stopped: answer === "stop" };
      }
      if (answer === "write one anyway") {
        plan = { ...plan, none: "" };
        continue;
      }
      if (answer === "ok") break;
      scale *= SCALE[answer];
      plan = { ...planOf(frame, weight, scale), none: "" };
    }

    const found = await gated(2, (note) => j.drive("discover", { frame, note }), discoverProblems);

    let scope;
    let feedback = "";
    let agreed = false;
    for (let round = 0; round < 3 && !agreed; round++) {
      scope = await gated(2, (note) => j.drive("scope", { frame, found, feedback, note }), scopeProblems);
      const reply = await j.ask("confirm-scope", {
        text: scopeText(scope),
        choices: [
          { label: "ok", description: "agree; the agent works out the options next" },
          { label: "change", description: "say what to change; the agent redoes the scope" },
        ],
        comment: true,
      });
      agreed = reply.choice === "ok";
      feedback = reply.comment ?? "";
    }
    if (!agreed) throw new Error("The scope was not agreed after 3 rounds. A design doc without an agreed scope is not written.");

    const options = await gated(2, (note) => j.drive("options", { frame, found, scope, note }), optionsProblems);
    const names = options.options.map((o) => o.name);
    const summaryOfOption = (name) => options.options.find((o) => o.name === name)?.summary;
    const pick = await j.ask("approach", {
      text: "Which approach does the design doc describe? The first one is the agent's recommendation.",
      choices: [options.recommended, ...names.filter((n) => n !== options.recommended)].map((label) => ({ label, description: summaryOfOption(label) })),
    });

    const learned = [];
    const spikes = options.unknowns.filter((u) => u.blocks && u.settle === "prototype").slice(0, weight.score >= 4 ? 2 : 1);
    for (const unknown of spikes) learned.push(await j.drive("prototype", { question: unknown.question, pick }));

    const dir = input.dir ?? "docs/design";
    const listing = await j.run("list", [dir]);
    const path = dir + "/" + freeName(slug(frame.title), listing.ok ? listing.stdout : "") + ".md";
    const author = input.author ?? ((await j.run("whoami")).stdout.trim() || "unknown");
    const people = options.unknowns.filter((u) => u.settle !== "prototype" || !spikes.includes(u));

    await j.drive("draft", { path, outline: outlineOf(plan), total: plan.total, frame, found, scope, options, pick, learned, questions: people, author, today: await j.today() });

    const check = () => j.run("check", [path, String(plan.total), ...plan.sections.map((s) => s.name + "=" + s.words)]);
    const structure = async () => {
      for (let i = 0; i < 3; i++) {
        const result = await check();
        if (result.ok) return result.stdout.trim();
        await j.drive("fix-structure", { path, outline: outlineOf(plan), problems: checkProblems(result) });
      }
      const last = await check();
      if (!last.ok) throw new Error("The structure check still fails:\n" + checkProblems(last));
      return last.stdout.trim();
    };
    let stats = await structure();

    const lenses = Object.keys(LENSES).filter((name) => {
      const lens = LENSES[name];
      if (lens.section) return plan.sections.some((s) => s.name === lens.section);
      return lens.when ? lens.when(frame) : true;
    });
    let open = lenses;
    let unresolved = [];
    let rejected = [];
    const grown = [];
    let rounds = 0;
    while (open.length && rounds < 2) {
      rounds++;
      const reviews = await Promise.all(open.map((name) => j.spawn("lens-" + name, { path, frame, scope, outline: outlineOf(plan) })));
      const findings = reviews.flatMap((review, i) => review.findings.map((f) => ({ lens: open[i], ...f })));
      const blocking = findings.filter((f) => f.severity !== "minor");
      unresolved = blocking;
      if (!blocking.length) break;
      const revision = await j.drive("revise", { path, outline: outlineOf(plan), findings: blocking, minor: findings.filter((f) => f.severity === "minor") });
      rejected = [...rejected, ...revision.rejected];
      for (const grant of grantsOf(plan, revision.grow, blocking, grown)) {
        grown.push(grant);
        plan = withGrant(plan, grant);
      }
      stats = await structure();
      open = [...new Set(blocking.map((f) => f.lens))];
    }

    const decision = await j.ask("publish", {
      text: path + ": " + stats + ". Lenses: " + lenses.join(", ") + ". " + unresolved.length + " findings from the last round, " + rejected.length + " rejected by the author agent" + (grown.length ? ", grown: " + grown.map((g) => g.section + " +" + g.words).join(", ") : "") + ".",
      choices: [
        { label: "publish", description: "commit the doc to git" },
        { label: "keep as draft", description: "leave it uncommitted for you to edit" },
      ],
    });
    let commit = "";
    if (decision === "publish") {
      await j.run("status", [path]);
      await j.run("stage", [path]);
      commit = commitOf(await j.run("commit", ["design: " + frame.title, "--", path]));
    }
    // The receipt reads the plain fields in this order: what a person checks first comes first.
    return { path, published: decision === "publish", commit, rounds, words: stats, plan: summaryOf(plan, weight), lenses, unresolved, rejected, grown };
  },
});

function has(f, touch) {
  return f.touches.includes(touch);
}

// How much the change weighs. Same facts and points as the rfc rail, so both rails size alike.
function scoreOf(f) {
  let score = 0;
  const why = [];
  const add = (points, reason) => {
    if (!points) return;
    score += points;
    why.push(reason + " +" + points);
  };
  add(f.reversible === "one-way" ? 2 : 0, "one-way door");
  add(f.teams > 3 ? 2 : f.teams > 1 ? 1 : 0, f.teams + " teams");
  add({ local: 0, service: 1, platform: 2 }[f.blast], f.blast + " blast radius");
  add(f.cost_days > 20 ? 2 : f.cost_days > 5 ? 1 : 0, "~" + f.cost_days + " days");
  add(f.novel ? 1 : 0, "new ground");
  return { score, why };
}

function planOf(frame, weight, scale) {
  const f = { ...frame, parts: Math.max(1, frame.parts), score: weight.score, depth: 1 + weight.score / 5 };
  const sections = SECTIONS.map((s) => ({ name: s.name, why: s.when ? s.when(f) : "always", words: round10(s.words(f) * scale), says: s.says })).filter((s) => s.why);
  const total = sections.reduce((sum, s) => sum + s.words, 0) + HEADER_WORDS;
  const none = weight.score === 0 && f.parts <= 2 && !RISKY.some((t) => has(f, t)) ? "score 0, " + f.parts + " part" + (f.parts > 1 ? "s" : "") + ", touches none of " + RISKY.join(", ") : "";
  return { sections, total, none };
}

// The plan as the owner reads it: section and budget, and why an optional section is in.
function budgetsOf(plan) {
  return plan.sections.map((s) => s.name + " " + s.words + (s.why === "always" ? "" : " (" + s.why + ")")).join(" · ");
}

function outlineOf(plan) {
  return plan.sections.map((s, i) => i + 1 + ". ## " + s.name + " (at most " + s.words + " words; " + s.why + "): " + s.says).join("\n");
}

function summaryOf(plan, weight) {
  return { score: weight.score, why: weight.why, total: plan.total, none: plan.none, sections: plan.sections.map((s) => ({ name: s.name, words: s.words, why: s.why })) };
}

// A section may grow once, by at most half its budget, and only where a reviewer found something missing.
function grantsOf(plan, asked, blocking, grown) {
  const grants = [];
  for (const ask of asked) {
    const section = plan.sections.find((s) => norm(s.name) === norm(ask.section));
    if (!section || grown.some((g) => g.section === section.name) || grants.some((g) => g.section === section.name)) continue;
    if (!blocking.some((f) => f.kind === "missing" && norm(f.section) === norm(section.name))) continue;
    const words = Math.min(round10(ask.words), round10(section.words / 2));
    if (words > 0) grants.push({ section: section.name, words, why: ask.why });
  }
  return grants;
}

function withGrant(plan, grant) {
  const sections = plan.sections.map((s) => (s.name === grant.section ? { ...s, words: s.words + grant.words } : s));
  return { ...plan, sections, total: plan.total + grant.words };
}

async function gated(max, attempt, problemsOf) {
  let note = "";
  for (let i = 0; i < max; i++) {
    const value = await attempt(note);
    const problems = problemsOf(value);
    if (!problems.length) return value;
    note = "Fix these before anything else:\n- " + problems.join("\n- ");
  }
  throw new Error("Gate still failing after " + max + " tries.\n" + note);
}

function discoverProblems(found) {
  return [
    ...found.facts.filter((f) => !f.source.trim()).map((f) => "fact without source: " + f.claim),
    ...found.numbers.filter((n) => !n.source.trim()).map((n) => "number without source: " + n.what),
    ...found.numbers.filter((n) => !n.limit.trim()).map((n) => "number without what limits it: " + n.what),
    ...found.reuse.filter((r) => !r.where.trim()).map((r) => "reuse candidate without a path: " + r.what),
  ];
}

const SOLUTION_WORDS = /\b(we will|we should|we propose|the solution|should be replaced|switch to)\b/i;

function scopeProblems(s) {
  return [
    SOLUTION_WORDS.test(s.problem) ? "the problem names a solution" : "",
    s.goals.length ? "" : "no goals",
    s.non_goals.length ? "" : "no non-goals",
    s.success.length ? "" : "no success measures",
    ...s.success.filter((m) => !m.target.trim()).map((m) => "success measure without target: " + m.measure),
  ].filter(Boolean);
}

function scopeText(s) {
  const list = (items) => items.map((x) => "  - " + x).join("\n");
  const open = s.open?.length ? "\nOpen, not needed to agree on this scope:\n" + list(s.open) : "";
  return s.problem + "\nGoals:\n" + list(s.goals) + "\nNon-goals:\n" + list(s.non_goals) + "\nSuccess:\n" + list(s.success.map((m) => m.measure + ": " + m.target)) + open;
}

function optionsProblems(o) {
  const names = o.options.map((x) => norm(x.name));
  return [
    o.options.length >= 2 ? "" : "fewer than two options",
    o.options.length <= 4 ? "" : "more than four options: merge or drop",
    new Set(names).size === names.length ? "" : "two options share a name",
    o.options.some((x) => x.name === o.recommended) ? "" : "recommended must be exactly one of the option names",
    ...o.options.filter((x) => !x.cons.length).map((x) => "option without a downside: " + x.name),
  ].filter(Boolean);
}

/** What a failed check said; a crash says it on stderr. */
function checkProblems(result) {
  return result.stdout.trim() || result.stderr.trim().slice(-1500) || "the check exited with code " + result.code + " and said nothing";
}

/** The short hash git prints as "[main 1a2b3c4] subject". */
function commitOf(result) {
  return /^\[[^\]]*?([0-9a-f]{7,})\]/m.exec(result.stdout)?.[1] ?? "";
}

function freeName(base, listing) {
  const taken = new Set(listing.split("\n").map((line) => line.trim()));
  for (let i = 1; i < 100; i++) {
    const name = i === 1 ? base : base + "-" + i;
    if (!taken.has(name + ".md")) return name;
  }
  throw new Error("no free file name for " + base);
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "design";
}

function norm(name) {
  return name.replace(/^#+\s*/, "").trim().toLowerCase();
}

function round10(value) {
  return Math.round(value / 10) * 10;
}
