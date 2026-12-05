// The bench's rules in code: the registered suite (suite.json) and the fixture a run starts from.
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, posix } from "node:path";

/** A registered task: one of the suite's categories, or a holdout, whose rail and check stay unchanged and which is not in
 * the claim. An earlier task (benched before the suite) keeps its category but is outside the claim too. `fixture` is the
 * fixture folder whose runs count; loadSuite fills it in: fixture-b, or `fixture` for a task folder with only that one. */
export type SuiteTask = { name: string; category?: string; holdout?: boolean; earlier?: boolean; fixture?: string };
/** A result file left out of the medians and the savings: its path under the results folder next to suite.json, and why. */
export type ExcludedRun = { file: string; reason: string };
/** The registered suite: only runs on `model` at `thinking` count towards the claim. */
export type Suite = { model: string; thinking: string; categories: string[]; tasks: SuiteTask[]; excluded?: ExcludedRun[] };

/** A result file's path under results/, one spelling per file: parts joined by /, without ./ or ..; undefined when it
 * leaves results/. */
export function resultPath(file: string): string | undefined {
	const path = posix.normalize(file.replaceAll("\\", "/"));
	return isAbsolute(path) || path === ".." || path.startsWith("../") ? undefined : path;
}

export function loadSuite(file: string): Suite {
	const suite = JSON.parse(readFileSync(file, "utf8")) as Suite;
	if (typeof suite.model !== "string" || typeof suite.thinking !== "string") throw new Error(`${file}: model and thinking are required`);
	const tasks = join(dirname(file), "tasks");
	for (const task of suite.tasks) {
		if (!task.holdout && !suite.categories.includes(task.category ?? "")) throw new Error(`${file}: task ${task.name} is in none of the categories`);
		task.fixture ??= registeredFixture(join(tasks, task.name));
	}
	for (const run of suite.excluded ?? []) {
		const path = resultPath(run.file);
		if (path === undefined) throw new Error(`${file}: excluded run ${run.file} escapes results/`);
		if (!existsSync(join(dirname(file), "results", path))) throw new Error(`${file}: excluded run ${run.file} does not exist under results/`);
		run.file = path;
	}
	return suite;
}

/** The fixture whose runs count for the claim: B, or the one `fixture` of a task folder without held-out fixtures. */
function registeredFixture(taskDir: string): string {
	const heldOut = ["fixture-a", "fixture-b", "fixture-c"].some((name) => existsSync(join(taskDir, name)));
	return !heldOut && existsSync(join(taskDir, "fixture")) ? "fixture" : "fixture-b";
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
