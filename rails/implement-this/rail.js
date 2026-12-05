// @ts-check
// Rail: implement-this. Takes an idea from brainstorm to pull request in one round:
// brainstorm (parallel subagents) → plan (this session, the owner approves) → implement (one subagent per task, each in
// its own git worktree) → merge into this session's branch → check → review (parallel subagents) → one fix round →
// close (docs, commit, push, PR) → clean up. Every station writes a note into .rails/implement/<slug>/; the note is the
// handoff, so each holds what the next station needs. work.mjs does the git work and proves every note.

const READ = ["read", "grep", "find", "ls"];
const NOTE = [...READ, "write"];
const BUILD = [...READ, "edit", "write", "bash"];
const BRAINSTORM = ["smallest", "sturdy", "user"];
const REVIEW = ["correctness", "fit"];
const MAX_TASKS = 3;

// The sections each station's note must have: work.mjs note checks them.
const SECTIONS = {
	brainstorm: ["Idea", "Options", "Recommendation", "Risks"],
	plan: ["Goal", "Approach", "Tasks", "Check", "Out of scope"],
	implement: ["Task", "Changes", "Commits", "Tests", "Open points"],
	resolve: ["Merges", "Conflicts", "State"],
	review: ["Scope", "Findings", "Verdict"],
	fix: ["Findings handled", "Changes", "Left open"],
	close: ["Pull request", "Docs", "Summary"],
};

const Noted = { note: "text", summary: "text" };
const Plan = { note: "text", summary: "text", tasks: [{ id: "text", title: "text", files: "text[]" }], check: "text" };
const Built = { note: "text", summary: "text", commits: "number" };
const Reviewed = { note: "text", blockers: "number", minors: "number" };
const Closed = { note: "text", pr: "text", summary: "text" };

export default rail({
	description:
		"Implement an idea in one round: parallel subagents brainstorm, this session plans (you approve), subagents implement each task in its own git worktree, the work is merged into this branch, checked, reviewed by subagents and fixed once; then docs, commit, push and a pull request. Every station leaves a note in .rails/implement/<slug>/. For 'implement this', 'build this idea end to end'.",
	modelInvocation: true,
	input: { idea: "text", check: "text?" },
	stations: {
		setup: run(["node", "$rail/work.mjs", "setup"]),
		dirty: ask("Uncommitted changes"),
		brainstorm: spawn("brainstorm", { tools: NOTE, output: Noted }),
		plan: drive("plan", { tools: NOTE, output: Plan }),
		approve: ask("Build this plan?"),
		worktrees: run(["node", "$rail/work.mjs", "add"]),
		implement: spawn("implement", { tools: BUILD, output: Built }),
		merge: run(["node", "$rail/work.mjs", "merge"]),
		resolve: drive("resolve", { tools: BUILD, output: Noted }),
		check: run(["node", "$rail/work.mjs", "check"], { timeout: 900 }),
		review: spawn("review", { tools: NOTE, output: Reviewed }),
		fix: drive("fix", { tools: BUILD, output: Noted }),
		ship: ask("Open the pull request?"),
		close: drive("close", { tools: BUILD, output: Closed }),
		cleanup: run(["node", "$rail/work.mjs", "cleanup"]),
		note: run(["node", "$rail/work.mjs", "note"]),
	},
	async run(j, input) {
		const idea = String(input.idea ?? "").trim();
		if (!idea) return { stopped: "No idea given: start it with /rails:rail implement-this <idea>." };
		const slug = `${await j.today()}-${slugOf(idea)}`;
		const dir = `.rails/implement/${slug}`;
		const path = (name) => `${dir}/${name}.md`;

		const setup = await j.run("setup", [slug, input.check ?? ""]);
		if (!setup.ok) throw new Error(`setup failed: ${(setup.stderr || setup.stdout).slice(-500)}`);
		const env = JSON.parse(setup.stdout);
		if (env.dirty.length) {
			const go = await j.ask("dirty", {
				text: `These changes are not committed, so the task worktrees will not have them:\n${env.dirty.join("\n")}`,
				choices: [
					{ label: "continue", description: "the subagents start from the last commit" },
					{ label: "stop", description: "end here; commit or stash, then start again" },
				],
			});
			if (go === "stop") return { stopped: "uncommitted changes", notes: dir };
		}
		const base = { idea, slug, notes: dir, branch: env.branch };

		// Brainstorm: one subagent per lens, side by side; a note that misses something sends only that lens back.
		const ideas = await parallel(
			j,
			"brainstorm",
			BRAINSTORM.map((lens) => ({ ...base, lens, path: path(`01-brainstorm-${lens}`) })),
		);

		// Plan: this session reads the brainstorm and splits the work into tasks that touch disjoint files.
		const brainstorms = ideas.map((v) => v.note).join(", ");
		let plan;
		let owner = "";
		for (let round = 0; ; round++) {
			plan = await noted(j, "plan", path("02-plan"), (note) => j.drive("plan", { ...base, brainstorms, path: path("02-plan"), check: input.check ?? "", owner, note }), (p) => planProblems(p, input.check));
			const answer = await j.ask("approve", {
				text: [
					plan.summary,
					"",
					...plan.tasks.map((t) => `${t.id}: ${t.title} (${t.files.join(", ")})`),
					"",
					`Check: ${input.check || plan.check}`,
					`The plan: ${plan.note}`,
				].join("\n"),
				choices: [
					{ label: "build", description: "one subagent per task, each in its own worktree" },
					{ label: "change", description: "the plan again, with your note" },
					{ label: "stop", description: "end here; nothing is built" },
				],
				comment: true,
			});
			const { choice, comment } = typeof answer === "string" ? { choice: answer, comment: "" } : answer;
			if (choice === "stop") return { stopped: "plan not approved", notes: dir };
			if (choice === "build") break;
			if (round >= 1) return { stopped: "plan changed twice without approval", notes: dir };
			owner = comment || "The owner asked for changes without a note: make the plan smaller and clearer.";
		}
		const check = String(input.check || plan.check);
		const ids = plan.tasks.map((t) => t.id);

		// Implement: one subagent per task, each in its own worktree and branch, side by side.
		const trees = JSON.parse((await j.run("worktrees", [slug, ...ids])).stdout).worktrees;
		const built = await parallel(
			j,
			"implement",
			plan.tasks.map((task) => {
				const tree = trees.find((t) => t.id === task.id);
				return { ...base, task, plan: plan.note, worktree: tree.path, taskBranch: tree.branch, check, path: path(`04-implement-${task.id}`) };
			}),
		);

		// Merge into this session's branch; what does not merge by itself, this session merges by hand.
		const merge = JSON.parse((await j.run("merge", [slug, ...ids])).stdout);
		if (merge.empty.length || merge.conflicts.length)
			await noted(j, "resolve", path("05-resolve"), (note) =>
				j.drive("resolve", { ...base, merged: path("05-merge"), empty: merge.empty, conflicts: merge.conflicts, trees, path: path("05-resolve"), note }),
			);

		// Check, review, one fix round, check again.
		let checked = await j.run("check", [slug, "1", check]);
		const reviews = await parallel(
			j,
			"review",
			REVIEW.map((lens) => ({ ...base, lens, plan: plan.note, diff: `${dir}/merge.diff`, checked: path("06-check-1"), passed: checked.ok, path: path(`07-review-${lens}`) })),
		);
		const blockers = reviews.reduce((n, r) => n + r.blockers, 0);
		let fixed = false;
		if (blockers || !checked.ok) {
			await noted(j, "fix", path("08-fix"), (note) =>
				j.drive("fix", { ...base, reviews: reviews.map((r) => r.note).join(", "), checked: path("06-check-1"), passed: checked.ok, check, path: path("08-fix"), note }),
			);
			checked = await j.run("check", [slug, "2", check]);
			fixed = true;
		}

		const ship = await j.ask("ship", {
			text: [
				`${ids.length} tasks built and merged into ${env.branch}.`,
				`Check ${checked.ok ? "passes" : "FAILS"}: ${check}`,
				`Review: ${blockers} blockers, ${reviews.reduce((n, r) => n + r.minors, 0)} minor${fixed ? "; one fix round done" : ""}.`,
				`Notes: ${dir}`,
			].join("\n"),
			choices: [
				{ label: "open-pr", description: "docs, commit, push and a pull request" },
				{ label: "stop", description: "keep the branch here; no push" },
			],
		});
		let closed;
		if (ship === "open-pr")
			closed = await noted(j, "close", path("09-close"), (note) =>
				j.drive("close", { ...base, defaultBranch: env.defaultBranch, plan: plan.note, check, passed: checked.ok, path: path("09-close"), note }),
			);
		await j.run("cleanup", [slug, ...ids]);
		return {
			idea,
			branch: env.branch,
			pr: closed?.pr ?? "none",
			check: checked.ok ? "passes" : "fails",
			tasks: built.map((b, i) => ({ id: ids[i], summary: b.summary })),
			notes: dir,
		};
	},
});

/** Runs one station per vars side by side, then proves each note; a lens whose note falls short runs once more alone. */
async function parallel(j, station, all) {
	const values = await Promise.all(all.map((vars) => j.spawn(station, { ...vars, note: "" })));
	// The proofs run after all of them, in order: steps inside Promise.all branches would get their numbers by timing.
	for (let i = 0; i < all.length; i++) {
		let problems = await noteProblems(j, station, all[i].path, values[i]);
		if (!problems.length) continue;
		values[i] = await j.spawn(station, { ...all[i], note: sendBack(problems) });
		problems = await noteProblems(j, station, all[i].path, values[i]);
		if (problems.length) throw new Error(`${station} (${all[i].path}) still falls short:\n- ${problems.join("\n- ")}`);
	}
	return values;
}

/** A drive station whose note the rail proves, sent back once with what is missing. */
async function noted(j, station, path, attempt, extra = () => []) {
	let note = "";
	for (let i = 0; i < 2; i++) {
		const value = await attempt(note);
		const problems = [...extra(value), ...(await noteProblems(j, station, path, value))];
		if (!problems.length) return value;
		note = sendBack(problems);
	}
	throw new Error(`${station} still falls short after 2 tries:\n${note}`);
}

async function noteProblems(j, station, path, value) {
	if (value.note !== path) return [`note: write the note to ${path} and answer with that path (got ${value.note})`];
	const proof = await j.run("note", [path, ...SECTIONS[station]]);
	return proof.ok ? [] : proof.stdout.split("\n").filter(Boolean);
}

function sendBack(problems) {
	return `The rail checked your last answer and sent it back. Fix these, then answer again:\n- ${problems.join("\n- ")}`;
}

function planProblems(p, given) {
	const problems = [];
	if (p.tasks.length < 1 || p.tasks.length > MAX_TASKS) problems.push(`tasks: 1 to ${MAX_TASKS} (got ${p.tasks.length})`);
	const ids = p.tasks.map((t) => t.id);
	for (const id of ids) if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(id)) problems.push(`task id "${id}": lowercase letters, digits and dashes`);
	if (new Set(ids).size !== ids.length) problems.push("task ids must differ");
	const owners = new Map();
	for (const task of p.tasks) {
		if (!task.files.length) problems.push(`task ${task.id}: name the files it touches`);
		for (const file of task.files) {
			if (owners.has(file) && owners.get(file) !== task.id) problems.push(`${file} is in tasks ${owners.get(file)} and ${task.id}: tasks must touch disjoint files, or they conflict at the merge`);
			owners.set(file, task.id);
		}
	}
	if (!given && !String(p.check ?? "").trim()) problems.push("check: name the command that proves the change (tests, typecheck)");
	return problems;
}

function slugOf(text) {
	return (
		text
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.split("-")
			.filter(Boolean)
			.slice(0, 5)
			.join("-") || "change"
	);
}
