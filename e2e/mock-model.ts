import { appendFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

type Message = { role: string; content?: unknown; tool_calls?: unknown[] };
type Action = { tool: string; args: Record<string, unknown> } | { text: string };

const HEADER = /\[rail (\S+) · station (\S+) · journey (\S+)\]/;

function text(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) return content.map((part) => (part && typeof part.text === "string" ? part.text : "")).join("");
	return "";
}

function rfc(prompt: string, fixed: boolean): { path: string; content: string } {
	const path = /Write RFC \d{4} to `([^`]+)`/.exec(prompt)?.[1] ?? "docs/rfcs/missing.md";
	const number = /Write RFC (\d{4})/.exec(prompt)?.[1] ?? "0000";
	const author = /^Author: (.+)$/m.exec(prompt)?.[1] ?? "?";
	const date = /^Date: (.+)$/m.exec(prompt)?.[1] ?? "?";
	const full = /Size: full/.test(prompt);
	const s = (name: string, body: string) => `## ${name}\n\n${body}\n\n`;
	const content =
		`# RFC ${number}: Run MailGate on two nodes\nStatus: Draft\nAuthor: ${author}\nDate: ${date}\nDeciders: Philipp\n\n` +
		s(
			"Summary",
			"We run MailGate on two nodes so a single node loss no longer drops mail. The baseline loses mail twice a year; the change costs eight days.",
		) +
		(full ? s("Context", "MailGate relays mail.") : "") +
		s("Problem", "A single node drops queued mail during outages, twice a year (incident log).") +
		s("Goals and non-goals", "- Goal: no lost mail\n- Non-goal: a new UI") +
		s("Options", `### Baseline: Keep one node\n\nPros: cheap\nCons: drops mail\n\n### Two nodes\n\nPros: no loss\nCons:${fixed ? " more ops work" : ""}`) +
		s("Recommendation", "Two nodes: zero lost mail against two outages a year.") +
		(full ? s("Design", "Active-passive.") + s("Rollout", "Add node, test failover, switch DNS.") : "") +
		s("Risks", "Split brain: low, high, fencing.") +
		s("Open questions", "Budget: Philipp.");
	return { path, content };
}

const lensRounds = new Map<string, number>();

function script(station: string, step: number, prompt: string): Action {
	const submit = (value: unknown): Action => ({ text: `Done.\n\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\`` });
	const fixing = prompt.includes("Fix these before anything else");
	switch (station) {
		case "frame":
			if (step === 0) return { tool: "bash", args: { command: "echo the guard should block me" } };
			return submit({
				goal: "No lost mail",
				decision: "Run MailGate on two nodes",
				deciders: ["Philipp"],
				reversible: "two-way",
				teams: 2,
				blast: "service",
				cost_days: 8,
				novel: false,
				already_decided: false,
				touches: ["infra"],
				prior: [],
			});
		case "discover":
			return submit({
				facts: [{ claim: "One node today", source: fixing ? "ansible/hosts:3" : "" }],
				numbers: [{ what: "outages", value: "2/year", source: "incident log", limit: "counted since 2025" }],
				constraints: [],
				stakeholders: ["ops"],
			});
		case "problem":
			return submit({
				problem: "A single node drops mail during outages.",
				goals: ["no lost mail"],
				non_goals: ["new UI"],
				success: [{ measure: "lost mails per outage", target: "0" }],
			});
		case "options":
			return submit({
				options: [
					{ name: "Keep one node", kind: "baseline", summary: "today", pros: ["cheap"], cons: ["drops mail"], cost_days: 0, reversible: "two-way" },
					{
						name: "Two nodes",
						kind: "change",
						summary: "active-passive",
						pros: ["no loss"],
						cons: fixing ? ["more ops"] : [],
						cost_days: 8,
						reversible: "two-way",
					},
				],
				unknowns: [
					{ question: "Does failover keep the queue?", blocks: true, settle: "prototype" },
					{ question: "What is the budget?", blocks: false, settle: "person" },
				],
			});
		case "prototype":
			return submit({ question: "Does failover keep the queue?", learned: "the queue survives", evidence: "make failover: 0 lost" });
		case "questionnaire": {
			const path = /questionnaire to `([^`]+)`|to `([^`]+\.questions\.md)`/.exec(prompt);
			if (step === 0)
				return {
					tool: "write",
					args: { path: path?.[1] ?? path?.[2] ?? "questions.md", content: "# Questions\n\n## Philipp\n\n- What is the budget? Guess: 8 days.\n" },
				};
			return { text: "Wrote the questionnaire." };
		}
		case "draft":
		case "fix-structure":
			if (step === 0) {
				const doc = rfc(prompt.includes("structure check failed") ? previousDraft : prompt, station === "fix-structure");
				if (station === "draft") previousDraft = prompt;
				return { tool: "write", args: doc };
			}
			return { text: `${station} done.` };
		case "revise":
			return submit({ rejected: [{ claim: "add a UI", why: "a non-goal" }] });
		default:
			if (station.startsWith("lens-")) {
				const round = lensRounds.get(station) ?? 0;
				lensRounds.set(station, round + 1);
				const findings =
					station === "lens-skeptic" && round === 0
						? [{ severity: "major", section: "Options", claim: "the baseline's cost is not quantified", fix: "say how many mails two outages drop" }]
						: [];
				return { text: `Review done.\n\n\`\`\`json\n${JSON.stringify({ findings })}\n\`\`\`` };
			}
			return { text: "ok" };
	}
}
let previousDraft = "";

function send(res: ServerResponse, action: Action, model: string) {
	res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
	const chunk = (delta: unknown, finish: string | null) =>
		res.write(
			`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`,
		);
	if ("tool" in action) {
		chunk(
			{
				role: "assistant",
				tool_calls: [
					{
						index: 0,
						id: `call_${Math.random().toString(36).slice(2, 10)}`,
						type: "function",
						function: { name: action.tool, arguments: JSON.stringify(action.args) },
					},
				],
			},
			null,
		);
		chunk({}, "tool_calls");
	} else {
		chunk({ role: "assistant", content: action.text }, null);
		chunk({}, "stop");
	}
	res.write(
		`data: ${JSON.stringify({ id: "mock", object: "chat.completion.chunk", created: 0, model, choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`,
	);
	res.end("data: [DONE]\n\n");
}

export function startMock(logFile: string): Promise<{ port: number; close(): void }> {
	const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
		let body = "";
		for await (const part of req) body += part;
		if (!req.url?.includes("/chat/completions")) {
			res.writeHead(404).end();
			return;
		}
		const request = JSON.parse(body) as { model: string; messages: Message[]; tools?: { function: { name: string } }[] };
		const messages = request.messages;
		let anchor = -1;
		let match: RegExpExecArray | null = null;
		for (let i = messages.length - 1; i >= 0 && !match; i--) {
			const m = HEADER.exec(text(messages[i].content));
			if (m && (messages[i].role === "user" || messages[i].role === "system" || messages[i].role === "developer")) {
				match = m;
				anchor = i;
			}
		}
		const lastUser = [...messages].reverse().find((m) => m.role === "user");
		const isReminder = lastUser && text(lastUser.content).startsWith("You ended station");
		const station = match?.[2] ?? "none";
		const prompt = match ? text(messages[anchor].content) : "";
		const step = messages.slice(anchor + 1).filter((m) => m.role === "assistant").length;
		const action = isReminder ? { text: "?" } : script(station, step, prompt);
		const toolResults = messages
			.slice(anchor + 1)
			.filter((m) => m.role === "tool")
			.map((m) => text(m.content).slice(0, 160));
		appendFileSync(`${logFile}.full`, `${JSON.stringify({ child: match ? messages[anchor].role !== "user" : false, body: request })}\n`);
		appendFileSync(
			logFile,
			`${JSON.stringify({ station, step, child: messages[anchor]?.role !== "user", tools: (request.tools ?? []).map((t) => t.function.name), action, toolResults, prompt: step === 0 ? prompt : undefined })}\n`,
		);
		send(res, action, request.model);
	});
	return new Promise((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as { port: number }).port, close: () => server.close() })),
	);
}
