// Counts rail journeys per ISO week and host from the logbooks on this machine and prints a markdown table.
// node --experimental-strip-types --no-warnings scripts/north-star.ts [--since YYYY-MM-DD]
// pi: rail entries in ${PI_CODING_AGENT_DIR:-~/.pi/agent}/sessions/**/*.jsonl.
// Claude Code: ${RAILS_CLAUDE_DATA:-~/.claude/plugins/data/rails-agent-rails}/journeys/*.jsonl (not *.spawn.jsonl);
// the rails-inline and probe-inline data folders are dev runs and stay out.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type Host = "pi" | "claude-code";
/** A journey record as the logbooks write it; only t, at and outcome matter here. */
export type LogRecord = { host: Host; t?: unknown; at?: unknown; outcome?: unknown };
export type WeekRow = { week: string; host: Host; started: number; done: number; failed: number; aborted: number; other: number };

/** ISO 8601 week of a UTC date, e.g. 2026-W49. */
export function isoWeek(date: Date): string {
	const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
	// The Thursday of the date's Monday-to-Sunday week decides the year; its day of year decides the week.
	day.setUTCDate(day.getUTCDate() + 3 - ((day.getUTCDay() + 6) % 7));
	const week = Math.ceil(((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
	return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Starts and ends per week and host, sorted by week then host; records before since (YYYY-MM-DD, UTC) are left out. */
export function countJourneys(records: Iterable<LogRecord>, since?: string): WeekRow[] {
	const from = since === undefined ? -Infinity : Date.parse(`${since}T00:00:00Z`);
	const rows = new Map<string, WeekRow>();
	for (const record of records) {
		if (record.t !== "start" && record.t !== "end") continue;
		if (typeof record.at !== "string") continue;
		const at = new Date(record.at);
		if (Number.isNaN(at.getTime()) || at.getTime() < from) continue;
		const week = isoWeek(at);
		const key = `${week} ${record.host}`;
		const row = rows.get(key) ?? { week, host: record.host, started: 0, done: 0, failed: 0, aborted: 0, other: 0 };
		rows.set(key, row);
		if (record.t === "start") row.started++;
		else if (record.outcome === "done" || record.outcome === "failed" || record.outcome === "aborted") row[record.outcome]++;
		else row.other++;
	}
	return [...rows.values()].sort((a, b) => a.week.localeCompare(b.week) || a.host.localeCompare(b.host));
}

function jsonLines(file: string): unknown[] {
	let text: string;
	try {
		text = readFileSync(file, "utf8");
	} catch {
		return [];
	}
	return text.split("\n").flatMap((line) => {
		try {
			return [JSON.parse(line)];
		} catch {
			return [];
		}
	});
}

function jsonlFilesUnder(dir: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
		.map((entry) => join(entry.parentPath, entry.name));
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** The rail records of every pi session under PI_CODING_AGENT_DIR (default ~/.pi/agent). */
export function piRecords(env: NodeJS.ProcessEnv = process.env): LogRecord[] {
	const sessions = join(env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent"), "sessions");
	return jsonlFilesUnder(sessions).flatMap((file) =>
		jsonLines(file).flatMap((entry) =>
			isObject(entry) && entry.type === "custom" && entry.customType === "rail" && isObject(entry.data) ? [{ ...entry.data, host: "pi" as const }] : [],
		),
	);
}

/** The records of every Claude Code journey logbook under RAILS_CLAUDE_DATA (default the installed plugin's data folder). */
export function claudeRecords(env: NodeJS.ProcessEnv = process.env): LogRecord[] {
	const journeys = join(env.RAILS_CLAUDE_DATA || join(homedir(), ".claude", "plugins", "data", "rails-agent-rails"), "journeys");
	if (!existsSync(journeys)) return [];
	return readdirSync(journeys)
		.filter((name) => name.endsWith(".jsonl") && !name.endsWith(".spawn.jsonl"))
		.flatMap((name) => jsonLines(join(journeys, name)).flatMap((record) => (isObject(record) ? [{ ...record, host: "claude-code" as const }] : [])));
}

export function table(rows: readonly WeekRow[]): string {
	const lines = ["| week | host | started | done | failed | aborted | other |", "| --- | --- | --- | --- | --- | --- | --- |"];
	for (const r of rows) lines.push(`| ${r.week} | ${r.host} | ${r.started} | ${r.done} | ${r.failed} | ${r.aborted} | ${r.other} |`);
	return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2);
	const at = args.indexOf("--since");
	const since = at < 0 ? undefined : args[at + 1];
	const known = at < 0 ? args.length === 0 : args.length === 2;
	if (!known || (since !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(Date.parse(since))))) {
		console.error("usage: scripts/north-star.ts [--since YYYY-MM-DD]");
		process.exit(1);
	}
	console.log(table(countJourneys([...piRecords(), ...claudeRecords()], since)));
}
