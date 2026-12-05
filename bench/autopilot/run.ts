// The autopilot bench: runs a registered task's rail in pi over RPC, in a fresh copy of the task's fixture, and records
// tokens, usage per station, time and the task's check per run.
//   pnpm bench:autopilot --host pi --task <task> [--rail autopilot] [--fixture a|b|c] [--runs 3] [--model provider/id] [--thinking level] [--results DIR]
//   pnpm bench:autopilot table [--results DIR]
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadRail } from "../../src/define.ts";
import { spawnExtensions } from "../../src/spawn.ts";
import { observedThinking, readResults, type RunResult, runUsage, sessionIds, stationUsage, subagentUsage, table } from "./measure.ts";
import { chooseFixture, loadSuite } from "./suite.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const TASKS = join(import.meta.dirname, "tasks");
const SUITE = join(import.meta.dirname, "suite.json");
const PI_CLI = process.env.PI_CLI ?? join(ROOT, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "cli.js");
const OWNER_AGENT = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
const RUN_TIMEOUT_MS = 20 * 60_000;
/** The tools pi activates when settings name no defaultTools. */
const PI_DEFAULT_TOOLS = ["read", "bash", "edit", "write"];
/** pi's thinking levels, for --thinking. */
const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"];

/** A scripted answer: the rail question whose title contains `question` gets the option labelled `choice`. */
type Answer = { question: string; choice: string };
type Task = { name: string; dir: string; input: Record<string, unknown>; answers: Answer[]; fixture: string };
/** The rail a run installs under the task's name: the plain `rail/`, or `rail-<variant>/` with `--rail <variant>`. */
type RailChoice = { label: string; dir: string; variant?: string; addedTools: string[] };

function flag(args: string[], name: string): string | undefined {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : undefined;
}

function loadTask(name: string, fixture: string | undefined): Task {
	const dir = join(TASKS, name);
	if (!existsSync(join(dir, "task.json"))) throw new Error(`no task ${name}; tasks: ${readdirSync(TASKS).join(", ")}`);
	if (!loadSuite(SUITE).tasks.some((task) => task.name === name)) throw new Error(`task ${name} is not registered in ${SUITE}`);
	const spec = JSON.parse(readFileSync(join(dir, "task.json"), "utf8"));
	return { name, dir, input: spec.input, answers: spec.answers ?? [], fixture: chooseFixture(dir, fixture) };
}

/** The last commit that changed the rail's folder, with -dirty when the folder has changed since. */
function railCommit(dir: string): string {
	const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
	return `${git("log", "-1", "--format=%h", "--", ".")}${git("status", "--porcelain", "--", ".") ? "-dirty" : ""}`;
}

/** The plain rail, or with a variant the task's `rail-<variant>/` and the tools its tool stations need that pi does not activate by default. */
function chooseRail(task: Task, variant: string | undefined): RailChoice {
	if (!variant) return { label: task.name, dir: join(task.dir, "rail"), addedTools: [] };
	const dir = join(task.dir, `rail-${variant}`);
	if (!existsSync(join(dir, "rail.js"))) throw new Error(`no rail ${variant} for task ${task.name}: ${dir} has no rail.js`);
	const tools = Object.values(loadRail(dir, task.name).stations).flatMap((station) => (station.kind === "tool" ? [station.tool] : []));
	return { label: variant, dir, variant, addedTools: [...new Set(tools)].filter((tool) => !PI_DEFAULT_TOOLS.includes(tool)) };
}

/** The owner's default model and thinking level, from their pi settings. */
function ownerSettings(): { model?: string; thinking?: string } {
	const file = join(OWNER_AGENT, "settings.json");
	if (!existsSync(file)) return {};
	const settings = JSON.parse(readFileSync(file, "utf8"));
	return {
		model: settings.defaultProvider && settings.defaultModel ? `${settings.defaultProvider}/${settings.defaultModel}` : undefined,
		thinking: settings.defaultThinkingLevel,
	};
}

/** A fresh base per run: the fixture copied to work/, and an agent dir with the owner's login and only the chosen rail,
 * under the task's name. A tool station's tool that pi does not activate by default is added to pi's default tools. */
function prepare(task: Task, rail: RailChoice, thinking: string | undefined): { work: string; agent: string; sessions: string } {
	const base = mkdtempSync(join(tmpdir(), `bench-${task.name}-`));
	const work = join(base, "work");
	const agent = join(base, "agent");
	cpSync(join(task.dir, task.fixture), work, { recursive: true });
	mkdirSync(join(agent, "rails"), { recursive: true });
	symlinkSync(rail.dir, join(agent, "rails", task.name));
	// Linked, not copied, so a token refresh lands in the owner's file.
	for (const file of ["auth.json", "models.json"]) if (existsSync(join(OWNER_AGENT, file))) symlinkSync(join(OWNER_AGENT, file), join(agent, file));
	const settings = {
		...(thinking ? { defaultThinkingLevel: thinking } : {}),
		...(rail.addedTools.length ? { defaultTools: rail.addedTools.map((tool) => `+${tool}`) } : {}),
	};
	writeFileSync(join(agent, "settings.json"), JSON.stringify(settings));
	return { work, agent, sessions: join(base, "sessions") };
}

function answer(request: { method: string; title?: string; options?: string[] }, answers: Answer[]): string | undefined {
	if (request.method !== "select") return undefined;
	const scripted = answers.find((a) => request.title?.includes(a.question));
	if (!scripted) return undefined;
	return request.options?.find((option) => option === scripted.choice || option.startsWith(`${scripted.choice} — `));
}

type Session = { events: unknown[]; outcome: string; result?: unknown; answers: RunResult["answers"]; stderr: string };

/** Starts pi over RPC in the run's copy, types `/rail <task> <input>`, answers the rail's questions from the task's
 * script, and ends when the journey has an outcome and the agent is idle. */
function drive(task: Task, run: { work: string; agent: string; sessions: string }, model: string): Promise<Session> {
	const args = [PI_CLI, "--mode", "rpc", "--model", model, "--session-dir", run.sessions, "-ne", "-nc", "--no-skills", "-e", join(ROOT, "src", "index.ts")];
	// The extensions a model call needs, e.g. pi-claude-code-use for an Anthropic subscription, as for spawn stations.
	for (const extension of spawnExtensions()) args.push("-e", extension);
	const child = spawn(process.execPath, args, { cwd: run.work, env: { ...process.env, PI_CODING_AGENT_DIR: run.agent }, stdio: ["pipe", "pipe", "pipe"] });
	const session: Session = { events: [], outcome: "no outcome", answers: [], stderr: "" };
	const write = (record: unknown) => child.stdin.write(`${JSON.stringify(record)}\n`);
	const exited = new Promise((gone) => child.on("exit", gone));
	child.stdin.on("error", () => {});
	let running = false;
	let ended = false;
	return new Promise((done) => {
		const end = async () => {
			if (ended) return;
			ended = true;
			clearTimeout(timer);
			child.stdin.end();
			const kill = setTimeout(() => child.kill("SIGKILL"), 10_000);
			await exited;
			clearTimeout(kill);
			done(session);
		};
		const timer = setTimeout(() => {
			session.outcome = "timed out";
			end();
		}, RUN_TIMEOUT_MS);
		child.stderr.on("data", (data: Buffer) => (session.stderr += data.toString()));
		child.on("exit", () => end());
		let buffer = "";
		child.stdout.on("data", (data: Buffer) => {
			const lines = (buffer + data.toString()).split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) {
				if (!line.trim().startsWith("{")) continue;
				const record = JSON.parse(line);
				session.events.push(record);
				if (record.type === "agent_start") running = true;
				if (record.type === "agent_end") running = false;
				if (record.type === "extension_ui_request" && ["select", "confirm", "input", "editor"].includes(record.method)) {
					const value = answer(record, task.answers);
					session.answers.push({ question: record.title, answer: value ?? "(no scripted answer)" });
					write(value === undefined ? { type: "extension_ui_response", id: record.id, cancelled: true } : { type: "extension_ui_response", id: record.id, value });
				}
				const notice = record.type === "extension_ui_request" && record.method === "notify" ? String(record.message) : "";
				const said = notice.match(new RegExp(`^Rail ${task.name} \\(j-[0-9a-f]+\\) (done|failed|paused|aborted)(: )?`));
				if (said) {
					session.outcome = said[1];
					if (said[1] === "done") session.result = JSON.parse(notice.slice(said[0].length));
				} else if (notice.startsWith(`Rail ${task.name} cannot start`)) session.outcome = "cannot start";
				if (session.outcome !== "no outcome" && !running) end();
			}
		});
		write({ id: "go", type: "prompt", message: `/rail ${task.name} ${JSON.stringify(task.input)}` });
	});
}

function sessionEntries(dir: string): unknown[] {
	if (!existsSync(dir)) return [];
	const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".jsonl"));
	return files.flatMap((file) =>
		readFileSync(join(dir, file), "utf8")
			.split("\n")
			.filter((line) => line.trim())
			.map((line) => JSON.parse(line)),
	);
}

/** The task's check judges the work from outside: `node check.mjs <work>`, with the journey's result in rail-result.json. */
function check(task: Task, work: string, session: Session): RunResult["check"] {
	if (session.outcome === "done") writeFileSync(join(work, "rail-result.json"), `${JSON.stringify(session.result, null, 2)}\n`);
	const run = spawnSync(process.execPath, [join(task.dir, "check.mjs"), work], { encoding: "utf8", timeout: 120_000 });
	return { exitCode: run.status ?? 1, output: `${run.stdout}${run.stderr}`.trim().slice(-2000) };
}

async function runOnce(task: Task, rail: RailChoice, model: string, thinking: string | undefined, piVersion: string, results: string): Promise<RunResult> {
	const run = prepare(task, rail, thinking);
	const startedAt = new Date();
	const session = await drive(task, run, model);
	const seconds = (Date.now() - startedAt.getTime()) / 1000;
	const entries = sessionEntries(run.sessions);
	const subagents = subagentUsage(entries);
	const stations = stationUsage(entries);
	const sessions = sessionIds(entries);
	const result: RunResult = {
		host: "pi",
		task: task.name,
		rail: rail.label,
		railCommit: railCommit(rail.dir),
		fixture: task.fixture,
		...(rail.addedTools.length ? { addedTools: rail.addedTools } : {}),
		model,
		thinking: thinking ?? "pi default",
		...(observedThinking(entries) ? { thinkingObserved: observedThinking(entries) } : {}),
		piVersion,
		...(sessions.length ? { sessionIds: sessions } : {}),
		startedAt: startedAt.toISOString(),
		seconds,
		outcome: session.outcome,
		usage: runUsage(session.events, entries),
		subagentUsage: subagents,
		cost: stations.reduce((sum, station) => sum + station.cost, 0),
		stations,
		answers: session.answers,
		check: check(task, run.work, session),
	};
	const dir = join(results, "pi", task.name);
	mkdirSync(dir, { recursive: true });
	const file = join(dir, `${result.startedAt.replace(/[:.]/g, "-")}${rail.variant ? `-${rail.variant}` : ""}.json`);
	writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
	if (session.outcome !== "done") console.error(`pi said:\n${session.stderr.slice(-2000)}`);
	console.log(`${task.name}${rail.variant ? ` (${rail.variant})` : ""}: ${session.outcome}, check exit ${result.check.exitCode}, ${seconds.toFixed(1)}s → ${file} (work in ${run.work})`);
	return result;
}

async function main(args: string[]) {
	const results = resolve(flag(args, "results") ?? join(import.meta.dirname, "results"));
	if (args[0] === "table") {
		process.stdout.write(table(readResults(results), loadSuite(SUITE)));
		return;
	}
	const host = flag(args, "host");
	if (host !== "pi") throw new Error(`--host ${host ?? "(missing)"}: only pi is benched so far`);
	const name = flag(args, "task");
	if (!name) throw new Error("--task <name> is missing");
	const task = loadTask(name, flag(args, "fixture"));
	const rail = chooseRail(task, flag(args, "rail"));
	const owner = ownerSettings();
	const model = flag(args, "model") ?? owner.model;
	if (!model) throw new Error("no --model and no default model in the owner's pi settings");
	const thinking = flag(args, "thinking") ?? owner.thinking;
	if (thinking !== undefined && !THINKING_LEVELS.includes(thinking)) throw new Error(`--thinking ${thinking}: not one of ${THINKING_LEVELS.join(", ")}`);
	const piVersion = execFileSync(process.execPath, [PI_CLI, "--version"], { encoding: "utf8" }).trim();
	const runs = Number(flag(args, "runs") ?? "1");
	for (let i = 0; i < runs; i++) await runOnce(task, rail, model, thinking, piVersion, results);
}

main(process.argv.slice(2)).catch((error: Error) => {
	console.error(error.message);
	process.exit(1);
});
