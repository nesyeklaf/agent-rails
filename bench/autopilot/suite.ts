// The bench's rules in code: the registered suite (suite.json) and the fixture a run starts from.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** A registered task: one of the suite's categories, or a holdout, whose rail and check stay unchanged and which is not in the claim. */
export type SuiteTask = { name: string; category?: string; holdout?: boolean };
/** A result file left out of the medians and the savings: its path under the results folder next to suite.json, and why. */
export type ExcludedRun = { file: string; reason: string };
/** The registered suite: only runs on `model` at `thinking` count towards the claim. */
export type Suite = { model: string; thinking: string; categories: string[]; tasks: SuiteTask[]; excluded?: ExcludedRun[] };

export function loadSuite(file: string): Suite {
	const suite = JSON.parse(readFileSync(file, "utf8")) as Suite;
	if (typeof suite.model !== "string" || typeof suite.thinking !== "string") throw new Error(`${file}: model and thinking are required`);
	for (const task of suite.tasks) {
		if (!task.holdout && !suite.categories.includes(task.category ?? "")) throw new Error(`${file}: task ${task.name} is in none of the categories`);
	}
	for (const run of suite.excluded ?? []) {
		if (!existsSync(join(dirname(file), "results", run.file))) throw new Error(`${file}: excluded run ${run.file} does not exist under results/`);
	}
	return suite;
}

/** The fixture folder a run copies: `fixture-<letter>` with --fixture; without it B (`fixture-b`), the held-out fixture runs
 * use, or the one `fixture` of a task without held-out fixtures. */
export function chooseFixture(taskDir: string, letter?: string): string {
	if (letter !== undefined) {
		const dir = `fixture-${letter}`;
		if (!existsSync(join(taskDir, dir))) throw new Error(`--fixture ${letter}: ${join(taskDir, dir)} does not exist`);
		return dir;
	}
	const dir = ["fixture-b", "fixture"].find((name) => existsSync(join(taskDir, name)));
	if (!dir) throw new Error(`${taskDir} has neither fixture-b/ nor fixture/`);
	return dir;
}
