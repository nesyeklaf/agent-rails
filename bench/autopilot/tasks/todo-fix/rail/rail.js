// Rail: todo-fix. Finds the TODOs under a path, asks which to fix, fixes them. A plain drive rail for the bench.
export default rail({
	description: "Find the TODOs under a path, ask the owner whether to fix them, fix them and remove the TODO comments.",
	input: { path: "text" },
	stations: {
		find: drive("find", { tools: ["read", "bash"], output: { todos: [{ file: "text", line: "number", text: "text" }] } }),
		confirm: ask("Fix these TODOs?"),
		fix: drive("fix", { tools: ["read", "edit", "write", "bash"], output: { fixed: "number", summary: "text" } }),
	},
	async run(j, input) {
		const found = await j.drive("find", { path: input.path });
		if (!found.todos.length) return { fixed: 0, summary: "no TODOs" };
		const list = found.todos.map((t) => `${t.file}:${t.line} ${t.text}`).join("\n");
		const answer = await j.ask("confirm", {
			text: `Fix these TODOs?\n${list}`,
			choices: [
				{ label: "Fix all", description: "fix every TODO listed" },
				{ label: "Stop", description: "fix nothing" },
			],
		});
		if (answer === "Stop") return { fixed: 0, summary: "stopped by the owner" };
		return j.drive("fix", { todos: list });
	},
});
