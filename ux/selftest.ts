// Self-test: start pi (or Claude Code) in a detached tmux pane at the owner's phone size, drive it by a scenario, record every screen.
//   node ux/selftest.ts ux/scenarios/design-doc.json [--model anthropic/claude-haiku-5-5] [--thinking high] [--out DIR] [-- PI_ARGS...]
// Arguments after -- go to pi, e.g. -- --no-extensions -e ../pi-rails-ux/src/index.ts to test a work tree.
// A scenario is JSON: { "agent"?: "pi" | "claude", "cwd"?: "...", "rails"?: ["ux/rails/<name>"], "steps": Step[] }. Without
// cwd it runs in a fresh temp folder. "rails" (paths relative to the repo) are linked into <cwd>/.pi/rails and pi gets
// --approve. With "agent": "claude" they go to <cwd>/.claude/rails and Claude Code loads this repo as its plugin
// (--model defaults to haiku there).
// Steps:
//   { "type": "text", "text": "..." }            types literal text
//   { "keys": ["Enter"] }                          sends tmux key names
//   { "wait": "regex", "timeout"?: 60 }            waits until the screen matches
//   { "sleep": 2 }
//   { "watch": "regex", "timeout"?: 1800, "on": [{ "match": "regex", "keys": [...] , "text"?: "..." }] }
//       waits for the end pattern; whenever a screen matches an "on" rule, answers it once per appearance.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { Recorder, readFrames, report } from "./screen.ts";

type Rule = { match: string; keys?: string[]; text?: string };
type Step =
	| { type: "text"; text: string }
	| { keys: string[] }
	| { wait: string; timeout?: number }
	| { sleep: number }
	| { watch: string; timeout?: number; on?: Rule[] };

const dash = process.argv.indexOf("--");
const args = process.argv.slice(2, dash < 0 ? undefined : dash);
const piArgs = dash < 0 ? [] : process.argv.slice(dash + 1).map((a) => (a.startsWith(".") ? resolve(a) : a));
const flag = (name: string, fallback: string) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : fallback;
};
const file = args[0];
if (!file) {
	console.error("usage: selftest.ts SCENARIO.json [--model M] [--thinking T] [--cols 61] [--rows 31] [--out DIR]");
	process.exit(2);
}
const scenario = JSON.parse(readFileSync(file, "utf8")) as { agent?: "pi" | "claude"; cwd?: string; rails?: string[]; steps: Step[] };
const claude = scenario.agent === "claude";
const name = file.replace(/^.*\//, "").replace(/\.json$/, "");
const out = resolve(flag("out", join("/tmp", `ux-${name}-${new Date().toISOString().replace(/[:.]/g, "-")}`)));
mkdirSync(out, { recursive: true });
const cwd = scenario.cwd ? resolve(scenario.cwd) : mkdtempSync(join(tmpdir(), "ux-work-"));
const socket = "pi-rails-ux";
const target = `ux-${process.pid}`;
const tmux = (...a: string[]) => execFileSync("tmux", ["-L", socket, ...a], { encoding: "utf8" });
for (const rail of scenario.rails ?? []) {
	const home = join(cwd, claude ? ".claude" : ".pi", "rails");
	mkdirSync(home, { recursive: true });
	symlinkSync(resolve(import.meta.dirname, "..", rail), join(home, basename(rail)));
}
const approve = scenario.rails?.length ? ["--approve"] : [];
const pi = claude
	? ["claude", "--model", flag("model", "haiku"), "--plugin-dir", resolve(import.meta.dirname, ".."), "--permission-mode", "bypassPermissions", "--setting-sources", "project", ...piArgs]
	: ["pi", "--model", flag("model", "anthropic/claude-haiku-5-5"), "--thinking", flag("thinking", "high"), "--session-dir", join(out, "sessions"), ...approve, ...piArgs];

tmux("new-session", "-d", "-s", target, "-x", flag("cols", "61"), "-y", flag("rows", "31"), "-c", cwd, pi.map((p) => `'${p}'`).join(" "));
tmux("set-option", "-t", target, "remain-on-exit", "on");
try {
	// pi warns about Shift+Enter without these, and the warning takes screen rows the owner would not see
	tmux("set-option", "-s", "extended-keys", "on");
	tmux("set-option", "-s", "extended-keys-format", "csi-u");
} catch {}
const rec = new Recorder({ kind: "tmux", socket, target }, join(out, "frames.jsonl"), { every: 250 }).start();
const log: string[] = [];
const say = (line: string) => {
	const stamp = ((Date.now() - rec.started) / 1000).toFixed(1).padStart(7);
	log.push(`${stamp}s ${line}`);
	console.error(`${stamp}s ${line}`);
};
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const send = (rule: { keys?: string[]; text?: string }) => {
	if (rule.text) tmux("send-keys", "-t", target, "-l", rule.text);
	if (rule.keys?.length) tmux("send-keys", "-t", target, ...rule.keys);
};

async function until(pattern: string, timeout: number, rules: Rule[] = []): Promise<boolean> {
	const end = Date.now() + timeout * 1000;
	const re = new RegExp(pattern, "m");
	// A rule fires once per appearance: after answering it, it waits until its pattern has left the screen.
	const spent = new Set<Rule>();
	while (Date.now() < end) {
		const screen = rec.tick() ?? rec.screen;
		if (re.test(screen)) return true;
		for (const rule of rules) if (!new RegExp(rule.match, "m").test(screen)) spent.delete(rule);
		const rule = rules.find((r) => !spent.has(r) && new RegExp(r.match, "m").test(screen));
		if (rule) {
			say(`answer /${rule.match}/ with ${JSON.stringify(rule.text ?? rule.keys)}`);
			spent.add(rule);
			await sleep(1.5); // a person reads before pressing a key
			send(rule);
		}
		await sleep(0.5);
	}
	return false;
}

let failed = "";
try {
	await until("\\S", 30);
	await sleep(3);
	for (const step of scenario.steps) {
		if ("type" in step) {
			say(`type ${JSON.stringify(step.text)}`);
			send({ text: step.text });
		} else if ("keys" in step) {
			say(`keys ${step.keys.join(" ")}`);
			send(step);
		} else if ("sleep" in step) await sleep(step.sleep);
		else if ("wait" in step) {
			say(`wait /${step.wait}/`);
			if (!(await until(step.wait, step.timeout ?? 60))) throw new Error(`timed out waiting for /${step.wait}/`);
		} else {
			say(`watch /${step.watch}/`);
			if (!(await until(step.watch, step.timeout ?? 1800, step.on))) throw new Error(`timed out watching for /${step.watch}/`);
		}
	}
	await sleep(3);
} catch (error) {
	failed = String(error);
	say(`FAILED ${failed}`);
} finally {
	rec.stop();
	try {
		tmux("kill-session", "-t", target);
	} catch {}
}
writeFileSync(join(out, "steps.log"), log.join("\n") + "\n");
writeFileSync(join(out, "report.md"), report(readFrames(join(out, "frames.jsonl")), `Self-test ${name} (${pi.slice(1, 5).join(" ")})`));
console.log(JSON.stringify({ out, cwd, failed: failed || undefined }));
process.exit(failed ? 1 : 0);
