// A think station: one model call with no tools but the answer tool, its answer checked against the station's output.
import type { Usage } from "./journal.ts";
import { Metered } from "./journey.ts";
import { check, coerce, type JsonSchema } from "./schema.ts";

const ANSWER = "submit";

/** The part of pi's model registry a think step needs. */
export type ThinkRegistry = {
	streamSimple(model: any, context: { systemPrompt: string; messages: unknown[]; tools: unknown[] }, options: Record<string, unknown>): { result(): Promise<any> };
};

export type ThinkCall = { registry: ThinkRegistry; model: any; thinking: string; system: string; user: string; output: JsonSchema; signal?: AbortSignal };

/** Asks the model once, and once more with the reason if the schema refuses its answer. */
export async function think(call: ThinkCall): Promise<Metered> {
	const started = Date.now();
	const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0, toolCalls: 0, durationMs: 0 };
	const tool = { name: ANSWER, description: "Submit the answer. value must match the schema.", parameters: { type: "object", properties: { value: call.output }, required: ["value"] } };
	const messages: unknown[] = [{ role: "user", content: call.user, timestamp: Date.now() }];
	let refused = "";
	for (let attempt = 0; attempt < 2; attempt++) {
		const reply = await call.registry.streamSimple(call.model, { systemPrompt: call.system, messages, tools: [tool] }, options(call)).result();
		add(usage, reply);
		if (reply.stopReason === "error" || reply.stopReason === "aborted") throw new Error(`the model call failed: ${reply.errorMessage ?? reply.stopReason}`);
		const answer = reply.content.find((part: any) => part.type === "toolCall" && part.name === ANSWER);
		const value = answer ? coerce(answer.arguments?.value, call.output) : undefined;
		refused = answer ? (check(value, call.output) ?? "") : `the answer did not call ${ANSWER}`;
		if (!refused) return new Metered(value, { ...usage, durationMs: Date.now() - started });
		messages.push(reply);
		messages.push(
			answer
				? { role: "toolResult", toolCallId: answer.id, toolName: ANSWER, content: [{ type: "text", text: `Refused: ${refused}. Call ${ANSWER} again with a value that matches the schema.` }], isError: true, timestamp: Date.now() }
				: { role: "user", content: `Call ${ANSWER} now with the value; ${refused}.`, timestamp: Date.now() },
		);
	}
	throw new Error(`the model gave no valid value: ${refused}`);
}

/** With thinking off the answer tool is forced; with thinking on Anthropic refuses a forced tool, so the answer is only checked. */
function options(call: ThinkCall): Record<string, unknown> {
	const forced = call.thinking === "off" && String(call.model.api).startsWith("anthropic");
	return {
		...(call.thinking === "off" ? {} : { reasoning: call.thinking }),
		...(call.signal ? { signal: call.signal } : {}),
		onPayload: (payload: Record<string, unknown>) => (forced ? { ...payload, tool_choice: { type: "tool", name: ANSWER } } : undefined),
	};
}

function add(usage: Usage, reply: any): void {
	usage.input += reply.usage?.input ?? 0;
	usage.output += reply.usage?.output ?? 0;
	usage.cacheRead += reply.usage?.cacheRead ?? 0;
	usage.cacheWrite += reply.usage?.cacheWrite ?? 0;
	usage.cost += reply.usage?.cost?.total ?? 0;
	usage.turns += 1;
	usage.toolCalls += reply.content.filter((part: any) => part.type === "toolCall").length;
}
