// Rail: rfc-discovery. The discovery step of the rfc rail on its own: sourced facts and numbers for one question.
// A plain drive rail for the bench.
export default rail({
	description: "Collect the sourced facts, numbers, constraints and stakeholders a decider needs for one RFC question, reading only.",
	input: { question: "text" },
	stations: {
		discover: drive("discover", {
			tools: ["read", "bash"],
			output: {
				facts: [{ claim: "text", source: "text" }],
				numbers: [{ what: "text", value: "text", source: "text", limit: "text" }],
				constraints: "text[]",
				stakeholders: "text[]",
			},
		}),
	},
	async run(j, input) {
		return j.drive("discover", { question: input.question });
	},
});
