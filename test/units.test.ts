import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { render, sections, yaml } from "../src/brief.ts";
import { loadRail } from "../src/define.ts";
import { sandboxed } from "../src/exec.ts";
import { check, coerce, parseAnswer, toSchema } from "../src/schema.ts";
import { inside, installSession } from "../src/session.ts";

test("shapes become JSON schema", () => {
	const schema = toSchema({ name: "text", tags: "text[]", size: "lite | full", n: "number?", items: [{ ok: "bool" }], kinds: "(a | b)[]" });
	assert.deepEqual(schema.required, ["name", "tags", "size", "items", "kinds"]);
	assert.equal(schema.properties?.size.enum?.join(","), "lite,full");
	assert.equal(schema.properties?.items.items?.properties?.ok.type, "boolean");
	assert.equal(schema.properties?.kinds.items?.enum?.length, 2);
	assert.throws(() => toSchema({ x: "string" }), /unknown shape/);
});

test("check names the first problem and its path", () => {
	const schema = toSchema({ options: [{ name: "text", cons: "text[]" }] });
	assert.equal(check({ options: [{ name: "a", cons: [] }] }, schema), undefined);
	assert.equal(check({ options: [{ name: "a" }] }, schema), "value.options[0].cons is missing");
	assert.equal(check({ options: [{ name: 1, cons: [] }] }, schema), "value.options[0].name must be text, got number");
});

test("coerce parses JSON strings some providers send", () => {
	const schema = toSchema({ n: "number", list: "text[]" });
	assert.deepEqual(coerce('{"n": 2, "list": ["a"]}', schema), { n: 2, list: ["a"] });
	assert.deepEqual(coerce({ n: "3", list: '["b"]' }, schema), { n: 3, list: ["b"] });
});

test("parseAnswer finds the JSON in a reply", () => {
	assert.deepEqual(parseAnswer('Here:\n```json\n{"a": 1}\n```'), { a: 1 });
	assert.deepEqual(parseAnswer('Result {"a": [1, 2]}'), { a: [1, 2] });
	assert.equal(parseAnswer("no json here"), undefined);
});

test("briefs render values and refuse missing ones", () => {
	const brief = sections("# x\n\n## frame\n\nQuestion: $question\n\nSize $spec.words words, sections $spec.sections.\n\nFrame: $frame\n\n## other\n\n$nope");
	const text = render(
		brief.get("frame") as string,
		{ question: "Why?", spec: { words: 900, sections: ["A", "B"] }, frame: { goal: "g", touches: ["data"] } },
		"frame",
	);
	assert.match(text, /Question: Why\?/);
	assert.match(text, /Size 900 words, sections A, B\./);
	assert.match(text, /goal: g\ntouches: data/);
	assert.throws(() => render(brief.get("other") as string, {}, "brief other"), /brief other uses \$nope/);
	assert.equal(render("Outline:\n$outline", { outline: "1. Summary\n2. Design" }, "brief"), "Outline:\n1. Summary\n2. Design", "multi-line text is inserted as is");
	assert.equal(yaml([{ a: 1, b: ["x", "y"] }]), "- a: 1\n  b: x, y");
});

test("the rfc rail loads with every station and brief resolved", () => {
	const rail = loadRail(join(import.meta.dirname, "..", "rails", "rfc"), "rfc");
	assert.equal(rail.stations.frame.kind, "drive");
	assert.equal(rail.stations["lens-security"].kind, "spawn");
	assert.equal(rail.stations.check.kind, "run");
	assert.deepEqual(rail.input.required, ["question"]);
	assert.match(rail.principles, /One decision per RFC/);
	assert.equal(rail.hash.length, 16);
});

function railDir(code: string, briefs = "## a\n\nDo $x.\n"): string {
	const dir = mkdtempSync(join(tmpdir(), "rail-unit-"));
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "rail.js"), code);
	writeFileSync(join(dir, "briefs.md"), briefs);
	return dir;
}

test("a rail cannot import, use the clock or randomness", async () => {
	assert.throws(
		() => loadRail(railDir('import fs from "node:fs";\nexport default rail({ description: "x", stations: {}, async run() {} });'), "x"),
		/cannot import/,
	);
	const clock = loadRail(railDir('export default rail({ description: "x", stations: {}, async run() { return Date.now(); } });'), "x");
	await assert.rejects(() => clock.run({}, {}), /Date is not allowed/);
	const dice = loadRail(railDir('export default rail({ description: "x", stations: {}, async run() { return Math.random(); } });'), "x");
	await assert.rejects(() => dice.run({}, {}), /Math.random is not allowed/);
});

test("a station whose brief is missing is refused at load", () => {
	assert.throws(
		() => loadRail(railDir('export default rail({ description: "x", stations: { b: drive("b") }, async run() {} });'), "x"),
		/no "## b" in briefs.md/,
	);
});

test("the sandbox wraps a command and opens the network only when asked", () => {
	const off = sandboxed(["git", "status"], { cwd: "/w", net: false, mode: "off" });
	assert.deepEqual(off, ["git", "status"]);
	const closed = sandboxed(["git", "status"], { cwd: "/w", net: false, mode: "bwrap" });
	assert.equal(closed[0], "bwrap");
	assert.ok(closed.includes("--unshare-all") && !closed.includes("--share-net"));
	assert.deepEqual(closed.slice(-3), ["--", "git", "status"]);
	assert.ok(sandboxed(["git", "push"], { cwd: "/w", net: true, mode: "bwrap" }).includes("--share-net"));
});

test("/rail new scaffolds a rail that loads", async () => {
	const { scaffold } = await import("../src/index.ts");
	const dir = join(mkdtempSync(join(tmpdir(), "rail-new-")), "demo");
	scaffold(dir, "demo");
	const rail = loadRail(dir, "demo");
	assert.deepEqual(Object.keys(rail.stations), ["work", "check"]);
	assert.match(rail.description, /What demo does/);
	assert.equal(rail.modelInvocation, false);
	assert.ok(existsSync(join(dir, "rails.d.ts")), "the scaffold ships the types for @ts-check");
	assert.match(readFileSync(join(dir, "rail.js"), "utf8"), /^\/\/ @ts-check\n\/\/\/ <reference path="\.\/rails\.d\.ts" \/>/);
});

test("modelInvocation opens a rail to the agent and must be a boolean", () => {
	assert.equal(loadRail(join(import.meta.dirname, "..", "rails", "rfc"), "rfc").modelInvocation, true);
	const dir = mkdtempSync(join(tmpdir(), "rail-mi-"));
	writeFileSync(join(dir, "rail.js"), 'export default rail({ description: "x", modelInvocation: "yes", stations: {}, async run() {} });');
	assert.throws(() => loadRail(dir, "x"), /modelInvocation must be true or false/);
});

test("the rails section lists only the rails the agent may start", async () => {
	const { railsSection } = await import("../src/index.ts");
	const bare = railsSection([]);
	assert.match(bare, /docs\/authoring\.md/);
	assert.doesNotMatch(bare, /rail_board/);
	const listed = railsSection([{ name: "rfc", description: "Write an RFC." }]);
	assert.ok(listed.startsWith(bare), "the list comes after the docs lines");
	assert.match(listed, /rail_board[^\n]*\n- rfc: Write an RFC\.$/);
});

test("/rail completes subcommands, rail names and journeys", async () => {
	const { railCompletions } = await import("../src/index.ts");
	const rails = [{ name: "rfc", description: "Write an RFC." }, { name: "design-doc", description: "Write a design doc." }];
	assert.deepEqual(railCompletions("", rails, [])?.map((item) => item.label), ["list", "check", "log", "resume", "abort", "docs", "new", "rfc", "design-doc"]);
	assert.deepEqual(railCompletions("r", rails, [])?.map((item) => item.value), ["resume ", "rfc "]);
	assert.deepEqual(railCompletions("check d", rails, [])?.map((item) => item.value), ["check design-doc"]);
	assert.deepEqual(railCompletions("resume j-", rails, ["j-abc"])?.map((item) => item.value), ["resume j-abc"]);
	assert.equal(railCompletions("rfc some input", rails, []), null);
	assert.equal(railCompletions("x", rails, []), null);
});

test("session start registers /rail:<name>, lists open rails, and rail_board refuses closed ones", async () => {
	const { default: rails } = await import("../src/index.ts");
	const root = mkdtempSync(join(tmpdir(), "rail-wire-"));
	const agent = join(root, "agent");
	const work = join(root, "work");
	const write = (dir: string, open: boolean) => {
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "rail.js"), `export default rail({ description: "Rail ${open}.", modelInvocation: ${open}, stations: {}, async run() { return 1; } });`);
	};
	write(join(agent, "rails", "open"), true);
	write(join(agent, "rails", "closed"), false);
	write(join(work, ".pi", "rails", "local"), true);
	const handlers = new Map<string, (event: any, ctx: any) => unknown>();
	const commands = new Map<string, { description: string }>();
	const toolsByName = new Map<string, any>();
	const pi = {
		on: (event: string, handler: (event: any, ctx: any) => unknown) => handlers.set(event, handler),
		registerTool: (tool: any) => toolsByName.set(tool.name, tool),
		registerCommand: (name: string, options: { description: string }) => commands.set(name, options),
		sendUserMessage() {},
		sendMessage() {},
		appendEntry() {},
		exec: async () => ({ stdout: "", stderr: "", code: 0 }),
		getAllTools: () => [],
		getActiveTools: () => [],
		getThinkingLevel: () => "off",
	};
	const before = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agent;
	try {
		rails(pi as any);
		const ctx = { cwd: work, hasUI: false, isProjectTrusted: () => false, sessionManager: { getBranch: () => [] } };
		handlers.get("session_start")?.({ type: "session_start" }, ctx);
		assert.deepEqual([...commands.keys()].sort(), ["rail", "rail:closed", "rail:open"], "an untrusted project's rails get no command");
		assert.equal(commands.get("rail:open")?.description, "Rail · Rail true.");
		const event = { systemPromptOptions: { sections: {} as Record<string, string> } };
		handlers.get("before_agent_start")?.(event, ctx);
		assert.match(event.systemPromptOptions.sections.rails, /\n- open: Rail true\.$/);
		const board = toolsByName.get("rail_board");
		const refused = await board.execute("1", { rail: "closed" }, undefined, undefined, ctx);
		assert.equal(refused.isError, true);
		assert.match(refused.content[0].text, /not open to the agent/);
		const boarded = await board.execute("2", { rail: "open" }, undefined, undefined, ctx);
		assert.equal(boarded.isError, undefined);
	} finally {
		if (before === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = before;
	}
});

/** pi with one ask rail, a TUI whose dialog stays open until the test answers it, and every widget change recorded. */
async function askHarness(appendEntry: () => void = () => {}) {
	const { default: rails } = await import("../src/index.ts");
	const root = mkdtempSync(join(tmpdir(), "rail-ask-"));
	const agent = join(root, "agent");
	mkdirSync(join(agent, "rails", "pick"), { recursive: true });
	writeFileSync(
		join(agent, "rails", "pick", "rail.js"),
		`export default rail({ description: "Pick one.", stations: { q: ask("Pick") }, async run(j) { return { picked: await j.ask("q", { text: "Which?", choices: ["a", "b"] }) }; } });`,
	);
	const handlers = new Map<string, (event: any, ctx: any) => unknown>();
	const commands = new Map<string, any>();
	const messages: string[] = [];
	const notices: string[] = [];
	const widgets: unknown[] = [];
	const dialogs: { done: (value: unknown) => void }[] = [];
	const pi = {
		on: (event: string, handler: (event: any, ctx: any) => unknown) => handlers.set(event, handler),
		registerTool() {},
		registerCommand: (name: string, options: any) => commands.set(name, options),
		sendUserMessage() {},
		sendMessage: (message: { content: string }) => messages.push(message.content),
		appendEntry,
		exec: async () => ({ stdout: "", stderr: "", code: 0 }),
		getAllTools: () => [],
		getActiveTools: () => [],
		getThinkingLevel: () => "off",
	};
	const ui = {
		select: async () => undefined,
		input: async () => undefined,
		notify: (text: string) => notices.push(text),
		setStatus() {},
		setWidget: (_key: string, content: unknown) => widgets.push(content),
		custom: (factory: any) =>
			new Promise((resolve) => {
				const component = factory({ requestRender() {}, terminal: { rows: 31 } }, { fg: (_c: string, t: string) => t, bold: (t: string) => t }, {}, resolve);
				dialogs.push({ done: resolve });
				component.render(61);
			}),
	};
	const ctx = { cwd: root, hasUI: true, mode: "tui", ui, abort() {}, isIdle: () => true, isProjectTrusted: () => true, sessionManager: { getBranch: () => [] } };
	const before = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agent;
	rails(pi as any);
	handlers.get("session_start")?.({ type: "session_start" }, ctx);
	const restore = () => (before === undefined ? delete process.env.PI_CODING_AGENT_DIR : (process.env.PI_CODING_AGENT_DIR = before));
	const command = (args: string) => commands.get("rail").handler(args, ctx);
	const until = async (done: () => boolean) => {
		for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
		assert.ok(done(), "timed out");
	};
	const input = (text: string) => handlers.get("input")?.({ text, source: "interactive" }, ctx);
	const drawn = () => {
		const last = h_widget(widgets.at(-1));
		return last;
	};
	function h_widget(content: unknown): string[] | undefined {
		if (typeof content !== "function") return undefined;
		const component = content({ requestRender() {} }, { fg: (_c: string, t: string) => t });
		const lines = component.render(61);
		component.dispose?.();
		return lines;
	}
	return { command, messages, notices, widgets, dialogs, restore, until, input, drawn };
}

test("/rail abort closes an open question, ends the journey as aborted, and leaves a receipt until the owner writes", async () => {
	const h = await askHarness();
	try {
		await h.command("pick");
		await h.until(() => h.dialogs.length === 1);
		await h.command("abort");
		await h.until(() => h.messages.length === 1);
		assert.match(h.messages.at(-1) ?? "", /aborted/);
		assert.match(h.drawn()?.[0] ?? "", /✗ pick aborted after/, "the widget turns into a receipt");
		h.input("next thing");
		assert.equal(h.widgets.at(-1), undefined, "the receipt goes when the owner writes");
	} finally {
		h.restore();
	}
});

test("a journal that cannot be written still removes the widget and frees the session for the next journey", async () => {
	let full = true;
	const h = await askHarness(() => {
		if (full) throw new Error("ENOSPC");
	});
	try {
		await h.command("pick");
		await h.until(() => h.notices.some((n) => /stopped: ENOSPC/.test(n)));
		assert.equal(h.widgets.at(-1), undefined);
		full = false;
		await h.command("pick");
		await h.until(() => h.dialogs.length === 1);
		h.dialogs[0].done({ choice: "b", comment: "" });
		await h.until(() => h.messages.length === 1);
		assert.match(h.messages.at(-1) ?? "", /done .*picked: b/);
	} finally {
		h.restore();
	}
});

test("a drive station writes only inside the working directory", async () => {
	assert.ok(inside("/tmp/p", "docs/x.md"));
	assert.ok(inside("/tmp/p", "/tmp/p/docs/x.md"));
	assert.ok(!inside("/tmp/p", "/home/a/Projects/other/docs/x.md"));
	assert.ok(!inside("/tmp/p", "../p2/x.md"));
	const handlers = new Map<string, (event: any, ctx?: any) => any>();
	const pi = { registerTool() {}, on: (name: string, handler: any) => handlers.set(name, handler), sendUserMessage() {} };
	const session = installSession(pi as any, () => true);
	const ctx = { cwd: "/tmp/p", isIdle: () => true, hasPendingMessages: () => false };
	const running = session.drive(ctx as any, "draft", "write it", ["write", "edit"]);
	await new Promise((r) => setTimeout(r, 0));
	const call = (path: string) => handlers.get("tool_call")?.({ toolName: "write", input: { path } }, ctx);
	assert.equal(call("docs/design/x.md"), undefined);
	assert.match(call("/home/a/Projects/pi-rails/docs/design/x.md")?.reason ?? "", /writes only inside the working directory \/tmp\/p/);
	handlers.get("agent_settled")?.({});
	await running;
	assert.equal(call("/elsewhere/x.md"), undefined, "outside a station nothing is guarded");
});
