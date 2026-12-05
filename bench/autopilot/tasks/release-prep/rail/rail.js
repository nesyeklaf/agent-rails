// Rail: release-prep. Gets a package ready to ship a version: fixes the failing tests, handles the TODOs under src/,
// asks before releasing, bumps the version, writes the changelog and reviews the changes. A plain drive rail for the bench.
export default rail({
	description: "Prepare a release: fix the failing tests, handle the TODOs under src/, ask the owner, bump the version, write the changelog and review the changes.",
	input: { version: "text" },
	stations: {
		test: drive("test", { tools: ["bash"], output: { failures: [{ test: "text", file: "text", error: "text" }] } }),
		fixTests: drive("fixTests", { tools: ["read", "edit", "bash"], output: { fixes: [{ file: "text", change: "text" }] } }),
		todos: drive("todos", { tools: ["read", "bash"], output: { todos: [{ file: "text", line: "number", text: "text" }] } }),
		classify: drive("classify", { tools: ["read"], output: { todos: [{ file: "text", line: "number", text: "text", kind: "bug | feature | cleanup" }] } }),
		confirm: ask("Release this version?"),
		fixTodos: drive("fixTodos", { tools: ["read", "edit"], output: { done: [{ file: "text", change: "text" }] } }),
		retest: drive("retest", { tools: ["bash"], output: { passed: "bool", failures: "text" } }),
		bump: drive("bump", { tools: ["read", "edit"] }),
		changelog: drive("changelog", { tools: ["read", "edit"] }),
		review: drive("review", { tools: ["read"], output: { findings: [{ file: "text", claim: "text", severity: "blocker | minor" }] } }),
	},
	async run(j, input) {
		const tested = await j.drive("test");
		const fixes = tested.failures.length
			? (await j.drive("fixTests", { failures: tested.failures.map((f) => `- ${f.test} (${f.file}): ${f.error}`).join("\n") })).fixes
			: [];
		const found = await j.drive("todos");
		const todos = found.todos.length
			? (await j.drive("classify", { todos: found.todos.map((t) => `${t.file}:${t.line} ${t.text}`).join("\n") })).todos
			: [];
		const list = todos.map((t) => `${t.file}:${t.line} [${t.kind}] ${t.text}`).join("\n");
		const answer = await j.ask("confirm", {
			text: [`Release ${input.version}?`, "", "Fixed for the failing tests:", ...fixes.map((f) => `- ${f.file}: ${f.change}`), "", "TODOs to do before the release:", list].join("\n"),
			choices: [
				{ label: "Release", description: `do the TODOs, bump to ${input.version}, write the changelog` },
				{ label: "Stop", description: "release nothing" },
			],
		});
		if (answer === "Stop") return { released: false };
		let done = todos.length ? (await j.drive("fixTodos", { todos: list, note: "" })).done : [];
		let retest = await j.drive("retest");
		if (!retest.passed) {
			done = (await j.drive("fixTodos", { todos: list, note: `\nThe tests fail after these changes; fix the code, not the tests:\n${retest.failures}\n` })).done;
			retest = await j.drive("retest");
			if (!retest.passed) throw new Error(`the tests still fail after fixTodos ran twice:\n${retest.failures}`);
		}
		await j.drive("bump", { version: input.version });
		const changes = [...fixes, ...done].map((c) => `- ${c.file}: ${c.change}`).join("\n");
		await j.drive("changelog", { version: input.version, changes });
		const review = await j.drive("review", { version: input.version, changes });
		return { released: true, version: input.version, changes: [...fixes, ...done], findings: review.findings };
	},
});
