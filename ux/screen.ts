// Screen recorder for agent-rails UX checks: grabs what a terminal shows, frame by frame.
// Sources: a herdr pane (the owner's live screen) or a tmux pane (a self-test).
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

export type Source = { kind: "herdr"; pane: string } | { kind: "tmux"; socket: string; target: string };
export type Frame = { t: number; text: string; ansi?: string };

export function grab(source: Source, ansi = false): string {
	if (source.kind === "herdr") {
		return execFileSync("herdr", ["pane", "read", source.pane, "--source", "visible", ...(ansi ? ["--format", "ansi"] : [])], { encoding: "utf8" });
	}
	return execFileSync("tmux", ["-L", source.socket, "capture-pane", "-p", ...(ansi ? ["-e"] : []), "-t", source.target], { encoding: "utf8" });
}

/** Spinner glyphs and running clocks change every poll; for comparing what a person reads, they count as one screen. */
export function normalize(text: string): string {
	return text
		.replace(/[⠀-⣿◐◓◑◒]/g, "*")
		.replace(/\b\d+(?:\.\d+)?s\b|\b\d+:\d\d\b/g, "#")
		.replace(/[ \t]+$/gm, "");
}

export class Recorder {
	private last = "";
	private timer: NodeJS.Timeout | undefined;
	readonly started = Date.now();
	private source: Source;
	private out: string;
	private options: { every?: number; ansi?: boolean };
	constructor(source: Source, out: string, options: { every?: number; ansi?: boolean } = {}) {
		this.source = source;
		this.out = out;
		this.options = options;
		writeFileSync(out, "");
	}
	tick(): string | undefined {
		let text: string;
		try {
			text = grab(this.source);
		} catch {
			return undefined;
		}
		if (text !== this.last) {
			this.last = text;
			const frame: Frame = { t: Date.now() - this.started, text };
			if (this.options.ansi) frame.ansi = grab(this.source, true);
			appendFileSync(this.out, JSON.stringify(frame) + "\n");
		}
		return text;
	}
	start(): this {
		this.tick();
		this.timer = setInterval(() => this.tick(), this.options.every ?? 250);
		return this;
	}
	stop(): void {
		if (this.timer) clearInterval(this.timer);
		this.tick();
	}
	get screen(): string {
		return this.last;
	}
}

export function readFrames(file: string): Frame[] {
	return readFileSync(file, "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line) as Frame);
}

const clock = (ms: number) => {
	const s = Math.floor(ms / 1000);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The part of the screen below the chat: dialogs, working line, widgets, editor and footer. Starts at the first full rule. */
export function chrome(text: string): string {
	const lines = text.split("\n");
	const at = lines.findIndex((line) => /^─{30,}\s*$|^── /.test(line));
	return at < 0 ? "" : lines.slice(at).join("\n");
}

/**
 * A report a reviewer reads as the user. A screen is kept when the part below the chat changes (a dialog, a status, the
 * footer) or when the last kept screen is older than every seconds; streamed chat text in between is only counted.
 */
export function report(frames: Frame[], title = "Recording", every = 60): string {
	const shots: { from: number; to: number; text: string; streamed: number }[] = [];
	for (const [i, frame] of frames.entries()) {
		const end = frames[i + 1]?.t ?? frame.t;
		const prev = shots.at(-1);
		// Token and cost counters in the footer tick with every reply; digits do not make a new screen.
		const masked = (text: string) => normalize(chrome(text)).replace(/\d/g, "#");
		const same = prev && masked(prev.text) === masked(frame.text);
		if (prev && same && frame.t - prev.from < every * 1000) {
			if (normalize(prev.text) !== normalize(frame.text)) prev.streamed++;
			prev.to = end;
			prev.text = frame.text;
		} else shots.push({ from: frame.t, to: end, text: frame.text, streamed: 0 });
	}
	const width = Math.max(...frames.map((f) => Math.max(...f.text.split("\n").map((l) => [...l].length))), 0);
	const rows = frames[0]?.text.split("\n").length ?? 0;
	// Stretches where the whole screen (spinners and clocks aside) did not change at all.
	const still: { from: number; to: number }[] = [];
	for (const [i, frame] of frames.entries()) {
		const prev = still.at(-1);
		const end = frames[i + 1]?.t ?? frame.t;
		if (prev && i > 0 && normalize(frames[i - 1].text) === normalize(frame.text)) prev.to = end;
		else still.push({ from: frame.t, to: end });
	}
	const frozen = still.filter((s) => s.to - s.from >= 30_000).sort((a, b) => b.to - b.from - (a.to - a.from));
	const lines = [
		`# ${title}`,
		"",
		`${frames.length} raw frames over ${clock(frames.at(-1)?.t ?? 0)}, screen about ${width}x${rows}. ${shots.length} screens kept: each change below the chat, or every ${every}s.`,
		"",
		"Stretches of 30s or more where the screen did not change at all (spinners and clocks aside): " +
			(frozen.length ? frozen.map((s) => `${clock(s.from)}-${clock(s.to)} (${clock(s.to - s.from)})`).join(", ") : "none"),
		"",
	];
	for (const [i, shot] of shots.entries()) {
		const streamed = shot.streamed ? `, chat text changed ${shot.streamed} times` : "";
		lines.push(`## #${i + 1} at ${clock(shot.from)}, stays ${clock(shot.to - shot.from)}${streamed}`, "", "```", shot.text.replace(/\s+$/, ""), "```", "");
	}
	return lines.join("\n");
}

// CLI: record live from herdr or tmux, or turn a recording into a report.
//   node ux/screen.ts record --herdr w5:p1 --out /tmp/rec.jsonl [--every 250] [--ansi] [--for 600]
//   node ux/screen.ts report /tmp/rec.jsonl [--out report.md] [--every 60]
if (import.meta.url === `file://${process.argv[1]}`) {
	const args = process.argv.slice(2);
	const flag = (name: string) => {
		const i = args.indexOf(`--${name}`);
		return i >= 0 ? args[i + 1] : undefined;
	};
	if (args[0] === "record") {
		const herdr = flag("herdr");
		const tmux = flag("tmux");
		const source: Source = herdr ? { kind: "herdr", pane: herdr } : { kind: "tmux", socket: flag("socket") ?? "default", target: tmux ?? "" };
		const out = flag("out") ?? `/tmp/ux-${Date.now()}.jsonl`;
		const rec = new Recorder(source, out, { every: Number(flag("every") ?? 250), ansi: args.includes("--ansi") }).start();
		console.error(`recording ${herdr ?? tmux} to ${out}; Ctrl-C stops`);
		const end = () => {
			rec.stop();
			process.exit(0);
		};
		process.on("SIGINT", end);
		process.on("SIGTERM", end);
		const limit = flag("for");
		if (limit) setTimeout(end, Number(limit) * 1000);
	} else if (args[0] === "report") {
		const text = report(readFrames(args[1]), args[1], Number(flag("every") ?? 60));
		const out = flag("out");
		if (out) writeFileSync(out, text);
		else process.stdout.write(text);
	} else {
		console.error("usage: screen.ts record (--herdr PANE | --tmux TARGET [--socket S]) [--out FILE] [--every MS] [--ansi] [--for SEC]\n       screen.ts report FILE [--out FILE] [--every SEC]");
		process.exit(2);
	}
}
