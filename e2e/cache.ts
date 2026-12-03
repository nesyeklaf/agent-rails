import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startMock } from "./mock-model.ts";

export const ROOT = join(import.meta.dirname, "..");
export const PI_CLI = process.env.PI_CLI ?? join(ROOT, "..", "pi-env", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "cli.js");

export type Body = { messages: { role: string }[]; tools?: unknown[] } & Record<string, unknown>;

const base = mkdtempSync(join(tmpdir(), "rails-cache-"));
const work = join(base, "work");
mkdirSync(work, { recursive: true });
execFileSync("git", ["init", "-q", work]);
let runs = 0;

async function onePrompt(withExtension: boolean, env: Record<string, string> = {}): Promise<Body> {
	return firstRequest({ work, agent: join(base, "agent"), withExtension, env });
}

export async function firstRequest(options: { work: string; agent: string; withExtension: boolean; env?: Record<string, string> }): Promise<Body> {
	const { work, agent, withExtension, env = {} } = options;
	mkdirSync(agent, { recursive: true });
	const log = join(base, `model-${runs++}.jsonl`);
	const mock = await startMock(log);
	writeFileSync(
		join(agent, "models.json"),
		JSON.stringify({
			providers: {
				mock: {
					baseUrl: `http://127.0.0.1:${mock.port}/v1`,
					api: "openai-completions",
					apiKey: "mock",
					models: [{ id: "scripted", name: "scripted", contextWindow: 128000, maxTokens: 4096, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
				},
			},
		}),
	);
	const args = [PI_CLI, "--mode", "json", "-p", "--no-session", "--model", "mock/scripted", ...(withExtension ? ["-e", join(ROOT, "src", "index.ts")] : []), "hello"];
	await new Promise<void>((resolve, reject) => {
		const child = spawn(process.execPath, args, { cwd: work, env: { ...process.env, PI_CODING_AGENT_DIR: agent, PI_OFFLINE: "1", ...env }, stdio: ["ignore", "pipe", "pipe"] });
		let stderr = "";
		child.stderr.on("data", (d: Buffer) => (stderr += d));
		child.stdout.on("data", () => {});
		child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`pi exited ${code}: ${stderr}`))));
	});
	mock.close();
	const [first] = readFileSync(`${log}.full`, "utf8").trim().split("\n").map((line) => JSON.parse(line).body as Body);
	return first;
}

function describeDiff(a: unknown, b: unknown, at = "request"): string[] {
	if (JSON.stringify(a) === JSON.stringify(b)) return [];
	if (a && b && typeof a === "object" && typeof b === "object") {
		const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
		return [...keys].flatMap((key) => describeDiff((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${at}.${key}`));
	}
	return [`${at}: ${JSON.stringify(a)?.slice(0, 120)} → ${JSON.stringify(b)?.slice(0, 120)}`];
}

export async function compareInstalled(env: Record<string, string> = {}): Promise<string[]> {
	const without = await onePrompt(false);
	const withRails = await onePrompt(true, env);
	return describeDiff(without, withRails);
}

if (import.meta.main ?? process.argv[1]?.endsWith("cache.ts")) {
	const diff = await compareInstalled();
	console.log(diff.length ? `differs from not installed:\n${diff.join("\n")}` : "first request: byte-identical with and without pi-rails");
	const agentTool = await compareInstalled({ RAILS_AGENT: "1" });
	console.log(`with RAILS_AGENT=1: ${agentTool.length} differences (expected: the rail_board tool and its prompt lines)`);
	assert.deepEqual(diff, []);
}
