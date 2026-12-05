// A subagent starts without extensions, except the ones RAILS_SPAWN_EXTENSIONS names. With pi-subagents loaded, a spawn
// station runs through its structured delegation instead (ADR-0004).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { runChild, spawnExtensions } from "../src/spawn.ts";
import { harness, type Rails } from "./harness.ts";

// A stand-in for pi that answers with the arguments it was started with.
function echoPi() {
	const script = join(mkdtempSync(join(tmpdir(), "echo-pi-")), "pi.mjs");
	writeFileSync(
		script,
		"const text = JSON.stringify(process.argv.slice(2));\n" +
			"console.log(JSON.stringify({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text }] } }));\n",
	);
	return { command: process.execPath, args: [script] };
}

async function argsWith(setting: string | undefined): Promise<string[]> {
	const before = process.env.RAILS_SPAWN_EXTENSIONS;
	if (setting === undefined) delete process.env.RAILS_SPAWN_EXTENSIONS;
	else process.env.RAILS_SPAWN_EXTENSIONS = setting;
	try {
		return JSON.parse((await runChild({ cwd: tmpdir(), prompt: "p", tools: ["read"], piCommand: echoPi() })).text);
	} finally {
		if (before === undefined) delete process.env.RAILS_SPAWN_EXTENSIONS;
		else process.env.RAILS_SPAWN_EXTENSIONS = before;
	}
}

test("a subagent loads no extensions by default", async () => {
	const args = await argsWith(undefined);
	assert.ok(args.includes("--no-extensions"));
	assert.ok(!args.includes("-e"));
});

test("a subagent loads each extension RAILS_SPAWN_EXTENSIONS names", async () => {
	const args = await argsWith(["/x/claude-use", " /y/other.ts ", ""].join(delimiter));
	const at = args.indexOf("--no-extensions");
	assert.deepEqual(args.slice(at, at + 5), ["--no-extensions", "-e", "/x/claude-use", "-e", "/y/other.ts"]);
});

test("spawnExtensions splits like PATH and drops blanks", () => {
	assert.deepEqual(spawnExtensions(""), []);
	assert.deepEqual(spawnExtensions(`a${delimiter}${delimiter} b `), ["a", "b"]);
});

const TRACER: Rails = {
	tracer: {
		rail: `export default rail({
  description: "A subagent, then maybe a drive.",
  input: { reply: "text" },
  stations: {
    review: spawn("review", { tools: ["read", "grep"], output: { word: "text" } }),
    note: spawn("note"),
    next: drive("next"),
  },
  async run(j, input) {
    const review = await j.spawn("review", { reply: input.reply });
    if (input.reply === "then-drive") await j.drive("next");
    return { word: review.word };
  },
});`,
		briefs: "# tracer\n\n## review\n\nREPLY<<WORD:from-child-pi>>\n\n## note\n\nNOTE\n\n## next\n\nNEXT\n",
	},
};

const USAGE = { input: 1200, output: 40, cacheRead: 800, cacheWrite: 0, cost: 0.0012, turns: 2, toolCalls: 1, durationMs: 3800 };

/** pi.events with pi-subagents' structured delegation on it, as seen from another extension. `answer` decides each
 * request's terminal response; "hang" answers only a cancel. Without `owner`, nobody answers the register event. */
function subagentsBus(options: { owner?: boolean; answer?: (request: any) => Record<string, unknown> | "hang" } = {}) {
	const emitter = new EventEmitter();
	const agents: { name: string; definition: any }[] = [];
	const disposed: string[] = [];
	const requests: any[] = [];
	const cancels: any[] = [];
	const events = {
		on(event: string, handler: (data: any) => void) {
			emitter.on(event, handler);
			return () => void emitter.off(event, handler);
		},
		emit: (event: string, data: unknown) => void emitter.emit(event, data),
	};
	if (options.owner !== false) {
		emitter.on("pi-subagents:runtime-agent-register:v1", (request: any) => {
			agents.push({ name: request.name, definition: request.definition });
			request.result = { ok: true, registration: { dispose: () => disposed.push(request.name) } };
		});
		const respond = (request: any, terminal: Record<string, unknown>) =>
			emitter.emit("prompt-template:subagent:response", { requestId: request.requestId, ownerRunId: request.ownerRunId, nodeId: request.nodeId, ...terminal });
		emitter.on("prompt-template:subagent:request", (request: any) => {
			requests.push(request);
			setTimeout(() => {
				emitter.emit("prompt-template:subagent:started", { requestId: request.requestId, ownerRunId: request.ownerRunId, nodeId: request.nodeId });
				emitter.emit("prompt-template:subagent:update", { requestId: request.requestId, ownerRunId: request.ownerRunId, nodeId: request.nodeId, currentTool: "read", toolCount: 1 });
				const answer = options.answer?.(request) ?? { status: "completed", result: { kind: "structured", value: { word: "delegated" } }, usage: USAGE };
				if (answer !== "hang") setTimeout(() => respond(request, answer), 10);
			}, 10);
		});
		emitter.on("prompt-template:subagent:cancel", (cancel: any) => {
			cancels.push(cancel);
			const request = requests.find((r) => r.requestId === cancel.requestId);
			setTimeout(() => respond(request, { status: "cancelled" }), 10);
		});
	}
	return { events, agents, disposed, requests, cancels };
}

test("with pi-subagents loaded, session start registers one runtime agent per spawn station, with its tools; prompt and tools stay the same", async () => {
	const bus = subagentsBus();
	const h = await harness({ rails: TRACER, events: bus.events });
	const plain = await harness({ rails: TRACER });
	try {
		assert.deepEqual(
			bus.agents.map((agent) => [agent.name, agent.definition.tools]),
			[
				["rail-tracer-review", ["read", "grep"]],
				["rail-tracer-note", []],
			],
		);
		assert.deepEqual([...h.tools.keys()], [...plain.tools.keys()]);
		const section = (x: typeof h) => {
			const event = { systemPromptOptions: { sections: {} as Record<string, string> } };
			x.emit("before_agent_start", event);
			return event.systemPromptOptions.sections;
		};
		assert.deepEqual(section(h), section(plain));
		h.emit("session_start", { type: "session_start" });
		assert.deepEqual(bus.disposed, ["rail-tracer-review", "rail-tracer-note"], "a new session start replaces the agents");
		assert.equal(bus.agents.length, 4);
	} finally {
		h.restore();
		plain.restore();
	}
});

test("when the parent has a codemode tool, each runtime agent gets the station's tools plus codemode, through which subagents call tools", async () => {
	const bus = subagentsBus();
	const h = await harness({ rails: TRACER, events: bus.events, allTools: ["read", "grep", "bash", "codemode", "rail_submit", "rail_board"] });
	try {
		assert.deepEqual(
			bus.agents.map((agent) => [agent.name, agent.definition.tools]),
			[
				["rail-tracer-review", ["read", "grep", "codemode"]],
				["rail-tracer-note", ["codemode"]],
			],
		);
	} finally {
		h.restore();
	}
});

test("a spawn step delegates with the journey id and station#seq, returns the checked value and logs its usage", async () => {
	const bus = subagentsBus();
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		await h.type("/rail tracer go");
		const end = await h.ended();
		assert.match(end.content, /done in .*word: delegated/);
		const journey = h.journal()[0].journey;
		assert.equal(bus.requests.length, 1);
		const [request] = bus.requests;
		assert.equal(request.ownerRunId, journey);
		assert.equal(request.nodeId, "review#0");
		assert.equal(request.agent, "rail-tracer-review");
		assert.equal(request.context, "fresh");
		assert.deepEqual(request.intercomBridge, { mode: "off" }, "no supervisor answers the subagent, so it gets no contact_supervisor tool");
		assert.equal(request.cwd, h.cwd);
		assert.deepEqual(request.result, { kind: "structured", schema: { type: "object", properties: { word: { type: "string" } }, required: ["word"] } });
		assert.match(request.task, /REPLY<<WORD:from-child-pi>>/);
		assert.match(request.task, /structured_output/);
		const call = h.journal().find((record) => record.t === "call");
		assert.deepEqual(call.value, { word: "delegated" });
		assert.deepEqual(call.usage, USAGE);
		h.messages.length = 0;
		await h.type("/rail log " + journey);
		const log = h.notices.at(-1)!.text;
		assert.match(log, /#0 spawn review → \{"word":"delegated"\} · 1200 in, 40 out, 800 cache read, 0 cache write · 2 turns, 1 tool call · \$0\.0012 · 3\.8 s/);
	} finally {
		h.restore();
	}
});

test("a delegated value that breaks the station's schema, or a delegation that fails with an error string or Error, fails the journey", async () => {
	for (const [answer, reason] of [
		[{ status: "completed", result: { kind: "structured", value: { other: 1 } } }, /subagent of station review gave no valid value: .*word/],
		[{ status: "structured_output_failed", error: "no structured_output call" }, /the subagent ended structured_output_failed: no structured_output call/],
		[{ status: "failed", error: new Error("model overloaded") }, /the subagent ended failed: model overloaded/],
	] as const) {
		const bus = subagentsBus({ answer: () => answer });
		const h = await harness({ rails: TRACER, events: bus.events });
		try {
			await h.type("/rail tracer go");
			const end = await h.ended();
			assert.match(end.content, /failed after/);
			assert.match(end.content, reason);
		} finally {
			h.restore();
		}
	}
});

test("a resumed journey sends no second delegation for a finished spawn step", async () => {
	const bus = subagentsBus();
	let hang = true;
	const h = await harness({ rails: TRACER, events: bus.events, agent: (turn) => (hang ? turn.hang() : turn.say("done")) });
	try {
		await h.type("/rail tracer then-drive");
		await h.until(() => h.prompts.length === 1, "the drive station");
		h.ctx.abort();
		assert.match((await h.ended()).content, /paused after/);
		hang = false;
		h.messages.length = 0;
		await h.type("/rail resume");
		assert.match((await h.ended()).content, /done in .*word: delegated/);
		assert.equal(bus.requests.length, 1);
	} finally {
		h.restore();
	}
});

test("without pi-subagents, a spawn step runs as a child pi and logs the child's usage", async () => {
	const bus = subagentsBus({ owner: false });
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		await h.type("/rail tracer go");
		assert.match((await h.ended()).content, /done in .*word: from-child-pi/);
		assert.equal(bus.requests.length, 0);
		const { durationMs, ...usage } = h.journal().find((record) => record.t === "call").usage;
		assert.deepEqual(usage, { input: 100, output: 20, cacheRead: 50, cacheWrite: 5, cost: 0.001, turns: 1, toolCalls: 1 });
		assert.equal(typeof durationMs, "number");
	} finally {
		h.restore();
	}
});

test("RAILS_SPAWN_VIA=child keeps spawn steps on the child pi even with pi-subagents loaded", async () => {
	const bus = subagentsBus();
	process.env.RAILS_SPAWN_VIA = "child";
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		assert.deepEqual(bus.agents, [], "no runtime agents are registered");
		await h.type("/rail tracer go");
		assert.match((await h.ended()).content, /done in .*word: from-child-pi/);
		assert.equal(bus.requests.length, 0);
	} finally {
		delete process.env.RAILS_SPAWN_VIA;
		h.restore();
	}
});

/** A spawn step that cannot run as its registered agent pauses before it starts: no delegation, no child pi, no begin record. */
function assertPausedBeforeStart(h: Awaited<ReturnType<typeof harness>>, bus: ReturnType<typeof subagentsBus>, content: string, cause: RegExp) {
	assert.match(content, /paused after .*station review .*cannot run as its pi-subagents agent/);
	assert.match(content, cause);
	assert.match(content, /\/reload, then \/rail resume.*RAILS_SPAWN_VIA=child/);
	assert.doesNotMatch(content, /from-child-pi/, "no child pi runs in its place");
	assert.equal(bus.requests.length, 0);
	assert.deepEqual(h.journal().filter((record) => record.t === "begin"), [], "the step never started");
}

test("a station pi-subagents refuses to register pauses the journey instead of running as a child pi, and the warning carries pi-subagents' Error message", async () => {
	const bus = subagentsBus();
	const refuse = (request: any) => {
		if (request.name === "rail-tracer-review") request.result = { ok: false, error: new Error("Runtime agent 'rail-tracer-review' conflicts") };
	};
	const events = {
		on: bus.events.on,
		emit(event: string, data: any) {
			if (event === "pi-subagents:runtime-agent-register:v1") refuse(data);
			if (!data.result) bus.events.emit(event, data);
		},
	};
	const h = await harness({ rails: TRACER, events });
	try {
		assert.match(h.notices.map((notice) => notice.text).join("\n"), /pi-subagents refused these spawn stations:\n- rail-tracer-review: Runtime agent 'rail-tracer-review' conflicts/);
		await h.type("/rail tracer go");
		assertPausedBeforeStart(h, bus, (await h.ended()).content, /pi-subagents refused it: Runtime agent 'rail-tracer-review' conflicts/);
	} finally {
		h.restore();
	}
});

test("/rail abort during a delegated spawn cancels the delegation", async () => {
	const bus = subagentsBus({ answer: () => "hang" });
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		await h.type("/rail tracer go");
		await h.until(() => bus.requests.length === 1, "the delegation");
		await h.type("/rail abort");
		const end = await h.ended();
		assert.match(end.content, /aborted after .*aborted with \/rail abort/);
		const [request] = bus.requests;
		assert.deepEqual(bus.cancels, [{ requestId: request.requestId, ownerRunId: request.ownerRunId, nodeId: request.nodeId }]);
	} finally {
		h.restore();
	}
});

test("a spawn step records its start before it delegates", async () => {
	const bus = subagentsBus();
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		await h.type("/rail tracer go");
		await h.ended();
		assert.deepEqual(
			h.journal().filter((record) => record.seq === 0).map((record) => record.t),
			["begin", "call"],
		);
	} finally {
		h.restore();
	}
});

test("pi stopped between a delegation and its result: resume does not delegate again until the owner chooses to", async () => {
	const first = subagentsBus({ answer: () => "hang" });
	const crashed = await harness({ rails: TRACER, events: first.events });
	await crashed.type("/rail tracer go");
	await crashed.until(() => first.requests.length === 1, "the delegation");
	// pi stops here: the logbook is all the next pi run gets.
	const entries = crashed.entries.slice();
	crashed.restore();
	for (const [choice, delegations, outcome] of [
		["Pause the journey", 0, /paused after .*review.*started and never finished/],
		["Run it again", 1, /done in .*word: delegated/],
	] as const) {
		const bus = subagentsBus();
		const h = await harness({ rails: TRACER, events: bus.events, entries, select: (title) => (/never finished/.test(title) ? choice : undefined) });
		try {
			await h.type("/rail resume");
			assert.match((await h.ended()).content, outcome);
			assert.ok(h.selects.some((select) => /Step review \(spawn\) started and never finished/.test(select.title)), "the owner is asked");
			assert.equal(bus.requests.length, delegations);
		} finally {
			h.restore();
		}
	}
	await crashed.type("/rail abort");
});

test("two spawn stations whose agent names collide register neither; both pause the journey, with a warning naming both", async () => {
	const bus = subagentsBus();
	const station = (name: string) => `export default rail({
  description: "Collides.",
  input: { reply: "text" },
  stations: { "${name}": spawn("s", { tools: ${name === "review" ? '["read"]' : '["read", "bash"]'}, output: { word: "text" } }), other: spawn("s") },
  async run(j) { return await j.spawn("${name}"); },
});`;
	const rails: Rails = {
		alpha: { rail: station("beta-review"), briefs: "## s\n\nREPLY<<WORD:from-child-pi>>\n" },
		"alpha-beta": { rail: station("review"), briefs: "## s\n\nREPLY<<WORD:from-child-pi>>\n" },
	};
	const h = await harness({ rails, events: bus.events });
	try {
		assert.deepEqual(bus.agents.map((agent) => agent.name).sort(), ["rail-alpha-beta-other", "rail-alpha-other"]);
		assert.match(h.notices.map((notice) => notice.text).join("\n"), /share a runtime agent name.*rename one:\n- rail-alpha-beta-review: alpha\/beta-review and alpha-beta\/review/);
		for (const [rail, station] of [["alpha", "beta-review"], ["alpha-beta", "review"]]) {
			h.messages.length = 0;
			await h.type(`/rail ${rail} go`);
			const content = (await h.ended()).content;
			assert.match(content, new RegExp(`paused after .*station ${station} .*shares its agent name rail-alpha-beta-review with another station.*RAILS_SPAWN_VIA=child`));
			assert.doesNotMatch(content, /from-child-pi/);
		}
		assert.equal(bus.requests.length, 0);
		assert.deepEqual(h.journal().filter((record) => record.t === "begin"), []);
	} finally {
		h.restore();
	}
});

test("without pi-subagents, stations whose agent names all collide still run as a child pi", async () => {
	const station = (name: string) => `export default rail({
  description: "Collides.",
  input: { reply: "text" },
  stations: { "${name}": spawn("s", { output: { word: "text" } }) },
  async run(j) { return await j.spawn("${name}"); },
});`;
	const rails: Rails = {
		alpha: { rail: station("beta-review"), briefs: "## s\n\nREPLY<<WORD:from-child-pi>>\n" },
		"alpha-beta": { rail: station("review"), briefs: "## s\n\nREPLY<<WORD:from-child-pi>>\n" },
	};
	const h = await harness({ rails, events: { on: () => () => {}, emit: () => {} } });
	try {
		await h.type("/rail alpha go");
		assert.match((await h.ended()).content, /done in .*from-child-pi/);
	} finally {
		h.restore();
	}
});

test("a spawn station whose tools changed since session start pauses the journey and says so; after /reload, resume delegates without asking to run it again", async () => {
	const bus = subagentsBus();
	const h = await harness({ rails: TRACER, events: bus.events });
	try {
		const file = join(h.root, "agent", "rails", "tracer", "rail.js");
		writeFileSync(file, readFileSync(file, "utf8").replace('tools: ["read", "grep"]', 'tools: ["read", "grep", "bash"]'));
		await h.type("/rail tracer go");
		assertPausedBeforeStart(h, bus, (await h.ended()).content, /its tools changed since this session started \(read, grep → read, grep, bash\)/);
		h.emit("session_start", { type: "session_start" });
		h.messages.length = 0;
		await h.type("/rail resume");
		assert.match((await h.ended()).content, /done in .*word: delegated/);
		assert.deepEqual(bus.requests.map((request) => request.agent), ["rail-tracer-review"]);
		assert.deepEqual(bus.agents.at(-2)?.definition.tools, ["read", "grep", "bash"], "/reload registered the new tools");
		assert.ok(!h.selects.some((select) => /never finished/.test(select.title)), "a step that never started is not offered to run again");
	} finally {
		h.restore();
	}
});

test("without a UI, the reason pi-subagents refused a station is still told", async () => {
	const bus = subagentsBus();
	const events = {
		on: bus.events.on,
		emit(event: string, data: any) {
			if (event === "pi-subagents:runtime-agent-register:v1" && data.name === "rail-tracer-review") data.result = { ok: false, error: "conflicts" };
			if (!data.result) bus.events.emit(event, data);
		},
	};
	const logged: string[] = [];
	const log = console.log;
	console.log = (...args: unknown[]) => void logged.push(args.join(" "));
	try {
		const h = await harness({ rails: TRACER, events, mode: "none" });
		h.restore();
	} finally {
		console.log = log;
	}
	assert.match(logged.join("\n"), /pi-subagents refused these spawn stations:\n- rail-tracer-review: conflicts/);
});
