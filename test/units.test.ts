import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { render, sections, yaml } from "../src/brief.ts";
import { describeRail, loadRail, preflight, railSkills, skillStatus } from "../src/define.ts";
import type { JournalRecord } from "../src/journal.ts";
import { sandboxed } from "../src/exec.ts";
import { check, coerce, parseAnswer, toSchema } from "../src/schema.ts";
import { inside, installSession } from "../src/session.ts";
import { think } from "../src/think.ts";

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

test("tool and think stations load, and /rail check shows them", () => {
	const rail = loadRail(
		railDir(
			'export default rail({ description: "x", stations: { find: tool("grep"), sort: think(["a"], { output: { labels: "text[]" } }) }, async run() {} });',
		),
		"x",
	);
	assert.deepEqual(rail.stations.find, { kind: "tool", tool: "grep" });
	assert.equal(rail.stations.sort.kind, "think");
	assert.match(describeRail(rail), /\n {2}find: tool grep\n {2}sort: think → \{ labels: text\[\] \}$/);
	assert.deepEqual(preflight(rail, { tools: new Set(["read"]) }), ["station find: unknown tool grep"]);
	assert.throws(() => loadRail(railDir('export default rail({ description: "x", stations: { s: think(["a"]) }, async run() {} });'), "x"), /think needs an output/);
	assert.throws(() => loadRail(railDir('export default rail({ description: "x", stations: { s: tool("") }, async run() {} });'), "x"), /tool needs a tool name/);
});

test("/rail check of a rail with tool or think stations shows each output's shape; a rail without them still shows → value", () => {
	const tracer = loadRail(join(import.meta.dirname, "..", "bench", "autopilot", "tasks", "todo-fix", "rail-autopilot"), "todo-fix");
	assert.deepEqual(describeRail(tracer).split("\n").slice(1), [
		"  find: tool grep",
		"  classify: think → { todos: [{ file: text, line: number, text: text, kind: bug | feature | cleanup }] }",
		"  confirm: ask",
		"  fix: drive tools=read,edit → { fixed: number, summary: text }",
		"  review: spawn tools=read,grep,find,ls → { findings: [{ file: text, claim: text, severity: blocker | minor }] }",
	]);
	const plain = loadRail(
		railDir('export default rail({ description: "x", stations: { plan: drive(["a"], { tools: ["read"], output: { steps: "text[]", note: "text?" } }), go: spawn(["a"]) }, async run() {} });'),
		"x",
	);
	assert.deepEqual(describeRail(plain).split("\n").slice(1), ["  plan: drive tools=read → value", "  go: spawn tools=none"]);
	const shaped = loadRail(railDir('export default rail({ description: "x", stations: { t: tool("read"), s: think(["a"], { output: { tags: "(a | b)[]", note: "text?" } }) }, async run() {} });'), "x");
	assert.equal(describeRail(shaped).split("\n")[2], "  s: think → { tags: (a | b)[], note: text? }");
});

test("a rail's skills/<name>/SKILL.md loads as a bundled skill, and a change to any file under skills/ changes the rail's hash", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["grill"] }) }, async run() {} });');
	const before = loadRail(dir, "x").hash;
	mkdirSync(join(dir, "skills", "grill", "references", "deep"), { recursive: true });
	writeFileSync(join(dir, "skills", "grill", "SKILL.md"), "---\nname: grill\n---\nGrill hard.\n");
	writeFileSync(join(dir, "skills", "grill", "references", "deep", "notes.md"), "one\n");
	const rail = loadRail(dir, "x");
	assert.deepEqual([...rail.bundledSkills.values()], [{ name: "grill", filePath: join(dir, "skills", "grill", "SKILL.md"), baseDir: join(dir, "skills", "grill"), text: "---\nname: grill\n---\nGrill hard.\n" }]);
	assert.notEqual(rail.hash, before, "adding skills/ changes the hash");
	writeFileSync(join(dir, "skills", "grill", "references", "deep", "notes.md"), "two\n");
	assert.notEqual(loadRail(dir, "x").hash, rail.hash, "a change deep under skills/ changes the hash");
});

test("preflight counts a bundled skill as there; a skill neither bundled nor installed still keeps the rail from starting", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["grill", "magic"] }) }, async run() {} });');
	mkdirSync(join(dir, "skills", "grill"), { recursive: true });
	writeFileSync(join(dir, "skills", "grill", "SKILL.md"), "Grill hard.\n");
	assert.deepEqual(preflight(loadRail(dir, "x"), { skills: new Set(["other"]) }), ["station a: skill magic is not installed"]);
});

test("/rail check marks each station skill bundled, installed or missing, and names an installed namesake that differs from the bundled copy", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["grill", "tea", "magic"] }), b: spawn("a", { skills: ["same"] }) }, async run() {} });');
	const skill = (root: string, name: string, body: string) => {
		mkdirSync(join(root, name), { recursive: true });
		writeFileSync(join(root, name, "SKILL.md"), body);
		return { name, filePath: join(root, name, "SKILL.md"), baseDir: join(root, name) };
	};
	skill(join(dir, "skills"), "grill", "Bundled grill.\n");
	skill(join(dir, "skills"), "same", "Same.\n");
	const home = mkdtempSync(join(tmpdir(), "rail-skills-"));
	const installed = new Map([
		["grill", skill(home, "grill", "Installed grill.\n")],
		["tea", skill(home, "tea", "Tea.\n")],
		["same", skill(home, "same", "Same.\n")],
	]);
	const rail = loadRail(dir, "x");
	assert.deepEqual(
		["grill", "tea", "magic", "same"].map((name) => skillStatus(rail, name, installed)),
		[
			{ name: "grill", status: "bundled", differs: join(home, "grill") },
			{ name: "tea", status: "installed" },
			{ name: "magic", status: "missing" },
			{ name: "same", status: "bundled" },
		],
	);
	assert.deepEqual(describeRail(rail, installed).split("\n").slice(1), [
		`  a: drive tools=none skills=grill (bundled; differs from ${join(home, "grill")}),tea (installed),magic (missing)`,
		"  b: spawn tools=none skills=same (bundled)",
	]);
	assert.deepEqual(railSkills(rail, installed).get("grill"), rail.bundledSkills.get("grill"), "the bundled copy wins over the installed one");
	assert.equal(railSkills(rail, installed).get("tea")?.filePath, join(home, "tea", "SKILL.md"));
});

test("a rail without a skills/ folder keeps the hash it had before bundled skills, dotfiles still left out", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea"] }) }, async run() {} });');
	writeFileSync(join(dir, ".hidden"), "h\n");
	mkdirSync(join(dir, "sub"));
	writeFileSync(join(dir, "sub", "b.txt"), "b\n");
	assert.equal(loadRail(dir, "x").hash, "eb57a6240c6e40bf");
});

test("a regular file named skills is an ordinary rail file: the rail loads, bundles nothing, and its hash is as before", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea"] }) }, async run() {} });');
	writeFileSync(join(dir, ".hidden"), "h\n");
	mkdirSync(join(dir, "sub"));
	writeFileSync(join(dir, "sub", "b.txt"), "b\n");
	writeFileSync(join(dir, "skills"), "not a folder\n");
	const rail = loadRail(dir, "x");
	assert.equal(rail.hash, "e0ae6051cab25804");
	assert.equal(rail.bundledSkills.size, 0);
});

test("every file under skills/ counts for the hash, dotfiles included; a dot folder is no bundle; differs compares dotfiles too", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea", ".tea"] }) }, async run() {} });');
	mkdirSync(join(dir, "skills", "tea"), { recursive: true });
	mkdirSync(join(dir, "skills", ".tea"), { recursive: true });
	writeFileSync(join(dir, "skills", "tea", "SKILL.md"), "Tea.\n");
	writeFileSync(join(dir, "skills", ".tea", "SKILL.md"), "Hidden tea.\n");
	writeFileSync(join(dir, "skills", "tea", ".notes"), "one\n");
	const before = loadRail(dir, "x");
	assert.deepEqual([...before.bundledSkills.keys()], ["tea"]);
	writeFileSync(join(dir, "skills", "tea", ".notes"), "two\n");
	assert.notEqual(loadRail(dir, "x").hash, before.hash, "a dotfile in a bundle changes the hash");
	writeFileSync(join(dir, "skills", ".tea", "SKILL.md"), "Other hidden tea.\n");
	const after = loadRail(dir, "x");
	const home = mkdtempSync(join(tmpdir(), "rail-skills-"));
	mkdirSync(join(home, "tea"));
	writeFileSync(join(home, "tea", "SKILL.md"), "Tea.\n");
	writeFileSync(join(home, "tea", ".notes"), "one\n");
	const installed = new Map([["tea", { name: "tea", filePath: join(home, "tea", "SKILL.md"), baseDir: join(home, "tea") }]]);
	assert.deepEqual(skillStatus(after, "tea", installed), { name: "tea", status: "bundled", differs: join(home, "tea") }, "copies that differ only in a dotfile differ");
});

test("/rail check: a skill whose copies cannot be compared still gets a line, as differing with the reason, and the rest renders", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea", "milk"] }) }, async run() {} });');
	mkdirSync(join(dir, "skills", "tea"), { recursive: true });
	writeFileSync(join(dir, "skills", "tea", "SKILL.md"), "Tea.\n");
	const home = mkdtempSync(join(tmpdir(), "rail-skills-"));
	mkdirSync(join(home, "tea"));
	writeFileSync(join(home, "tea", "SKILL.md"), "Tea.\n");
	symlinkSync(join(home, "gone"), join(home, "tea", "references"));
	const installed = new Map([["tea", { name: "tea", filePath: join(home, "tea", "SKILL.md"), baseDir: join(home, "tea") }]]);
	const rail = loadRail(dir, "x");
	const status = skillStatus(rail, "tea", installed);
	assert.equal(status.differs, join(home, "tea"));
	assert.match(status.reason ?? "", /ENOENT/);
	assert.match(describeRail(rail, installed).split("\n")[1], new RegExp(`^  a: drive tools=none skills=tea \\(bundled; differs from ${join(home, "tea")}: could not compare: ENOENT[^)]*\\),milk \\(missing\\)$`));
});

test("a bundle must be plain files: a linked or non-file SKILL.md, a link anywhere under skills/ or a bad folder name keeps the rail from loading", () => {
	const code = 'export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea"] }) }, async run() {} });';
	const bundle = (make: (skills: string) => void) => {
		const dir = railDir(code);
		mkdirSync(join(dir, "skills"));
		make(join(dir, "skills"));
		return dir;
	};
	const outside = join(mkdtempSync(join(tmpdir(), "rail-outside-")), "x.md");
	writeFileSync(outside, "Outside.\n");
	let dir = bundle((s) => (mkdirSync(join(s, "tea")), symlinkSync(outside, join(s, "tea", "SKILL.md"))));
	assert.throws(() => loadRail(dir, "x"), new RegExp(`${join(dir, "skills", "tea", "SKILL.md")} is a link`));
	dir = bundle((s) => mkdirSync(join(s, "tea", "SKILL.md"), { recursive: true }));
	assert.throws(() => loadRail(dir, "x"), new RegExp(`${join(dir, "skills", "tea", "SKILL.md")} is not a regular file`));
	dir = bundle((s) => (mkdirSync(join(s, "tea", "references"), { recursive: true }), writeFileSync(join(s, "tea", "SKILL.md"), "Tea.\n"), symlinkSync(outside, join(s, "tea", "references", ".x.md"))));
	assert.throws(() => loadRail(dir, "x"), new RegExp(`${join(dir, "skills", "tea", "references", ".x.md")} is a link`));
	dir = bundle((s) => (mkdirSync(join(s, 'te"a')), writeFileSync(join(s, 'te"a', "SKILL.md"), "Tea.\n")));
	assert.throws(() => loadRail(dir, "x"), /skill folder te"a: a name is letters, digits, _ \. and -/);
});

test("a bundle walk rejects a FIFO under skills/ without reading it: the rail does not load and differs gives the reason, both naming the path", () => {
	const dir = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea"] }) }, async run() {} });');
	mkdirSync(join(dir, "skills", "tea"), { recursive: true });
	writeFileSync(join(dir, "skills", "tea", "SKILL.md"), "Tea.\n");
	assert.equal(spawnSync("mkfifo", [join(dir, "skills", "tea", ".notes")]).status, 0);
	assert.throws(() => loadRail(dir, "x"), new RegExp(`${join(dir, "skills", "tea", ".notes")} is not a regular file or directory`));
	const plain = railDir('export default rail({ description: "x", stations: { a: drive("a", { skills: ["tea"] }) }, async run() {} });');
	mkdirSync(join(plain, "skills", "tea"), { recursive: true });
	writeFileSync(join(plain, "skills", "tea", "SKILL.md"), "Tea.\n");
	const installed = new Map([["tea", { name: "tea", filePath: join(dir, "skills", "tea", "SKILL.md"), baseDir: join(dir, "skills", "tea") }]]);
	assert.match(skillStatus(loadRail(plain, "x"), "tea", installed).reason ?? "", new RegExp(`${join(dir, "skills", "tea", ".notes")} is not a regular file or directory`));
});

test("pi's session skills never include a rail's skills/, whether the rail is in the project, the user's folder or shipped in this package", async () => {
	const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8"));
	assert.deepEqual(Object.keys(pkg.pi), ["extensions"], "the package gives pi extensions only, no skills");
	const { DefaultPackageManager, SettingsManager } = await import("@earendil-works/pi-coding-agent");
	const root = mkdtempSync(join(tmpdir(), "rail-pi-skills-"));
	const [cwd, agentDir, shipped] = [join(root, "work"), join(root, "agent"), join(root, "package")];
	const skill = (dir: string, name: string) => {
		mkdirSync(join(dir, name), { recursive: true });
		writeFileSync(join(dir, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name}\n---\nx\n`);
	};
	skill(join(cwd, ".pi", "rails", "r", "skills"), "in-project-rail");
	skill(join(agentDir, "rails", "r", "skills"), "in-user-rail");
	skill(join(shipped, "rails", "r", "skills"), "in-shipped-rail");
	skill(join(agentDir, "skills"), "installed");
	mkdirSync(join(shipped, "src"), { recursive: true });
	writeFileSync(join(shipped, "package.json"), JSON.stringify(pkg));
	writeFileSync(join(shipped, "src", "index.ts"), "export default () => {};\n");
	const resolved = await new DefaultPackageManager({ cwd, agentDir, settingsManager: SettingsManager.inMemory({ packages: [shipped] }) }).resolve();
	assert.deepEqual(
		resolved.skills.map((s) => s.path).filter((path) => path.startsWith(root)),
		[join(agentDir, "skills", "installed", "SKILL.md")],
		"pi finds the installed skill and none of the rails' skills",
	);
	assert.deepEqual(resolved.extensions.map((e) => e.path), [join(shipped, "src", "index.ts")]);
});

/** A model registry that answers each streamSimple call with the next scripted reply and keeps what it was sent. */
function fakeRegistry(replies: unknown[]) {
	const sent: { model: any; context: any; options: any }[] = [];
	const usage = { input: 100, output: 20, cacheRead: 5, cacheWrite: 0, totalTokens: 125, cost: { total: 0.002 } };
	const registry = {
		streamSimple(model: any, context: any, options: any) {
			sent.push({ model, context: structuredClone({ ...context, tools: context.tools }), options });
			const value = replies.shift();
			return { result: async () => ({ role: "assistant", content: [{ type: "toolCall", id: `c${sent.length}`, name: "submit", arguments: { value } }], usage, stopReason: "toolUse" }) };
		},
	};
	return { registry, sent };
}

const MODEL = { provider: "anthropic", id: "claude-haiku-5-5", api: "anthropic-messages" };
const LABELS = { type: "object", properties: { labels: { type: "array", items: { type: "string" } } }, required: ["labels"] } as const;

test("a think step makes one call through the model registry with the session's model and returns the value the schema accepts", async () => {
	const { registry, sent } = fakeRegistry([{ labels: ["bug"] }]);
	const metered = await think({ registry, model: MODEL, thinking: "off", system: "sys", user: "Classify each TODO", output: LABELS as any });
	assert.equal(sent.length, 1);
	assert.equal(sent[0].model, MODEL);
	assert.deepEqual(metered.value, { labels: ["bug"] });
	assert.deepEqual(metered.usage, { input: 100, output: 20, cacheRead: 5, cacheWrite: 0, cost: 0.002, turns: 1, toolCalls: 1, durationMs: metered.usage.durationMs });
	assert.deepEqual(sent[0].options.onPayload({ max_tokens: 1 }, MODEL), { max_tokens: 1, tool_choice: { type: "tool", name: "submit" } }, "with thinking off the answer tool is forced");
});

test("a think answer the schema refuses is retried once with the reason, and a second refusal fails the step with it", async () => {
	const fixed = fakeRegistry([{ labels: "bug" }, { labels: ["bug"] }]);
	const value = await think({ registry: fixed.registry, model: MODEL, thinking: "off", system: "s", user: "u", output: LABELS as any });
	assert.deepEqual(value.value, { labels: ["bug"] });
	assert.equal(fixed.sent.length, 2);
	assert.match(JSON.stringify(fixed.sent[1].context.messages.at(-1)), /labels must be an array|labels/);
	assert.equal(value.usage.turns, 2);
	const wrong = fakeRegistry([{ labels: 1 }, { nope: true }]);
	await assert.rejects(think({ registry: wrong.registry, model: MODEL, thinking: "off", system: "s", user: "u", output: LABELS as any }), /no valid value: .*labels/);
	assert.equal(wrong.sent.length, 2, "one retry, no more");
});

test("with thinking on, a think step does not force the answer tool and still checks the answer", async () => {
	const { registry, sent } = fakeRegistry([{ labels: 2 }, { labels: ["debt"] }]);
	const metered = await think({ registry, model: MODEL, thinking: "medium", system: "s", user: "u", output: LABELS as any });
	assert.deepEqual(metered.value, { labels: ["debt"] });
	assert.equal(sent[0].options.reasoning, "medium");
	assert.equal(sent[0].options.onPayload?.({ max_tokens: 1 }, MODEL), undefined, "the payload goes out unchanged");
});

/**
 * pi with one rail of tool, think, ask, tool and drive. The fake agent calls rail_step when a message tells it to,
 * and its executeTool runs every tool_call handler first, as pi's does.
 */
async function leaseHarness(railCode: string, tools = ["grep", "read"], active = tools, options: { hold?: boolean; inactive?: string[]; lateFirstTurn?: boolean } = {}) {
	const { default: rails } = await import("../src/index.ts");
	const root = mkdtempSync(join(tmpdir(), "rail-lease-"));
	const agent = join(root, "agent");
	mkdirSync(join(agent, "rails", "trace"), { recursive: true });
	writeFileSync(join(agent, "rails", "trace", "rail.js"), railCode);
	writeFileSync(join(agent, "rails", "trace", "briefs.md"), "## sort\n\nSort $hits.\n\n## fix\n\nFix $first.\n");
	const handlers = new Map<string, ((event: any, ctx: any) => any)[]>();
	const commands = new Map<string, any>();
	const toolsByName = new Map<string, any>();
	const events: string[] = [];
	const notices: string[] = [];
	const entries: { type: string; customType: string; data: unknown }[] = [];
	let idle = true;
	/** With options.hold, the agent's first turn asked for rail_step does not call it and lasts until ctx.abort(). */
	let held = options.hold ?? false;
	let abortTurn: (() => void) | undefined;
	/** With options.lateFirstTurn, pi starts the first turn only when the test calls startLateTurn, as while it still validates the prompt. */
	let late: string | undefined;
	let deferFirst = options.lateFirstTurn ?? false;
	const emit = (name: string, event: any, ctx?: any) => (handlers.get(name) ?? []).map((handler) => handler(event, ctx));
	const toolCtx = {
		async executeTool(name: string, args: any) {
			const blocked = emit("tool_call", { toolName: name, input: args, parentToolCallId: "step-1" }, ctx).find((r) => r?.block);
			if (blocked) return { toolCall: { name }, result: { content: [{ type: "text", text: `Tool call blocked: ${blocked.reason}` }], details: undefined }, isError: true };
			events.push(`executeTool ${name}`);
			return { toolCall: { name }, result: { content: [{ type: "text", text: `${name} found 2` }], details: { count: 2 } }, isError: false };
		},
	};
	const agentTurn = async (text: string) => {
		idle = false;
		emit("agent_start", { type: "agent_start" }, ctx);
		if (held && text.includes("rail_step")) {
			held = false;
			events.push("carrier pending");
			await new Promise<void>((resolve) => (abortTurn = resolve));
			idle = true;
			emit("agent_settled", { aborted: true }, ctx);
			return;
		}
		if (text.includes("rail_step")) {
			events.push("rail_step called");
			const result = await toolsByName.get("rail_step").execute("step-1", {}, new AbortController().signal, undefined, { ...ctx, ...toolCtx });
			events.push(`rail_step returned${result.terminate ? " (terminate)" : ""}${result.isError ? ` (error: ${result.content[0].text})` : ""}`);
		} else events.push(`brief: ${text.split("\n")[0]}`);
		idle = true;
		emit("agent_settled", {}, ctx);
	};
	const pi = {
		on: (event: string, handler: (event: any, ctx: any) => unknown) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
		registerTool: (tool: any) => toolsByName.set(tool.name, tool),
		registerCommand: (name: string, options: any) => commands.set(name, options),
		sendUserMessage: (text: string) => {
			if (deferFirst) {
				deferFirst = false;
				late = text;
			} else setTimeout(() => void agentTurn(text), 0);
		},
		sendMessage: (message: { content: string }) => events.push(`message: ${message.content}`),
		appendEntry: (customType: string, data: unknown) => entries.push({ type: "custom", customType, data }),
		exec: async () => ({ stdout: "", stderr: "", code: 0 }),
		getAllTools: () => [...tools, ...toolsByName.keys()].map((name) => ({ name })),
		getActiveTools: () => [...active, ...[...toolsByName.keys()].filter((name) => !options.inactive?.includes(name))],
		getThinkingLevel: () => "off",
	};
	const { registry } = fakeRegistry([{ labels: ["bug"] }]);
	const ui = {
		select: async (_title: string, options: string[]) => (events.push("ask"), options[0]),
		input: async () => "",
		notify: (text: string) => notices.push(text),
		setStatus() {},
	};
	const ctx = {
		cwd: root,
		hasUI: true,
		mode: "rpc",
		ui,
		abort: () => abortTurn?.(),
		isIdle: () => idle,
		hasPendingMessages: () => false,
		isProjectTrusted: () => true,
		model: MODEL,
		modelRegistry: registry,
		sessionManager: { getBranch: () => entries },
	};
	const before = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = agent;
	rails(pi as any);
	emit("session_start", { type: "session_start" }, ctx);
	const restore = () => (before === undefined ? delete process.env.PI_CODING_AGENT_DIR : (process.env.PI_CODING_AGENT_DIR = before));
	const until = async (done: () => boolean) => {
		for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 10));
		assert.ok(done(), `timed out; events: ${events.join(" | ")}`);
	};
	const startLateTurn = () => late !== undefined && agentTurn(late);
	return { command: (args: string) => commands.get("rail").handler(args, ctx), on: pi.on, events, notices, entries, restore, until, startLateTurn, hasLateTurn: () => late !== undefined };
}

const TRACE = `export default rail({ description: "Trace.", stations: {
	find: tool("grep"), sort: think(["sort"], { output: { labels: "text[]" } }), go: ask("Go?"), first: tool("read"), fix: drive(["fix"]) },
	async run(j) {
		const hits = await j.tool("find", { pattern: "TODO", path: "src" });
		const sorted = await j.think("sort", { hits: hits.text });
		await j.ask("go", { choices: ["yes", "no"] });
		const first = await j.tool("first", { path: "src/a.ts" });
		await j.drive("fix", { first: first.text });
		return { hits, sorted };
	} });`;

test("a journey of tool, think, ask, tool and drive runs its first four steps inside one rail_step call that returns before the drive brief", async () => {
	const h = await leaseHarness(TRACE);
	try {
		await h.command("trace");
		await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
		assert.deepEqual(
			h.events.filter((e) => !e.startsWith("message:")),
			["rail_step called", "executeTool grep", "ask", "executeTool read", "rail_step returned (terminate)", "brief: [rail trace · station fix · journey " + h.events.find((e) => e.startsWith("brief:"))?.split("journey ")[1]],
		);
		assert.equal(h.events.filter((e) => e === "rail_step called").length, 1);
		const calls = h.entries.map((e) => e.data as JournalRecord).filter((r) => r.t === "call");
		const find = calls.find((r) => r.t === "call" && r.station === "find");
		assert.deepEqual(find && "value" in find && find.value, { ok: true, text: "grep found 2", details: { count: 2 } }, "grep ran through ctx.executeTool");
		assert.match(h.events.at(-1) ?? "", /done/);
	} finally {
		h.restore();
	}
});

test("/rail log shows a think step's tokens, cost and time next to its value", async () => {
	const h = await leaseHarness(TRACE);
	try {
		await h.command("trace");
		await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
		await h.command("log");
		const sort = (h.notices.at(-1) ?? "").split("\n").find((line) => line.includes("think sort"));
		assert.match(sort ?? "", /\{"labels":\["bug"\]\} · 100 in, 20 out, 5 cache read, 0 cache write · 1 turn, \d+ tool calls? · \$0\.0020 · \d+\.\d s$/);
	} finally {
		h.restore();
	}
});

test("a tool a tool_call handler refuses comes back to the rail as ok false with the reason, and the logbook records it", async () => {
	const h = await leaseHarness(
		`export default rail({ description: "Refused.", stations: { find: tool("grep") }, async run(j) { return { found: await j.tool("find", { pattern: "x" }) }; } });`,
	);
	h.on("tool_call", (event: { toolName: string; parentToolCallId?: string }) =>
		event.toolName === "grep" && event.parentToolCallId ? { block: true, reason: "grep is not allowed here" } : undefined,
	);
	try {
		await h.command("trace");
		await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
		const call = h.entries.map((e) => e.data as JournalRecord).find((r) => r.t === "call");
		assert.ok(call && "value" in call);
		const value = call.value as { ok: boolean; text: string };
		assert.equal(value.ok, false);
		assert.match(value.text, /grep is not allowed here/);
		assert.ok(!h.events.includes("executeTool grep"));
	} finally {
		h.restore();
	}
});

test("a rail whose tool is registered but not active, so ctx.executeTool cannot call it, is listed by /rail check and does not start", async () => {
	const h = await leaseHarness(TRACE, ["grep", "read"], ["read"]);
	try {
		await h.command("check trace");
		assert.match(h.notices.at(-1) ?? "", /station find: tool grep is not active in this session/);
		await h.command("trace");
		assert.match(h.notices.at(-1) ?? "", /cannot start:\n- station find: tool grep is not active in this session/);
		assert.deepEqual(h.entries, [], "no journey starts");
	} finally {
		h.restore();
	}
});

test("a rail whose tool the session lacks is listed by /rail check with the missing tool and does not start", async () => {
	const h = await leaseHarness(TRACE, ["read"]);
	try {
		await h.command("check trace");
		assert.match(h.notices.at(-1) ?? "", /find: tool grep[\s\S]*station find: unknown tool grep/);
		await h.command("trace");
		assert.match(h.notices.at(-1) ?? "", /cannot start:\n- station find: unknown tool grep/);
		assert.deepEqual(h.entries, [], "no journey starts");
	} finally {
		h.restore();
	}
});

test("a tool station's write outside the working directory is refused with the reason, like a drive station's", async () => {
	const h = await leaseHarness(
		`export default rail({ description: "Writes.", stations: { put: tool("write") }, async run(j) { return { put: await j.tool("put", { path: "/tmp/rails-outside.txt", content: "x" }) }; } });`,
		["write"],
	);
	try {
		await h.command("trace");
		await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
		const call = h.entries.map((e) => e.data as JournalRecord).find((r) => r.t === "call");
		assert.ok(call && "value" in call);
		const value = call.value as { ok: boolean; text: string };
		assert.equal(value.ok, false);
		assert.match(value.text, /Station put writes only inside the working directory .*; \/tmp\/rails-outside\.txt is outside it/);
		assert.ok(!h.events.includes("executeTool write"));
	} finally {
		h.restore();
	}
});

test("/rail abort while the rail waits for rail_step stops the journey and no tool runs afterwards", async () => {
	const h = await leaseHarness(TRACE, ["grep", "read"], ["grep", "read"], { hold: true });
	try {
		await h.command("trace");
		await h.until(() => h.events.includes("carrier pending"));
		await h.command("abort");
		await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
		await new Promise((r) => setTimeout(r, 50));
		assert.deepEqual(h.events.filter((e) => e.startsWith("executeTool") || e === "rail_step called"), []);
		assert.match(h.events.find((e) => e.startsWith("message: [rail trace")) ?? "", /aborted/);
	} finally {
		h.restore();
	}
});

/** /rail abort before pi starts the turn that asks for rail_step, so ctx.abort() has no turn to abort; then the turn starts. */
async function abortBeforeTurn(h: Awaited<ReturnType<typeof leaseHarness>>) {
	await h.command("trace");
	await h.until(h.hasLateTurn);
	await h.command("abort");
	await h.until(() => h.events.some((e) => e.startsWith("message: [rail trace")));
	const turn = h.startLateTurn();
	const hung = new Promise<"hung">((resolve) => setTimeout(() => resolve("hung"), 500));
	assert.notEqual(await Promise.race([turn, hung]), "hung", `rail_step held the turn open; events: ${h.events.join(" | ")}`);
}

test("/rail abort before the rail_step turn starts makes the late rail_step call return at once with no rail step waiting, and no tool runs", async () => {
	const h = await leaseHarness(TRACE, ["grep", "read"], ["grep", "read"], { lateFirstTurn: true });
	try {
		await abortBeforeTurn(h);
		assert.ok(h.events.includes("rail_step returned (error: No rail step waits for rail_step now.)"), h.events.join(" | "));
		assert.deepEqual(h.events.filter((e) => e.startsWith("executeTool")), []);
		assert.match(h.events.find((e) => e.startsWith("message: [rail trace")) ?? "", /aborted/);
	} finally {
		h.restore();
	}
});

test("after /rail abort before the rail_step turn started, a new journey's tool step gets a fresh rail_step call and runs", async () => {
	const h = await leaseHarness(TRACE, ["grep", "read"], ["grep", "read"], { lateFirstTurn: true });
	try {
		await abortBeforeTurn(h);
		const before = h.events.length;
		await h.command("trace");
		await h.until(() => h.events.slice(before).some((e) => e.startsWith("message: [rail trace")));
		assert.deepEqual(
			h.events.slice(before).filter((e) => e.startsWith("rail_step") || e.startsWith("executeTool")),
			["rail_step called", "executeTool grep", "executeTool read", "rail_step returned (terminate)"],
		);
		assert.match(h.events.slice(before).find((e) => e.startsWith("message: [rail trace")) ?? "", /done/);
	} finally {
		h.restore();
	}
});

test("a rail with tool stations is listed by /rail check and does not start when rail_step is not active", async () => {
	const h = await leaseHarness(TRACE, ["grep", "read"], ["grep", "read"], { inactive: ["rail_step"] });
	try {
		await h.command("check trace");
		assert.match(h.notices.at(-1) ?? "", /cannot start here:\n- tool stations need rail_step, which is not active in this session/);
		await h.command("trace");
		assert.match(h.notices.at(-1) ?? "", /cannot start:\n- tool stations need rail_step/);
		assert.deepEqual(h.entries, [], "no journey starts");
	} finally {
		h.restore();
	}
});

test("/rail check of a rail without tool or think stations shows only its stations, as before tool stations existed", async () => {
	const h = await leaseHarness(`export default rail({ description: "Plain.", stations: { fix: drive(["fix"], { tools: ["nope"] }) }, async run(j) { return await j.drive("fix", { first: "a" }); } });`);
	try {
		await h.command("check trace");
		assert.equal(h.notices.at(-1), "trace (" + (h.notices.at(-1) ?? "").split("(")[1].split(")")[0] + "): Plain.\n  fix: drive tools=nope");
	} finally {
		h.restore();
	}
});

/** installLease alone, on a fake pi whose agent does what onPrompt says with each message. */
async function leaseAlone(onPrompt: (fire: (name: string, event?: unknown) => void, callStep: () => Promise<unknown>) => void, startWithinMs = 50) {
	const { installLease } = await import("../src/lease.ts");
	const handlers = new Map<string, ((event: any) => unknown)[]>();
	const fire = (name: string, event: unknown = {}) => (handlers.get(name) ?? []).forEach((handler) => handler(event));
	let step: any;
	const sent: string[] = [];
	const ctx = { executeTool: async () => ({ result: {}, isError: false }) };
	const pi = {
		on: (name: string, handler: (event: any) => unknown) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
		registerTool: (tool: any) => (step = tool),
		sendUserMessage: (text: string) => {
			sent.push(text);
			setTimeout(() => onPrompt(fire, () => step.execute("s", {}, new AbortController().signal, undefined, ctx)), 0);
		},
	};
	const lease = installLease(pi as any, async () => {}, { startWithinMs });
	return { lease, sent, ctx: { isIdle: () => true, hasPendingMessages: () => false } as any };
}

test("acquiring rail_step fails fast with a reason when pi refuses the prompt before any turn starts", async () => {
	const { lease, ctx } = await leaseAlone(() => {});
	const hung = new Promise<never>((_, no) => setTimeout(() => no(new Error("hung")), 1000));
	await assert.rejects(Promise.race([lease.acquire(ctx, "Run."), hung]), /pi started no turn for the rail_step request/);
});

test("acquiring rail_step stops with the model's error when the turn's model call fails", async () => {
	const { lease, sent, ctx } = await leaseAlone((fire) => {
		fire("agent_start");
		fire("message_end", { message: { role: "assistant", content: [], stopReason: "error", errorMessage: "429 rate limited" } });
		fire("agent_settled", {});
	});
	await assert.rejects(lease.acquire(ctx, "Run."), /the model call failed: 429 rate limited/);
	assert.equal(sent.length, 1, "no second request after a failed model call");
});

test("two tool steps acquiring rail_step at once share one request and one carrier", async () => {
	const { lease, sent, ctx } = await leaseAlone((fire, callStep) => {
		fire("agent_start");
		void callStep().then(() => fire("agent_settled", {}));
	});
	const both = Promise.all([lease.acquire(ctx, "One."), lease.acquire(ctx, "Two.")]);
	const [a, b] = await Promise.race([both, new Promise<never>((_, no) => setTimeout(() => no(new Error("hung")), 1000))]);
	assert.equal(a.ctx, b.ctx);
	assert.equal(sent.length, 1);
	lease.release();
});

test("a value with a non-finite number is refused, not stored as null", () => {
	const schema = toSchema({ n: "number" });
	assert.equal(check(JSON.parse('{"n": 1e999}'), schema), "value.n must be a finite number");
	assert.equal(check(coerce('{"n": -1e999}', schema), schema), "value.n must be a finite number");
	assert.equal(check({ n: 2 }, schema), undefined);
});
