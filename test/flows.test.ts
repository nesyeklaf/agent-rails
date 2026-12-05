// What the owner meets when they use rails: starting a journey, writing while it runs, its stations failing or being
// stopped, its end, and the /rail commands around it. Each test drives agent-rails through test/harness.ts the way pi
// would and checks what the person sees or what lands in the session. CASES.md maps each case to its test.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { harness, type Rails } from "./harness.ts";

const ECHO = {
	rail: `export default rail({
  description: "Echo a task.",
  input: { task: "text", times: "number?" },
  stations: { say: run(["echo"]) },
  async run(j, input) {
    const said = await j.run("say", [input.task]);
    return { task: input.task, times: input.times ?? 1, out: said.stdout.trim() };
  },
});`,
};
const WORK = {
	rail: `export default rail({
  description: "One drive station with a value.",
  modelInvocation: true,
  input: { task: "text" },
  stations: { work: drive("work", { tools: ["read", "write"], output: { done: "text" } }), say: run(["echo", "after"]) },
  async run(j, input) {
    const work = await j.drive("work", { task: input.task });
    await j.run("say");
    return { done: work.done };
  },
});`,
	briefs: "# work\n\n## work\n\nDo this: $task\n",
};

const all = (extra: Rails = {}): Rails => ({ echo: ECHO, work: WORK, ...extra });
const submit = (done: string) => async (turn: { call(tool: string, input?: object): Promise<unknown> }) => void (await turn.call("rail_submit", { value: { done } }));

test("/rail <name> text fills the rail's first input field and the journey ends with its result", async () => {
	const h = await harness({ rails: all() });
	try {
		await h.type("/rail echo hello world");
		const end = await h.ended();
		assert.match(end.content, /\[rail echo · journey j-\w+\] done in \d+:\d\d\. /);
		assert.match(end.content, /task: hello world/);
		assert.equal(end.triggerTurn, false, "a journey the owner started does not wake the agent");
		assert.ok(h.said(/Rail echo: journey j-\w+ starts\./));
		const [start, , end2] = [h.journal()[0], h.journal()[1], h.journal().at(-1)];
		assert.equal(start.t, "start");
		assert.deepEqual(start.input, { task: "hello world" });
		assert.equal(end2.t, "end");
		assert.equal(end2.outcome, "done");
	} finally {
		h.restore();
	}
});

test("/rail:<name> starts the same journey, and JSON input fills several fields", async () => {
	const h = await harness({ rails: all() });
	try {
		assert.ok(h.commands.has("rail:echo"), "each rail is a command");
		assert.match(h.commands.get("rail:echo")!.description, /Echo a task/);
		await h.type('/rail:echo {"task":"hi","times":3}');
		const end = await h.ended();
		assert.match(end.content, /times: 3/);
	} finally {
		h.restore();
	}
});

test("input of the wrong shape is refused with the shape, and no journey starts", async () => {
	const h = await harness({ rails: all() });
	try {
		await h.type('/rail echo {"task":"hi","times":"three"}');
		const notice = h.notices.at(-1)!;
		assert.equal(notice.level, "error");
		assert.match(notice.text, /times/);
		assert.match(notice.text, /Input shape:/);
		await h.type("/rail echo {not json");
		assert.equal(h.notices.at(-1)!.level, "error");
		await h.type("/rail echo");
		assert.match(h.notices.at(-1)!.text, /task/, "a missing required field is named");
		assert.equal(h.journal().length, 0);
	} finally {
		h.restore();
	}
});

test("an unknown rail is refused by name", async () => {
	const h = await harness({ rails: all() });
	try {
		await h.type("/rail nope");
		assert.equal(h.notices.at(-1)!.level, "error");
		assert.match(h.notices.at(-1)!.text, /nope/);
		await h.type("/rail ../echo");
		assert.equal(h.notices.at(-1)!.level, "error");
		assert.equal(h.journal().length, 0);
	} finally {
		h.restore();
	}
});

test("a second journey does not start while one runs, and the agent cannot board one either", async () => {
	const h = await harness({ rails: all(), agent: (turn) => turn.hang() });
	try {
		await h.type("/rail work first");
		await h.until(() => h.prompts.length === 1, "the drive station's turn");
		await h.type("/rail echo second");
		assert.ok(h.notices.some((n) => n.level === "warning" && /still running/.test(n.text)));
		const boarded = await h.board("work", { task: "x" });
		assert.equal(boarded.isError, true);
		assert.match(boarded.text, /is running/);
		const guard = h.emit("tool_call", { toolName: "rail_board", input: { rail: "work" } }) as { block: boolean; reason: string };
		assert.equal(guard.block, true);
		assert.equal(h.journal().filter((r) => r.t === "start").length, 1);
		await h.type("/rail abort");
		await h.ended();
	} finally {
		h.restore();
	}
});

test("a rail whose tool or skill is missing does not start and says what is missing", async () => {
	const rails = all({
		needs: {
			rail: 'export default rail({ description: "Needs things.", stations: { a: drive("a", { tools: ["teleport"], skills: ["magic"] }) }, async run(j) { await j.drive("a"); return {}; } });',
			briefs: "# needs\n\n## a\n\nGo.\n",
		},
	});
	const h = await harness({ rails, skills: ["other"] });
	try {
		await h.type("/rail needs");
		const notice = h.notices.at(-1)!;
		assert.equal(notice.level, "error");
		assert.match(notice.text, /cannot start/);
		assert.match(notice.text, /unknown tool teleport/);
		assert.match(notice.text, /skill magic is not installed/);
		assert.equal(h.journal().length, 0);
	} finally {
		h.restore();
	}
});

test("a rail brings the skills its stations name: a bundled skill starts the rail and wins over an installed one, and /rail check says where each comes from", async () => {
	const rails = all({
		bundled: {
			rail: 'export default rail({ description: "Brings a skill.", stations: { a: drive("a", { output: { done: "text" }, skills: ["magic", "spell", "other"] }) }, async run(j) { return await j.drive("a"); } });',
			briefs: "# bundled\n\n## a\n\nGo.\n",
			files: { "skills/magic/SKILL.md": "---\nname: magic\n---\nBUNDLED-magic, see references/a.md\n", "skills/magic/references/a.md": "a\n", "skills/spell/SKILL.md": "BUNDLED-spell\n" },
		},
	});
	const h = await harness({ rails, skills: ["magic", "other"], agent: submit("ok") });
	const magic = join(h.root, "agent", "rails", "bundled", "skills", "magic");
	try {
		await h.type("/rail check bundled");
		assert.equal(
			h.notices.at(-1)!.text.split("\n")[1],
			`  a: drive tools=none skills=magic (bundled; differs from ${join(h.root, "skills", "magic")}),spell (bundled),other (installed) → value`,
		);
		assert.equal(h.journal().length, 0, "check starts nothing");
		await h.type("/rail bundled");
		await h.ended();
		assert.match(h.prompts[0], new RegExp(`<skill name="magic" location="${magic}/SKILL\\.md">\nReferences are relative to ${magic}\\.\n\nBUNDLED-magic`));
		assert.doesNotMatch(h.prompts[0], /SKILL-magic/, "the installed namesake stays out");
		assert.match(h.prompts[0], /BUNDLED-spell[\s\S]*SKILL-other/);
	} finally {
		h.restore();
	}
});

test("pi's empty skill list is a known list: a rail whose later station names a skill neither bundled nor installed does not start", async () => {
	const rails = all({
		later: {
			rail: 'export default rail({ description: "Later skill.", stations: { a: drive("a", { skills: ["tea"] }), b: drive("b", { skills: ["milk"] }) }, async run(j) { await j.drive("a"); await j.drive("b"); return {}; } });',
			briefs: "# later\n\n## a\n\nA.\n\n## b\n\nB.\n",
			files: { "skills/tea/SKILL.md": "Tea.\n" },
		},
	});
	const h = await harness({ rails, skills: [] });
	try {
		await h.type("/rail later");
		assert.match(h.notices.at(-1)!.text, /cannot start[\s\S]*station b: skill milk is not installed/);
		assert.equal(h.journal().length, 0);
		assert.equal(h.prompts.length, 0);
	} finally {
		h.restore();
	}
	const unknown = await harness({ rails, skills: null });
	try {
		await unknown.type("/rail check later");
		assert.deepEqual(unknown.notices.at(-1)!.text.split("\n").slice(1), ["  a: drive tools=none skills=tea (bundled)", "  b: drive tools=none skills=milk (not known yet)"]);
	} finally {
		unknown.restore();
	}
});

test("a station gets the bundled skill text the journey's start hash covers, also when SKILL.md changes while the journey runs", async () => {
	const rails = all({
		steep: {
			rail: 'export default rail({ description: "Ask, then brew.", stations: { pick: ask("Pick"), brew: drive("brew", { skills: ["tea"] }) }, async run(j) { await j.ask("pick", { text: "Go?", choices: ["go"] }); return await j.drive("brew"); } });',
			briefs: "# steep\n\n## brew\n\nBrew.\n",
			files: { "skills/tea/SKILL.md": "OLD tea.\n" },
		},
	});
	const h = await harness({ rails, skills: [], agent: (turn) => turn.say("done") });
	try {
		await h.type("/rail steep");
		await h.until(() => h.dialogs.length === 1, "the dialog");
		writeFileSync(join(h.root, "agent", "rails", "steep", "skills", "tea", "SKILL.md"), "NEW tea.\n");
		h.dialogs[0].answer("go");
		await h.ended();
		assert.match(h.prompts[0], /OLD tea\./);
		assert.doesNotMatch(h.prompts[0], /NEW tea/);
	} finally {
		h.restore();
	}
});

test("a tool that exists but is not active is named, and its station goes without it", async () => {
	const h = await harness({ rails: all(), activeTools: ["read", "rail_submit", "rail_board"], agent: submit("ok") });
	try {
		await h.type("/rail work task");
		await h.ended();
		assert.ok(h.notices.some((n) => n.level === "warning" && /write not active/.test(n.text)));
		assert.match(h.prompts[0], /Tools in this station: read\. /);
	} finally {
		h.restore();
	}
});

test("an untrusted project's rails stay closed, the user's rails still run", async () => {
	const h = await harness({ rails: all(), project: { local: ECHO }, trusted: false });
	try {
		assert.ok(!h.commands.has("rail:local"), "no command for a project rail in an untrusted project");
		await h.type("/rail local hi");
		assert.equal(h.notices.at(-1)!.level, "error");
		await h.type("/rail echo hi");
		await h.ended();
	} finally {
		h.restore();
	}
	const t = await harness({ project: { local: ECHO } });
	try {
		assert.ok(t.commands.has("rail:local"), "a trusted project's rail is a command");
		await t.type("/rail local hi");
		await t.ended();
	} finally {
		t.restore();
	}
});

test("a rail that does not load stays listed with its error and is refused at start", async () => {
	const h = await harness({ rails: all({ broken: { rail: "export default rail({ stations: {} });" } }) });
	try {
		assert.match(h.commands.get("rail:broken")!.description, /does not load: .*needs an async run/);
		await h.type("/rail broken");
		assert.equal(h.notices.at(-1)!.level, "error");
		assert.match(h.notices.at(-1)!.text, /needs an async run/);
	} finally {
		h.restore();
	}
});

test("an unfinished journey from earlier in the session is announced when pi starts", async () => {
	const entries = [{ type: "custom", customType: "rail", data: { t: "start", journey: "j-old", rail: "echo", hash: "x", input: {}, at: "" } }];
	const h = await harness({ rails: all(), entries });
	try {
		assert.ok(h.said(/Rail echo: journey j-old is unfinished\. \/rail resume continues it\./));
	} finally {
		h.restore();
	}
});

test("the agent boards a rail: it starts after the turn, and its full result wakes the agent", async () => {
	const h = await harness({ rails: all(), agent: submit("built") });
	try {
		const closed = await h.board("echo", { task: "x" });
		assert.equal(closed.isError, true, "a rail without modelInvocation is not the agent's");
		assert.match(closed.text, /\/rail:echo/);
		const boarded = await h.board("work", "fix the bug");
		assert.equal(boarded.isError, false);
		assert.match(boarded.text, /boards when this turn ends/);
		const end = await h.ended();
		assert.match(end.content, /Result: \{"done":"built"\}/);
		assert.equal(end.triggerTurn, true);
		assert.match(h.prompts[0], /Do this: fix the bug/);
	} finally {
		h.restore();
	}
});

const TWO = {
	rail: `export default rail({
  description: "Two drive stations in a row.",
  input: { task: "text" },
  stations: { first: drive("first"), second: drive("second") },
  async run(j, input) {
    await j.drive("first", { task: input.task });
    await j.drive("second", { task: input.task });
    return { both: true };
  },
});`,
	briefs: "# two\n\n## first\n\nFIRST $task\n\n## second\n\nSECOND $task\n",
};
const LENS = {
	rail: `export default rail({
  description: "One subagent.",
  input: { reply: "text" },
  stations: { lens: spawn("lens", { tools: ["read"], output: { word: "text" } }) },
  async run(j, input) {
    const lens = await j.spawn("lens", { reply: input.reply });
    return { word: lens.word };
  },
});`,
	briefs: "# lens\n\n## lens\n\nREPLY<<$reply>>\n",
};
const RUNS = {
	rail: `export default rail({
  description: "Commands that fail, overrun, talk a lot and find the rail's files.",
  input: { which: "text" },
  stations: {
    fail: run(["sh", "-c", "echo out; echo err >&2; exit 3"]),
    slow: run(["sleep", "5"], { timeout: 1 }),
    big: run(["sh", "-c", "head -c 30000 /dev/zero | tr '\\\\0' x; echo END"]),
    here: run(["ls", "$rail"]),
  },
  async run(j, input) {
    const r = await j.run(input.which);
    return { ok: r.ok, code: r.code, stdout: r.stdout, stderr: r.stderr };
  },
});`,
};
const ASK = {
	rail: `export default rail({
  description: "One question.",
  input: { none: "bool?" },
  stations: { pick: ask("Pick one") },
  async run(j, input) {
    const answer = await j.ask("pick", { text: "Which way?", comment: true, choices: input.none ? [] : [{ label: "ok", description: "go on" }, { label: "change", description: "say what" }] });
    return { choice: answer.choice, comment: answer.comment };
  },
});`,
};

function gate() {
	let open = () => {};
	const opened = new Promise<void>((resolve) => (open = resolve));
	return { open, opened };
}

test("a message typed during a journey waits; passed on, it reaches the next station as the owner's note", async () => {
	const g = gate();
	const h = await harness({
		rails: all({ two: TWO }),
		agent: async (turn) => {
			if (/FIRST/.test(turn.prompt)) await g.opened;
			turn.say("done");
		},
		select: (title, options) => (/You wrote during the journey/.test(title) ? options[0] : undefined),
	});
	try {
		await h.type("/rail two task");
		await h.until(() => h.prompts.length === 1);
		assert.deepEqual(h.write("also check the tests"), { action: "handled" });
		assert.ok(h.said(/driving this session\. Your message waits for the next station boundary/));
		assert.deepEqual(h.write("from an extension") === undefined ? undefined : h.emit("input", { text: "x", source: "extension" }), { action: "continue" });
		g.open();
		const end = await h.ended();
		assert.match(end.content, /done in/);
		assert.deepEqual(h.selects.at(-1)!.options, ["Pass it to the next station", "Pause the journey and send it normally", "Abort the journey"]);
		assert.match(h.prompts[1], /Note from the owner, sent during this journey:\nalso check the tests/);
		assert.doesNotMatch(h.prompts[1], /\bx\b\n/, "an extension's own input is not held");
	} finally {
		h.restore();
	}
});

test("pausing at the boundary sends the held message as a normal one; aborting ends the journey", async () => {
	for (const [pick, outcome] of [
		["Pause the journey and send it normally", /paused after .*paused by the owner to talk; \/rail resume continues/],
		["Abort the journey", /aborted after .*aborted by the owner at a station boundary/],
	] as const) {
		const g = gate();
		const h = await harness({
			rails: all({ two: TWO }),
			agent: async (turn) => {
				if (/FIRST/.test(turn.prompt)) await g.opened;
				turn.say("done");
			},
			select: (title) => (/You wrote during/.test(title) ? pick : undefined),
		});
		try {
			await h.type("/rail two task");
			await h.until(() => h.prompts.length === 1);
			h.write("wait, a question");
			g.open();
			const end = await h.ended();
			assert.match(end.content, outcome);
			assert.ok(!h.prompts.some((p) => /SECOND/.test(p)), "the second station does not run");
			if (pick.startsWith("Pause")) await h.until(() => h.prompts.includes("wait, a question"), "the held message sent as a normal turn");
		} finally {
			h.restore();
		}
	}
});

test("a message typed during the last station is sent once the journey ends", async () => {
	const g = gate();
	const h = await harness({ rails: all({ two: TWO }), agent: async (turn) => {
		if (/SECOND/.test(turn.prompt)) await g.opened;
		turn.say("done");
	} });
	try {
		await h.type("/rail two task");
		await h.until(() => h.prompts.length === 2);
		h.write("thanks, next topic");
		g.open();
		await h.ended();
		await h.until(() => h.prompts.at(-1) === "thanks, next topic", "the held message after the end");
	} finally {
		h.restore();
	}
});

test("a note passed on when no agent station follows is sent once the journey ends, not dropped", async () => {
	const g = gate();
	const h = await harness({
		rails: all(),
		agent: async (turn) => {
			if (/Do this/.test(turn.prompt)) {
				await g.opened;
				await turn.call("rail_submit", { value: { done: "ok" } });
			}
		},
		select: (_title, options) => options[0],
	});
	try {
		await h.type("/rail work task");
		await h.until(() => h.prompts.length === 1);
		h.write("look at the tests too");
		g.open();
		await h.ended();
		await h.until(() => h.prompts.at(-1) === "look at the tests too", "the passed note after the end");
	} finally {
		h.restore();
	}
});

test("without a UI a held message goes to the next station as a note, without asking", async () => {
	const g = gate();
	const h = await harness({ mode: "none", rails: all({ two: TWO }), agent: async (turn) => {
		if (/FIRST/.test(turn.prompt)) await g.opened;
		turn.say("done");
	} });
	try {
		await h.type("/rail two task");
		await h.until(() => h.prompts.length === 1);
		h.write("note this");
		g.open();
		await h.ended();
		assert.equal(h.selects.length, 0);
		assert.match(h.prompts[1], /Note from the owner[^\n]*\nnote this/);
	} finally {
		h.restore();
	}
});

test("a drive station blocks tools it does not list and writes outside the working directory", async () => {
	const seen: Record<string, unknown> = {};
	const h = await harness({ rails: all(), agent: async (turn) => {
		seen.bash = await turn.call("bash", { command: "rm -rf /" });
		seen.outside = await turn.call("write", { path: "/etc/passwd", content: "x" });
		seen.up = await turn.call("write", { path: "../elsewhere.md", content: "x" });
		seen.inside = await turn.call("write", { path: "notes/a.md", content: "x" });
		seen.codemode = await turn.call("codemode", { code: "1" });
		await turn.call("rail_submit", { value: { done: "ok" } });
	} });
	try {
		await h.type("/rail work task");
		await h.ended();
		assert.match((seen.bash as any).blocked, /Station work does not allow bash\. Allowed: read, write, rail_submit\./);
		assert.match((seen.outside as any).blocked, /writes only inside the working directory .*\/etc\/passwd is outside it/);
		assert.match((seen.up as any).blocked, /outside it/);
		assert.equal((seen.inside as any).blocked, undefined);
		assert.equal((seen.codemode as any).blocked, undefined, "codemode passes; its own nested calls meet the guard");
		const after = h.emit("tool_call", { toolName: "bash", input: {} });
		assert.equal(after, undefined, "after the journey the session's tools are free again");
		const stray = h.emit("tool_call", { toolName: "rail_submit", input: {} }) as { block: boolean; reason: string };
		assert.match(stray.reason, /No rail station expects a value now/);
	} finally {
		h.restore();
	}
});

test("a wrong value is rejected with the reason and the agent can submit again", async () => {
	const results: unknown[] = [];
	const h = await harness({ rails: all(), agent: async (turn) => {
		results.push(await turn.call("rail_submit", { value: { done: 5 } }));
		results.push(await turn.call("rail_submit", { value: { done: "fixed" } }));
	} });
	try {
		await h.type("/rail work task");
		const end = await h.ended();
		assert.equal((results[0] as any).isError, true);
		assert.match((results[0] as any).text, /Rejected: .*done.*Call rail_submit again/);
		assert.match(end.content, /done: fixed/);
	} finally {
		h.restore();
	}
});

test("an agent that forgets to submit is reminded once; a JSON block in its text counts too", async () => {
	let turns = 0;
	const h = await harness({ rails: all(), agent: async (turn) => {
		turns++;
		if (/without its value/.test(turn.prompt)) turn.say('Here:\n```json\n{"done":"from text"}\n```');
		else turn.say("I did it.");
	} });
	try {
		await h.type("/rail work task");
		const end = await h.ended();
		assert.equal(turns, 2);
		assert.match(h.prompts[1], /You ended station work without its value\. Call rail_submit now with the value\./);
		assert.match(end.content, /done: from text/);
	} finally {
		h.restore();
	}
});

test("an agent that never submits fails the station and the journey says why", async () => {
	const h = await harness({ rails: all(), agent: (turn) => turn.say("nope") });
	try {
		await h.type("/rail work task");
		const end = await h.ended();
		assert.match(end.content, /failed after .*station work ended without a valid rail_submit \(last text: nope\)/);
		assert.ok(h.notices.some((n) => n.level === "error" && /station work ended without/.test(n.text)), "the TUI shows the failure as an error");
		assert.equal(h.journal().at(-1).outcome, "failed");
	} finally {
		h.restore();
	}
});

test("a failed model call in a drive station pauses the journey with the model's error", async () => {
	const h = await harness({ rails: all(), agent: (turn) => turn.fail("429 rate limited") });
	try {
		await h.type("/rail work task");
		const end = await h.ended();
		assert.match(end.content, /paused after .*429 rate limited.*\/rail resume/);
		assert.equal(h.prompts.length, 1, "no reminder turn on top of a failed model call");
	} finally {
		h.restore();
	}
});

test("Escape during a drive station pauses the journey; /rail resume runs only what is left", async () => {
	let hang = true;
	const h = await harness({ rails: all({ two: TWO }), agent: async (turn) => {
		if (/SECOND/.test(turn.prompt) && hang) return turn.hang();
		turn.say("done");
	} });
	try {
		await h.type("/rail two task");
		await h.until(() => h.prompts.length === 2);
		h.ctx.abort();
		const end = await h.ended();
		assert.match(end.content, /paused after .*station second was interrupted; \/rail resume runs it again/);
		hang = false;
		h.messages.length = 0;
		await h.type("/rail resume");
		const again = await h.ended();
		assert.match(again.content, /done in/);
		assert.equal(h.prompts.filter((p) => /FIRST/.test(p)).length, 1, "the finished station is not run again");
		assert.equal(h.prompts.filter((p) => /SECOND/.test(p)).length, 2);
		assert.ok(h.said(/journey j-\w+ resumes\./));
	} finally {
		h.restore();
	}
});

test("a subagent's value comes back; prose is asked again once", async () => {
	const h = await harness({ rails: all({ lens: LENS }) });
	try {
		await h.type("/rail lens WORD:clear");
		assert.match((await h.ended()).content, /done in .*word: clear/);
		h.messages.length = 0;
		await h.type("/rail lens BAD-THEN:second");
		assert.match((await h.ended()).content, /word: second/);
	} finally {
		h.restore();
	}
});

test("a subagent that fails, crashes or never answers in shape fails the journey with the reason", async () => {
	const h = await harness({ rails: all({ lens: LENS }) });
	try {
		for (const [reply, reason] of [
			["just words", /subagent of station lens gave no valid value: it held no JSON value/],
			['say {"other":1}', /subagent of station lens gave no valid value: .*word/],
			["EXIT:3", /the subagent exited with 3: child broke/],
			["ERROR:overloaded", /the subagent failed: overloaded/],
		] as const) {
			h.messages.length = 0;
			await h.type("/rail lens " + reply);
			const end = await h.ended();
			assert.match(end.content, /failed after/);
			assert.match(end.content, reason);
		}
	} finally {
		h.restore();
	}
});

test("/rail abort stops a running subagent and ends the journey", async () => {
	const h = await harness({ rails: all({ lens: LENS }) });
	try {
		await h.type("/rail lens HANG");
		await h.until(() => h.widget()?.some((line) => /lens/.test(line)), "the subagent's row");
		await new Promise((r) => setTimeout(r, 200));
		await h.type("/rail abort");
		assert.ok(h.said(/Aborting journey j-/));
		const end = await h.ended();
		assert.match(end.content, /aborted after .*aborted with \/rail abort/);
	} finally {
		h.restore();
	}
});

test("a command's exit code, output, timeout and $rail reach the rail as they are", async () => {
	const h = await harness({ rails: all({ runs: RUNS }) });
	const result = async (which: string) => {
		h.messages.length = 0;
		await h.type("/rail runs " + which);
		const end = await h.ended();
		assert.match(end.content, /done in/, which + ": a failing command is the rail's to judge, not a failed journey");
		return end.details.result;
	};
	try {
		assert.deepEqual(await result("fail"), { ok: false, code: 3, stdout: "out\n", stderr: "err\n" });
		const slow = await result("slow");
		assert.equal(slow.ok, false, "a command over its timeout is not ok");
		const big = await result("big");
		assert.ok(big.stdout.length <= 20_001 && big.stdout.startsWith("…") && big.stdout.endsWith("END\n"), "long output keeps its end");
		assert.match((await result("here")).stdout, /rail\.js/);
	} finally {
		h.restore();
	}
});


test("a question in the TUI opens the dialog; the answer and its comment reach the rail and are shown", async () => {
	const h = await harness({ rails: all({ ask: ASK }) });
	try {
		await h.type("/rail ask");
		await h.until(() => h.dialogs.length === 1, "the dialog");
		const screen = h.dialogs[0].lines.join("\n");
		assert.match(screen, /Which way\?/);
		assert.match(screen, /ok/);
		assert.match(screen, /change/);
		h.dialogs[0].answer("change", "shorter");
		const end = await h.ended();
		assert.match(end.content, /choice: change/);
		assert.ok(h.said(/^ask · Pick one: change — shorter$/));
	} finally {
		h.restore();
	}
});

test("a result with a handoff wakes the agent with that text; the owner sees it once, the summary leaves it out", async () => {
	const HAND = {
		rail: `export default rail({
  description: "Hand a prompt back.",
  stations: { go: ask("Run it?") },
  async run(j) {
    const go = await j.ask("go", { text: "Prompt: make it 10x faster", choices: ["run", "stop"] });
    return { prompt: "make it 10x faster", handoff: go === "run" ? "make it 10x faster" : undefined };
  },
});`,
	};
	for (const [choice, wakes] of [["run", true], ["stop", false]] as const) {
		const h = await harness({ rails: all({ hand: HAND }) });
		try {
			await h.type("/rail hand");
			await h.until(() => h.dialogs.length === 1, "the dialog");
			h.dialogs[0].answer(choice);
			const end = await h.ended();
			assert.equal(end.triggerTurn, wakes, `${choice}: the agent ${wakes ? "gets" : "does not get"} a turn`);
			assert.equal((end.content.match(/make it 10x faster/g) ?? []).length, wakes ? 2 : 1, end.content);
			if (wakes) assert.match(end.content, /The journey is over, so the stations' tool limits no longer apply\. The owner chose to go on\. Do this now:\n\nmake it 10x faster$/);
			assert.doesNotMatch(end.content, /handoff/);
		} finally {
			h.restore();
		}
	}
});

test("Escape on a question pauses the journey; /rail resume asks it again", async () => {
	const h = await harness({ rails: all({ ask: ASK }) });
	try {
		await h.type("/rail ask");
		await h.until(() => h.dialogs.length === 1);
		h.dialogs[0].key("\x1b");
		const end = await h.ended();
		assert.match(end.content, /paused after .*station pick was not answered; \/rail resume asks again/);
		h.messages.length = 0;
		await h.type("/rail resume");
		await h.until(() => h.dialogs.length === 2, "the question again");
		h.dialogs[1].answer("ok");
		assert.match((await h.ended()).content, /done in .*choice: ok/);
	} finally {
		h.restore();
	}
});

test("a question without anyone to answer pauses; one without choices fails", async () => {
	const h = await harness({ mode: "none", rails: all({ ask: ASK }) });
	try {
		await h.type("/rail ask");
		assert.match((await h.ended()).content, /paused after .*needs an answer from a person/);
	} finally {
		h.restore();
	}
	const t = await harness({ rails: all({ ask: ASK }) });
	try {
		await t.type('/rail ask {"none":true}');
		assert.match((await t.ended()).content, /failed after .*asks a question without choices/);
	} finally {
		t.restore();
	}
});

test("over RPC a question is a list with descriptions, a comment is asked after, the status names the station, the end is JSON", async () => {
	const inputs: string[] = [];
	const h = await harness({
		mode: "rpc",
		rails: all({ ask: ASK }),
		select: (_title, options) => options[1],
		input: (title) => (inputs.push(title), "why not"),
	});
	try {
		await h.type("/rail ask");
		await h.ended();
		assert.equal(h.selects[0].title, "[ask] Which way?");
		assert.deepEqual(h.selects[0].options, ["ok — go on", "change — say what"]);
		assert.deepEqual(inputs, ['[ask] Comment for "change"']);
		assert.ok(h.statuses.includes("rail ask › pick"));
		assert.equal(h.statuses.at(-1), undefined, "the status clears at the end");
		assert.ok(h.said(/^Rail ask \(j-\w+\) done: \{"choice":"change","comment":"why not"\}$/));
		assert.equal(h.widgets.length, 0, "no widget outside the TUI");
	} finally {
		h.restore();
	}
});

test("/rail resume: nothing to resume, a rail that changed asks first, Cancel keeps it paused, no UI refuses", async () => {
	const h = await harness({ rails: all({ two: TWO }), agent: (turn) => (/SECOND/.test(turn.prompt) ? turn.hang() : turn.say("done")), select: () => "Cancel" });
	try {
		await h.type("/rail resume");
		assert.match(h.notices.at(-1)!.text, /No unfinished journey to resume\./);
		await h.type("/rail two task");
		await h.until(() => h.prompts.length === 2);
		h.ctx.abort();
		await h.ended();
		const id = h.journal()[0].journey;
		writeFileSync(join(h.root, "agent", "rails", "two", "briefs.md"), "# two\n\n## first\n\nFIRST $task\n\n## second\n\nSECOND v2 $task\n");
		const before = h.prompts.length;
		await h.type("/rail resume " + id);
		assert.match(h.selects.at(-1)!.title, /Rail two changed since this journey started \(\w+ → \w+\)\. Resume on the new version\?/);
		await new Promise((r) => setTimeout(r, 50));
		assert.equal(h.prompts.length, before, "Cancel starts nothing");
		(h.ctx as any).hasUI = false;
		await h.type("/rail resume " + id);
		assert.equal(h.prompts.length, before);
	} finally {
		h.restore();
	}
});

test("/rail abort with nothing open says so; an unfinished journey from earlier is closed", async () => {
	const h = await harness({ rails: all() });
	try {
		await h.type("/rail abort");
		assert.match(h.notices.at(-1)!.text, /Nothing to abort\./);
	} finally {
		h.restore();
	}
	const entries = [{ type: "custom", customType: "rail", data: { t: "start", journey: "j-old", rail: "echo", hash: "x", input: {}, at: "" } }];
	const t = await harness({ rails: all(), entries });
	try {
		await t.type("/rail abort");
		assert.match(t.notices.at(-1)!.text, /Journey j-old closed\./);
		assert.deepEqual([t.journal().at(-1).t, t.journal().at(-1).outcome], ["end", "aborted"]);
		await t.type("/rail resume");
		assert.match(t.notices.at(-1)!.text, /No unfinished journey/);
	} finally {
		t.restore();
	}
});

test("/rail list, check, log and docs tell the owner what there is", async () => {
	const empty = await harness();
	try {
		await empty.type("/rail");
		assert.match(empty.notices.at(-1)!.text, /No rails\. Put one in \.pi\/rails\/<name>\/rail\.js/);
		await empty.type("/rail log");
		assert.match(empty.notices.at(-1)!.text, /No journeys in this session\./);
	} finally {
		empty.restore();
	}
	const h = await harness({ rails: all(), project: { local: ECHO } });
	try {
		await h.type("/rail list");
		assert.match(h.notices.at(-1)!.text, /echo \(user\) .*\n/);
		assert.match(h.notices.at(-1)!.text, /local \(project\)/);
		await h.type("/rail check work");
		assert.match(h.notices.at(-1)!.text, /^work \(\w+\): One drive station with a value\.\n  work: drive tools=read,write → value\n  say: run echo after$/);
		await h.type("/rail echo hi");
		await h.ended();
		await h.type("/rail log");
		assert.match(h.notices.at(-1)!.text, /^journey j-\w+ · rail echo \(\w+\) · input \{"task":"hi"\}\n  #0 run say → .*\n  done$/);
		await h.type("/rail docs");
		assert.match(h.messages.at(-1)!.content, /How to build a rail/);
		assert.equal(h.messages.at(-1)!.triggerTurn, false);
	} finally {
		h.restore();
	}
});

