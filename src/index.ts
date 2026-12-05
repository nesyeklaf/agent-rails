import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { askDialog, type AskReply, choicesOf, selectLabels } from "./ask-dialog.ts";
import type { AskStation, DriveStation, Rail, RunStation, SpawnStation, ThinkStation, ToolStation } from "./define.ts";
import { checkListsProblems, describeRail, parseRailInput, preflight, railSkills } from "./define.ts";
import { expandArgv, sandboxed, sandboxMode } from "./exec.ts";
import { ENTRY, type JournalRecord, type JourneyState, journeys, latestOpen, type Usage } from "./journal.ts";
import { Aborted, type AskAnswer, type AskQuestion, createJourney, type Executors, handoffOf, Metered, Paused, type StationInfo, type ToolResult } from "./journey.ts";
import { installLease } from "./lease.ts";
import { header, type SkillRef, stationPrompt, thinkPrompt } from "./prompt.ts";
import { findRail, listRails } from "./registry.ts";
import { check, coerce, parseAnswer } from "./schema.ts";
import { type AgentEvent, brief, clock, follow, Progress } from "./progress.ts";
import { type Ctx, installSession, type Pi } from "./session.ts";
import { type ChildEvent, delegate, registerStationAgents, runChild, runsAs, stationAgent, type StationAgent, type StationAgents } from "./spawn.ts";
import { think } from "./think.ts";

/** pi's tool that runs other tools from code; with it, pi-subagents lets a subagent call tools only through it. */
const CODEMODE = "codemode";

type Active = { id: string; rail: Rail; abort: AbortController; station?: string; boarded: boolean; progress: Progress };

const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const DOCS = fileURLToPath(new URL("../docs/authoring.md", import.meta.url));
const TYPES = join(ROOT, "types", "rails.d.ts");
const DOCS_SECTION = [
	"agent-rails documentation (read when the user asks about rails or /rail, and before writing or changing a rail):",
	`- Guide to building rails: ${DOCS}`,
	`- Domain model (the words rails use): ${ROOT}/docs/domain-model.md`,
	`- Example rail: ${ROOT}/rails/rfc`,
	"- Rails live in .pi/rails/<name>/ and ~/.pi/agent/rails/<name>/. /rail list shows them, /rail check <name> shows one before it runs.",
];
const SUBCOMMANDS: [string, string][] = [
	["list", "the installed rails"],
	["check", "a rail's stations before it runs"],
	["log", "the logbook of a journey"],
	["resume", "continue an unfinished journey"],
	["abort", "stop the running journey"],
	["docs", "the authoring guide"],
	["new", "scaffold a rail in .pi/rails"],
];

export type AgentRail = { name: string; description: string };

/** The <rails> prompt section: the docs, and the rails the agent may start. Built once per session start, so the prefix stays fixed. */
export function railsSection(agentRails: AgentRail[]): string {
	if (!agentRails.length) return DOCS_SECTION.join("\n");
	return [
		...DOCS_SECTION,
		"",
		"Rails you may start yourself with rail_board when a task matches one (fixed when this session started):",
		...agentRails.map((rail) => `- ${rail.name}: ${rail.description}`),
	].join("\n");
}

/** Argument completions for /rail: subcommands and rail names first, then rail names after check, journeys after log and resume. */
export function railCompletions(prefix: string, rails: AgentRail[], journeyIds: string[]): { value: string; label: string; description?: string }[] | null {
	const words = prefix.trimStart().split(/\s+/);
	if (words.length === 1) {
		const word = words[0] ?? "";
		const items = [
			...SUBCOMMANDS.map(([name, description]) => ({ value: `${name} `, label: name, description })),
			...rails.map((rail) => ({ value: `${rail.name} `, label: rail.name, description: `Rail · ${rail.description}` })),
		].filter((item) => item.label.startsWith(word));
		return items.length ? items : null;
	}
	if (words.length !== 2) return null;
	const [command, word = ""] = words;
	const names = command === "check" ? rails.map((rail) => ({ label: rail.name, description: rail.description })) : command === "log" || command === "resume" ? journeyIds.map((id) => ({ label: id, description: "journey" })) : [];
	const items = names.filter((item) => item.label.startsWith(word)).map((item) => ({ value: `${command} ${item.label}`, label: item.label, description: item.description }));
	return items.length ? items : null;
}
const DOCS_URL = "https://github.com/nesyeklaf/agent-rails/blob/main/docs/authoring.md";
const PASS = "Pass it to the next station";
const PAUSE = "Pause the journey and send it normally";
const STOP = "Abort the journey";

export default function rails(pi: Pi) {
	let active: Active | undefined;
	let latest: Ctx | undefined;
	let pendingBoard: { rail: Rail; input: unknown } | undefined;
	let held: string[] = [];
	let note = "";
	/** The widget shows the last journey's receipt rather than a running journey. */
	let receipt = false;
	let agentRails: AgentRail[] = [];
	/** Set at session start when pi-subagents is loaded: spawn stations with an agent here run through it. */
	let stationAgents: StationAgents | undefined;
	const skills = new Map<string, SkillRef>();
	/** Whether pi has said which skills it has: an empty list is a known list too. */
	let skillsSupplied = false;

	const session = installSession(pi, () => Boolean(active), () => (lease.holding() ? active?.station : undefined));
	const lease = installLease(pi, session.untilIdle);
	const remember = (ctx: Ctx | undefined) => {
		if (ctx) latest = ctx;
	};
	const learnSkills = (list: { name: string; filePath: string; baseDir: string }[] | undefined) => {
		if (list) skillsSupplied = true;
		for (const skill of list ?? []) skills.set(skill.name, { name: skill.name, filePath: skill.filePath, baseDir: skill.baseDir });
	};

	pi.on("session_start", (_event, ctx) => {
		remember(ctx);
		const known = knownRails(ctx);
		agentRails = registerRailCommands(known);
		registerSpawnAgents(ctx, known);
		const open = latestOpen(ctx.sessionManager.getBranch());
		if (open && ctx.hasUI) ctx.ui.notify(`Rail ${open.start.rail}: journey ${open.start.journey} is unfinished. /rail resume continues it.`, "info");
	});
	pi.on("before_agent_start", (event: { systemPromptOptions?: { skills?: SkillRef[]; sections?: Record<string, string> } }, ctx) => {
		remember(ctx);
		learnSkills(event.systemPromptOptions?.skills);
		if (event.systemPromptOptions?.sections) event.systemPromptOptions.sections.rails = railsSection(agentRails);
	});
	pi.on("agent_settled", (_event, ctx) => {
		remember(ctx);
		if (!pendingBoard || active) return;
		const board = pendingBoard;
		pendingBoard = undefined;
		setTimeout(() => void begin(ctx, board.rail, board.input, { boarded: true }), 0);
	});
	pi.on("input", (event: { text: string; source?: string }, ctx) => {
		remember(ctx);
		// The receipt of the last journey stays until the owner writes again.
		if (!active && receipt) showProgress(ctx, undefined);
		if (!active || event.source === "extension") return { action: "continue" };
		held.push(event.text);
		if (ctx.hasUI) ctx.ui.notify(`Rail ${active.rail.name} is driving this session. Your message waits for the next station boundary.`, "info");
		return { action: "handled" };
	});

	const record = (data: JournalRecord) => pi.appendEntry(ENTRY, data);
	/** The progress widget above the editor; it redraws itself four times a second so the clock and spinner move. */
	const showProgress = (ctx: Ctx, progress: Progress | undefined) => {
		receipt = Boolean(progress?.ended);
		if (!ctx.hasUI) return;
		// RPC clients read the station from the status line; only the TUI draws the widget.
		if (ctx.mode !== "tui" || !ctx.ui.setWidget) return ctx.ui.setStatus("rails", progress?.station ? `rail ${progress.rail} › ${progress.station}` : undefined);
		if (!progress) return ctx.ui.setWidget("rails", undefined);
		ctx.ui.setWidget("rails", (tui, theme) => {
			const timer = progress.ended ? undefined : setInterval(() => tui.requestRender(), 250);
			return { render: (width) => progress.lines(width, Date.now(), (c, t) => theme.fg(c, t)), invalidate() {}, dispose: () => clearInterval(timer) };
		});
	};
	// A drive station works in this session, so its row moves with this session's agent events.
	const followDrive = (event: AgentEvent) => {
		const seq = active?.progress.driving();
		if (active && seq !== undefined) follow(active.progress, seq, event);
	};
	for (const name of ["turn_start", "message_update", "tool_execution_start", "tool_execution_update", "tool_execution_end"] as const) {
		pi.on(name as "turn_start", (event: AgentEvent) => followDrive(event));
	}

	async function boundary(ctx: Ctx): Promise<void> {
		if (active?.abort.signal.aborted) throw new Aborted("aborted with /rail abort");
		if (!held.length) return;
		const text = held.join("\n\n");
		held = [];
		if (!ctx.hasUI) {
			note = note ? `${note}\n\n${text}` : text;
			return;
		}
		const choice = await ctx.ui.select(`You wrote during the journey: "${text.slice(0, 200)}". What now?`, [PASS, PAUSE, STOP]);
		if (choice === STOP) throw new Aborted("aborted by the owner at a station boundary");
		if (choice === PAUSE) {
			setTimeout(() => pi.sendUserMessage(text), 0);
			throw new Paused("paused by the owner to talk; /rail resume continues");
		}
		note = note ? `${note}\n\n${text}` : text;
	}

	function executors(ctx: Ctx, rail: Rail, signal: AbortSignal, activeTools: Set<string>): Executors {
		const usable = (station: DriveStation): DriveStation => ({ ...station, tools: station.tools.filter((tool) => activeTools.has(tool)) });
		const stopped = async <T>(work: () => Promise<T>): Promise<T> => {
			try {
				return await work();
			} catch (error) {
				if (signal.aborted && !(error instanceof Aborted)) throw new Aborted("aborted with /rail abort");
				throw error;
			}
		};
		const takeNote = () => {
			const text = note;
			note = "";
			return text || undefined;
		};
		return {
			drive: (station, info, vars) =>
				stopped(() => {
					// A drive needs the agent's turn, so the open rail_step call ends first.
					lease.release();
					const here = usable(station);
					const prompt = stationPrompt(rail, here, info, vars, { skills: railSkills(rail, skills), note: takeNote(), answerBy: "tool", cwd: ctx.cwd });
					return session.drive(ctx, info.station, prompt, here.tools, here.output);
				}),
			spawn: (station: SpawnStation, info, vars) => stopped(() => spawnStation(station, info, vars, (event) => watchChild(info.seq, event))),
			run: (station: RunStation, info, args) => stopped(() => runStation(station, info, args)),
			async ask(station: AskStation, info: StationInfo, question: AskQuestion): Promise<AskAnswer> {
				if (!ctx.hasUI) throw new Paused(`station ${info.station} needs an answer from a person; resume in the TUI or over RPC`);
				const choices = choicesOf(question.choices);
				if (!choices.length) throw new Error(`station ${info.station} asks a question without choices`);
				let reply: AskReply | undefined;
				if (ctx.mode === "tui" && ctx.ui.custom) {
					const view = { rail: rail.name, title: station.title, text: question.text ?? "", choices, comment: Boolean(question.comment) };
					reply = await askDialog(ctx.ui as never, view, signal, (answer) => active?.progress.done(info.seq, answer));
				} else {
					const shown = selectLabels(choices);
					const picked = await ctx.ui.select(`[${rail.name}] ${question.text ?? station.title}`, shown, { signal });
					const choice = picked === undefined ? undefined : (choices[shown.indexOf(picked)] ?? choices.find((c) => c.label === picked))?.label;
					if (choice !== undefined) {
						const comment = question.comment && choice !== choices[0].label ? ((await ctx.ui.input(`[${rail.name}] Comment for "${choice}"`, "", { signal })) ?? "") : "";
						reply = { choice, comment };
					}
				}
				if (signal.aborted) throw new Aborted("aborted with /rail abort");
				if (!reply) throw new Paused(`station ${info.station} was not answered; /rail resume asks again`);
				ctx.ui.notify(`${rail.name} · ${station.title}: ${reply.choice}${reply.comment ? ` — ${reply.comment}` : ""}`, "info");
				return question.comment ? reply : reply.choice;
			},
			tool: (station, info, args) => stopped(() => toolStation(station, info, args)),
			think: (station: ThinkStation, info, vars) =>
				stopped(() => {
					if (!ctx.model || !ctx.modelRegistry) throw new Error(`station ${info.station}: no model in this session`);
					const { system, user } = thinkPrompt(rail, station, info, vars);
					return think({ registry: ctx.modelRegistry, model: ctx.model, thinking: pi.getThinkingLevel(), system, user, output: station.output, signal });
				}),
			today: () => new Date().toISOString().slice(0, 10),
			now: () => new Date().toISOString(),
		};

		/** Runs the tool through pi inside the open rail_step call, so every tool_call handler sees it and may refuse it. */
		async function toolStation(station: ToolStation, info: StationInfo, args: Record<string, unknown>): Promise<ToolResult> {
			const carrier = await lease.acquire(ctx, `${header(info)} The rail runs the tool ${station.tool}.`, signal);
			if (signal.aborted) throw new Aborted("aborted with /rail abort");
			const outcome = await carrier.ctx.executeTool(station.tool, args, { signal: carrier.signal });
			if (carrier.signal.aborted) throw new Paused(`station ${info.station} was interrupted; /rail resume asks whether to run it again`);
			const text = (outcome.result.content ?? []).map((part) => part.text ?? "").join("\n");
			return { ok: !outcome.isError, text: clip(text), details: outcome.result.details ?? null };
		}

		function watchChild(seq: number, event: ChildEvent) {
			if (active) follow(active.progress, seq, event);
		}

		async function spawnStation(station: SpawnStation, info: StationInfo, vars: Record<string, unknown>, onEvent: (event: ChildEvent) => void) {
			const model = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;
			const agent = stationAgent(rail.name, info.station);
			const blocked = spawnBlocked(rail.name, info.station, station);
			if (blocked) throw new Paused(blocked);
			if (pi.events && stationAgents) {
				const task = stationPrompt(rail, station, info, vars, { skills: railSkills(rail, skills), answerBy: "tool", submitTool: "structured_output", cwd: ctx.cwd });
				const nodeId = `${info.station}#${info.seq}`;
				const done = await delegate({ events: pi.events, agent, ownerRunId: info.journey, nodeId, cwd: ctx.cwd, task, model, thinking: pi.getThinkingLevel(), schema: station.output, signal, onEvent });
				const value = station.output ? done.value : { said: done.value };
				const problem = station.output && check(value, station.output);
				if (problem) throw new Error(`subagent of station ${info.station} gave no valid value: ${problem}`);
				return done.usage ? new Metered(value, done.usage) : value;
			}
			let problem = "";
			let usage: Usage | undefined;
			for (let attempt = 0; attempt < 2; attempt++) {
				const prompt =
					stationPrompt(rail, station, info, vars, { skills: railSkills(rail, skills), answerBy: "text", cwd: ctx.cwd }) +
					(problem ? `\n\nYour last answer was rejected: ${problem}. Answer again.` : "");
				const child = await runChild({ cwd: ctx.cwd, prompt, model, thinking: pi.getThinkingLevel(), tools: station.tools, signal, onEvent });
				usage = usage ? sumUsage(usage, child.usage) : child.usage;
				if (!station.output) return new Metered({ said: child.text }, usage);
				const parsed = parseAnswer(child.text);
				const value = parsed === undefined ? undefined : coerce(parsed, station.output);
				problem = value === undefined ? "it held no JSON value" : (check(value, station.output) ?? "");
				if (!problem) return new Metered(value, usage);
			}
			throw new Error(`subagent of station ${info.station} gave no valid value: ${problem}`);
		}

		async function runStation(station: RunStation, _info: StationInfo, args: string[]) {
			const mode = sandboxMode();
			const argv = sandboxed([...expandArgv(station.argv, rail.dir), ...args], { cwd: ctx.cwd, net: station.net, mode });
			const result = await pi.exec(argv[0], argv.slice(1), { cwd: ctx.cwd, timeout: station.timeout * 1000, signal });
			return { ok: result.code === 0 && !result.killed, code: result.code, stdout: clip(result.stdout), stderr: clip(result.stderr), sandbox: mode };
		}
	}

	const clip = (text: string) => (text.length > 20_000 ? `…${text.slice(-20_000)}` : text);

	/** What keeps a rail from running in this session: tools it names that pi lacks or that ctx.executeTool cannot call, skills not installed. */
	function problemsOf(rail: Rail): string[] {
		const all = pi.getAllTools();
		const active = new Set(pi.getActiveTools());
		// pi's ctx.executeTool calls the active direct tools and every codemode or deferred one.
		const callable = new Set(all.filter((tool) => tool.exposure === "codemode" || tool.exposure === "deferred" || active.has(tool.name)).map((tool) => tool.name));
		return preflight(rail, { tools: new Set(all.map((tool) => tool.name)), callable, skills: skillsSupplied ? new Set(skills.keys()) : undefined });
	}

	/** Starts a journey in the background. Callers do not wait, so a failure outside the rail (the journal) is told here. */
	function begin(ctx: Ctx, rail: Rail, input: unknown, options: { boarded?: boolean; resume?: JourneyState } = {}): Promise<void> {
		return startJourney(ctx, rail, input, options).catch((error) => tell(ctx, `Rail ${rail.name} stopped: ${(error as Error).message}`, "error"));
	}

	async function startJourney(ctx: Ctx, rail: Rail, input: unknown, options: { boarded?: boolean; resume?: JourneyState }) {
		if (active) {
			if (ctx.hasUI) ctx.ui.notify(`Journey ${active.id} of rail ${active.rail.name} is still running.`, "warning");
			return;
		}
		const problems = problemsOf(rail);
		if (problems.length) {
			if (ctx.hasUI) ctx.ui.notify(`Rail ${rail.name} cannot start:\n- ${problems.join("\n- ")}`, "error");
			return;
		}
		const activeTools = new Set(pi.getActiveTools());
		const needed = Object.values(rail.stations).flatMap((station) => (station.kind === "drive" ? station.tools : []));
		const missing = [...new Set(needed)].filter((tool) => !activeTools.has(tool));
		if (missing.length && ctx.hasUI) {
			ctx.ui.notify(`Rail ${rail.name}: ${missing.join(", ")} not active in this session, so its stations go without. Rails never change the active tools after pi started.`, "warning");
		}
		const id = options.resume?.start.journey ?? `j-${randomBytes(3).toString("hex")}`;
		const current: Active = { id, rail, abort: new AbortController(), boarded: Boolean(options.boarded), progress: new Progress(rail.name) };
		active = current;
		note = "";
		let outcome: Awaited<ReturnType<ReturnType<typeof createJourney>["start"]>>;
		// Whatever happens, the widget and its timer go when the journey does.
		try {
			showProgress(ctx, current.progress);
			outcome = await run();
			if (lease.holding()) {
				lease.release();
				await session.untilIdle(ctx);
			}
		} finally {
			lease.release();
			active = undefined;
			showProgress(ctx, undefined);
		}
		finish(outcome);

		async function run() {
			if (!options.resume) record({ t: "start", journey: id, rail: rail.name, hash: rail.hash, input, at: new Date().toISOString() });
			if (ctx.hasUI) ctx.ui.notify(`Rail ${rail.name}: journey ${id} ${options.resume ? "resumes" : "starts"}.`, "info");
			const journey = createJourney({
				id,
				rail,
				input,
				replay: options.resume?.calls ?? new Map(),
				begun: options.resume?.begun,
				rerun: (info) => rerun(ctx, info),
				executors: executors(ctx, rail, current.abort.signal, activeTools),
				record,
				beforeStation: async (info) => {
					await boundary(ctx);
					// Before the step records its start, so a resume after /reload does not ask whether to run it again.
					const station = rail.stations[info.station];
					const blocked = station?.kind === "spawn" && spawnBlocked(rail.name, info.station, station);
					if (blocked) throw new Paused(blocked);
				},
				onStation: (info, phase, value) => {
					if (phase === "start") {
						current.station = info.station;
						current.progress.start(info);
						if (ctx.mode !== "tui") showProgress(ctx, current.progress);
					} else if (phase === "done") current.progress.done(info.seq, value);
					else {
						current.progress.start(info);
						current.progress.done(info.seq);
					}
				},
			});
			return journey.start();
		}

		function finish(outcome: Awaited<ReturnType<typeof run>>) {
			const took = clock(Date.now() - current.progress.since);
			// A result with a handoff text hands the session back to the agent with that text, e.g. the prompt the owner chose to run.
			const { handoff, shown } = handoffOf(outcome.outcome === "done" ? outcome.result : undefined);
			current.progress.finish(outcome.outcome, outcome.outcome === "done" ? brief(shown) : outcome.outcome === "paused" ? `${outcome.reason} · /rail resume continues` : outcome.error);
			if (ctx.mode === "tui") showProgress(ctx, current.progress);
			const summary =
				outcome.outcome === "done"
					? `done in ${took}. ${brief(shown)}`
					: outcome.outcome === "paused"
						? `paused after ${took}: ${outcome.reason}`
						: `${outcome.outcome} after ${took}: ${outcome.error}`;
			// The owner reads the short form; an agent that boarded the rail gets the whole result to work with.
			const full = current.boarded && outcome.outcome === "done" ? `\n\nResult: ${JSON.stringify(shown)}` : "";
			const next = handoff ? `\n\nThe journey is over, so the stations' tool limits no longer apply. The owner chose to go on. Do this now:\n\n${handoff}` : "";
			// In the TUI the message below says it; RPC clients get the result as JSON in a notice.
			if (ctx.hasUI && ctx.mode !== "tui") {
				const machine = outcome.outcome === "done" ? `done: ${JSON.stringify(outcome.result)}` : summary;
				ctx.ui.notify(`Rail ${rail.name} (${id}) ${machine}`, outcome.outcome === "failed" ? "error" : "info");
			} else if (ctx.hasUI && outcome.outcome === "failed") ctx.ui.notify(`Rail ${rail.name} (${id}) ${summary.slice(0, 400)}`, "error");
			pi.sendMessage(
				{ customType: ENTRY, content: `[rail ${rail.name} · journey ${id}] ${summary}${full}${next}`, display: true, details: outcome },
				{ triggerTurn: (current.boarded && outcome.outcome === "done") || Boolean(handoff) },
			);
			// What the owner wrote and no station took goes to the session as a normal message.
			const left = [note, ...held].filter(Boolean);
			note = "";
			held = [];
			if (left.length) setTimeout(() => pi.sendUserMessage(left.join("\n\n")), 0);
		}
	}



	/** Asks the owner whether to run again a step that started and never finished; it may have done its work already. */
	async function rerun(ctx: Ctx, info: StationInfo): Promise<boolean> {
		if (!ctx.hasUI) return false;
		const again = "Run it again";
		const picked = await ctx.ui.select(`[${info.rail}] Step ${info.station} (${info.kind}) started and never finished; it may have done its work. Run it again?`, [again, "Pause the journey"]);
		return picked === again;
	}

	const trusted = (ctx: Ctx) => ctx.isProjectTrusted?.() !== false;
	const tell = (ctx: Ctx, text: string, level: "info" | "warning" | "error" = "info") => (ctx.hasUI ? ctx.ui.notify(text, level) : console.log(text));

	/** The rails this session may run: project rails only in a trusted project. Loading errors keep a rail visible, with the error. */
	function knownRails(ctx: Ctx): (AgentRail & { modelInvocation: boolean; rail?: Rail })[] {
		const open = trusted(ctx);
		return listRails(ctx.cwd)
			.filter((place) => place.scope === "user" || open)
			.map((place) => {
				try {
					const rail = findRail(ctx.cwd, place.name, open);
					return { name: rail.name, description: rail.description, modelInvocation: rail.modelInvocation, rail };
				} catch (error) {
					return { name: place.name, description: `does not load: ${(error as Error).message}`, modelInvocation: false };
				}
			});
	}

	/** One /rail:<name> command per rail, like pi's /skill:<name>. Returns the rails the agent may start. */
	function registerRailCommands(rails: ReturnType<typeof knownRails>): AgentRail[] {
		for (const known of rails) {
			pi.registerCommand(`rail:${known.name}`, {
				description: `Rail · ${known.description}`,
				handler: async (args, ctx) => {
					remember(ctx);
					learnSkills(ctx.getSystemPromptOptions?.().skills);
					try {
						const rail = findRail(ctx.cwd, known.name, trusted(ctx));
						void begin(ctx, rail, parseRailInput(rail, args));
					} catch (error) {
						tell(ctx, (error as Error).message, "error");
					}
				},
			});
		}
		return rails.filter((rail) => rail.modelInvocation).map(({ name, description }) => ({ name, description }));
	}

	/**
	 * One pi-subagents runtime agent per spawn station of the known rails, replacing those of the last session start. When
	 * this session has codemode, subagents may call tools only through it, so each agent also gets codemode.
	 * RAILS_SPAWN_VIA=child registers none, so every spawn station runs as a child pi.
	 */
	function registerSpawnAgents(ctx: Ctx, rails: ReturnType<typeof knownRails>) {
		stationAgents?.dispose();
		stationAgents = undefined;
		if (process.env.RAILS_SPAWN_VIA === "child") return;
		const agents = rails.flatMap(({ rail }) =>
			Object.entries(rail?.stations ?? {}).flatMap(([name, station]) => (station.kind === "spawn" ? [spawnAgent(rail!.name, name, station)] : [])),
		);
		// pi-subagents always has its subagent tool; that tells when no register event was sent to answer.
		stationAgents = registerStationAgents(pi.events, agents, () => pi.getAllTools().some((tool) => tool.name === "subagent"));
		if (stationAgents?.refused.length)
			tell(ctx, `pi-subagents refused these spawn stations:\n- ${stationAgents.refused.join("\n- ")}\nA journey pauses at them; RAILS_SPAWN_VIA=child runs spawn stations as a child pi.`, "warning");
		if (stationAgents?.colliding.length)
			tell(ctx, `These spawn stations share a runtime agent name, so neither is registered with pi-subagents and a journey pauses at them; rename one:\n- ${stationAgents.colliding.join("\n- ")}`, "warning");
	}

	/**
	 * Why a spawn station cannot run as its pi-subagents agent, when pi-subagents is loaded. Such a step pauses rather than
	 * run as a child pi, which would start without the extensions pi-subagents gives every child.
	 */
	function spawnBlocked(rail: string, station: string, definition: SpawnStation): string | undefined {
		if (!stationAgents) return undefined;
		const wanted = spawnAgent(rail, station, definition);
		const registered = stationAgents.agents.get(wanted.name);
		if (runsAs(registered, wanted)) return undefined;
		const named = (entries: string[]) => entries.find((entry) => entry.startsWith(`${wanted.name}: `))?.slice(wanted.name.length + 2);
		const tools = (list: string[]) => list.join(", ") || "none";
		const refused = named(stationAgents.refused);
		const colliding = named(stationAgents.colliding);
		const cause = registered
			? `its tools changed since this session started (${tools(registered.tools)} → ${tools(wanted.tools)})`
			: refused !== undefined
				? `pi-subagents refused it: ${refused}`
				: colliding !== undefined
					? `it shares its agent name ${wanted.name} with another station (${colliding}), so neither was registered; rename one`
					: "it was not registered when this session started";
		return `station ${station} of rail ${rail} cannot run as its pi-subagents agent ${wanted.name}: ${cause}. /reload, then /rail resume; or set RAILS_SPAWN_VIA=child to run spawn stations as a child pi`;
	}

	/** The runtime agent a spawn station runs as: its tools, plus codemode when this session has it. */
	function spawnAgent(rail: string, station: string, definition: SpawnStation): StationAgent {
		const extra = pi.getAllTools().some((tool) => tool.name === CODEMODE) ? [CODEMODE] : [];
		return { name: stationAgent(rail, station), rail, station, tools: [...definition.tools, ...extra] };
	}

	function logbook(state: JourneyState): string {
		const lines = [
			`journey ${state.start.journey} · rail ${state.start.rail} (${state.start.hash}) · input ${JSON.stringify(state.start.input).slice(0, 200)}`,
		];
		for (const call of [...state.calls.values()].sort((a, b) => a.seq - b.seq))
			lines.push(`  #${call.seq} ${call.kind} ${call.station} → ${JSON.stringify(call.value).slice(0, 160)}${call.usage ? ` · ${usageText(call.usage)}` : ""}`);
		for (const pause of state.pauses) lines.push(`  paused: ${pause.reason}`);
		lines.push(state.end ? `  ${state.end.outcome}${state.end.error ? `: ${state.end.error}` : ""}` : "  open");
		return lines.join("\n");
	}

	pi.registerCommand("rail", {
		description: "Rails: /rail <name> [input] starts a journey; /rail list, check <name>, resume, abort, log, docs, new <name>",
		getArgumentCompletions: (prefix: string) => {
			if (!latest) return null;
			try {
				return railCompletions(prefix, knownRails(latest), [...journeys(latest.sessionManager.getBranch()).keys()]);
			} catch {
				return null;
			}
		},
		handler: async (args, ctx) => {
			remember(ctx);
			learnSkills(ctx.getSystemPromptOptions?.().skills);
			const [word = "list", ...rest] = args.trim().split(/\s+/).filter(Boolean);
			const tail = args.trim().slice(word.length).trim();
			const say = (text: string, level: "info" | "warning" | "error" = "info") => (ctx.hasUI ? ctx.ui.notify(text, level) : console.log(text));
			try {
				if (word === "list") {
					const all = listRails(ctx.cwd);
					say(
						all.length
							? all.map((place) => `${place.name} (${place.scope}) ${place.dir}`).join("\n")
							: "No rails. Put one in .pi/rails/<name>/rail.js or ~/.pi/agent/rails/<name>/rail.js.",
					);
				} else if (word === "docs") {
					pi.sendMessage({ customType: ENTRY, content: docsNote(), display: true }, { triggerTurn: false });
				} else if (word === "new") {
					const name = rest[0] ?? "";
					if (!/^[a-z][a-z0-9-]*$/.test(name)) return say("Usage: /rail new <name>, lowercase letters, digits and dashes.", "warning");
					const dir = join(ctx.cwd, ".pi", "rails", name);
					if (existsSync(dir)) return say(`${dir} exists already.`, "warning");
					scaffold(dir, name);
					pi.sendMessage({ customType: ENTRY, content: `${docsNote()}\n\nA new rail ${name} is at ${dir}: rail.js, briefs.md and principles.md, ready to fill in; rails.d.ts gives editors the types. It becomes /rail:${name} after /reload.`, display: true }, { triggerTurn: false });
				} else if (word === "check") {
					const rail = findRail(ctx.cwd, rest[0] ?? "", trusted(ctx));
					const problems = checkListsProblems(rail) ? problemsOf(rail) : [];
					say(`${describeRail(rail, skillsSupplied ? skills : undefined)}${problems.length ? `\ncannot start here:\n- ${problems.join("\n- ")}` : ""}`, problems.length ? "warning" : "info");
				} else if (word === "log") {
					const all = journeys(ctx.sessionManager.getBranch());
					const state = rest[0] ? all.get(rest[0]) : [...all.values()].at(-1);
					say(state ? logbook(state) : "No journeys in this session.");
				} else if (word === "abort") {
					if (active) {
						active.abort.abort();
						ctx.abort();
						say(`Aborting journey ${active.id}.`);
					} else {
						const open = latestOpen(ctx.sessionManager.getBranch());
						if (!open) return say("Nothing to abort.");
						record({ t: "end", journey: open.start.journey, outcome: "aborted", error: "aborted with /rail abort", at: new Date().toISOString() });
						say(`Journey ${open.start.journey} closed.`);
					}
				} else if (word === "resume") {
					const all = journeys(ctx.sessionManager.getBranch());
					const state = rest[0] ? all.get(rest[0]) : latestOpen(ctx.sessionManager.getBranch());
					if (!state || state.end) return say("No unfinished journey to resume.", "warning");
					const rail = findRail(ctx.cwd, state.start.rail, trusted(ctx));
					if (rail.hash !== state.start.hash) {
						if (!ctx.hasUI) return say(`Rail ${rail.name} changed since journey ${state.start.journey} started; resume it in the TUI to confirm.`, "warning");
						const go = await ctx.ui.select(
							`Rail ${rail.name} changed since this journey started (${state.start.hash} → ${rail.hash}). Resume on the new version?`,
							["Resume", "Cancel"],
						);
						if (go !== "Resume") return;
					}
					void begin(ctx, rail, state.start.input, { resume: state });
				} else {
					const rail = findRail(ctx.cwd, word, trusted(ctx));
					void begin(ctx, rail, parseRailInput(rail, tail));
				}
			} catch (error) {
				say((error as Error).message, "error");
			}
		},
	});

	pi.registerTool({
		name: "rail_board",
		label: "Rail board",
		description:
			`Start a rail: a program that drives this session station by station. The journey starts when your turn ends; end your turn right after this call. Its result arrives as a message when it is done.`,
		promptSnippet: "Start a rail (a programmed procedure) in this session",
		promptGuidelines: ["Use rail_board when a task matches a rail listed in the <rails> section. End your turn right after rail_board."],
		parameters: {
			type: "object",
			properties: { rail: { type: "string", description: "The rail's name" }, input: { description: "The rail's input, an object matching its input shape" } },
			required: ["rail"],
		},
		async execute(_id: string, params: { rail: string; input?: unknown }, _signal: unknown, _update: unknown, ctx: Ctx) {
			remember(ctx);
			try {
				if (active) throw new Error(`journey ${active.id} is running`);
				const rail = findRail(ctx.cwd, params.rail, trusted(ctx));
				if (!rail.modelInvocation)
					throw new Error(`rail ${rail.name} is not open to the agent (no modelInvocation: true). The user starts it with /rail:${rail.name}.`);
				const raw = typeof params.input === "string" ? params.input : JSON.stringify(params.input ?? {});
				pendingBoard = { rail, input: parseRailInput(rail, raw) };
				return { content: [{ type: "text", text: `Rail ${rail.name} boards when this turn ends. End your turn now.` }], details: undefined, terminate: true };
			} catch (error) {
				return { content: [{ type: "text", text: (error as Error).message }], details: undefined, isError: true };
			}
		},
	});
}

function docsNote(): string {
	return [
		"How to build a rail (agent-rails):",
		`- guide: ${DOCS}${existsSync(DOCS) ? "" : " (not found locally)"}`,
		`- online: ${DOCS_URL}`,
		"Read the guide before writing or changing a rail. Check a rail with /rail check <name> before running it.",
	].join("\n");
}

/** Two usages added, as when a spawn station asks its child pi a second time. */
function sumUsage(a: Usage, b: Usage): Usage {
	const sum = { ...a };
	for (const key of Object.keys(sum) as (keyof Usage)[]) sum[key] += b[key];
	return sum;
}

/** A step's usage on its logbook line: 1200 in, 40 out, 800 cache read, 0 cache write · 2 turns, 1 tool call · $0.0012 · 3.8 s. A count the record lacks is 0. */
function usageText(usage: Partial<Usage>): string {
	const n = (value: number | undefined) => value ?? 0;
	const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
	const tokens = `${n(usage.input)} in, ${n(usage.output)} out, ${n(usage.cacheRead)} cache read, ${n(usage.cacheWrite)} cache write`;
	return `${tokens} · ${plural(n(usage.turns), "turn")}, ${plural(n(usage.toolCalls), "tool call")} · $${n(usage.cost).toFixed(4)} · ${(n(usage.durationMs) / 1000).toFixed(1)} s`;
}

export function scaffold(dir: string, name: string): void {
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "rail.js"),
		`// @ts-check
/// <reference path="./rails.d.ts" />

export default rail({
  description: "What ${name} does, in one sentence.",
  // true lets the agent start this rail itself with rail_board.
  modelInvocation: false,
  input: { task: "text" },
  stations: {
    work: drive("work", { tools: ["read", "edit", "write", "bash"], output: { done: "text" } }),
    check: run(["git", "status", "--short"]),
  },
  async run(j, input) {
    const work = await j.drive("work", { task: input.task });
    const check = await j.run("check");
    return { done: work.done, changed: check.stdout.trim() };
  },
});
`,
	);
	writeFileSync(join(dir, "rails.d.ts"), readFileSync(TYPES, "utf8"));
	writeFileSync(join(dir, "briefs.md"), `# ${name}: briefs\n\n## work\n\nDo this task: $task\n`);
	writeFileSync(join(dir, "principles.md"), `# ${name}: principles\n\n1. Write the rules that hold in every station here.\n`);
}
