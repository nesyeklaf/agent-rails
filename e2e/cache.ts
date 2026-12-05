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

function systemText(body: Body): string {
	const first = body.messages[0] as { content?: unknown };
	return typeof first.content === "string" ? first.content : JSON.stringify(first.content);
}

export function additions(without: Body, withRails: Body): { tools: string[]; lines: string[]; removedLines: string[]; otherKeys: string[] } {
	const names = (body: Body) => (body.tools ?? []).map((tool) => (tool as { function: { name: string } }).function.name);
	const tools = names(withRails).filter((name) => !names(without).includes(name));
	const sameTools = (without.tools ?? []).every((tool) => JSON.stringify(withRails.tools ?? []).includes(JSON.stringify(tool)));
	const before = systemText(without).split("\n");
	const after = systemText(withRails).split("\n");
	const lines: string[] = [];
	let i = 0;
	for (const line of after) {
		if (i < before.length && line === before[i]) i++;
		else lines.push(line);
	}
	const removedLines = before.slice(i);
	const otherKeys = Object.keys({ ...without, ...withRails }).filter(
		(key) => key !== "messages" && key !== "tools" && JSON.stringify(without[key]) !== JSON.stringify(withRails[key]),
	);
	if (!sameTools) otherKeys.push("tools: an existing tool changed");
	if (JSON.stringify(without.messages.slice(1)) !== JSON.stringify(withRails.messages.slice(1))) otherKeys.push("messages after the system prompt");
	return { tools, lines, removedLines, otherKeys };
}

export async function compareInstalled(): Promise<ReturnType<typeof additions>> {
	return additions(await onePrompt(false), await onePrompt(true));
}

if (process.argv[1]?.endsWith("cache.ts")) {
	const added = await compareInstalled();
	console.log(`installing adds the tools ${added.tools.join(", ")} and ${added.lines.length} system prompt lines; it removes or changes nothing else`);
	assert.deepEqual(added.tools.sort(), ["rail_board", "rail_step", "rail_submit"]);
	assert.deepEqual(added.removedLines, []);
	assert.deepEqual(added.otherKeys, []);
	assert.ok(added.lines.includes("<rails>") && added.lines.some((line) => line.includes("docs/authoring.md")), "the rails section with the path to the guide is in the prompt");
	console.log(added.lines.filter((line) => line.startsWith("<rails>") || line.startsWith("- ") || line.startsWith("agent-rails") || line === "</rails>").join("\n"));
}
