import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { type AskState, type AskView, choicesOf, layout, selectLabels } from "../src/ask-dialog.ts";
import { brief, describeTool, Progress } from "../src/progress.ts";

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

test("progress shows the journey, each running station and what it does; parallel subagents fold after three", () => {
	const p = new Progress("design-doc", 0);
	p.start({ seq: 1, station: "frame", kind: "drive" }, 0);
	p.done(1);
	for (let i = 0; i < 5; i++) p.start({ seq: 10 + i, station: `lens-${i}`, kind: "spawn" }, 1000);
	p.doing(10, describeTool("read", { path: "docs/design/x.md" }));
	const lines = p.lines(61, 65_000);
	assert.equal(lines.length, 4);
	assert.match(lines[0], /design-doc · 1 step done · 1:05/);
	assert.match(lines[1], /lens-0 subagent 1:04 read docs\/design\/x\.md/);
	assert.match(lines[3], /\+3 more running/);
	for (const line of lines) assert.ok(visibleWidth(line) <= 61);
});

test("a journey's result reads as one line", () => {
	assert.equal(
		brief({ path: "docs/design/x.md", words: "1271 words", lenses: ["cut", "builder"], rejected: [], plan: { total: 3 }, published: true, stopped: false }),
		"path: docs/design/x.md · words: 1271 words · published",
	);
	assert.equal(brief(undefined), "");
});

test("progress says when a station has been quiet for a minute, and not before", () => {
	const p = new Progress("rfc", 0);
	p.start({ seq: 1, station: "lens-cost", kind: "spawn" }, 0);
	p.doing(1, "read docs/rfcs/0001.md", 10_000);
	assert.doesNotMatch(p.lines(61, 69_000)[1], /quiet/);
	assert.match(p.lines(61, 75_000)[1], /quiet 1:05 · read docs/);
});

test("progress marks a journey that waits for the owner", () => {
	const p = new Progress("rfc", 0);
	p.start({ seq: 1, station: "confirm-size", kind: "ask" }, 0);
	const [head, row] = p.lines(61, 3000);
	assert.match(head, /^ \? rfc/);
	assert.match(row, /confirm-size you 0:03 waiting for your answer/);
	assert.equal(p.driving(), undefined);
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

test("RPC list entries are unique, so the pick maps back to the right choice", () => {
	assert.deepEqual(selectLabels([{ label: "A", description: "B" }, { label: "A — B" }, { label: "c" }]), ["A — B", "A — B (2)", "c"]);
});
