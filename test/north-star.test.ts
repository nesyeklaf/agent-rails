// scripts/north-star.ts counts rail journeys per ISO week and host from pi sessions and Claude Code logbooks.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeRecords, countJourneys, isoWeek, piRecords } from "../scripts/north-star.ts";

const lines = (...values: unknown[]) => values.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n") + "\n";
const rail = (data: unknown) => ({ type: "custom", customType: "rail", data, id: "x", timestamp: "" });

function fixtures() {
	const root = mkdtempSync(join(tmpdir(), "north-star-"));
	const pi = join(root, "pi");
	const claude = join(root, "claude");
	mkdirSync(join(pi, "sessions", "--home-project--"), { recursive: true });
	mkdirSync(join(claude, "journeys"), { recursive: true });
	writeFileSync(
		join(pi, "sessions", "--home-project--", "2026-12-03_a.jsonl"),
		lines(
			{ type: "session", id: "s" },
			rail({ t: "start", journey: "j-1", at: "2026-12-03T10:00:00.000Z" }),
			rail({ t: "call", journey: "j-1", seq: 0, at: "2026-12-03T10:01:00.000Z" }),
			{ type: "custom", customType: "other", data: { t: "start", at: "2026-12-03T10:00:00.000Z" } },
			"{not json",
			rail({ t: "end", journey: "j-1", outcome: "done", at: "2026-12-03T10:05:00.000Z" }),
		),
	);
	writeFileSync(
		join(pi, "sessions", "2026-11-25_b.jsonl"),
		lines(rail({ t: "start", journey: "j-2", at: "2026-11-25T10:00:00.000Z" }), rail({ t: "end", journey: "j-2", outcome: "aborted", at: "2026-11-25T11:00:00.000Z" })),
	);
	writeFileSync(
		join(claude, "journeys", "session-1.jsonl"),
		lines(
			{ t: "start", journey: "j-3", at: "2026-12-04T10:00:00.000Z" },
			{ t: "giveup", journey: "j-3", seq: 0, at: "2026-12-04T10:01:00.000Z" },
			{ t: "end", journey: "j-3", outcome: "failed", at: "2026-12-04T10:02:00.000Z" },
			"",
			{ t: "start", journey: "j-4", at: "2026-12-05T10:00:00.000Z" },
			{ t: "end", journey: "j-4", outcome: "paused", at: "2026-12-05T10:02:00.000Z" },
		),
	);
	writeFileSync(join(claude, "journeys", "session-1.spawn.jsonl"), lines({ t: "start", journey: "j-5", at: "2026-12-04T10:00:00.000Z" }));
	writeFileSync(join(claude, "journeys", "session-1.ui"), lines({ t: "start", journey: "j-6", at: "2026-12-04T10:00:00.000Z" }));
	return { PI_CODING_AGENT_DIR: pi, RAILS_CLAUDE_DATA: claude };
}

test("isoWeek follows ISO 8601 across year ends", () => {
	assert.equal(isoWeek(new Date("2026-12-03T10:00:00Z")), "2026-W49");
	assert.equal(isoWeek(new Date("2026-11-29T23:59:59Z")), "2026-W48");
	assert.equal(isoWeek(new Date("2026-11-30T00:00:00Z")), "2026-W49");
	assert.equal(isoWeek(new Date("2027-01-01T00:00:00Z")), "2026-W53");
	assert.equal(isoWeek(new Date("2025-12-29T00:00:00Z")), "2026-W01");
});

test("countJourneys counts starts and end outcomes per week and host, skipping unreadable lines and spawn logbooks", () => {
	const env = fixtures();
	assert.deepEqual(countJourneys([...piRecords(env), ...claudeRecords(env)]), [
		{ week: "2026-W48", host: "pi", started: 1, done: 0, failed: 0, aborted: 1, other: 0 },
		{ week: "2026-W49", host: "claude-code", started: 2, done: 0, failed: 1, aborted: 0, other: 1 },
		{ week: "2026-W49", host: "pi", started: 1, done: 1, failed: 0, aborted: 0, other: 0 },
	]);
});

test("countJourneys leaves out records before --since", () => {
	const env = fixtures();
	assert.deepEqual(countJourneys([...piRecords(env), ...claudeRecords(env)], "2026-12-04"), [
		{ week: "2026-W49", host: "claude-code", started: 2, done: 0, failed: 1, aborted: 0, other: 1 },
	]);
});

test("pnpm north-star prints the markdown table and honours --since", () => {
	const env = fixtures();
	const script = join(import.meta.dirname, "..", "scripts", "north-star.ts");
	const run = (...args: string[]) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", script, ...args], { env: { ...process.env, ...env }, encoding: "utf8" });
	const out = run("--since", "2026-12-01");
	assert.equal(out.status, 0, out.stderr);
	assert.equal(
		out.stdout,
		[
			"| week | host | started | done | failed | aborted | other |",
			"| --- | --- | --- | --- | --- | --- | --- |",
			"| 2026-W49 | claude-code | 2 | 0 | 1 | 0 | 1 |",
			"| 2026-W49 | pi | 1 | 1 | 0 | 0 | 0 |",
			"",
		].join("\n"),
	);
	assert.equal(run("--since", "yesterday").status, 1);
});
