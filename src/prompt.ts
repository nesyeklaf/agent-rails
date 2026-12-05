import { readFileSync } from "node:fs";
import { render } from "./brief.ts";
import { briefText, type DriveStation, type Rail, type SpawnStation, type ThinkStation } from "./define.ts";
import type { StationInfo } from "./journey.ts";

/** text: a bundled skill's SKILL.md as the rail loaded it, so a station gets what the rail's hash covers; else it is read when the prompt is built. */
export type SkillRef = { name: string; filePath: string; baseDir: string; text?: string };

export const SUBMIT = "rail_submit";

export function header(info: StationInfo): string {
	return `[rail ${info.rail} · station ${info.station} · journey ${info.journey}]`;
}

function skillBlock(skill: SkillRef): string {
	const body = (skill.text ?? readFileSync(skill.filePath, "utf8"))
		.replace(/^---\n[\s\S]*?\n---\n/, "")
		.trim();
	return `<skill name="${skill.name}" location="${skill.filePath}">\nReferences are relative to ${skill.baseDir}.\n\n${body}\n</skill>`;
}

export function stationPrompt(
	rail: Rail,
	station: DriveStation | SpawnStation,
	info: StationInfo,
	vars: Record<string, unknown>,
	/** With answerBy "tool", submitTool names the tool that takes the answer: rail_submit unless set. */
	options: { skills: Map<string, SkillRef>; note?: string; answerBy: "tool" | "text"; submitTool?: string; cwd?: string },
): string {
	const parts = [header(info)];
	if (rail.principles) parts.push(`<principles>\n${rail.principles}\n</principles>`);
	for (const name of station.skills) {
		const skill = options.skills.get(name);
		if (!skill) throw new Error(`station ${info.station}: skill ${name} is not installed`);
		parts.push(skillBlock(skill));
	}
	for (const ref of station.brief) parts.push(render(briefText(rail, ref), vars, `brief ${ref}`));
	if (options.note) parts.push(`Note from the owner, sent during this journey:\n${options.note}`);
	// The owner reads the chat but answers only the rail's own questions; a question in chat looks like one they must answer.
	if (options.cwd) parts.push(`Working directory: ${options.cwd}. Paths the rail gives are relative to it; write files only inside it, also when the code you read lives elsewhere.`);
	parts.push(
		"The owner reads along but does not answer in this chat: the rail asks them its own questions at fixed points. Do not ask the owner anything and do not list items for them to decide. Put open points into your answer, marked as open.",
	);
	parts.push(station.tools.length ? `Tools in this station: ${station.tools.join(", ")}. Other tools are blocked.` : "This station allows no tools.");
	if (station.output) {
		const schema = JSON.stringify(station.output);
		parts.push(
			options.answerBy === "tool"
				? `When you are done, call ${options.submitTool ?? SUBMIT} once with \`value\` matching this JSON schema. The station ends with that call.\n${schema}`
				: `When you are done, end your turn with a \`\`\`json block holding a value that matches this JSON schema.\n${schema}`,
		);
	} else {
		parts.push("When you are done, end your turn with one or two sentences on what you did.");
	}
	return parts.join("\n\n");
}

/** A think step's one model call: the rail's principles as the system prompt, its briefs as the question. */
export function thinkPrompt(rail: Rail, station: ThinkStation, info: StationInfo, vars: Record<string, unknown>): { system: string; user: string } {
	const system = [`You are one step of the rail ${rail.name}. You have no tools; answer only by calling submit with \`value\` matching its schema.`];
	if (rail.principles) system.push(`<principles>\n${rail.principles}\n</principles>`);
	const user = [header(info), ...station.brief.map((ref) => render(briefText(rail, ref), vars, `brief ${ref}`))];
	return { system: system.join("\n\n"), user: user.join("\n\n") };
}
