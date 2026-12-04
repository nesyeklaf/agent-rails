// Fast UX smoke: runs the small self-test rails side by side, each in its own tmux pane, and prints one line each.
//   node --experimental-strip-types ux/smoke.ts [ask progress fail] [--out DIR] [-- SELFTEST_ARGS...]
// Each run writes DIR/<name>/{frames.jsonl,report.md,steps.log}. ux/review.md reviews a report as before.
import { spawn } from "node:child_process";
import { join, resolve } from "node:path";

const dash = process.argv.indexOf("--");
const args = process.argv.slice(2, dash < 0 ? undefined : dash);
const extra = dash < 0 ? [] : process.argv.slice(dash + 1);
const at = args.indexOf("--out");
const out = resolve(at >= 0 ? args[at + 1] : join("/tmp/ux-runs", `smoke-${new Date().toISOString().replace(/[:.]/g, "-")}`));
const names = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out");
const here = import.meta.dirname;

const runs = (names.length ? names : ["ask", "progress", "fail"]).map(
	(name) =>
		new Promise<{ name: string; seconds: number; failed?: string }>((done) => {
			const started = Date.now();
			const child = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", join(here, "selftest.ts"), join(here, "scenarios", `${name}.json`), "--out", join(out, name), ...extra], { stdio: ["ignore", "pipe", "ignore"] });
			let said = "";
			child.stdout.on("data", (chunk) => (said += chunk));
			child.on("close", (code) => {
				const seconds = Math.round((Date.now() - started) / 1000);
				let failed: string | undefined;
				try {
					failed = JSON.parse(said.trim().split("\n").at(-1) ?? "{}").failed;
				} catch {
					failed = said.trim() || `exit ${code}`;
				}
				done({ name, seconds, failed: code ? (failed ?? `exit ${code}`) : undefined });
			});
		}),
);
const results = await Promise.all(runs);
for (const r of results) console.log(`${r.failed ? "✗" : "✓"} ${r.name.padEnd(9)} ${String(r.seconds).padStart(4)}s  ${r.failed ?? join(out, r.name, "report.md")}`);
process.exit(results.some((r) => r.failed) ? 1 : 0);
