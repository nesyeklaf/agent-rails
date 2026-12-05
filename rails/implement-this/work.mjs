// The implement-this rail's git and file work, run as its run stations in the project folder:
//   setup <slug> [check]        branch off the default branch if needed, notes folder, 00-setup.md, JSON on stdout
//   add <slug> <id>...          one worktree and branch per task, 03-worktrees.md
//   merge <slug> <id>...        merge each task branch into the current branch, 05-merge.md and merge.diff
//   check <slug> <n> <command>  run the check command, 06-check-<n>.md, exit code of the command
//   note <path> <heading>...    a station's note exists and has its sections; the problems on stdout
//   cleanup <slug> <id>...      remove the worktrees and the merged task branches, 10-cleanup.md
// Notes and worktrees live in .rails/implement/<slug>/, which .git/info/exclude keeps out of git.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [command, ...args] = process.argv.slice(2);
const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...a) => spawnSync("git", a, { encoding: "utf8" });
const dirOf = (slug) => join(".rails", "implement", slug);
const stateOf = (slug) => JSON.parse(readFileSync(join(dirOf(slug), "state.json"), "utf8"));
const branchOf = (slug, id) => `rail/${slug}/${id}`;
const treeOf = (slug, id) => join(dirOf(slug), "worktrees", id);
const md = (title, sections) => `# ${title}\n\n${Object.entries(sections).map(([h, body]) => `## ${h}\n\n${String(body).trim() || "None."}\n`).join("\n")}`;
const list = (items) => items.map((i) => `- ${i}`).join("\n");

function defaultBranch() {
	const head = tryGit("symbolic-ref", "--short", "refs/remotes/origin/HEAD");
	if (head.status === 0) return head.stdout.trim().replace(/^origin\//, "");
	for (const name of ["main", "master"]) if (tryGit("rev-parse", "--verify", "-q", name).status === 0) return name;
	return "main";
}

if (command === "setup") {
	const [slug, check = ""] = args;
	git("rev-parse", "--show-toplevel");
	const dir = dirOf(slug);
	mkdirSync(dir, { recursive: true });
	const exclude = git("rev-parse", "--git-path", "info/exclude");
	const excluded = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
	if (!excluded.split("\n").includes(".rails/")) appendFileSync(exclude, `${excluded.endsWith("\n") || !excluded ? "" : "\n"}.rails/\n`);
	const dirty = git("status", "--porcelain").split("\n").filter(Boolean);
	const main = defaultBranch();
	let branch = tryGit("symbolic-ref", "--short", "HEAD").stdout.trim();
	const created = !branch || branch === main;
	if (created) {
		branch = `implement/${slug}`;
		git("switch", "-c", branch);
	}
	const base = git("rev-parse", "HEAD");
	const state = { slug, branch, base, defaultBranch: main, dirty, check, notes: dir };
	writeFileSync(join(dir, "state.json"), `${JSON.stringify(state, null, 2)}\n`);
	writeFileSync(
		join(dir, "00-setup.md"),
		md(`Setup: ${slug}`, {
			Branch: `${branch}${created ? ` (new, off ${main})` : ""}; the default branch is ${main}. Task branches start at ${base}.`,
			"Uncommitted changes": dirty.length ? `These are not in the task worktrees, which start from the last commit:\n\n${list(dirty)}` : "",
			Check: check ? `\`${check}\`, given by the owner.` : "Not given: the plan proposes one and the owner approves it.",
			Notes: `Every station writes its note into ${dir}/. They stay after the journey; git ignores the folder.`,
		}),
	);
	process.stdout.write(JSON.stringify(state));
} else if (command === "add") {
	const [slug, ...ids] = args;
	const { base } = stateOf(slug);
	const trees = [];
	for (const id of ids) {
		const path = treeOf(slug, id);
		if (!existsSync(path)) git("worktree", "add", "-q", "-b", branchOf(slug, id), path, base);
		// Dependencies are shared, not installed again: a worktree's checks run as the project's do.
		if (existsSync("node_modules") && !existsSync(join(path, "node_modules"))) symlinkSync(join(process.cwd(), "node_modules"), join(path, "node_modules"));
		trees.push({ id, path, branch: branchOf(slug, id) });
	}
	writeFileSync(
		join(dirOf(slug), "03-worktrees.md"),
		md("Worktrees", {
			Tasks: trees.map((t) => `- ${t.id}: ${t.path} on branch ${t.branch}`).join("\n"),
			Base: `Each starts at ${base}. node_modules is linked from the project when it has one.`,
		}),
	);
	process.stdout.write(JSON.stringify({ worktrees: trees }));
} else if (command === "merge") {
	const [slug, ...ids] = args;
	const { base } = stateOf(slug);
	const merged = [];
	const empty = [];
	const conflicts = [];
	for (const id of ids) {
		const branch = branchOf(slug, id);
		if (Number(git("rev-list", "--count", `${base}..${branch}`)) === 0) {
			empty.push(id);
			continue;
		}
		if (tryGit("merge-base", "--is-ancestor", branch, "HEAD").status === 0) {
			merged.push(id);
			continue;
		}
		const ran = tryGit("merge", "--no-ff", "--no-edit", "-m", `Merge task ${id} (implement-this ${slug})`, branch);
		if (ran.status === 0) merged.push(id);
		else {
			const files = git("diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean);
			tryGit("merge", "--abort");
			conflicts.push({ id, files, error: (ran.stderr || ran.stdout).trim().split("\n").slice(-3).join(" ") });
		}
	}
	const diff = tryGit("diff", `${base}..HEAD`).stdout;
	writeFileSync(join(dirOf(slug), "merge.diff"), diff);
	writeFileSync(
		join(dirOf(slug), "05-merge.md"),
		md("Merge", {
			Merged: list(merged.map((id) => `${id} (${branchOf(slug, id)})`)),
			"Not merged": list([...empty.map((id) => `${id}: no commits on ${branchOf(slug, id)}`), ...conflicts.map((c) => `${c.id}: conflicts in ${c.files.join(", ") || "?"} (${c.error})`)]),
			Diff: `The whole change since ${base} is in ${join(dirOf(slug), "merge.diff")}.\n\n\`\`\`\n${tryGit("diff", "--stat", `${base}..HEAD`).stdout.trim()}\n\`\`\``,
		}),
	);
	process.stdout.write(JSON.stringify({ merged, empty, conflicts }));
} else if (command === "check") {
	const [slug, n, check] = args;
	const ran = spawnSync("sh", ["-c", check], { encoding: "utf8", maxBuffer: 1 << 26 });
	const output = `${ran.stdout ?? ""}${ran.stderr ?? ""}`.trim().split("\n").slice(-150).join("\n");
	writeFileSync(
		join(dirOf(slug), `06-check-${n}.md`),
		md(`Check ${n}`, { Command: `\`${check}\``, Result: ran.status === 0 ? "passed (exit 0)" : `failed (exit ${ran.status})`, Output: `\`\`\`\n${output}\n\`\`\`` }),
	);
	process.stdout.write(output.slice(-4000));
	process.exitCode = ran.status ?? 1;
} else if (command === "note") {
	const [path, ...headings] = args;
	const problems = [];
	if (!existsSync(path)) problems.push(`${path} does not exist: write it`);
	else {
		const text = readFileSync(path, "utf8");
		if (text.trim().length < 200) problems.push(`${path} is nearly empty: it is all the next station gets`);
		const has = new Set([...text.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1].toLowerCase()));
		for (const h of headings) if (!has.has(h.toLowerCase())) problems.push(`${path} lacks the section "## ${h}"`);
	}
	process.stdout.write(problems.join("\n"));
	process.exitCode = problems.length ? 1 : 0;
} else if (command === "cleanup") {
	const [slug, ...ids] = args;
	const done = [];
	for (const id of ids) {
		const path = treeOf(slug, id);
		const branch = branchOf(slug, id);
		if (existsSync(path)) tryGit("worktree", "remove", "--force", path);
		const deleted = tryGit("branch", "-d", branch).status === 0;
		done.push(`${id}: worktree removed, branch ${deleted ? "deleted (merged)" : `kept (${branch} is not merged)`}`);
	}
	tryGit("worktree", "prune");
	writeFileSync(join(dirOf(slug), "10-cleanup.md"), md("Cleanup", { Worktrees: list(done), Notes: `The notes stay in ${dirOf(slug)}.` }));
	process.stdout.write(done.join("\n"));
} else {
	process.stderr.write(`work.mjs: unknown command ${command}\n`);
	process.exitCode = 2;
}
