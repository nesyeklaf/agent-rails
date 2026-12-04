// Entry point of every Claude Code hook of the rails plugin: reads the hook input, answers on stdout.
// Usage: node --experimental-strip-types src/claude/hook.ts pre|stop|prompt|session
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type HookEvent, handle } from "./host.ts";

const event = process.argv[2] as HookEvent;
// A spawn station's subagent runs with this plugin's hooks off, also when the plugin is installed for the user.
if (process.env.RAILS_CLAUDE_CHILD) process.exit(0);

const input = JSON.parse(readFileSync(0, "utf8"));
const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT ?? resolve(fileURLToPath(new URL("../..", import.meta.url)));
const dataDir = process.env.CLAUDE_PLUGIN_DATA ?? join(homedir(), ".claude", "agent-rails");
const trace = process.env.RAILS_TRACE
	? (line: string) => {
			mkdirSync(dataDir, { recursive: true });
			appendFileSync(join(dataDir, "trace.log"), `${new Date().toISOString()} ${String(input.session_id).slice(0, 8)} ${event} ${line}\n`);
		}
	: undefined;

try {
	const output = await handle(event, input, {
		project: process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd(),
		pluginRoot,
		dataDir,
		home: homedir(),
		claude: process.env.RAILS_CLAUDE_COMMAND ?? "claude",
		trace,
	});
	if (output) process.stdout.write(JSON.stringify(output));
} catch (error) {
	trace?.(`error ${(error as Error).stack?.split("\n").slice(0, 3).join(" | ")}`);
	// A hook that fails would end the turn without a word; the owner sees why instead.
	process.stdout.write(JSON.stringify({ systemMessage: `rails: ${(error as Error).message}` }));
}
