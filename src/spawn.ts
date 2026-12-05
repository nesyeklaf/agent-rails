import { spawn as spawnProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { AgentEvent } from "./progress.ts";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, join } from "node:path";
import type { Usage } from "./journal.ts";
import type { JsonSchema } from "./schema.ts";
import type { EventBus } from "./session.ts";

const SUBAGENT_TIMEOUT_MS = 15 * 60_000;

export type ChildOptions = {
	cwd: string;
	prompt: string;
	model?: string;
	thinking?: string;
	tools: string[];
	signal?: AbortSignal;
	timeoutMs?: number;
	piCommand?: { command: string; args: string[] };
	/** Every event of the child's JSON stream, for showing what it does. */
	onEvent?: (event: ChildEvent) => void;
};

export type ChildEvent = AgentEvent;

export type { AgentEvent };

export function piInvocation(): { command: string; args: string[] } {
	if (process.env.RAILS_PI_COMMAND) return { command: process.env.RAILS_PI_COMMAND, args: [] };
	const script = process.argv[1];
	if (script && existsSync(script)) return { command: process.execPath, args: [script] };
	if (!/^(node|bun)(\.exe)?$/i.test(basename(process.execPath))) return { command: process.execPath, args: [] };
	return { command: "pi", args: [] };
}

/**
 * Extensions every subagent loads although it starts with --no-extensions: patches the provider call needs, such as
 * pi-claude-code-use for an Anthropic subscription. RAILS_SPAWN_EXTENSIONS holds paths, separated like PATH.
 */
export function spawnExtensions(setting = process.env.RAILS_SPAWN_EXTENSIONS ?? ""): string[] {
	return setting
		.split(delimiter)
		.map((path) => path.trim())
		.filter(Boolean);
}

function textOf(message: { content?: unknown }): string {
	const content = message.content;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((part) => part && part.type === "text")
		.map((part) => part.text)
		.join("");
}

/** What a child pi said last and what its model calls cost, summed from its assistant messages. */
export type ChildResult = { text: string; usage: Usage };

export async function runChild(options: ChildOptions): Promise<ChildResult> {
	const started = Date.now();
	const dir = mkdtempSync(join(tmpdir(), "rail-spawn-"));
	const promptFile = join(dir, "station.md");
	writeFileSync(promptFile, options.prompt, { mode: 0o600 });
	const invocation = options.piCommand ?? piInvocation();
	const args = [
		...invocation.args,
		"--mode",
		"json",
		"-p",
		"--no-session",
		"--no-extensions",
		...spawnExtensions().flatMap((path) => ["-e", path]),
		"--no-skills",
		"--no-prompt-templates",
		...(options.model ? ["--model", options.model] : []),
		...(options.thinking ? ["--thinking", options.thinking] : []),
		...(options.tools.length ? ["--tools", options.tools.join(",")] : ["--no-tools"]),
		"--append-system-prompt",
		promptFile,
		"Do the station described at the end of your system prompt.",
	];
	try {
		return await new Promise<ChildResult>((resolve, reject) => {
			const child = spawnProcess(invocation.command, args, { cwd: options.cwd, stdio: ["ignore", "pipe", "pipe"], shell: false });
			let buffer = "";
			let last = "";
			let failure = "";
			let stderr = "";
			const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0, toolCalls: 0, durationMs: 0 };
			const line = (text: string) => {
				if (!text.trim()) return;
				let event: ChildEvent & { message?: { role?: string; content?: unknown; stopReason?: string; errorMessage?: string; usage?: ReportedUsage } };
				try {
					event = JSON.parse(text);
				} catch {
					return;
				}
				options.onEvent?.(event);
				if (event.type === "tool_execution_start") usage.toolCalls += 1;
				if (event.type !== "message_end" || event.message?.role !== "assistant") return;
				addReported(usage, event.message.usage);
				const said = textOf(event.message);
				if (said.trim()) last = said;
				if (event.message.stopReason === "error") failure = event.message.errorMessage ?? "the model call failed";
			};
			child.stdout.on("data", (data: Buffer) => {
				const lines = (buffer + data.toString()).split("\n");
				buffer = lines.pop() ?? "";
				for (const text of lines) line(text);
			});
			child.stderr.on("data", (data: Buffer) => {
				stderr = (stderr + data.toString()).slice(-4000);
			});
			const timer = setTimeout(() => child.kill("SIGTERM"), options.timeoutMs ?? SUBAGENT_TIMEOUT_MS);
			const abort = () => child.kill("SIGTERM");
			options.signal?.addEventListener("abort", abort, { once: true });
			child.on("error", (error) => reject(error));
			child.on("close", (code) => {
				clearTimeout(timer);
				options.signal?.removeEventListener("abort", abort);
				line(buffer);
				if (options.signal?.aborted) return reject(new Error("the subagent was stopped"));
				if (failure) return reject(new Error(`the subagent failed: ${failure}`));
				if (code !== 0) return reject(new Error(`the subagent exited with ${code}: ${stderr.trim().slice(-600)}`));
				resolve({ text: last, usage: { ...usage, durationMs: Date.now() - started } });
			});
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** The usage on a pi assistant message: token counts, and the cost as a breakdown with a total. */
type ReportedUsage = { input?: unknown; output?: unknown; cacheRead?: unknown; cacheWrite?: unknown; cost?: { total?: unknown } };

function addReported(usage: Usage, reported: ReportedUsage | undefined): void {
	const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
	usage.input += count(reported?.input);
	usage.output += count(reported?.output);
	usage.cacheRead += count(reported?.cacheRead);
	usage.cacheWrite += count(reported?.cacheWrite);
	usage.cost += count(reported?.cost?.total);
	usage.turns += 1;
}

// pi-subagents' event API (its docs/extension-api.md). The names carry its versions, so a new version is a change here.
const REGISTER_AGENT = "pi-subagents:runtime-agent-register:v1";
const DELEGATION_REQUEST = "prompt-template:subagent:request";
const DELEGATION_UPDATE = "prompt-template:subagent:update";
const DELEGATION_RESPONSE = "prompt-template:subagent:response";
const DELEGATION_CANCEL = "prompt-template:subagent:cancel";
const AGENT_SYSTEM_PROMPT = "You run one station of a rail. The task is the station's brief: do it with your tools, then answer as it says.";

/** The runtime agent a spawn station runs as through pi-subagents: rail-tracer-review. */
export function stationAgent(rail: string, station: string): string {
	return `rail-${rail}-${station}`;
}

/** pi-subagents hands errors over as an Error or a string, depending on the path. */
function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** A spawn station's runtime agent: the rail and station it runs and the tools it was registered with. */
export type StationAgent = { name: string; rail: string; station: string; tools: string[] };

/**
 * The runtime agents registered with pi-subagents by name, why pi-subagents refused others, and the names two stations
 * share, so neither was registered.
 */
export type StationAgents = { agents: Map<string, StationAgent>; refused: string[]; colliding: string[]; dispose(): void };

/** Whether a station may run as this registered agent: the same rail and station, with exactly the same tools. */
export function runsAs(registered: StationAgent | undefined, wanted: StationAgent): boolean {
	return (
		registered !== undefined &&
		registered.rail === wanted.rail &&
		registered.station === wanted.station &&
		registered.tools.length === wanted.tools.length &&
		registered.tools.every((tool, at) => tool === wanted.tools[at])
	);
}

type RegisterAgent = {
	version: 1;
	name: string;
	definition: { description: string; systemPrompt: string; tools: string[] };
	result?: { ok: true; registration: { dispose(): void } } | { ok: false; error: unknown };
};

/**
 * Registers one runtime agent per spawn station with pi-subagents, with exactly the tools given. A name two stations
 * share is registered for neither. Undefined when pi-subagents is not loaded, so spawn stations run as a child pi: nobody
 * answered the register event, or there was nothing to register and loaded() says so.
 */
export function registerStationAgents(events: EventBus | undefined, wanted: StationAgent[], loaded: () => boolean): StationAgents | undefined {
	if (!events) return undefined;
	const byName = new Map<string, StationAgent[]>();
	for (const agent of wanted) byName.set(agent.name, [...(byName.get(agent.name) ?? []), agent]);
	const colliding = [...byName.entries()]
		.filter(([, same]) => same.length > 1)
		.map(([name, same]) => `${name}: ${same.map((agent) => `${agent.rail}/${agent.station}`).join(" and ")}`);
	const agents = new Map<string, StationAgent>();
	const refused: string[] = [];
	const registrations: { dispose(): void }[] = [];
	const dispose = () => {
		for (const registration of registrations) registration.dispose();
	};
	let asked = false;
	for (const [, same] of byName) {
		if (same.length > 1) continue;
		asked = true;
		const [agent] = same;
		const request: RegisterAgent = {
			version: 1,
			name: agent.name,
			definition: { description: `agent-rails spawn station ${agent.name}`, systemPrompt: AGENT_SYSTEM_PROMPT, tools: agent.tools },
		};
		events.emit(REGISTER_AGENT, request);
		if (!request.result) {
			dispose();
			return undefined;
		}
		if (request.result.ok) {
			agents.set(agent.name, agent);
			registrations.push(request.result.registration);
		} else refused.push(`${agent.name}: ${errorText(request.result.error)}`);
	}
	if (!asked && !loaded()) return undefined;
	return { agents, refused, colliding, dispose };
}

export type Delegation = {
	events: EventBus;
	agent: string;
	ownerRunId: string;
	nodeId: string;
	cwd: string;
	task: string;
	model?: string;
	thinking?: string;
	/** The station's output schema; without one the subagent answers in text. */
	schema?: JsonSchema;
	signal?: AbortSignal;
	onEvent?: (event: ChildEvent) => void;
};

type DelegationResponse = {
	requestId: string;
	status: string;
	error?: unknown;
	result?: { kind: "text"; text: string } | { kind: "structured"; value: unknown };
	usage?: Partial<Usage>;
};

function usageOf(reported: Partial<Usage>): Usage {
	const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
	return {
		input: count(reported.input),
		output: count(reported.output),
		cacheRead: count(reported.cacheRead),
		cacheWrite: count(reported.cacheWrite),
		cost: count(reported.cost),
		turns: count(reported.turns),
		toolCalls: count(reported.toolCalls),
		durationMs: count(reported.durationMs),
	};
}

/** Runs one spawn step through pi-subagents' structured delegation. An abort cancels it. */
export function delegate(options: Delegation): Promise<{ value: unknown; usage?: Usage }> {
	const identity = { requestId: randomUUID(), ownerRunId: options.ownerRunId, nodeId: options.nodeId };
	const mine = (data: unknown) => (data as { requestId?: unknown } | undefined)?.requestId === identity.requestId;
	return new Promise((resolve, reject) => {
		if (options.signal?.aborted) return reject(new Error("the subagent was stopped"));
		const cancel = () => options.events.emit(DELEGATION_CANCEL, identity);
		let toolCount = 0;
		const stopUpdates = options.events.on(DELEGATION_UPDATE, (data) => {
			if (!mine(data)) return;
			// Updates repeat while a tool runs; a new call shows as a higher toolCount.
			const update = data as { currentTool?: unknown; toolCount?: unknown };
			const called = typeof update.toolCount === "number" && update.toolCount > toolCount;
			if (called) toolCount = update.toolCount as number;
			options.onEvent?.(called && typeof update.currentTool === "string" ? { type: "tool_execution_start", toolName: update.currentTool } : {});
		});
		const stopResponses = options.events.on(DELEGATION_RESPONSE, (data) => {
			if (!mine(data)) return;
			stopUpdates();
			stopResponses();
			options.signal?.removeEventListener("abort", cancel);
			const response = data as DelegationResponse;
			if (options.signal?.aborted) return reject(new Error("the subagent was stopped"));
			if (response.status !== "completed") return reject(new Error(`the subagent ended ${response.status}${response.error ? `: ${errorText(response.error)}` : ""}`));
			const value = response.result?.kind === "structured" ? response.result.value : (response.result?.text ?? "");
			resolve({ value, usage: response.usage ? usageOf(response.usage) : undefined });
		});
		options.signal?.addEventListener("abort", cancel, { once: true });
		options.events.emit(DELEGATION_REQUEST, {
			...identity,
			agent: options.agent,
			task: options.task,
			context: "fresh",
			// The journey is the subagent's only supervisor and it answers no questions, so no contact_supervisor tool.
			intercomBridge: { mode: "off" },
			cwd: options.cwd,
			...(options.model ? { model: options.model } : {}),
			...(options.thinking ? { thinking: options.thinking } : {}),
			timeoutMs: SUBAGENT_TIMEOUT_MS,
			result: options.schema ? { kind: "structured", schema: options.schema } : { kind: "text" },
		});
	});
}
