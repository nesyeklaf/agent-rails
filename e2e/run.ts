import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Body, firstRequest } from "./cache.ts";
import { startMock } from "./mock-model.ts";

const ROOT = join(import.meta.dirname, "..");
const piCli = process.env.PI_CLI ?? join(ROOT, "..", "pi-env", "node_modules", "@earendil-works", "pi-coding-agent", "dist", "cli.js");

const base = mkdtempSync(join(tmpdir(), "rails-e2e-"));
const agent = join(base, "agent");
const work = join(base, "work");
const log = join(base, "model.jsonl");
writeFileSync(log, "");
mkdirSync(join(agent, "rails"), { recursive: true });
symlinkSync(join(ROOT, "rails", "rfc"), join(agent, "rails", "rfc"));
const skills = [
	"in-your-own-words",
	"why",
	"principle-explain-the-number",
	"domain-modeling",
	"principle-exhaust-the-design-space",
	"principle-subtract-before-you-add",
	"to-questionnaire",
	"technical-writing",
	"unslop",
	"principle-one-home-per-fact",
	"principle-attack-the-premise",
	"blast-radius",
	"principle-migrate-callers-then-delete-legacy-apis",
	"principle-experience-first",
];
for (const name of skills) {
	mkdirSync(join(agent, "skills", name), { recursive: true });
	writeFileSync(join(agent, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: Test skill ${name}.\n---\n\nSKILL-BODY-${name}\n`);
}
mkdirSync(join(work, "docs", "rfcs"), { recursive: true });
writeFileSync(join(work, "docs", "rfcs", "0003-old.md"), "old\n");
execFileSync("git", ["init", "-q", work]);
execFileSync("git", ["-C", work, "config", "user.name", "Falk"]);
execFileSync("git", ["-C", work, "config", "user.email", "falk@example.com"]);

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

const child = spawn(process.execPath, [piCli, "--mode", "rpc", "--no-session", "--model", "mock/scripted", "-e", join(ROOT, "src", "index.ts")], {
	cwd: work,
	env: { ...process.env, PI_CODING_AGENT_DIR: agent, PI_OFFLINE: "1", RAILS_SANDBOX: "off" },
	stdio: ["pipe", "pipe", "pipe"],
});
let stderr = "";
child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

const notices: string[] = [];
const statuses: string[] = [];
const asked: string[] = [];
let problemRounds = 0;
let interjected = false;
const write = (record: unknown) => child.stdin.write(`${JSON.stringify(record)}\n`);

const finished = new Promise<string>((resolve, reject) => {
	const timer = setTimeout(() => reject(new Error(`timed out.\nnotices:\n${notices.join("\n")}\nstderr:\n${stderr.slice(-3000)}`)), 240_000);
	let buffer = "";
	child.stdout.on("data", (data: Buffer) => {
		const lines = (buffer + data.toString()).split("\n");
		buffer = lines.pop() ?? "";
		for (const line of lines) {
			if (!line.trim()) continue;
			const record = JSON.parse(line);
			if (record.type !== "extension_ui_request") continue;
			if (record.method === "notify") {
				notices.push(record.message);
				if (/^Rail rfc \(j-[0-9a-f]+\) (done|failed|paused|aborted)/.test(record.message)) {
					clearTimeout(timer);
					resolve(record.message);
				}
			} else if (record.method === "setStatus") {
				if (record.statusText) statuses.push(record.statusText);
				if (record.statusText === "rail rfc › problem" && !interjected) {
					interjected = true;
					write({ id: "talk", type: "prompt", message: "Also mention the 2025 outage.", streamingBehavior: "steer" });
				}
			} else if (record.method === "select") {
				asked.push(record.title);
				let value: string;
				if (record.title.includes("Size:")) value = "ok";
				else if (record.title.startsWith("You wrote during the journey")) value = "Pass it to the next station";
				else if (record.title.includes("drops mail during outages")) value = problemRounds++ === 0 ? "change" : "ok";
				else if (record.title.includes("Which option")) value = "Two nodes";
				else if (record.title.includes("docs/rfcs/")) value = "publish";
				else value = record.options[0];
				write({ type: "extension_ui_response", id: record.id, value });
			} else if (record.method === "input") {
				asked.push(record.title);
				write({ type: "extension_ui_response", id: record.id, value: "say who loses mail" });
			}
		}
	});
	child.on("exit", (code) => reject(new Error(`pi exited with ${code}\n${stderr.slice(-3000)}`)));
});

write({ id: "go", type: "prompt", message: '/rail rfc {"question": "How do we stop losing mail?"}' });
const outcome = await finished;
child.stdin.end();
mock.close();

const calls = readFileSync(log, "utf8")
	.trim()
	.split("\n")
	.map((line) => JSON.parse(line));
const firstOf = (station: string) => calls.find((c) => c.station === station && c.step === 0);
const result = JSON.parse(outcome.replace(/^Rail rfc \(j-[0-9a-f]+\) done: /, ""));

console.log(`outcome: ${outcome.slice(0, 300)}`);
console.log(`stations seen by the model: ${[...new Set(calls.map((c) => c.station))].join(", ")}`);
console.log(`questions asked: ${asked.length}`);

assert.match(outcome, /done/);
assert.equal(result.size, "lite");
assert.equal(result.published, true);
assert.deepEqual(result.lenses, ["skeptic", "reader", "cost"]);
const frameBlocked = calls.find((c) => c.station === "frame" && c.step === 1);
assert.ok(
	frameBlocked.toolResults.some((r: string) => /does not allow bash/.test(r)),
	"the guard blocked bash in the frame station",
);
assert.match(firstOf("frame").prompt, /SKILL-BODY-in-your-own-words/, "the station's skills are in its prompt");
assert.match(firstOf("frame").prompt, /One decision per RFC/, "principles are in every prompt");
assert.equal(calls.filter((c) => c.station === "discover" && c.step === 0).length, 2, "the source gate sent discover back once");
const problemPrompts = calls.filter((c) => c.station === "problem" && c.step === 0).map((c) => c.prompt);
assert.ok(
	problemPrompts.some((p: string) => p.includes("Note from the owner, sent during this journey:\nAlso mention the 2025 outage.")),
	"the message typed mid-journey reached the next station",
);
assert.ok(
	problemPrompts.some((p: string) => p.includes("say who loses mail")),
	"the owner's comment on the problem came back to the problem station",
);
const lenses = calls.filter((c) => c.station.startsWith("lens-"));
assert.ok(lenses.length >= 4 && lenses.every((c) => c.child), "lens reviews ran in fresh subagent processes");
assert.ok(
	lenses.every((c) => !c.tools.includes("write") && !c.tools.includes("bash")),
	"subagents only got the station's read tools",
);
const rfcText = readFileSync(join(work, result.path), "utf8");
assert.match(rfcText, /^Status: Discussion$/m);
assert.match(rfcText, /Cons: more ops work/, "fix-structure repaired what the checker found");
assert.match(execFileSync("git", ["-C", work, "log", "--oneline"], { encoding: "utf8" }), /rfc 0004: Run MailGate on two nodes/);
assert.ok(statuses.includes("rail rfc › draft"));
const bodies = readFileSync(`${log}.full`, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { child: boolean; body: Body });
const main = bodies.filter((b) => !b.child).map((b) => b.body);
const head = (body: Body) => JSON.stringify({ system: body.messages[0], tools: body.tools });
assert.ok(main.length > 10);
for (const [i, body] of main.entries()) {
	assert.equal(head(body), head(main[0]), `request ${i} changed the system prompt or the tools`);
	assert.ok(body.messages.slice(1).every((m) => m.role !== "system" && m.role !== "developer"), `request ${i} carries a system prompt patch`);
	if (i === 0) continue;
	const before = JSON.stringify(main[i - 1].messages);
	const now = JSON.stringify(body.messages.slice(0, main[i - 1].messages.length));
	assert.equal(now, before, `request ${i} rewrote earlier messages instead of appending`);
}
const idle = await firstRequest({ work, agent, withExtension: true });
assert.equal(head(main[0]), head(idle), "the journey's system prompt and tools differ from a freshly started pi with agent-rails");
console.log(`cache: ${main.length} main-session requests, same system prompt and tools as freshly started pi, every one appends to the last`);
console.log("e2e: ok");
process.exit(0);
