// MCP server of the rails plugin. It only declares rail_board and rail_submit: the PreToolUse hook knows the
// session and the journey, checks every call and denies a wrong one, so a call that arrives here is already accepted.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

// The plugin's version has one home, .claude-plugin/plugin.json; scripts/version.ts sets it and package.json together.
const version: string = JSON.parse(readFileSync(new URL("../../.claude-plugin/plugin.json", import.meta.url), "utf8")).version;

const tools = [
	{
		name: "rail_board",
		description: "Start a rail: a program that drives this session station by station. The journey starts when your turn ends; end your turn right after this call.",
		inputSchema: { type: "object", properties: { rail: { type: "string", description: "The rail's name" }, input: { type: "object", description: "The rail's input, an object matching its input shape" } }, required: ["rail"] },
	},
	{
		name: "rail_submit",
		description: "Submit the value the current rail station asks for. Refused outside a rail station.",
		inputSchema: { type: "object", properties: { value: { description: "The value the station's JSON schema asks for" } }, required: ["value"] },
	},
];
const answers: Record<string, string> = {
	rail_board: "Boarded. End your turn now; the rail takes over.",
	rail_submit: "Recorded. The station is done; end your turn now.",
};

const send = (message: unknown) => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin }).on("line", (line) => {
	if (!line.trim()) return;
	const { id, method, params } = JSON.parse(line);
	if (id === undefined) return;
	if (method === "initialize")
		return send({ jsonrpc: "2.0", id, result: { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "rails", version } } });
	if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools } });
	if (method === "tools/call") return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: answers[params?.name] ?? "Unknown tool." }], isError: !answers[params?.name] } });
	send({ jsonrpc: "2.0", id, error: { code: -32601, message: `method ${method} not found` } });
});
