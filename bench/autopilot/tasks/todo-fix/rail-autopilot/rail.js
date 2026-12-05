// Rail: todo-fix, the autopilot tracer. Code finds the TODOs with grep; the model only classifies them, fixes them
// and reviews the fix. Same input, question and check as the plain rail next to it.
export default rail({
	description: "Find the TODOs under a path with grep, classify them, ask the owner whether to fix them, fix them and review the fix.",
	input: { path: "text" },
	stations: {
		find: tool("grep"),
		classify: think("classify", { output: { todos: [{ file: "text", line: "number", text: "text", kind: "bug | feature | cleanup" }] } }),
		confirm: ask("Fix these TODOs?"),
		fix: drive("fix", { tools: ["read", "edit"], output: { fixed: "number", summary: "text" } }),
		review: spawn("review", { tools: ["read", "grep", "find", "ls"], output: { findings: [{ file: "text", claim: "text", severity: "blocker | minor" }] } }),
	},
	async run(j, input) {
		const found = await j.tool("find", { pattern: "TODO", path: input.path });
		if (!found.ok) throw new Error(`grep failed: ${found.text}`);
		// grep answers "<file relative to path>:<line>: <text>" per match.
		const dir = input.path.replace(/\/+$/, "");
		const hits = found.text
			.split("\n")
			.map((line) => /^(.+?):(\d+): (.*)$/.exec(line))
			.filter((match) => match !== null)
			.map((match) => `${dir}/${match[1]}:${match[2]} ${match[3].trim()}`);
		if (!hits.length) return { fixed: 0, summary: "no TODOs", findings: [] };
		const { todos } = await j.think("classify", { todos: hits.join("\n") });
		const list = todos.map((t) => `${t.file}:${t.line} [${t.kind}] ${t.text}`).join("\n");
		const answer = await j.ask("confirm", {
			text: `Fix these TODOs?\n${list}`,
			choices: [
				{ label: "Fix all", description: "fix every TODO listed" },
				{ label: "Stop", description: "fix nothing" },
			],
		});
		if (answer === "Stop") return { fixed: 0, summary: "stopped by the owner", findings: [] };
		const fixed = await j.drive("fix", { todos: list });
		const review = await j.spawn("review", { todos: list, summary: fixed.summary });
		return { fixed: fixed.fixed, summary: fixed.summary, findings: review.findings };
	},
});
