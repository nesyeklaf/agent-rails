// Rail: slug-tests. Writes the missing tests for one module. A plain drive rail for the bench.
export default rail({
	description: "Write tests for an untested module with node:test, run them and make them pass without changing the module.",
	input: { target: "text" },
	stations: {
		tests: drive("tests", { tools: ["read", "edit", "write", "bash"], output: { file: "text", cases: "number" } }),
	},
	async run(j, input) {
		return j.drive("tests", { target: input.target });
	},
});
