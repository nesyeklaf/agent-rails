import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { type AskState, type AskView, choicesOf, layout, selectLabels } from "../src/ask-dialog.ts";
import { brief, describeTool, follow, Progress, shortCommand } from "../src/progress.ts";

const outline = Array.from({ length: 13 }, (_, i) => `- Section ${i + 1}: at most ${80 + i * 10} words, because the frame says so and the reader needs it`).join("\n");
const plan: AskView = {
	rail: "design-doc",
	title: "confirm-plan",
	text: `Plan: 2720 words (score 3: touches ui, api, 7 parts).\n${outline}`,
	choices: choicesOf([
		{ label: "ok", description: "write the doc with this plan" },
		{ label: "smaller", description: "cut every budget to three quarters" },
		{ label: "bigger", description: "raise every budget by a third" },
		{ label: "stop", description: "end here; no doc is written" },
	]),
	comment: false,
};
const pick: AskState = { index: 0, mode: "pick", scroll: 0, comment: [] };

test("the ask dialog fits a phone screen: every choice visible, long text folded, no line too wide", () => {
	const lines = layout(plan, pick, 61, 22);
	assert.ok(lines.length <= 22, `${lines.length} lines`);
	for (const line of lines) assert.ok(visibleWidth(line) <= 61, line);
	for (const choice of plan.choices) assert.ok(lines.some((l) => l.includes(choice.label) && l.includes(choice.description ?? "")), choice.label);
	assert.ok(lines.some((l) => /more lines · d shows all/.test(l)));
	assert.ok(lines.some((l) => l.includes("› 1. ok")));
});

test("the ask dialog opens the full text and scrolls it", () => {
	const lines = layout(plan, { ...pick, mode: "details", scroll: 5 }, 61, 12);
	assert.ok(lines.length <= 12);
	assert.ok(lines.some((l) => l.includes("Section 5")));
	assert.ok(!lines.some((l) => l.includes("2. smaller")));
});

test("the ask dialog shows the note editor under the chosen option", () => {
	const view = { ...plan, comment: true };
	const lines = layout(view, { ...pick, index: 1, mode: "comment", comment: [" ────", " fewer sections please", " ────"] }, 61, 30);
	assert.ok(lines.some((l) => l.includes('Note for "smaller"')));
	assert.ok(lines.some((l) => l.includes("fewer sections please")));
	assert.ok(lines.some((l) => l.includes("Enter sends")));
});

test("plain string choices still work and long labels put the description below", () => {
	const view: AskView = { ...plan, text: "", choices: choicesOf(["publish", { label: "A rather long approach name that wraps", description: "summary" }]) };
	const lines = layout(view, pick, 61, 20);
	assert.ok(lines.some((l) => l.includes("1. publish")));
	assert.ok(lines.some((l) => l.trim() === "summary"));
});

test("progress shows the rail, where it is and who runs; a parallel group reads as one phase and folds after three rows", () => {
	const p = new Progress("design-doc", 0);
	p.start({ seq: 1, station: "frame", kind: "drive" }, 0);
	p.done(1, { title: "x" }, 30_000);
	for (let i = 0; i < 5; i++) p.start({ seq: 10 + i, station: `lens-${i}`, kind: "spawn" }, 31_000);
	p.done(14, {}, 40_000);
	p.doing(10, describeTool("read", { path: "docs/design/x.md" }), 60_000, true);
	const lines = p.lines(61, 65_000);
	assert.equal(lines.length, 5);
	assert.match(lines[0], /design-doc › lens ×5 subagents · 1 done · 1:05/);
	assert.match(lines[1], /lens-0 0:34 · 1 call · reading x\.md 0:05/);
	assert.match(lines[3], /also running: lens-2, lens-3/);
	assert.match(lines[4], /✓ lens-4 done in 0:09 · 0:25 ago/);
	for (const line of lines) assert.ok(visibleWidth(line) <= 61);
});

test("the second visit of a station is its round 2", () => {
	const p = new Progress("design-doc", 0);
	p.start({ seq: 1, station: "revise", kind: "drive" }, 0);
	assert.doesNotMatch(p.lines(61, 1000)[0], /round/);
	p.done(1, {}, 2000);
	p.start({ seq: 2, station: "check", kind: "run" }, 2000);
	p.done(2, { ok: false, code: 1 }, 3000);
	p.start({ seq: 3, station: "revise", kind: "drive" }, 3000);
	const lines = p.lines(61, 4000);
	assert.match(lines[0], /› revise agent · round 2 ·/);
	assert.match(lines.at(-1) ?? "", /✗ check failed \(exit 1\)/);
	p.done(3, {}, 5000);
	p.start({ seq: 4, station: "check", kind: "run" }, 5000);
	assert.match(p.lines(61, 6000)[0], /› check command · attempt 2 ·/);
	p.start({ seq: 5, station: "today", kind: "today" }, 6000);
	assert.doesNotMatch(p.lines(61, 6000).join("\n"), /today/, "bookkeeping steps stay out of sight");
});

test("a running station reads as moving or quiet: calls count up, and a minute without any event says so", () => {
	const p = new Progress("rfc", 0);
	p.start({ seq: 1, station: "lens-cost", kind: "spawn" }, 0);
	follow(p, 1, { type: "tool_execution_start", toolName: "read", args: { path: "docs/rfcs/0001.md" } }, 10_000);
	follow(p, 1, { type: "turn_start" }, 12_000);
	follow(p, 1, { type: "message_update", assistantMessageEvent: { type: "thinking_delta" } }, 50_000);
	assert.match(p.lines(61, 70_000)[1], /lens-cost 1:10 · 1 call · thinking 0:58/, "thinking that streams is not quiet");
	assert.doesNotMatch(p.lines(61, 79_000)[1], /no events/);
	assert.match(p.lines(61, 81_000)[1], /1 call · thinking · no events 0:31$/);
	follow(p, 1, { type: "tool_execution_end", toolName: "notebook", isError: true, result: { content: [{ type: "text", text: "Station scope does not allow notebook.\nmore" }] } }, 112_000);
	assert.match(p.lines(80, 113_000).at(-1) ?? "", /✗ notebook failed, the agent carries on: Station scope does not/);
});

test("progress marks a journey that waits for the owner, and shows the answer the moment it is given", () => {
	const p = new Progress("rfc", 0);
	p.start({ seq: 1, station: "confirm-size", kind: "ask" }, 0);
	const [head, row] = p.lines(61, 3000);
	assert.match(head, /^ \? rfc › confirm-size your answer/);
	assert.match(row, /confirm-size you 0:03 waiting for your answer/);
	assert.equal(p.driving(), undefined);
	p.done(1, { choice: "ok", comment: "" }, 4000);
	assert.match(p.lines(61, 4000).at(-1) ?? "", /✓ you chose ok/);
});

test("spawns of one station side by side are one round, the next group is round 2", () => {
	const p = new Progress("ux-progress", 0);
	for (const seq of [1, 2, 3, 4]) p.start({ seq, station: "lens", kind: "spawn" }, 0);
	assert.match(p.lines(61, 1000)[0], /lens ×4 subagents · 0 done ·/);
	assert.doesNotMatch(p.lines(61, 1000)[0], /round/);
	for (const seq of [1, 2, 3, 4]) p.done(seq, {}, 2000);
	for (const seq of [5, 6]) p.start({ seq, station: "lens", kind: "spawn" }, 2000);
	assert.match(p.lines(61, 3000)[0], /lens ×2 subagents · 0 done · round 2 ·/);
});

test("the receipt shows an answer with its comment", () => {
	assert.equal(brief({ pick: "roomy", note: { choice: "change", comment: "shorter please" }, plan: { sections: [1] } }), "pick: roomy · note: change — shorter please");
});

test("a finished journey leaves a receipt: outcome, time and the result's plain fields", () => {
	const p = new Progress("design-doc", 0);
	p.start({ seq: 1, station: "frame", kind: "drive" }, 0);
	p.finish("done", brief({ path: "docs/design/x.md", words: "984 words", published: true, commit: "ae3939a" }), 1_259_000);
	const lines = p.lines(61, 1_300_000);
	assert.match(lines[0], /✓ design-doc done in 20:59/);
	assert.match(lines.slice(1).join(" ").replace(/\s+/g, " "), /path: docs\/design\/x\.md · words: 984 words · published · commit: ae3939a/);
	assert.ok(p.ended);
});

test("tool calls read as actions with file names, never as whole command lines", () => {
	assert.equal(describeTool("read", { path: "/home/a/Projects/pi-rails/src/progress.ts" }), "reading progress.ts");
	assert.equal(describeTool("grep", { pattern: "quiet", path: "src/" }), 'searching "quiet" in src');
	assert.equal(shortCommand("which pi && cd /tmp/ux-pirails && node --experimental-strip-types ux/selftest.ts ux/scenarios/x.json --out /tmp/a"), "node selftest.ts x.json a");
	assert.equal(shortCommand("cd /tmp/x && npm test 2>&1 | tail -5"), "npm test");
	assert.equal(describeTool("rail_submit", { value: {} }), "handing in its answer");
});

test("the dialog never draws a line wider than the terminal, also in details at 40 columns", () => {
	const text = Array.from({ length: 40 }, (_, i) => `line ${i} of a long plan`).join("\n");
	const v: AskView = { rail: "design-doc", title: "confirm-plan", text, choices: choicesOf(["ok", "stop"]), comment: false };
	for (const width of [12, 19, 40, 61])
		for (const mode of ["pick", "details"] as const)
			for (const line of layout(v, { ...pick, mode }, width, 24)) assert.ok(visibleWidth(line) <= width, `${mode} at ${width}: ${line}`);
});

test("long descriptions shrink to one line each so every choice stays on screen", () => {
	const long = "word ".repeat(30).trim();
	const v: AskView = { rail: "r", title: "t", text: "Which?", choices: ["a", "b", "c", "d"].map((label) => ({ label, description: long })), comment: false };
	const lines = layout(v, pick, 40, 20);
	assert.ok(lines.length <= 20, `${lines.length} rows`);
	for (const label of ["1. a", "2. b", "3. c", "4. d"]) assert.ok(lines.some((l) => l.includes(label)), label);
});

test("descriptions keep two lines each before they shrink to one", () => {
	const long = "word ".repeat(60).trim();
	const v: AskView = { rail: "r", title: "t", text: "Which?", choices: ["a", "b", "c"].map((label) => ({ label, description: long })), comment: false };
	const lines = layout(v, pick, 61, 22);
	assert.ok(lines.length <= 22, `${lines.length} rows`);
	assert.equal(lines.filter((l) => l.includes("word")).length, 6);
});

test("when the dialog cuts a description, the hint offers d, and d shows every choice in full", () => {
	const long = "word ".repeat(60).trim() + " END";
	const v: AskView = { rail: "r", title: "t", text: "Which?", choices: ["a", "b", "c"].map((label) => ({ label, description: long })), comment: false };
	const cut = layout(v, pick, 61, 22);
	assert.ok(cut.some((l) => l.includes("d all")));
	assert.ok(!cut.some((l) => l.includes("END")));
	const details = layout(v, { ...pick, mode: "details" }, 61, 80);
	assert.equal(details.filter((l) => l.includes("END")).length, 3);
	assert.ok(!layout({ ...v, choices: choicesOf(["ok", "stop"]) }, pick, 61, 22).some((l) => l.includes("d all")), "nothing cut, no hint");
});

test("RPC list entries are unique, so the pick maps back to the right choice", () => {
	assert.deepEqual(selectLabels([{ label: "A", description: "B" }, { label: "A — B" }, { label: "c" }]), ["A — B", "A — B (2)", "c"]);
});
