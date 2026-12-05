// The bench's rules in code: the fixture a run starts from.
import { existsSync } from "node:fs";
import { join } from "node:path";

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
