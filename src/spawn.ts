import { spawn as spawnProcess } from "node:child_process";
import type { AgentEvent } from "./progress.ts";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, delimiter, join } from "node:path";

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

export async function runChild(options: ChildOptions): Promise<string> {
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
		return await new Promise<string>((resolve, reject) => {
			const child = spawnProcess(invocation.command, args, { cwd: options.cwd, stdio: ["ignore", "pipe", "pipe"], shell: false });
			let buffer = "";
			let last = "";
			let failure = "";
			let stderr = "";
			const line = (text: string) => {
				if (!text.trim()) return;
				let event: ChildEvent & { message?: { role?: string; content?: unknown; stopReason?: string; errorMessage?: string } };
				try {
					event = JSON.parse(text);
				} catch {
					return;
				}
				options.onEvent?.(event);
				if (event.type !== "message_end" || event.message?.role !== "assistant") return;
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
			const timer = setTimeout(() => child.kill("SIGTERM"), options.timeoutMs ?? 15 * 60_000);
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
				resolve(last);
			});
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
