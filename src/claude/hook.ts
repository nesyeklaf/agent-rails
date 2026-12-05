// Entry point of every Claude Code hook of the rails plugin: reads the hook input, answers on stdout.
// Usage: node --experimental-strip-types src/claude/hook.ts pre|stop|prompt|session|view|attach|asking|answer|spawns|spawned|spawn-done|native
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { agents, answer, type Env, failed, handle, view } from "./host.ts";

// Checked before stdin is read: a mistyped command gets a usage line, not a confusing message from deep inside.
const commands = ["pre", "stop", "prompt", "session", "view", "attach", "asking", "answer", "spawns", "spawned", "spawn-done", "native"] as const;
if (!(commands as readonly string[]).includes(process.argv[2] ?? "")) {
	process.stderr.write(`rails: unknown command ${JSON.stringify(process.argv[2] ?? "")}; usage: hook.ts ${commands.join("|")}\n`);
	process.exit(2);
}
const event = process.argv[2] as (typeof commands)[number];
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

const env: Env = {
	project: process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd(),
	pluginRoot,
	dataDir,
	home: homedir(),
	claude: process.env.RAILS_CLAUDE_COMMAND ?? "claude",
	trace,
};

if (event === "spawns" || event === "spawned" || event === "spawn-done" || event === "native") {
	try {
		process.stdout.write(JSON.stringify(await agents(input, env, event)));
	} catch (error) {
		process.stderr.write(`rails: ${(error as Error).message}`);
		process.exitCode = 1;
	}
} else if (event === "view" || event === "attach" || event === "asking" || event === "answer") {
	// The rails-ui module reads this; a failure is its to show, so it goes to stderr with a non-zero exit.
	try {
		process.stdout.write(JSON.stringify(event === "answer" ? answer(input, env) : await view(input, env, event)));
	} catch (error) {
		process.stderr.write(`rails: ${(error as Error).message}`);
		process.exitCode = 1;
	}
} else
	try {
		const output = await handle(event, input, env);
		if (output) process.stdout.write(JSON.stringify(output));
	} catch (error) {
		trace?.(`error ${(error as Error).stack?.split("\n").slice(0, 3).join(" | ")}`);
		// A hook that fails would end the turn without a word; the owner sees why instead, and the guard denies the call.
		process.stdout.write(JSON.stringify(failed(event, input, env, error as Error)));
	}
