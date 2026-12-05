// The Claude Code host: hook inputs in, hook outputs out, the journey in a logbook file. A fake claude stands in
// for spawn stations; the real hooks in real Claude Code are checked by hand (see the PR) and in e2e.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { agents, answer, claudeSkills, type Env, type HookEvent, type HookInput, type HookOutput, handle, view } from "../src/claude/host.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.env.RAILS_SANDBOX = "off";
// Inside a rail's subagent (claude -p) this is set and would silence every hook.ts these tests spawn.
delete process.env.RAILS_CLAUDE_CHILD;

const PROTO = `export default rail({
  description: "Test rail with every station kind.",
  modelInvocation: true,
  input: { topic: "text" },
  stations: {
    plan: drive("plan", { tools: ["read", "grep"], output: { steps: "text[]" } }),
    write: drive("write", { tools: ["read", "write"], output: { path: "text" } }),
    verify: run(["sh", "-c", "wc -l < NOTES.md"]),
    review: spawn("review", { tools: ["read"], output: { ok: "bool", why: "text" } }),
    approve: ask("Ship the notes?"),
    wrap: drive("wrap", { tools: [] }),
  },
  async run(j, input) {
    const plan = await j.drive("plan", { topic: input.topic });
    const written = await j.drive("write", { steps: plan.steps });
    const verify = await j.run("verify");
    const review = await j.spawn("review", { path: written.path });
    const answer = await j.ask("approve", { text: "Review: " + review.why, choices: ["ship", "redo"], comment: true });
    const wrap = await j.drive("wrap", { answer: answer.choice });
    return { lines: verify.stdout.trim(), review, answer, wrap };
  },
});
`;
const PROTO_BRIEFS = "## plan\n\nPlan $topic.\n\n## write\n\nWrite NOTES.md.\n\n## review\n\nReview $path.\n\n## wrap\n\nWrap up: $answer.\n";
const ONE = `export default rail({
  description: "One value.",
  modelInvocation: true,
  input: {},
  stations: { give: drive("give", { output: { n: "number" } }) },
  async run(j) { return await j.drive("give"); },
});
`;
const CLOSED = `export default rail({ description: "Owner only.", input: {}, stations: {}, async run() { return {}; } });\n`;

function setup() {
	const base = mkdtempSync(join(tmpdir(), "rails-claude-"));
	const project = join(base, "project");
	const rails = join(project, ".claude", "rails");
	for (const [name, code, briefs] of [["proto", PROTO, PROTO_BRIEFS], ["one", ONE, "## give\n\nGive n = 7.\n"], ["closed", CLOSED, ""]]) {
		mkdirSync(join(rails, name), { recursive: true });
		writeFileSync(join(rails, name, "rail.js"), code);
		if (briefs) writeFileSync(join(rails, name, "briefs.md"), briefs);
	}
	writeFileSync(join(project, "NOTES.md"), "a\nb\nc\n");
	// The fake claude logs its arguments and answers like claude -p --output-format json.
	const claude = join(base, "claude");
	writeFileSync(claude, `#!/bin/sh\necho "$@" > "${base}/child-args"\ncat > "${base}/child-prompt"\nprintf '%s\\n' '{"type":"result","is_error":false,"result":"Fine.\\n{\\"ok\\": true, \\"why\\": \\"three lines\\"}"}'\n`);
	chmodSync(claude, 0o755);
	const env: Env = { project, pluginRoot: join(base, "plugin"), dataDir: join(base, "data"), home: join(base, "home"), claude, now: () => "2026-12-04T10:00:00.000Z" };
	const hook = (event: HookEvent, fields: Partial<HookInput> = {}): Promise<HookOutput> => handle(event, { session_id: "s1", cwd: project, ...fields }, env);
	const tool = (name: string, args: Record<string, unknown> = {}) => hook("pre", { tool_name: name, tool_input: args });
	return { base, project, env, hook, tool };
}

const decision = (output: HookOutput) => (output && "hookSpecificOutput" in output && output.hookSpecificOutput.hookEventName === "PreToolUse" ? output.hookSpecificOutput.permissionDecision : undefined);
const reasonOf = (output: HookOutput): string => {
	if (!output) return "";
	if ("reason" in output) return output.reason;
	if ("systemMessage" in output) return output.systemMessage;
	const h = output.hookSpecificOutput;
	return "permissionDecisionReason" in h ? h.permissionDecisionReason : h.additionalContext;
};
const SUBMIT = "mcp__plugin_rails_rails__rail_submit";
const BOARD = "mcp__plugin_rails_rails__rail_board";

test("a journey with every station kind runs to its end through the hooks", async () => {
	const { base, hook, tool, project } = setup();
	assert.equal(decision(await tool(BOARD, { rail: "proto", input: { topic: "tea" } })), "allow");
	assert.equal(decision(await tool("Read")), "deny", "between stations the agent ends its turn");

	const plan = await hook("stop");
	assert.ok(plan && "decision" in plan && plan.decision === "block");
	assert.match(reasonOf(plan), /station plan[\s\S]*Plan tea\./);
	assert.equal(await tool("Read"), undefined, "an allowed tool passes");
	assert.equal(await tool("ToolSearch"), undefined, "ToolSearch loads rail_submit, so it always passes");
	assert.equal(await tool("REPL", { code: "await Write({})" }), undefined, "Code Mode's REPL passes: each call inside it is checked by name");
	assert.match(reasonOf(await tool("Write", { file_path: "PLAN.txt" })), /does not allow Write\. Allowed: Read, Grep/);
	assert.match(reasonOf(await tool(SUBMIT, { value: { steps: "boil" } })), /Rejected: .*steps/);
	assert.equal(decision(await tool(SUBMIT, { value: { steps: ["boil", "steep", "pour"] } })), "allow");
	assert.equal(decision(await tool("Read")), "deny", "after the value the station is over");

	assert.match(reasonOf(await hook("stop")), /station write[\s\S]*Write NOTES\.md/);
	assert.match(reasonOf(await tool("Write", { file_path: "/etc/x" })), /writes only inside the working directory/);
	assert.equal(await tool("Write", { file_path: join(project, "NOTES.md") }), undefined);
	assert.equal(decision(await tool(SUBMIT, { value: { path: "NOTES.md" } })), "allow");

	// The stop runs the command and the subagent, then stops at the owner's question.
	const asked = await hook("stop");
	assert.ok(asked && "systemMessage" in asked, "the question goes to the owner, the turn ends");
	assert.match(reasonOf(asked), /Review: three lines\n1\. ship\n2\. redo/);
	assert.equal(readFileSync(join(base, "child-args"), "utf8").trim(), "-p --output-format stream-json --verbose --no-session-persistence --setting-sources  --strict-mcp-config --tools Read --allowedTools Read");
	assert.match(readFileSync(join(base, "child-prompt"), "utf8"), /Review NOTES\.md\./);
	assert.deepEqual(await hook("stop"), asked, "a second stop while the owner thinks repeats the question");

	assert.match(reasonOf(await hook("prompt", { prompt: "maybe" })), /The owner wrote this themselves[^]*Do not answer the rail's question for them/, "a message that is no choice goes to the agent");
	assert.match(reasonOf(await hook("stop")), /Review: three lines\n1\. ship\n2\. redo/, "after it the question is put again");
	const answered = await hook("prompt", { prompt: "1: looks good" });
	assert.match(reasonOf(answered), /answered the rail's question \(approve\): "ship"\. The rail continues[\s\S]*Wrap up: ship\./);

	const done = await hook("stop", { last_assistant_message: "Shipped the tea notes." });
	assert.match(reasonOf(done), /\[rail proto · journey j-\w+\] done\. Result: /);
	const result = JSON.parse(/Result: (.*)/.exec(reasonOf(done))?.[1] ?? "null");
	assert.deepEqual(result, { lines: "3", review: { ok: true, why: "three lines" }, answer: { choice: "ship", comment: "looks good" }, wrap: { said: "Shipped the tea notes." } });
	assert.equal(await hook("stop"), undefined, "after the end the session is free");
	assert.equal(await tool("Write", { file_path: "/etc/x" }), undefined, "and no tool is limited any more");
});

test("a drive station takes its value from the text, nudges once, then fails", async () => {
	const { hook, tool } = setup();
	await tool(BOARD, { rail: "one" });
	await hook("stop");
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "Here: {\"n\": 7}" })), /done\. Result: \{"n":7\}/);

	await tool(BOARD, { rail: "one" });
	await hook("stop");
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "seven" })), /You ended station give without its value\. Call rail_submit now/);
	const failed = await hook("stop", { last_assistant_message: "still seven" });
	assert.ok(failed && "systemMessage" in failed, "a failed journey does not start another turn");
	assert.match(reasonOf(failed), /failed: station give ended without a valid rail_submit \(last text: still seven\)/);
});

test("a station whose tool limit blocks the agent pauses instead of failing, and abort closes it", async () => {
	const { env, hook, tool, project } = setup();
	await tool(BOARD, { rail: "one" });
	await hook("stop");
	// Like Code Mode before 0.2.0: the agent's only tool is a wrapper the gate does not know.
	for (let i = 1; i <= 3; i++) {
		const denied = reasonOf(await tool("Wrapper", { code: "rail_submit({n: 7})" }));
		assert.match(denied, /does not allow Wrapper/);
		assert.equal(/This station has blocked/.test(denied), i === 3, "the third block tells the agent to end its turn");
	}
	const paused = await hook("stop", { last_assistant_message: "The gate blocks every call I can make." });
	assert.ok(paused && "systemMessage" in paused, "the turn ends; no nudge, no failure");
	assert.match(reasonOf(paused), /\[rail one · journey j-\w+\] paused at station give: 3 calls denied \(Wrapper ×3\)\. .*\/rails:rail resume .*\/rails:rail abort/);
	assert.equal(await hook("stop"), undefined, "a paused journey lets every turn end");
	assert.equal(await tool("Bash"), undefined, "its tool limits are off, so the agent can help fix the cause");
	assert.match(reasonOf(await tool(SUBMIT, { value: { n: 7 } })), /paused .*\/rails:rail resume/);
	const looked = await view({ session_id: "s1", cwd: project }, env);
	assert.equal(looked.kind === "drive" && looked.paused, "station give: 3 calls denied (Wrapper ×3)");
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail log" })), /#0 paused: station give/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail abort" })), /Journey j-\w+ of rail one closed/);
});

test("a resumed station gets its brief again, its limits back and a fresh count", async () => {
	const { hook, tool } = setup();
	await tool(BOARD, { rail: "one" });
	await hook("stop");
	for (let i = 0; i < 3; i++) await tool("Wrapper");
	await hook("stop", { last_assistant_message: "blocked" });
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /resumed rail one: journey j-\w+ is at station give; the agent works on it\. Work on it now:[\s\S]*Give n = 7/);
	const again = reasonOf(await tool("Wrapper"));
	assert.match(again, /does not allow Wrapper/);
	assert.doesNotMatch(again, /has blocked/, "denials count from the resume");
	assert.equal(decision(await tool(SUBMIT, { value: { n: 7 } })), "allow");
	assert.match(reasonOf(await hook("stop")), /done\. Result: \{"n":7\}/);
});

test("rejected values and a few blocked calls do not pause a station", async () => {
	const { hook, tool } = setup();
	await tool(BOARD, { rail: "one" });
	await hook("stop");
	await tool("Wrapper");
	await tool("Wrapper");
	assert.match(reasonOf(await tool(SUBMIT, { value: { n: "seven" } })), /Rejected/);
	assert.match(reasonOf(await tool(SUBMIT, { value: { n: "seven" } })), /Rejected/);
	assert.equal(decision(await tool(SUBMIT, { value: { n: 7 } })), "allow");
	assert.match(reasonOf(await hook("stop")), /done\. Result: \{"n":7\}/);

	await tool(BOARD, { rail: "one" });
	await hook("stop");
	await tool("Wrapper");
	await tool("Wrapper");
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "seven" })), /without its value\. Call rail_submit now/, "below the threshold the nudge comes as before");
});

test("with native subagents, the stop leaves a spawn station to the module, which starts, retries and finishes it", async () => {
	const { base, env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	const call = (command: "spawns" | "spawned" | "spawn-done" | "native", args: unknown = {}) => agents({ ...input, args: JSON.stringify(args) }, env, command);
	await view(input, env, "attach");
	await call("native", { on: true });
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › plan" });
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › write" });
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	assert.equal(await hook("stop"), undefined, "the command runs, then the turn ends while the subagent is the module's");
	assert.throws(() => readFileSync(join(base, "child-args")), "no claude -p");
	const waiting = await view(input, env);
	assert.deepEqual(waiting.kind === "spawn" && { station: waiting.station, background: waiting.background }, { station: "review", background: 1 });

	const [brief] = (await call("spawns")) as { seq: number; prompt: string; tools: string[]; attempt: number; agent?: string }[];
	assert.deepEqual({ seq: brief?.seq, tools: brief?.tools, attempt: brief?.attempt, agent: brief?.agent }, { seq: 3, tools: ["Read"], attempt: 1, agent: undefined });
	assert.match(brief?.prompt ?? "", /Review NOTES\.md\./);
	await call("spawned", { seq: 3, agent: "a1", attempt: 1 });
	assert.equal(((await call("spawns")) as { agent?: string }[])[0]?.agent, "a1");

	const sub = (name: string, args: Record<string, unknown> = {}) => hook("pre", { tool_name: name, tool_input: args, agent_id: "a1" });
	assert.equal(await sub("Read", { file_path: join(project, "NOTES.md") }), undefined, "the subagent's own calls pass the main station's gate");
	assert.match(reasonOf(await sub("Bash", { command: "ls" })), /does not allow Bash\. Allowed: Read/);
	assert.equal(await sub("REPL", { code: "1" }), undefined);
	assert.match(reasonOf(await hook("pre", { tool_name: "Read", tool_input: {}, agent_id: "other" })), /continues when your turn ends/, "an agent the rail did not start is not the station's");

	assert.deepEqual(await call("spawn-done", { agent: "zz", answer: "{}" }), { kind: "ignored" });
	assert.deepEqual(await call("spawn-done", { agent: "a1", answer: "Looks fine." }), { kind: "retry", problem: "it held no JSON value" });
	const [again] = (await call("spawns")) as { attempt: number; prompt: string; agent?: string }[];
	assert.deepEqual({ attempt: again?.attempt, agent: again?.agent }, { attempt: 2, agent: undefined });
	assert.match(again?.prompt ?? "", /Your last answer was rejected: it held no JSON value\. Answer again\./);
	await call("spawned", { seq: 3, agent: "a2", attempt: 2 });
	assert.deepEqual(await call("spawn-done", { agent: "a1", answer: '{"ok": true, "why": "late"}' }), { kind: "ignored" }, "the first attempt's late answer does not count");
	assert.deepEqual(await call("spawn-done", { agent: "a2", answer: 'Fine.\n{"ok": true, "why": "three lines"}' }), { kind: "done" });

	assert.equal((await view(input, env)).kind, "ask");
	assert.match(reasonOf(await hook("prompt", { prompt: "Next station: proto › approve" })), /End your turn now/);
	assert.equal(await hook("stop"), undefined, "the module asks the question");
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail log" })), /#3 spawn review → \{"ok":true,"why":"three lines"\}/);
	const book = readFileSync(join(env.dataDir, "journeys", "s1.jsonl"), "utf8");
	assert.doesNotMatch(book, /"t":"begin"/, "the replays that reach the waiting spawn step add nothing to the logbook");
});

/** Claude Code's id of a call a plugin makes ($.agent.spawn included); the model's own calls have toolu_01… ids. */
const PLUGIN_ID = "toolu_plugin_45ce1b6ef0ab4e9695ede57b48e670bc";
const MODEL_ID = "toolu_01C9HCS13XLtmCtQqX9aTmXU";

/** A journey of the proto rail waiting at its spawn station (#3 review), with native subagents on. */
async function atSpawn() {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	const call = (command: "spawns" | "spawned" | "spawn-done" | "native", args: unknown = {}) => agents({ ...input, args: JSON.stringify(args) }, env, command);
	await view(input, env, "attach");
	await call("native", { on: true });
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › plan" });
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › write" });
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	await hook("stop");
	/** An Agent call as PreToolUse sees it: the module's has a toolu_plugin_ id, the model's a toolu_01 one. */
	const agentCall = (prompt: string, id: string | undefined, subagent_type = "rails:station") =>
		hook("pre", { tool_name: "Agent", tool_input: { description: "proto › review", prompt, subagent_type }, ...(id ? { tool_use_id: id } : {}) });
	return { env, hook, call, agentCall };
}

test("with native subagents, the guard lets the module's Agent call through by its plugin id while the station waits, and denies the model's own", async () => {
	const { env, call, agentCall } = await atSpawn();
	const [brief] = (await call("spawns")) as { seq: number; prompt: string }[];
	const prompt = brief?.prompt ?? "";
	assert.match(prompt, /^\[rail proto · station review · journey j-\w+\]\n/, "the brief's first line names the journey and the station");
	assert.match(reasonOf(await agentCall(prompt, MODEL_ID)), /continues when your turn ends/, "the model's own call with a copy of the module's prompt");
	assert.match(reasonOf(await agentCall(prompt, MODEL_ID, "general-purpose")), /continues when your turn ends/, "the model's own call of another agent");
	assert.match(reasonOf(await agentCall(prompt, undefined)), /continues when your turn ends/, "without a tool_use_id (an older Claude Code) the call is refused, so the stop runs claude -p");
	assert.match(reasonOf(await agentCall(prompt.replace(/journey j-\w+/, "journey j-000000"), PLUGIN_ID)), /continues when your turn ends/, "a plugin's call for another journey");
	assert.match(reasonOf(await agentCall("Review NOTES.md.", PLUGIN_ID)), /continues when your turn ends/, "a plugin's call that names no station");

	assert.equal(await agentCall(prompt, PLUGIN_ID), undefined, "the module's call goes through");
	await call("spawned", { seq: 3, agent: "a1", attempt: 1 });
	const records = readFileSync(join(env.dataDir, "journeys", "s1.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
	assert.deepEqual(records.filter((r) => r.t === "agent").map((r) => [r.seq, r.agent, r.attempt]), [[3, "a1", 1]]);
	assert.match(reasonOf(await agentCall(prompt, PLUGIN_ID)), /continues when your turn ends/, "once the station started, a second call for it is denied");
	assert.equal(existsSync(join(env.dataDir, "journeys", "s1.tokens")), false, "no authorization state on disk");
});

test("with native subagents, after an aside and a resume the module's call goes through again, the model's copy still not", async () => {
	const { hook, call, agentCall } = await atSpawn();
	const [brief] = (await call("spawns")) as { prompt: string }[];
	const prompt = brief?.prompt ?? "";
	assert.match(reasonOf(await hook("prompt", { prompt: "what is this rail doing?" })), /This turn is theirs/);
	assert.equal(await agentCall(prompt, PLUGIN_ID), undefined, "the module's call during the aside");
	await call("spawned", { seq: 3, agent: "a1", attempt: 1 });
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /End your turn now/);
	assert.match(reasonOf(await agentCall(prompt, MODEL_ID)), /continues when your turn ends/, "after the resume the model's copy of the old call is denied");
	assert.equal(await agentCall(prompt, PLUGIN_ID), undefined, "the resume starts the station again: the module's new call goes through");
	await call("spawned", { seq: 3, agent: "b1", attempt: 1 });
	assert.match(reasonOf(await agentCall(prompt, PLUGIN_ID)), /continues when your turn ends/, "and only until its agent started");
});

test("with native subagents, the module's calls for two parallel stations go through, each until its agent started", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	const call = (command: "spawns" | "spawned" | "native", args: unknown = {}) => agents({ ...input, args: JSON.stringify(args) }, env, command);
	mkdirSync(join(project, ".claude", "rails", "pair"), { recursive: true });
	writeFileSync(
		join(project, ".claude", "rails", "pair", "rail.js"),
		`export default rail({ description: "Two lenses.", modelInvocation: true, input: {}, stations: { a: spawn("a", { tools: ["read"] }), b: spawn("b", { tools: ["read"] }) }, async run(j) { return await Promise.all([j.spawn("a"), j.spawn("b")]); } });\n`,
	);
	writeFileSync(join(project, ".claude", "rails", "pair", "briefs.md"), "## a\n\nLens a.\n\n## b\n\nLens b.\n");
	await view(input, env, "attach");
	await call("native", { on: true });
	await tool(BOARD, { rail: "pair", input: {} });
	await hook("stop");
	const agentCall = (prompt: string, id: string) => hook("pre", { tool_name: "Agent", tool_input: { description: "pair", prompt, subagent_type: "rails:station" }, tool_use_id: id });
	const [a, b] = ((await call("spawns")) as { prompt: string }[]).map((brief) => brief.prompt);
	assert.match(reasonOf(await agentCall(a ?? "", MODEL_ID)), /continues when your turn ends/);
	assert.equal(await agentCall(a ?? "", PLUGIN_ID), undefined);
	assert.equal(await agentCall(b ?? "", `${PLUGIN_ID}0`), undefined);
	await call("spawned", { seq: 0, agent: "x", attempt: 1 });
	assert.match(reasonOf(await agentCall(a ?? "", PLUGIN_ID)), /continues when your turn ends/, "a started");
	assert.equal(await agentCall(b ?? "", PLUGIN_ID), undefined, "b still waits");
	await call("spawned", { seq: 1, agent: "y", attempt: 1 });
	assert.match(reasonOf(await agentCall(b ?? "", PLUGIN_ID)), /continues when your turn ends/, "b started");
});

test("with native subagents, resume starts a station's subagent again, and the old one's answer no longer counts", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	const call = (command: "spawns" | "spawned" | "spawn-done" | "native", args: unknown = {}) => agents({ ...input, args: JSON.stringify(args) }, env, command);
	await view(input, env, "attach");
	await call("native", { on: true });
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › plan" });
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › write" });
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	await hook("stop");
	await call("spawned", { seq: 3, agent: "a1", attempt: 1 });
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /End your turn now/);
	assert.equal(((await call("spawns")) as { agent?: string }[])[0]?.agent, undefined);
	assert.deepEqual(await call("spawn-done", { agent: "a1", answer: '{"ok": true, "why": "old"}' }), { kind: "ignored" });
	await call("spawned", { seq: 3, agent: "b1", attempt: 1 });
	assert.deepEqual(await call("spawn-done", { agent: "b1", answer: '{"ok": true, "why": "new"}' }), { kind: "done" });
});

test("with native subagents, parallel spawns start together, and a second bad answer fails the station", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	const call = (command: "spawns" | "spawned" | "spawn-done" | "native", args: unknown = {}) => agents({ ...input, args: JSON.stringify(args) }, env, command);
	mkdirSync(join(project, ".claude", "rails", "pair"), { recursive: true });
	writeFileSync(
		join(project, ".claude", "rails", "pair", "rail.js"),
		`export default rail({ description: "Two lenses.", modelInvocation: true, input: {}, stations: { a: spawn("a", { tools: ["read"], output: { ok: "bool" } }), b: spawn("b", { tools: ["read", "grep"] }) }, async run(j) { const [a, b] = await Promise.all([j.spawn("a"), j.spawn("b")]); return { a, b }; } });\n`,
	);
	writeFileSync(join(project, ".claude", "rails", "pair", "briefs.md"), "## a\n\nLens a.\n\n## b\n\nLens b.\n");
	await view(input, env, "attach");
	await call("native", { on: true });
	await tool(BOARD, { rail: "pair", input: {} });
	assert.equal(await hook("stop"), undefined);
	const briefs = (await call("spawns")) as { seq: number; station: string; tools: string[] }[];
	assert.deepEqual(briefs.map((b) => [b.seq, b.station, b.tools]), [[0, "a", ["Read"]], [1, "b", ["Read", "Grep"]]]);
	await call("spawned", { seq: 0, agent: "x", attempt: 1 });
	await call("spawned", { seq: 1, agent: "y", attempt: 1 });
	assert.deepEqual(await call("spawn-done", { agent: "y", answer: "b says hi" }), { kind: "done" });
	assert.deepEqual(((await call("spawns")) as { station: string }[]).map((b) => b.station), ["a"], "b is done, a still runs");
	assert.equal((await call("spawn-done", { agent: "x", answer: "no" }) as { kind: string }).kind, "retry");
	await call("spawned", { seq: 0, agent: "x2", attempt: 2 });
	assert.deepEqual(await call("spawn-done", { agent: "x2", answer: "still no", failed: false }), { kind: "failed", problem: "it held no JSON value" });
	const ended = await view(input, env);
	assert.deepEqual(ended.kind === "ended" && { outcome: ended.outcome, error: ended.error }, { outcome: "failed", error: "subagent of station a gave no valid value: it held no JSON value" });
});

test("with native subagents off again, the stop runs the subagent itself", async () => {
	const { base, env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	await agents({ ...input, args: JSON.stringify({ on: true }) }, env, "native");
	await agents({ ...input, args: JSON.stringify({ on: false }) }, env, "native");
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	assert.match(reasonOf(await hook("stop")), /Review: three lines/);
	assert.match(readFileSync(join(base, "child-args"), "utf8"), /--tools Read/);
});

test("view says where the journey stands for the rails-ui module, and writes nothing", async () => {
	const { env, hook, tool, project } = setup();
	const look = () => view({ session_id: "s1", cwd: project }, env);
	const book = join(env.dataDir, "journeys", "s1.jsonl");
	assert.deepEqual(await look(), { kind: "none" });

	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	const before = readFileSync(book, "utf8");
	const { journey, ...first } = (await look()) as { journey: string };
	assert.match(journey, /^j-\w+$/);
	assert.deepEqual(first, { kind: "drive", rail: "proto", station: "plan", seq: 0, steps: [], since: "2026-12-04T10:00:00.000Z", place: { index: 1, total: 6 }, shown: false });
	assert.equal(readFileSync(book, "utf8"), before, "reading the view leaves the logbook as it was");

	await hook("stop");
	assert.equal((await look() as { shown?: boolean }).shown, true, "the brief went to the agent");
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	assert.equal((await look()).kind, "run", "the command waits for the stop");
	await hook("stop");
	const asking = await look();
	assert.deepEqual(asking.kind === "ask" && { station: asking.station, steps: asking.steps.map((s) => s.station), shown: asking.shown, question: asking.question }, {
		station: "approve",
		steps: ["plan", "write", "verify", "review"],
		shown: true,
		question: { text: "Review: three lines", choices: [{ label: "ship" }, { label: "redo" }], comment: true },
	});

	await hook("prompt", { prompt: "redo" });
	await hook("stop");
	await hook("stop", { last_assistant_message: "Done." });
	const ended = await look();
	assert.deepEqual(ended.kind === "ended" && { outcome: ended.outcome, last: ended.steps.at(-1)?.station }, { outcome: "done", last: "wrap" });
});

test("while a subagent runs, the view counts its tool calls, and the run step says it passed", async () => {
	const { base, env, hook, tool, project } = setup();
	// This claude reports one Read, asks the real hook.ts for the view meanwhile, then answers.
	const hookTs = fileURLToPath(new URL("../src/claude/hook.ts", import.meta.url));
	const event = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read" }] } });
	writeFileSync(
		env.claude,
		`#!/bin/sh\ncat > /dev/null\nprintf '%s\\n' '${event}'\n` +
			`echo '{"session_id":"s1","cwd":"${project}"}' | env -u RAILS_CLAUDE_CHILD CLAUDE_PLUGIN_DATA="${env.dataDir}" CLAUDE_PROJECT_DIR="${project}" node --experimental-strip-types --no-warnings "${hookTs}" view > "${base}/child-view"\n` +
			`printf '%s\\n' '{"type":"result","is_error":false,"result":"{\\"ok\\": true, \\"why\\": \\"fine\\"}"}'\n`,
	);
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	await hook("stop");
	const during = JSON.parse(readFileSync(join(base, "child-view"), "utf8"));
	assert.deepEqual({ kind: during.kind, station: during.station, calls: during.activity?.calls, tool: during.activity?.tool }, { kind: "spawn", station: "review", calls: 1, tool: "Read" });
	assert.deepEqual(during.steps.find((s: { station: string }) => s.station === "verify"), { seq: 2, kind: "run", station: "verify", ok: true });
	const after = await view({ session_id: "s1", cwd: project }, env);
	assert.equal(after.kind, "ask");
	assert.equal("activity" in after, false, "the event file is gone once the subagent is done");
});

test("with the rails-ui module attached, the stop leaves the question to it and the answer goes in as before", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	assert.deepEqual(await view(input, env, "attach"), { kind: "none" }, "attach prints the view");
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › plan" });
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: proto › write" });
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	assert.equal(await hook("stop"), undefined, "no question in the chat: the module asks it");
	const asking = await view(input, env);
	assert.deepEqual(asking.kind === "ask" && { title: asking.title, shown: asking.shown }, { title: "Ship the notes?", shown: true });
	assert.match(reasonOf(await tool("AskUserQuestion", { questions: [] })), /waits for the owner's answer/, "the agent may not ask");
	await view(input, env, "asking");
	assert.equal(await tool("AskUserQuestion", { questions: [] }), undefined, "the module's dialog goes through");
	assert.match(reasonOf(await tool("AskUserQuestion", { questions: [] })), /waits for the owner's answer/, "once");
	assert.match(reasonOf(await hook("prompt", { prompt: "redo: one more line" })), /answered the rail's question \(approve\): "redo"/);
});

test("with the rails-ui module attached, the next brief goes with the module's prompt instead of a blocked stop", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	await view(input, env, "attach");
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	assert.equal(await hook("stop"), undefined, "the stop lets the turn end");
	const waiting = await view(input, env);
	assert.deepEqual(waiting.kind === "drive" && { station: waiting.station, shown: waiting.shown }, { station: "plan", shown: false });
	assert.match(reasonOf(await hook("prompt", { prompt: "Next station: proto › plan" })), /^The rail continues with the next station:\n\n[^]*plan/);
	assert.equal((await view(input, env) as { shown?: boolean }).shown, true);
	assert.doesNotMatch(reasonOf(await hook("prompt", { prompt: "and another thing" })), /continues with the next station/, "a brief goes once");
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	assert.equal(await hook("stop"), undefined, "the next brief waits for the module too");
});

test("with the rails-ui module attached, the result goes with the module's prompt too", async () => {
	const { env, hook, tool, project } = setup();
	const input = { session_id: "s1", cwd: project };
	await view(input, env, "attach");
	await tool(BOARD, { rail: "one", input: {} });
	await hook("stop");
	await hook("prompt", { prompt: "Next station: one › give" });
	await tool(SUBMIT, { value: { n: 7 } });
	assert.equal(await hook("stop"), undefined, "the end does not block the stop");
	assert.deepEqual(await view(input, env), { kind: "ended", rail: "one", journey: (await view(input, env) as { journey: string }).journey, steps: [{ seq: 0, kind: "drive", station: "give" }], outcome: "done", held: true });
	assert.match(reasonOf(await hook("prompt", { prompt: "Rail one done" })), /^\[rail one · journey j-\w+\] done\. Result: \{"n":7\}[^]*Tell the owner the outcome/);
	assert.equal((await view(input, env) as { held?: true }).held, undefined);
	assert.equal(await hook("prompt", { prompt: "thanks" }), undefined, "the result goes once");
	assert.equal(await hook("stop"), undefined);
});

test("with the rails-ui module attached, the module asks a question of any number of choices", async () => {
	const { env, hook, tool, project } = setup();
	mkdirSync(join(project, ".claude", "rails", "five"), { recursive: true });
	writeFileSync(
		join(project, ".claude", "rails", "five", "rail.js"),
		`export default rail({ description: "Five.", modelInvocation: true, input: {}, stations: { pick: ask("Which?") }, async run(j) { return { picked: await j.ask("pick", { choices: ["a", "b", "c", "d", "e"] }) }; } });\n`,
	);
	await view({ session_id: "s1", cwd: project }, env, "attach");
	await tool(BOARD, { rail: "five", input: {} });
	assert.equal(await hook("stop"), undefined, "no plain-text question in the chat");
	const asking = await view({ session_id: "s1", cwd: project }, env);
	assert.deepEqual(asking.kind === "ask" && asking.question?.choices.map((c) => c.label), ["a", "b", "c", "d", "e"]);
});

test("the owner's own message at a station is an aside: skills and tools work, nothing fails, resume goes on", async () => {
	const { hook, tool } = setup();
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	assert.match(reasonOf(await tool("Skill", { skill: "bro" })), /does not allow Skill/, "the rail's own turn keeps its limits");
	assert.match(reasonOf(await hook("prompt", { prompt: "/bro" })), /The owner wrote this themselves while rail proto is at station plan[^]*skills and any tool work[^]*\/rails:rail resume/);
	assert.equal(await tool("Skill", { skill: "bro" }), undefined, "a skill runs in the owner's turn");
	assert.equal(await tool("Write", { file_path: "SCRATCH.md" }), undefined);
	const waits = await hook("stop", { last_assistant_message: "Plain words: the rail plans tea." });
	assert.match(reasonOf(waits), /\[rail proto · journey j-\w+\] waits at station plan\. \/rails:rail resume continues it/, "no nudge");
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "still talking" })), /waits at station plan/, "and no failure");
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail log" })), /#0 the owner wrote in between/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /is at station plan; the agent works on it\. Work on it now:[^]*Plan tea\./);
	assert.match(reasonOf(await tool("Write", { file_path: "PLAN.txt" })), /does not allow Write/, "after resume the limits are back");
	assert.equal(decision(await tool(SUBMIT, { value: { steps: ["boil"] } })), "allow");
	assert.match(reasonOf(await hook("stop")), /station write/);
});

test("an aside about the station's work may still finish it", async () => {
	const { hook, tool } = setup();
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await hook("prompt", { prompt: "plan green tea, not black" });
	assert.equal(decision(await tool(SUBMIT, { value: { steps: ["green"] } })), "allow");
	assert.match(reasonOf(await hook("stop")), /station write[\s\S]*Write NOTES\.md/, "the rail goes on as usual");
	assert.match(reasonOf(await tool("Bash")), /does not allow Bash/, "the next station has its limits");
});

test("an aside while a command waits lets the agent answer, then the rail goes on", async () => {
	const { hook, tool, project } = setup();
	await tool(BOARD, { rail: "proto", input: { topic: "tea" } });
	await hook("stop");
	await tool(SUBMIT, { value: { steps: ["boil"] } });
	await hook("stop");
	await tool(SUBMIT, { value: { path: "NOTES.md" } });
	assert.match(reasonOf(await tool("Read")), /continues when your turn ends/);
	assert.match(reasonOf(await hook("prompt", { prompt: "what is in NOTES.md?" })), /runs its command when your turn ends/);
	assert.equal(await tool("Read", { file_path: join(project, "NOTES.md") }), undefined);
	assert.match(reasonOf(await hook("stop")), /Review: three lines/, "the stop runs the command and the subagent as before");
});

test("list, check, log and abort come as data for the rails-ui module", async () => {
	const { env, project, tool } = setup();
	const rail = join(project, ".claude", "rails", "skilled");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Two skills.", modelInvocation: true, input: { topic: "text" }, stations: { brew: drive("brew", { skills: ["tea", "milk"] }), pour: drive("pour", { skills: ["tea"] }) }, async run(j) { return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n\n## pour\n\nPour.\n");
	const said = (args: string) => answer({ session_id: "s1", cwd: project, args }, env);

	const list = said("list");
	assert.equal(list.kind, "list");
	const rails = list.kind === "list" ? list.rails : [];
	assert.deepEqual(
		rails.map((r) => [r.name, r.mayStart, r.problems.length]),
		[["closed", false, 0], ["one", true, 0], ["proto", true, 0], ["skilled", false, 3]],
		"a rail that cannot run is not the agent's to start",
	);

	const check = said("check skilled");
	assert.ok(check.kind === "check");
	assert.deepEqual(check.rail.input, [{ name: "topic", required: true }]);
	assert.deepEqual(check.rail.stations[0], { id: "brew", kind: "drive", tools: [], skills: [{ name: "tea", status: "missing" }, { name: "milk", status: "missing" }], output: false });
	const nope = said("check nope");
	assert.match(nope.kind === "said" ? nope.text : "", /^rails: no rail nope in /);

	assert.deepEqual(said("log"), { kind: "said", text: "No journeys in this session." });
	await tool(BOARD, { rail: "one", input: {} });
	const log = said("log");
	assert.ok(log.kind === "log");
	assert.equal(log.log.rail, "one");
	assert.equal(log.log.isOpen, true);
	assert.deepEqual(log.journeys, [log.log.journey]);

	assert.match(JSON.stringify(said("abort")), /Journey j-\w+ of rail one closed/);
	const aborted = said("log");
	assert.ok(aborted.kind === "log");
	assert.equal(aborted.log.end?.outcome, "aborted");
	assert.equal(aborted.log.isOpen, false);
	assert.deepEqual(said("abort"), { kind: "said", text: "Nothing to abort." });
});

test("boarding and submitting are refused where pi refuses them", async () => {
	const { tool, hook } = setup();
	assert.match(reasonOf(await tool(SUBMIT, { value: 1 })), /No rail station expects a value now/);
	assert.match(reasonOf(await tool(BOARD, { rail: "nope" })), /no rail nope in /);
	assert.match(reasonOf(await tool(BOARD, { rail: "closed" })), /not open to the agent/);
	assert.match(reasonOf(await tool(BOARD, { rail: "proto", input: {} })), /rail proto: input/);
	assert.equal(await hook("prompt", { prompt: "hello" }), undefined, "without a journey prompts pass");
	assert.equal(decision(await tool(BOARD, { rail: "one" })), "allow");
	assert.match(reasonOf(await tool(BOARD, { rail: "one" })), /A journey is running/);
});

test("the hook process answers on stdout (view too), stays silent in a subagent, and turns errors into a message", () => {
	const { base, project } = setup();
	const run = (event: string, input: object, env: Record<string, string> = {}) =>
		spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "src/claude/hook.ts"), event], {
			input: JSON.stringify(input),
			encoding: "utf8",
			env: { ...process.env, CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_DATA: join(base, "data"), ...env },
		});
	const board = run("pre", { session_id: "p1", tool_name: BOARD, tool_input: { rail: "one" } });
	assert.equal(JSON.parse(board.stdout).hookSpecificOutput.permissionDecision, "allow");
	assert.equal(run("stop", { session_id: "p1" }, { RAILS_CLAUDE_CHILD: "1" }).stdout, "", "a subagent's hooks do nothing");
	assert.match(JSON.parse(run("stop", { session_id: "p1" }).stdout).reason, /Give n = 7/);
	assert.deepEqual(JSON.parse(run("view", { session_id: "p1" }).stdout).station, "give", "view prints the journey's place as JSON");
	writeFileSync(join(project, ".claude", "rails", "one", "rail.js"), "broken(");
	assert.match(JSON.parse(run("stop", { session_id: "p1" }).stdout).systemMessage, /^rails: /);
	const broken = run("view", { session_id: "p1" });
	assert.equal(broken.status, 1, "a view that fails exits non-zero, for the module to show");
	assert.match(broken.stderr, /^rails: /);
});

test("the hook process denies a tool call when the guard fails while a journey is open, and only then", () => {
	const { base, project } = setup();
	const run = (event: string, input: object) =>
		spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "src/claude/hook.ts"), event], {
			input: JSON.stringify(input),
			encoding: "utf8",
			env: { ...process.env, CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_DATA: join(base, "data") },
		});
	const pre = (session: string, tool_name: string) => JSON.parse(run("pre", { session_id: session, tool_name, tool_input: {}, tool_use_id: "toolu_01C9HCS13XLtmCtQqX9aTmXU" }).stdout || "{}");
	const book = (session: string) => join(base, "data", "journeys", `${session}.jsonl`);

	mkdirSync(join(base, "data", "journeys"), { recursive: true });
	writeFileSync(book("free"), "{");
	assert.match(pre("free", "Read").systemMessage, /^rails: /, "without an open journey a failure is a message, and the call passes");

	run("pre", { session_id: "torn", tool_name: BOARD, tool_input: { rail: "one" } });
	appendFileSync(book("torn"), '{"t":"ca');
	const torn = pre("torn", "Agent").hookSpecificOutput;
	assert.equal(torn?.permissionDecision, "deny", "a torn logbook while a journey is open denies the call");
	assert.match(torn?.permissionDecisionReason, /^rails: .*\/rails:rail abort/);
	assert.match(JSON.parse(run("prompt", { session_id: "torn", prompt: "/rails:rail abort" }).stdout).hookSpecificOutput.additionalContext, /closed/, "the owner can abort a journey whose logbook is torn");
	assert.equal(pre("torn", "Read").hookSpecificOutput?.permissionDecision, undefined, "after the abort the call passes (the torn line still shows as a message)");
	assert.match(readFileSync(book("torn"), "utf8"), /\n\{"t":"end"/, "the end record starts on its own line, after the torn one");

	run("pre", { session_id: "gone", tool_name: BOARD, tool_input: { rail: "one" } });
	writeFileSync(join(project, ".claude", "rails", "one", "rail.js"), "broken(");
	assert.equal(pre("gone", "Read").hookSpecificOutput?.permissionDecision, "deny", "a rail that no longer loads denies the call while its journey is open");
	assert.match(JSON.parse(run("prompt", { session_id: "gone", prompt: "/rails:rail abort" }).stdout).hookSpecificOutput.additionalContext, /closed/, "the owner can abort it");
	assert.equal(run("pre", { session_id: "gone", tool_name: "Read", tool_input: {} }).stdout, "", "after the abort the call passes");
});

test("the hook process answers an unknown command with a usage line and exit 2, before it reads stdin", () => {
	const run = (args: string[], input = "{}") =>
		spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "src/claude/hook.ts"), ...args], { input, encoding: "utf8" });
	const bogus = run(["bogus"]);
	assert.equal(bogus.status, 2);
	assert.equal(bogus.stdout, "");
	assert.match(bogus.stderr, /unknown command "bogus"/);
	assert.match(bogus.stderr, /pre\|stop\|prompt\|session\|view\|attach\|asking\|answer/);
	assert.equal(run(["toString"]).status, 2, "only the known commands pass, not any method of the host");
	const none = run([]);
	assert.equal(none.status, 2);
	assert.match(none.stderr, /unknown command ""/);
	assert.equal(run(["bogus"], "").status, 2, "the check runs before the JSON parse of stdin");
});

test("the session start tells the agent the rails it may start", async () => {
	const { hook } = setup();
	const told = reasonOf(await hook("session"));
	assert.match(told, /\/rails:rail list/);
	assert.match(told, /rail_board tool[\s\S]*- one: One value\.\n- proto: Test rail/);
	assert.doesNotMatch(told, /closed/, "a rail without modelInvocation is the owner's to start");
});

test("/rails:rail lists and checks rails, and starts one with its first brief", async () => {
	const { hook, tool } = setup();
	const list = reasonOf(await hook("prompt", { prompt: "/rails:rail list" }));
	assert.match(list, /Show them this output unchanged[\s\S]*closed \(project\) Owner only\.[\s\S]*one \(project, agent may start\)/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rail check proto" })), /proto \(\w+\): Test rail[\s\S]*plan: drive tools=read,grep → value[\s\S]*verify: run sh[\s\S]*approve: ask/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail nope" })), /rails: no rail nope in /);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail proto" })), /rails: input/, "the input is checked before the journey starts");

	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail proto green tea" }));
	assert.match(started, /The owner started rail proto \(journey j-\w+\)\. Its first station:[\s\S]*Plan green tea\./);
	assert.match(reasonOf(await tool("Write", { file_path: "x" })), /does not allow Write/, "the station's tools apply from the first turn");
	assert.equal(decision(await tool(SUBMIT, { value: { steps: ["boil"] } })), "allow");
	assert.match(reasonOf(await hook("stop")), /Write NOTES\.md/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail one" })), /A journey is running in this session/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail check one" })), /one \(\w+\): One value\./, "check works while a journey runs");
});

test("the owner starts a rail the agent may not, and a station gets its skill from .claude/skills", async () => {
	const { hook, project } = setup();
	const rail = join(project, ".claude", "rails", "skilled");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Owner only, with a skill.", input: {}, stations: { brew: drive("brew", { skills: ["tea"] }) }, async run(j) { return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n");
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail list" })), /skilled \(project\) Owner only, with a skill\.\n.*\n  cannot run: station brew: skill tea is not installed/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail skilled" })), /rails: rail skilled cannot run here: station brew: skill tea is not installed\. Install the skills/);
	assert.doesNotMatch(reasonOf(await hook("prompt", { prompt: "/rails:rail check skilled" })), /cannot run here/, "check of a rail without tool or think stations shows what it showed before");
	mkdirSync(join(project, ".claude", "skills", "tea"), { recursive: true });
	writeFileSync(join(project, ".claude", "skills", "tea", "SKILL.md"), "---\nname: tea\n---\nSteep four minutes.\n");
	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail skilled" }));
	assert.match(started, /<skill name="tea" location="[^"]*\/\.claude\/skills\/tea\/SKILL\.md">[\s\S]*Steep four minutes\./);
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "Brewed." })), /done\. Result: \{"said":"Brewed\."\}/);
});

test("a station gets its skill from an installed plugin, and .claude/skills wins over the plugin", async () => {
	const { hook, project, base } = setup();
	const rail = join(project, ".claude", "rails", "plugged");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Needs plugin skills.", input: {}, stations: { brew: drive("brew", { skills: ["tea", "milk"] }) }, async run(j) { return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n");
	const skill = (dir: string, name: string, body: string) => {
		mkdirSync(join(dir, name), { recursive: true });
		writeFileSync(join(dir, name, "SKILL.md"), `---\nname: ${name}\n---\n${body}\n`);
	};
	const kettle = join(base, "cache", "kettle");
	const other = join(base, "cache", "other-project");
	skill(join(kettle, "skills"), "tea", "Plugin tea.");
	skill(join(kettle, "skills"), "milk", "Plugin milk.");
	skill(join(other, "skills"), "tea", "Someone else's tea.");
	const plugins = join(base, "home", ".claude", "plugins");
	mkdirSync(plugins, { recursive: true });
	writeFileSync(
		join(plugins, "installed_plugins.json"),
		JSON.stringify({
			version: 2,
			plugins: {
				"kettle@shop": [{ scope: "user", installPath: kettle }],
				"aaa@shop": [{ scope: "project", projectPath: join(base, "elsewhere"), installPath: other }],
			},
		}),
	);
	skill(join(project, ".claude", "skills"), "tea", "Local tea.");
	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail plugged" }));
	assert.match(started, /<skill name="tea" location="[^"]*\/\.claude\/skills\/tea\/SKILL\.md">[\s\S]*Local tea\./);
	assert.match(started, /<skill name="milk" location="[^"]*\/cache\/kettle\/skills\/milk\/SKILL\.md">[\s\S]*Plugin milk\./);
	assert.doesNotMatch(started, /Someone else's tea/);
});

const skillAt = (dir: string, name: string, body: string) => {
	mkdirSync(join(dir, name), { recursive: true });
	writeFileSync(join(dir, name, "SKILL.md"), `---\nname: ${name}\n---\n${body}\n`);
};

test("a rail brings its skills in Claude Code: a bundled skill starts the rail and wins over .claude/skills, and check says where each comes from and changes no file", async () => {
	const { hook, project, env, base } = setup();
	const rail = join(project, ".claude", "rails", "bundled");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Brings skills.", input: {}, stations: { brew: drive("brew", { skills: ["tea", "milk", "sugar"] }) }, async run(j) { return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n");
	skillAt(join(rail, "skills"), "tea", "Bundled tea.");
	skillAt(join(rail, "skills"), "sugar", "Bundled sugar.");
	skillAt(join(project, ".claude", "skills"), "tea", "Local tea.");
	skillAt(join(project, ".claude", "skills"), "milk", "Local milk.");
	const files = () => readdirSync(base, { recursive: true, encoding: "utf8" }).sort().map((file) => `${file} ${statSync(join(base, file)).mtimeMs}`);
	const before = files();
	const check = answer({ session_id: "s1", cwd: project, args: "check bundled" }, env);
	assert.ok(check.kind === "check");
	assert.deepEqual(check.rail.stations[0], {
		id: "brew",
		kind: "drive",
		tools: [],
		skills: [{ name: "tea", status: "bundled", differs: join(project, ".claude", "skills", "tea") }, { name: "milk", status: "installed" }, { name: "sugar", status: "bundled" }],
		output: false,
	});
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail check bundled" })), /brew: drive tools=none skills=tea \(bundled; differs from [^)]*\/\.claude\/skills\/tea\),milk \(installed\),sugar \(bundled\)/);
	assert.deepEqual(files(), before, "check changes no file");
	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail bundled" }));
	assert.match(started, new RegExp(`<skill name="tea" location="${rail}/skills/tea/SKILL\\.md">\nReferences are relative to ${rail}/skills/tea\\.\n\nBundled tea\\.`));
	assert.doesNotMatch(started, /Local tea/);
	assert.match(started, /Local milk\.[\s\S]*Bundled sugar\./);
});

test("a rail that changes mid-journey (bundled SKILL.md or briefs.md) pauses before its next station is handed over; resume goes on with the new version", async () => {
	const { hook, project } = setup();
	const rail = join(project, ".claude", "rails", "steep");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Ask, then brew.", input: {}, stations: { pick: ask("Pick"), brew: drive("brew", { skills: ["tea"] }), pour: drive("pour") }, async run(j) { await j.ask("pick", { text: "Go?", choices: ["go"] }); await j.drive("brew"); return await j.drive("pour"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n\n## pour\n\nPour.\n");
	skillAt(join(rail, "skills"), "tea", "OLD tea.");
	await hook("prompt", { prompt: "/rails:rail steep" });
	assert.match(reasonOf(await hook("stop")), /Go\?/);
	writeFileSync(join(rail, "skills", "tea", "SKILL.md"), "NEW tea.\n");
	const answered = reasonOf(await hook("prompt", { prompt: "1" }));
	assert.doesNotMatch(answered, /tea\./, "no skill text the start hash does not cover");
	assert.match(answered, /paused before station brew: rail steep changed since this journey started \(\w+ → \w+\)/);
	assert.match(reasonOf(await hook("stop")), /paused before station brew/);
	const resumed = reasonOf(await hook("prompt", { prompt: "/rails:rail resume" }));
	assert.match(resumed, /The rail changed since the journey started[\s\S]*NEW tea\./);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n\n## pour\n\nPour NEW.\n");
	const next = reasonOf(await hook("stop", { last_assistant_message: "brewed" }));
	assert.doesNotMatch(next, /Pour NEW/, "a briefs.md edit is held back the same way");
	assert.match(next, /paused before station pour/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /Pour NEW\./);
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "poured" })), /done\. Result:/);
});

test("resume of a changed-rail pause whose new version cannot render the station says why and leaves the journey open; resume after the fix goes on; abort still closes such a pause", async () => {
	const { hook, project } = setup();
	const rail = join(project, ".claude", "rails", "steep");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Ask, then brew.", input: {}, stations: { pick: ask("Pick"), brew: drive("brew", { skills: ["tea"] }) }, async run(j) { await j.ask("pick", { text: "Go?", choices: ["go"] }); return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n");
	skillAt(join(rail, "skills"), "tea", "OLD tea.");
	const pauseWithoutTea = async () => {
		await hook("prompt", { prompt: "/rails:rail steep" });
		assert.match(reasonOf(await hook("stop")), /Go\?/);
		rmSync(join(rail, "skills", "tea", "SKILL.md"));
		assert.match(reasonOf(await hook("prompt", { prompt: "1" })), /paused before station brew/);
	};
	await pauseWithoutTea();
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /cannot resume rail steep on its new version: station brew: skill tea is not installed[\s\S]*stays paused/);
	assert.match(reasonOf(await hook("stop")), /paused before station brew/, "the journey is still open");
	writeFileSync(join(rail, "skills", "tea", "SKILL.md"), "NEW tea.\n");
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /NEW tea\./);
	assert.match(reasonOf(await hook("stop", { last_assistant_message: "brewed" })), /done\. Result:/);
	await pauseWithoutTea();
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail abort" })), /Journey j-\w+ of rail steep closed/);
	assert.equal(await hook("stop"), undefined);
});

test("a rail edited between its start record and its first handoff pauses before the first station instead of sending text the start hash does not cover", async () => {
	const { hook, project, env } = setup();
	const rail = join(project, ".claude", "rails", "steep");
	mkdirSync(rail, { recursive: true });
	writeFileSync(join(rail, "rail.js"), `export default rail({ description: "Brew.", input: {}, stations: { brew: drive("brew", { skills: ["tea"] }) }, async run(j) { return await j.drive("brew"); } });\n`);
	writeFileSync(join(rail, "briefs.md"), "## brew\n\nBrew.\n");
	skillAt(join(rail, "skills"), "tea", "OLD tea.");
	env.trace = (line) => {
		if (line.startsWith("board steep")) writeFileSync(join(rail, "skills", "tea", "SKILL.md"), "NEW tea.\n");
	};
	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail steep" }));
	assert.doesNotMatch(started, /tea\./);
	assert.match(started, /paused before station brew: rail steep changed since this journey started/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /NEW tea\./);
});

test("Claude Code's skill list never includes a rail's skills/, whether the rail is in the project, the user's folder or shipped with the plugin", () => {
	const { env, project, base } = setup();
	const plugin = join(base, "cache", "rails");
	skillAt(join(project, ".claude", "rails", "r", "skills"), "in-project-rail", "x");
	skillAt(join(env.home, ".claude", "rails", "r", "skills"), "in-user-rail", "x");
	skillAt(join(plugin, "rails", "r", "skills"), "in-shipped-rail", "x");
	skillAt(join(plugin, "skills"), "plugin-skill", "x");
	mkdirSync(join(env.home, ".claude", "plugins"), { recursive: true });
	writeFileSync(join(env.home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "rails@shop": [{ scope: "user", installPath: plugin }] } }));
	assert.deepEqual([...claudeSkills(env).keys()], ["plugin-skill"]);
	const manifest = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "plugin.json"), "utf8"));
	assert.ok(!("skills" in manifest), "Claude Code then takes the plugin's skills from its root skills/ only, never from rails/");
});

test("resume hands the open station over again, abort ends the journey and frees the session", async () => {
	const { hook, tool } = setup();
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail resume" })), /No unfinished journey to resume/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail abort" })), /Nothing to abort/);
	await hook("prompt", { prompt: "/rails:rail proto tea" });
	assert.equal(decision(await tool(SUBMIT, { value: { steps: ["boil"] } })), "allow");

	const back = await hook("session", { source: "resume" });
	assert.match(back && "systemMessage" in back ? String(back.systemMessage) : "", /Rail proto: journey j-\w+ is at station write; the agent works on it\. \/rails:rail resume continues it/);
	const resumed = reasonOf(await hook("prompt", { prompt: "/rails:rail resume" }));
	assert.match(resumed, /The owner resumed rail proto: journey j-\w+ is at station write[\s\S]*Work on it now:[\s\S]*Write NOTES\.md/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail log" })), /rail proto[\s\S]*#0 drive plan → \{"steps":\["boil"\]\}\n  open/);

	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail abort" })), /Journey j-\w+ of rail proto closed/);
	assert.equal(await tool("Bash"), undefined, "no tool is limited after abort");
	assert.equal(await hook("stop"), undefined, "and the turn ends normally");
	assert.equal(await hook("session", { source: "resume" }).then((o) => (o && "systemMessage" in o ? o.systemMessage : undefined)), undefined);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail log" })), /aborted: aborted with \/rails:rail abort/);
	assert.match(reasonOf(await hook("prompt", { prompt: "/rails:rail one" })), /Its first station:[\s\S]*Give n = 7/, "a new journey can start");
});

test("without node 22.6 the session start says so instead of failing every hook", () => {
	const { base } = setup();
	const hooks = JSON.parse(readFileSync(join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
	const empty = join(base, "no-node");
	mkdirSync(empty);
	const run = (command: string) => spawnSync("/bin/sh", ["-c", command], { encoding: "utf8", env: { PATH: empty, CLAUDE_PLUGIN_ROOT: ROOT } });
	const start = run(hooks.SessionStart[0].hooks[0].command);
	assert.match(JSON.parse(start.stdout).systemMessage, /needs Node 22\.6 or newer/);
	for (const event of ["PreToolUse", "Stop", "UserPromptSubmit"]) {
		const out = run(hooks[event][0].hooks[0].command);
		assert.deepEqual([out.status, out.stdout], [0, ""], `${event} stays quiet without node`);
	}
});

test("the plugin code imports only node built-ins and its own files, so it runs without node_modules", () => {
	const seen = new Set<string>();
	const walk = (file: string) => {
		if (seen.has(file)) return;
		seen.add(file);
		for (const [, spec] of readFileSync(file, "utf8").matchAll(/^import (?!type )[^;]*? from "([^"]+)";/gm)) {
			if (spec.startsWith("node:")) continue;
			assert.ok(spec.startsWith("."), `${file} imports ${spec}`);
			walk(resolve(dirname(file), spec));
		}
	};
	walk(join(ROOT, "src/claude/hook.ts"));
	walk(join(ROOT, "src/claude/mcp.ts"));
	assert.ok(seen.size > 5);
});

test("Claude Code installs the plugin without an npm install and without a warning", (t) => {
	// Claude Code runs an install in a plugin copy whose root has one of these lockfiles; the plugin needs none (see the test above).
	const git = spawnSync("git", ["ls-files", "package-lock.json", "npm-shrinkwrap.json", "bun.lock", "bun.lockb"], { cwd: ROOT, encoding: "utf8" });
	if (git.status !== 0) return t.skip("not a git checkout");
	assert.equal(git.stdout.trim(), "");
	// Next to pnpm-lock.yaml, any of these fields makes the install say "packages … were not installed … parts of it may not work".
	const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	for (const field of ["dependencies", "optionalDependencies", "peerDependencies", "workspaces"]) assert.equal(manifest[field], undefined, field);
});

test("Claude Code lists tool and think stations as not supported and refuses to start such a rail", async () => {
	const { env, hook, project, tool } = setup();
	const rail = join(project, ".claude", "rails", "auto");
	mkdirSync(rail, { recursive: true });
	writeFileSync(
		join(rail, "rail.js"),
		`export default rail({ description: "Autopilot.", modelInvocation: true, stations: { find: tool("grep"), sort: think(["sort"], { output: { labels: "text[]" } }) }, async run(j) { return await j.tool("find", {}); } });\n`,
	);
	writeFileSync(join(rail, "briefs.md"), "## sort\n\nSort.\n");
	const check = reasonOf(await hook("prompt", { prompt: "/rails:rail check auto" }));
	assert.match(check, /find: tool grep[\s\S]*sort: think → \{ labels: text\[\] \}[\s\S]*station find: tool stations are not supported in Claude Code[\s\S]*station sort: think stations are not supported in Claude Code/);
	const data = answer({ session_id: "s1", cwd: project, args: "check auto" }, env);
	assert.ok(data.kind === "check");
	assert.equal(data.rail.mayStart, false);
	assert.deepEqual(data.rail.stations[0], { id: "find", kind: "tool", tool: "grep" });
	const started = reasonOf(await hook("prompt", { prompt: "/rails:rail auto" }));
	assert.match(started, /rail auto cannot run here: station find: tool stations are not supported in Claude Code/);
	assert.doesNotMatch(started, /Install the skills/);
	assert.match(reasonOf(await tool(BOARD, { rail: "auto", input: {} })), /not supported in Claude Code/);
});
