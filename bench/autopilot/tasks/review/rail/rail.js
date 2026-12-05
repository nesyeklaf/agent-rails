// Rail: review. Reviews one change for bugs and reports them by file and line. A plain drive rail for the bench.
export default rail({
	description: "Review the change in a diff file for bugs; report each by file, line and what goes wrong. Reads only.",
	input: { diff: "text" },
	stations: {
		review: drive("review", { tools: ["read", "bash"], output: { findings: [{ file: "text", line: "number", problem: "text" }] } }),
	},
	async run(j, input) {
		return j.drive("review", { diff: input.diff });
	},
});
