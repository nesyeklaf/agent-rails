// Screen recorder for pi-rails UX checks: grabs what a terminal shows, frame by frame.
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

/** A report a reviewer reads as the user: every distinct screen once, with when it appeared and how long it stayed. */
export function report(frames: Frame[], title = "Recording"): string {
	const shots: { from: number; to: number; text: string }[] = [];
	for (const [i, frame] of frames.entries()) {
		const end = frames[i + 1]?.t ?? frame.t;
		const prev = shots.at(-1);
		if (prev && normalize(prev.text) === normalize(frame.text)) prev.to = end;
		else shots.push({ from: frame.t, to: end, text: frame.text });
	}
	const width = Math.max(...frames.map((f) => Math.max(...f.text.split("\n").map((l) => [...l].length))), 0);
	const rows = frames[0]?.text.split("\n").length ?? 0;
	const longest = [...shots].sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 5);
	const lines = [
		`# ${title}`,
		"",
		`${frames.length} raw frames, ${shots.length} distinct screens (spinners and clocks ignored), ${clock(frames.at(-1)?.t ?? 0)} long, screen about ${width}x${rows}.`,
		"",
		"Longest unchanged screens: " + longest.map((s) => `#${shots.indexOf(s) + 1} ${clock(s.to - s.from)}`).join(", "),
		"",
	];
	for (const [i, shot] of shots.entries()) {
		lines.push(`## #${i + 1} at ${clock(shot.from)}, stays ${clock(shot.to - shot.from)}`, "", "```", shot.text.replace(/\s+$/, ""), "```", "");
	}
	return lines.join("\n");
}

// CLI: record live from herdr or tmux, or turn a recording into a report.
//   node ux/screen.ts record --herdr w5:p1 --out /tmp/rec.jsonl [--every 250] [--ansi] [--for 600]
//   node ux/screen.ts report /tmp/rec.jsonl [--out report.md]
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
		const text = report(readFrames(args[1]), args[1]);
		const out = flag("out");
		if (out) writeFileSync(out, text);
		else process.stdout.write(text);
	} else {
		console.error("usage: screen.ts record (--herdr PANE | --tmux TARGET [--socket S]) [--out FILE] [--every MS] [--ansi] [--for SEC]\n       screen.ts report FILE [--out FILE]");
		process.exit(2);
	}
}
