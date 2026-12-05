// Rail: timeout-ms. Makes one small change to a codebase and its docs. A plain drive rail for the bench.
export default rail({
	description: "Make one small, described change to the code and its README, then say what changed.",
	input: { change: "text" },
	stations: {
		change: drive("change", { tools: ["read", "edit", "write", "bash"], output: { files: "text[]", summary: "text" } }),
	},
	async run(j, input) {
		return j.drive("change", { change: input.change });
	},
});
