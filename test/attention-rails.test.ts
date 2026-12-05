// The four rails ported from the AttentionHeads.ai skills (Dan McAteer, MIT; see each rail's NOTICE.md): move-37,
// be-delusional, be-ambitious, be-superintelligent. Each test runs a rail against scripted stations and checks what
// the owner meets: the gates that send a station back, the questions, and the handoff a chosen "run" leaves for the
// agent. Every scripted value is checked against the station's shape, and every prompt is built for real, so a brief
// that names a value the rail does not pass fails here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { loadRail } from "../src/define.ts";
import { expandArgv } from "../src/exec.ts";
import { type AskAnswer, type AskQuestion, createJourney, type Executors } from "../src/journey.ts";
import { stationPrompt } from "../src/prompt.ts";
import { check } from "../src/schema.ts";

type Script = {
	drives?: Record<string, (vars: any, n: number) => unknown>;
	spawns?: Record<string, (vars: any, n: number) => unknown>;
	answers?: Record<string, AskAnswer[]>;
	cwd?: string;
};
type Seen = { calls: string[]; vars: Record<string, any[]>; asked: Record<string, AskQuestion[]> };

const dirs: string[] = [];
const made = (dir: string) => (dirs.push(dir), dir);
after(() => {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

async function ride(name: string, input: object, script: Script) {
	const rail = loadRail(join(import.meta.dirname, "..", "rails", name), name);
	const cwd = script.cwd ?? made(mkdtempSync(join(tmpdir(), `rail-test-${name}-`)));
	const seen: Seen = { calls: [], vars: {}, asked: {} };
	const count: Record<string, number> = {};
	const agent = (kind: "drive" | "spawn", table: Script["drives"]) => async (station: any, info: any, vars: any) => {
		seen.calls.push(`${kind} ${info.station}`);
		(seen.vars[info.station] ??= []).push(plain(vars));
		stationPrompt(rail, station, info, vars, { skills: new Map(), answerBy: kind === "drive" ? "tool" : "text", cwd });
		const n = (count[info.station] = (count[info.station] ?? 0) + 1);
		const value = table?.[info.station]?.(vars, n);
		assert.ok(value, `no scripted value for ${kind} ${info.station} #${n}`);
		const problem = check(value, station.output, info.station);
		assert.equal(problem, undefined, `scripted ${info.station} does not fit its shape`);
		return value;
	};
	const executors: Executors = {
		drive: agent("drive", script.drives),
		spawn: agent("spawn", script.spawns),
		async run(station, info, args) {
			seen.calls.push(`run ${info.station}`);
			const argv = [...expandArgv(station.argv, rail.dir), ...args];
			const r = spawnSync(argv[0], argv.slice(1), { cwd, encoding: "utf8" });
			return { ok: r.status === 0, code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
		},
		async ask(_station, info, question) {
			seen.calls.push(`ask ${info.station}`);
			(seen.asked[info.station] ??= []).push(plain(question));
			const answer = script.answers?.[info.station]?.shift();
			assert.ok(answer !== undefined, `no scripted answer for ${info.station}`);
			return answer;
		},
		tool: () => Promise.reject(new Error("no tool station in this rail")),
		think: () => Promise.reject(new Error("no think station in this rail")),
		today: () => "2026-12-04",
		now: () => "2026-12-04T10:00:00Z",
	};
	const outcome = await createJourney({ id: "j-1", rail, input, replay: new Map(), executors, record: () => {} }).start();
	assert.equal(outcome.outcome, "done", JSON.stringify(outcome));
	return { outcome, result: plain((outcome as any).result), seen, cwd, rail };
}

// Rail values come from the rail's own VM realm; a JSON copy makes them comparable with deepEqual.
const plain = (value: unknown) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

const labels = (q: AskQuestion) => q.choices.map((c) => (typeof c === "string" ? c : c.label));

// ---------- be-delusional

const DELUSIONAL = {
	task: "make the test suite faster",
	ceiling: "a 20% win from caching",
	levers: ["leap"],
	target: "100x: the full suite in under 1 second",
	baseline: "npm test takes 94 s on this laptop",
	invariant: "every test that passes today still passes",
	proof: "time npm test, 5 runs, median",
	floor: "a profile showing where the last seconds go",
	prompt: "Make npm test 100x faster: from 94 s to under 1 s. Every test that passes today still passes. Prove it with the median of 5 runs; if 1 s is impossible, prove the true floor with a profile.",
};

test("be-delusional: fluff and too many levers go back to the agent; run hands the prompt over with the owner's note", async () => {
	const { result, seen } = await ride("be-delusional", { task: "make the test suite faster" }, {
		drives: { upgrade: (_v, n) => (n === 1 ? { ...DELUSIONAL, levers: ["leap", "subtract", "prove"], target: "dramatically faster" } : DELUSIONAL) },
		answers: { run: [{ choice: "run", comment: "start with the slowest file" }] },
	});
	assert.deepEqual(seen.calls, ["drive upgrade", "drive upgrade", "ask run"]);
	const note = seen.vars.upgrade[1].note;
	assert.match(note, /levers: pick one escalation mode/);
	assert.match(note, /target: give a number/);
	assert.match(note, /"dramatically"/);
	assert.match(String(seen.asked.run[0].text), /Lever: leap · target: 100x/);
	assert.deepEqual(labels(seen.asked.run[0]), ["run", "change", "stop"]);
	assert.equal(result.handoff, `${DELUSIONAL.prompt}\n\nOwner's note: start with the slowest file`);
});

test("be-delusional: change writes it again with the owner's note; stop leaves no handoff; no task asks for one", async () => {
	const { result, seen } = await ride("be-delusional", {}, {
		drives: { upgrade: () => DELUSIONAL },
		answers: { run: [{ choice: "change", comment: "aim at memory, not time" }, { choice: "stop", comment: "" }] },
	});
	assert.equal(seen.vars.upgrade[0].task, "", "an empty task leaves it to the conversation");
	assert.match(seen.vars.upgrade[1].note, /aim at memory, not time[\s\S]*Last prompt:\nMake npm test/);
	assert.equal(result.handoff, undefined);
	assert.equal(result.prompt, DELUSIONAL.prompt);

	const none = await ride("be-delusional", {}, { drives: { upgrade: () => ({ ...DELUSIONAL, task: "", levers: [] }) } });
	assert.match(none.result.stopped, /No task: start it with \/rail:be-delusional <task>/);
	assert.deepEqual(none.seen.calls, ["drive upgrade"]);
});

// ---------- be-ambitious

const AMBITIOUS = {
	task: "write a post on our outage",
	field: "SRE incident review",
	moves: ["state the decision the review serves", "reproduce the failure before explaining it"],
	raw: [{ what: "the pager and deploy logs", where: "grafana, deploy log" }],
	methods: [{ name: "timeline reconstruction", why: "orders causes by time, not by blame" }],
	check: { what: "the on-call engineer reads it", pass: "they find no wrong timestamp", fail: "any event out of order" },
	unsure: [],
	prompt: "Write the outage review from the raw pager and deploy logs ...",
};

test("be-ambitious: two or three moves and a check with pass and fail, else back to the agent; run hands the prompt over", async () => {
	const { result, seen, rail } = await ride("be-ambitious", { task: "write a post on our outage" }, {
		drives: { upgrade: (_v, n) => (n === 1 ? { ...AMBITIOUS, moves: ["one"], check: { ...AMBITIOUS.check, fail: "" } } : AMBITIOUS) },
		answers: { run: [{ choice: "run", comment: "" }] },
	});
	assert.equal(rail.modelInvocation, false, "not open to the agent: a skill of the same name may be installed");
	assert.match(seen.vars.upgrade[1].note, /moves: name the two or three/);
	assert.match(seen.vars.upgrade[1].note, /check\.fail is empty/);
	assert.match(String(seen.asked.run[0].text), /Field: SRE incident review\nCheck: the on-call engineer reads it · pass: .* · fail: /);
	assert.equal(result.handoff, AMBITIOUS.prompt);
});

// ---------- move-37

const FRAME = {
	task: "add a cache in front of the pricing API",
	trap: false,
	problem: "Checkout waits 800 ms on pricing; carts are abandoned.",
	assumptions: ["prices must be fresh at request time", "the shop calls pricing"],
	banned: ["Redis cache", "CDN", "make the API faster", "async prefetch"],
	direct: "A Redis read-through cache with a 60 s TTL.",
};
const AXES = ["binding", "representation", "agency", "contract", "transplant"];
const search = (survive: string[]) => ({
	candidates: AXES.map((axis) => ({ axis, candidate: `${axis} idea`, verdict: survive.includes(axis) ? "survives" : "cliche", why: "because" })),
});
const move = (kind: string, axis = "none") => ({ kind, axis, core: `${kind} core`, ...(kind === "direct" ? {} : { breaks: "an assumption" }), beats: "deletes a layer", failure: "stale prices", test: `${kind} test` });

test("move-37: five axes, a fresh judge kills the weak survivors, the move must come from what the judge kept", async () => {
	const { result, seen } = await ride("move-37", { task: FRAME.task }, {
		drives: {
			frame: (_v, n) => (n === 1 ? { ...FRAME, banned: ["Redis"] } : FRAME),
			search: (_v, n) => (n === 1 ? { candidates: search(["binding"]).candidates.slice(0, 4) } : search(["binding", "contract"])),
			moves: (_v, n) => ({ moves: [move("direct"), move("upstream"), move("move37", n === 1 ? "contract" : "binding")], pick: "move37", why: "it removes the call" }),
		},
		spawns: {
			judge: () => ({
				verdicts: [
					{ axis: "binding", reskin: false, step_change: true, testable: true, why: "prices move to publish time" },
					{ axis: "contract", reskin: true, step_change: true, testable: true, why: "a cache by another name" },
				],
			}),
		},
		answers: { choose: [{ choice: "move37", comment: "keep the old path as fallback" }] },
	});
	assert.deepEqual(seen.calls, ["drive frame", "drive frame", "drive search", "drive search", "spawn judge", "drive moves", "drive moves", "ask choose"]);
	assert.match(seen.vars.frame[1].note, /banned: list the 3-4 obvious answers \(got 1\)/);
	assert.match(seen.vars.search[1].note, /axis transplant: exactly one candidate \(got 0\)/);
	assert.deepEqual(seen.vars.judge[0].candidates.map((c: any) => c.axis), ["binding", "contract"], "the judge sees only the survivors, not the search's reasons");
	assert.deepEqual(seen.vars.moves[0].survivors.map((c: any) => c.axis), ["binding"]);
	assert.deepEqual(seen.vars.moves[0].killed, [{ axis: "contract", why: "a cache by another name" }]);
	assert.match(seen.vars.moves[1].note, /move37: must come from a survivor \(binding\), got contract/);
	const q = seen.asked.choose[0];
	assert.match(String(q.text), /^5 axes searched, 2 survived the search, the judge kept 1\.\nRecommended: move37/);
	assert.deepEqual(labels(q), ["direct", "upstream", "move37", "stop"]);
	assert.equal(result.chosen, "move37");
	assert.match(result.handoff, /^Pursue the move37 move for: add a cache in front of the pricing API\n\nCore move: move37 core\nFirst cheap test, do this before anything else: move37 test/);
	assert.match(result.handoff, /Owner's note: keep the old path as fallback$/);
});

test("move-37: when nothing survives there is no judge and no Move 37; a Direct-Move trap skips the search", async () => {
	const dull = await ride("move-37", { task: FRAME.task }, {
		drives: { frame: () => FRAME, search: () => search([]), moves: () => ({ moves: [move("direct"), move("upstream")], pick: "upstream", why: "no candidate survived" }) },
		answers: { choose: [{ choice: "stop", comment: "" }] },
	});
	assert.ok(!dull.seen.calls.includes("spawn judge"));
	assert.deepEqual(labels(dull.seen.asked.choose[0]), ["direct", "upstream", "stop"]);
	assert.equal(dull.result.handoff, undefined);

	const trap = await ride("move-37", { task: "escape HTML in the comment form" }, {
		drives: { frame: (_v, n) => ({ ...FRAME, task: "escape HTML in the comment form", trap: true, guard: n === 1 ? "" : "a lint rule against innerHTML", direct: "escape with the template engine" }) },
		answers: { trap: ["direct"] },
	});
	assert.deepEqual(trap.seen.calls, ["drive frame", "drive frame", "ask trap"]);
	assert.match(trap.seen.vars.frame[1].note, /guard: a trap needs one upstream check/);
	assert.match(trap.result.handoff, /^Do the direct fix for: escape HTML in the comment form\n\nFix: escape with the template engine\nThen add the guard so it doesn't come back: a lint rule against innerHTML$/);
});

// ---------- be-superintelligent

const DIAG = { task: "ship the billing rewrite this quarter", rung: "2x", anchor: "a quarter because it always took one", reflex: "pad it with a migration phase", effort_days: 90, effort_from: "roadmap.md" };
const PLAN = {
	real: [{ blocker: "security review", action: "book it today" }],
	inherited: [{ blocker: "three design-doc rounds", action: "a prototype instead" }],
	verification: [{ blocker: "no invoice diff", action: "build a golden-invoice diff first" }],
	plays: ["collapse"],
	play: "hand over the whole rewrite behind a flag",
	harness: { spec: "invoices identical to the cent", rejection: ["npm run invoice-diff"], exposure: "flag billing_v2", signal: "revert rate" },
	missing: ["golden-invoice diff"],
	prompt: "Rewrite billing end to end. Step 0: build the golden-invoice diff and get it green. Guardrails: flag billing_v2, no invoice may change. Definition of Done: invoice-diff green on 10k invoices. If you cannot pass without faking, stop and log to IMPOSSIBLE.md.",
};

test("be-superintelligent: the code divides the effort by 30; the prompt must carry step 0, done and the wall protocol", async () => {
	const { result, seen } = await ride("be-superintelligent", { task: DIAG.task }, {
		drives: { diagnose: () => DIAG, upgrade: (_v, n) => (n === 1 ? { ...PLAN, prompt: "Rewrite billing.", plays: ["funnel"] } : PLAN) },
		answers: { run: [{ choice: "run", comment: "" }] },
	});
	assert.equal(seen.vars.upgrade[0].target, "3 days");
	const note = seen.vars.upgrade[1].note;
	for (const want of [/harness\.kill: an experiment needs/, /Step 0/, /Definition of Done/, /IMPOSSIBLE\.md/]) assert.match(note, want);
	assert.match(String(seen.asked.run[0].text), /^Rung: 2x · 90 days ÷ 30 → 3 days\n.*\nChecks to build first: golden-invoice diff\n\nRewrite billing end to end/);
	assert.equal(result.handoff, PLAN.prompt);
	assert.equal(result.target, "3 days");
});

test("be-superintelligent: short efforts become working hours", async () => {
	for (const [days, want] of [[7, "2 working hours"], [21, "6 working hours"], [1, "1 working hour"], [45, "1.5 days"]] as const) {
		const { seen } = await ride("be-superintelligent", { task: "x" }, {
			drives: { diagnose: () => ({ ...DIAG, effort_days: days }), upgrade: () => PLAN },
			answers: { run: [{ choice: "stop", comment: "" }] },
		});
		assert.equal(seen.vars.upgrade[0].target, want, `${days} days`);
	}
});

const NEW = { action: "new", title: "Billing in 3 days", diagnosis: "missing-check", model: "claude-haiku-5-5", goal: "rewrite billing", prompt: "Rewrite billing.\nStep 0: diff.", context: "abc123", failing_check: "npm run invoice-diff: 12 mismatches", next_try: "build the golden set first" };

test("be-superintelligent log: a new entry lands in IMPOSSIBLE.md in the skill's format; solved and attempt update it", async () => {
	const first = await ride("be-superintelligent", { task: "log the billing run" }, { drives: { log: () => NEW } });
	assert.deepEqual(first.seen.calls, ["run list", "drive log", "run write"]);
	assert.equal(first.seen.vars.log[0].task, "the billing run", "the mode word is taken off the task");
	assert.equal(first.result.fastest, "fix the spec or add the missing check now; that turns it green, not a new model");
	const file = join(first.cwd, "IMPOSSIBLE.md");
	const text = readFileSync(file, "utf8");
	assert.match(text, /^# IMPOSSIBLE\.md\n\nEmpirical log/);
	assert.match(text, /## \[2026-12-04\] Billing in 3 days\n\n- \*\*Status:\*\* `OPEN`\n- \*\*Diagnosis:\*\* `missing-check`\n- \*\*Model \/ Harness:\*\* claude-haiku-5-5\n- \*\*Goal:\*\* rewrite billing\n- \*\*Prompt used:\*\*\n  > Rewrite billing\.\n  > Step 0: diff\.\n/);

	await ride("be-superintelligent", { task: "x", mode: "log" }, {
		cwd: first.cwd,
		drives: { log: () => ({ action: "attempt", entry: "Billing in 3 days", model: "sonnet", note: "the diff now runs, 3 mismatches left" }) },
	});
	assert.match(readFileSync(file, "utf8"), /- \*\*Next time, try:\*\* build the golden set first\n- \*\*Attempt \[2026-12-04\]:\*\* sonnet: the diff now runs, 3 mismatches left/);
	assert.match(readFileSync(file, "utf8"), /Status:\*\* `OPEN`/, "an attempt leaves it open");

	const again = await ride("be-superintelligent", { task: "x", mode: "log" }, {
		cwd: first.cwd,
		drives: { log: (_v, n) => (n === 1 ? { ...NEW, action: "solved", entry: "Billing" } : { action: "solved", entry: "billing in 3 days", model: "opus", note: "the golden set" }) },
	});
	assert.deepEqual(again.seen.vars.log[0].entries.map((e: any) => e.title), ["Billing in 3 days"]);
	assert.match(again.seen.vars.log[1].note, /entry: one of the existing titles: Billing in 3 days/);
	assert.match(readFileSync(file, "utf8"), /- \*\*Status:\*\* `SOLVED`[\s\S]*- \*\*Solved on:\*\* 2026-12-04, opus: the golden set/);
	assert.equal(again.result.title, "Billing in 3 days", "the entry's own title, not as typed");
});

test("be-superintelligent rerun: no file or no open entry stops; several open entries are asked; run says how to log the outcome", async () => {
	const none = await ride("be-superintelligent", { task: "rerun" }, {});
	assert.match(none.result.stopped, /no IMPOSSIBLE\.md here yet/);

	const cwd = none.cwd;
	for (const title of ["Billing in 3 days", "Search 100x"]) await ride("be-superintelligent", { task: "log" }, { cwd, drives: { log: () => ({ ...NEW, title }) } });
	const sharpened = { prompt: "Rewrite billing with the golden set.", check: "npm run invoice-diff", sharper: "the check exists now" };
	const picked = await ride("be-superintelligent", { task: "rerun" }, { cwd, drives: { sharpen: () => sharpened }, answers: { pick: ["Search 100x"], run: [{ choice: "run", comment: "" }] } });
	assert.deepEqual(labels(picked.seen.asked.pick[0]), ["Billing in 3 days", "Search 100x", "stop"]);
	assert.match(picked.seen.vars.sharpen[0].entry, /^## \[2026-12-04\] Search 100x/);
	assert.match(picked.result.handoff, /^Rewrite billing with the golden set\.\n\nAfterwards, run the check \(npm run invoice-diff\) and record the outcome for the entry "Search 100x"/);

	const named = await ride("be-superintelligent", { task: "rerun billing" }, { cwd, drives: { sharpen: () => sharpened }, answers: { run: [{ choice: "stop", comment: "" }] } });
	assert.ok(!named.seen.calls.includes("ask pick"), "a task naming one entry picks it");
	assert.equal(named.result.entry, "Billing in 3 days");
	assert.ok(existsSync(join(cwd, "IMPOSSIBLE.md")));
});
