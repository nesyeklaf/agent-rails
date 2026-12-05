// Rail: release-prep, the autopilot tracer. Code runs the tests, finds the TODOs, bumps the version and writes the
// changelog; the model classifies the TODOs and words the changelog (think), fixes the code (drive), and a subagent
// reviews the release (spawn). Same stations, input, question and check as the plain rail next to it, plus
// writeChangelog: the tool edit that puts the changelog text in place, which costs no model tokens.
export default rail({
	description: "Prepare a release: fix the failing tests, handle the TODOs under src/, ask the owner, bump the version, write the changelog and review the changes.",
	input: { version: "text" },
	stations: {
		test: tool("bash"),
		fixTests: drive("fixTests", { tools: ["read", "edit", "bash"], output: { fixes: [{ file: "text", change: "text" }] } }),
		todos: tool("grep"),
		classify: think("classify", { output: { todos: [{ file: "text", line: "number", text: "text", kind: "bug | feature | cleanup" }] } }),
		confirm: ask("Release this version?"),
		fixTodos: drive("fixTodos", { tools: ["read", "edit"], output: { done: [{ file: "text", change: "text" }] } }),
		retest: tool("bash"),
		bump: tool("bash"),
		changelog: think("changelog", { output: { lines: "text[]" } }),
		writeChangelog: tool("edit"),
		review: spawn("review", { tools: ["read", "grep", "find", "ls"], output: { findings: [{ file: "text", claim: "text", severity: "blocker | minor" }] } }),
	},
	async run(j, input) {
		const version = input.version;
		// The version goes into a shell command below: only digits and dots.
		if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`not a version: ${version}`);
		// node --test ends with "✖ failing tests:" and each failure's message when a test fails.
		const failuresOf = (run) => (run.ok ? "" : run.text.slice(Math.max(0, run.text.indexOf("✖ failing tests:"))).slice(-6000));

		const tested = await j.tool("test", { command: "node --test" });
		const fixes = tested.ok ? [] : (await j.drive("fixTests", { failures: failuresOf(tested) })).fixes;

		const found = await j.tool("todos", { pattern: "TODO", path: "src" });
		// grep answers "<file relative to path>:<line>: <text>" per match, and an error text when nothing matches.
		const hits = found.text
			.split("\n")
			.map((line) => /^(.+?):(\d+): (.*)$/.exec(line))
			.filter((match) => match !== null)
			.map((match) => `src/${match[1]}:${match[2]} ${match[3].trim()}`);
		const todos = hits.length ? (await j.think("classify", { todos: hits.join("\n") })).todos : [];
		const list = todos.map((t) => `${t.file}:${t.line} [${t.kind}] ${t.text}`).join("\n");

		const answer = await j.ask("confirm", {
			text: [`Release ${version}?`, "", "Fixed for the failing tests:", ...fixes.map((f) => `- ${f.file}: ${f.change}`), "", "TODOs to do before the release:", list].join("\n"),
			choices: [
				{ label: "Release", description: `do the TODOs, bump to ${version}, write the changelog` },
				{ label: "Stop", description: "release nothing" },
			],
		});
		if (answer === "Stop") return { released: false };

		let done = todos.length ? (await j.drive("fixTodos", { todos: list, note: "" })).done : [];
		let retest = await j.tool("retest", { command: "node --test" });
		if (!retest.ok) {
			done = (await j.drive("fixTodos", { todos: list, note: `\nThe tests fail after these changes; fix the code, not the tests:\n${failuresOf(retest)}\n` })).done;
			retest = await j.tool("retest", { command: "node --test" });
			if (!retest.ok) throw new Error(`the tests still fail after fixTodos ran twice:\n${failuresOf(retest)}`);
		}

		// sed does not fail when nothing matches, so grep checks that both files now say the version.
		const bumped = await j.tool("bump", {
			command: [
				`sed -i -E 's/"version": "[^"]*"/"version": "${version}"/' package.json`,
				`sed -i -E 's/^export const VERSION = "[^"]*";/export const VERSION = "${version}";/' src/version.js`,
				`grep -q '"version": "${version}"' package.json`,
				`grep -q 'export const VERSION = "${version}";' src/version.js`,
			].join(" && "),
		});
		if (!bumped.ok) throw new Error(`bump failed: ${bumped.text}`);

		const changed = [...fixes, ...done];
		const changes = changed.map((c) => `- ${c.file}: ${c.change}`).join("\n");
		const { lines } = await j.think("changelog", { version, changes });
		if (!lines.length) throw new Error("the changelog station wrote no lines");
		const section = `## Unreleased\n\n## ${version}\n\n${lines.map((line) => `- ${line.replace(/^-\s*/, "")}`).join("\n")}\n`;
		const written = await j.tool("writeChangelog", { path: "CHANGELOG.md", edits: [{ oldText: "## Unreleased\n", newText: section }] });
		if (!written.ok) throw new Error(`writing CHANGELOG.md failed: ${written.text}`);

		const review = await j.spawn("review", { version, changes });
		return { released: true, version, changes: changed, findings: review.findings };
	},
});
