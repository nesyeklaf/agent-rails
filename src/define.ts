import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import vm from "node:vm";
import { sections, splitRef } from "./brief.ts";
import type { SkillRef } from "./prompt.ts";
import { check, coerce, type JsonSchema, type Shape, shapeText, toSchema } from "./schema.ts";

/** pi's carrier tool for tool stations (decision 0003); defined here so the rail model needs no host code. */
export const STEP = "rail_step";

export type DriveStation = { kind: "drive"; brief: string[]; tools: string[]; skills: string[]; output?: JsonSchema };
export type SpawnStation = { kind: "spawn"; brief: string[]; tools: string[]; skills: string[]; output?: JsonSchema };
export type RunStation = { kind: "run"; argv: string[]; net: boolean; timeout: number };
export type AskStation = { kind: "ask"; title: string };
/** One call of a pi tool, run by the engine inside the carrier rail_step. */
export type ToolStation = { kind: "tool"; tool: string };
/** One model call with no tools; its answer must match output. */
export type ThinkStation = { kind: "think"; brief: string[]; output: JsonSchema };
export type Station = DriveStation | SpawnStation | RunStation | AskStation | ToolStation | ThinkStation;

export type Rail = {
	name: string;
	dir: string;
	hash: string;
	description: string;
	modelInvocation: boolean;
	input: JsonSchema;
	stations: Record<string, Station>;
	principles: string;
	briefs: Map<string, Map<string, string>>;
	/** The skills the rail carries in skills/<name>/SKILL.md (decision 0006), by folder name. */
	bundledSkills: Map<string, SkillRef>;
	run: (j: unknown, input: unknown) => Promise<unknown>;
};

type Raw = Record<string, unknown>;

function list(value: unknown, what: string): string[] {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new Error(`${what} must be a list of names`);
	return value as string[];
}

const helpers = {
	drive: (brief: string | string[], options: Raw = {}) => ({ __station: "drive", brief, ...options }),
	spawn: (brief: string | string[], options: Raw = {}) => ({ __station: "spawn", brief, ...options }),
	run: (argv: string[], options: Raw = {}) => ({ __station: "run", argv, ...options }),
	ask: (title?: string) => ({ __station: "ask", title }),
	tool: (name: string) => ({ __station: "tool", tool: name }),
	think: (brief: string | string[], options: Raw = {}) => ({ __station: "think", brief, ...options }),
	rail: (definition: Raw) => ({ __rail: true, ...definition }),
};

const PRELUDE = `
Math.random = () => { throw new Error("Math.random is not allowed in a rail: a journey must replay the same way"); };
{
	const refuse = () => { throw new Error("Date is not allowed in a rail: use await j.today()"); };
	globalThis.Date = new Proxy(function () {}, { get: refuse, apply: refuse, construct: refuse });
}
`;

function evaluate(code: string, filename: string): Raw {
	if (/^\s*import\s|\brequire\s*\(/m.test(code))
		throw new Error(`${filename}: a rail cannot import or require; it gets drive, spawn, run, ask, tool, think and rail as globals`);
	const exported = { value: undefined as unknown };
	const context = vm.createContext({ ...helpers, __export: exported, console: { log: () => {} } });
	vm.runInContext(PRELUDE, context);
	const source = code.replace(/^export default\s+/m, "__export.value = ");
	if (source === code) throw new Error(`${filename}: missing "export default rail({...})"`);
	vm.runInContext(source, context, { filename, timeout: 1000 });
	const value = exported.value as Raw | undefined;
	if (!value || value.__rail !== true) throw new Error(`${filename}: the default export must be rail({...})`);
	return value;
}

/**
 * A hash of the files under dir. Dotfiles count only with all, and in a rail's skills/ folder: a rail without one keeps the hash it had before bundles.
 * With all, an entry that is neither a file nor a folder (a FIFO, socket or device) is an error, not something to read.
 */
function hashDir(dir: string, all = false): string {
	const hash = createHash("sha256");
	const walk = (path: string, all: boolean) => {
		for (const name of readdirSync(path).sort()) {
			if (name.startsWith(".") && !all) continue;
			const full = join(path, name);
			const stat = statSync(full);
			if (stat.isDirectory()) walk(full, all || (path === dir && name === "skills"));
			else if (all && !stat.isFile()) throw new Error(`${full} is not a regular file or directory`);
			else hash.update(relative(dir, full)).update("\0").update(readFileSync(full)).update("\0");
		}
	};
	walk(dir, all);
	return hash.digest("hex").slice(0, 16);
}

const SKILL_FOLDER = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** The rail's skills/<name>/SKILL.md bundles, their text read now like the briefs. A bundle is plain files: regular files and folders, no links. */
function bundledSkills(dir: string): Map<string, SkillRef> {
	const root = join(dir, "skills");
	const found = new Map<string, SkillRef>();
	if (!existsSync(root) || !lstatSync(root).isDirectory()) return found;
	const plainFiles = (path: string) => {
		for (const name of readdirSync(path)) {
			const full = join(path, name);
			const stat = lstatSync(full);
			if (stat.isSymbolicLink()) throw new Error(`a bundled skill is plain files: ${full} is a link`);
			if (stat.isDirectory()) plainFiles(full);
			else if (!stat.isFile()) throw new Error(`a bundled skill is plain files: ${full} is not a regular file or directory`);
		}
	};
	plainFiles(root);
	for (const name of readdirSync(root).sort()) {
		if (name.startsWith(".") || !lstatSync(join(root, name)).isDirectory()) continue;
		if (!SKILL_FOLDER.test(name)) throw new Error(`skill folder ${name}: a name is letters, digits, _ . and -, not starting with . or -`);
		const filePath = join(root, name, "SKILL.md");
		if (!existsSync(filePath)) continue;
		if (!lstatSync(filePath).isFile()) throw new Error(`a bundled skill is plain files: ${filePath} is not a regular file`);
		found.set(name, { name, filePath, baseDir: join(root, name), text: readFileSync(filePath, "utf8") });
	}
	return found;
}

/** The skills a rail's stations get: the ones it carries over the session's installed ones of the same name. */
export function railSkills(rail: Rail, installed: Map<string, SkillRef>): Map<string, SkillRef> {
	return new Map([...installed, ...rail.bundledSkills]);
}

/**
 * Where a station's skill comes from, as /rail check shows it; "not known yet" before the host has said which skills it has.
 * differs: the folder of an installed namesake whose files are not the bundled copy's; reason: why the two could not be compared.
 */
export type SkillStatus = { name: string; status: "bundled" | "installed" | "missing" | "not known yet"; differs?: string; reason?: string };

export function skillStatus(rail: Rail, name: string, installed: Map<string, SkillRef> | undefined): SkillStatus {
	const bundled = rail.bundledSkills.get(name);
	const other = installed?.get(name);
	if (!bundled) return { name, status: !installed ? "not known yet" : other ? "installed" : "missing" };
	if (!other) return { name, status: "bundled" };
	try {
		return hashDir(other.baseDir, true) !== hashDir(bundled.baseDir, true) ? { name, status: "bundled", differs: other.baseDir } : { name, status: "bundled" };
	} catch (error) {
		return { name, status: "bundled", differs: other.baseDir, reason: `could not compare: ${(error as Error).message}` };
	}
}

function shapeSchema(shape: unknown, where: string): JsonSchema | undefined {
	if (shape === undefined) return undefined;
	try {
		return toSchema(shape as Shape);
	} catch (error) {
		throw new Error(`${where}: ${(error as Error).message}`);
	}
}

export function loadRail(dir: string, name: string): Rail {
	const file = join(dir, "rail.js");
	const raw = evaluate(readFileSync(file, "utf8"), file);
	if (typeof raw.run !== "function") throw new Error(`${file}: rail({...}) needs an async run(j, input)`);
	if (typeof raw.description !== "string" || !raw.description.trim()) throw new Error(`${file}: rail({...}) needs a description`);
	if (raw.modelInvocation !== undefined && typeof raw.modelInvocation !== "boolean")
		throw new Error(`${file}: modelInvocation must be true or false`);
	const briefs = new Map<string, Map<string, string>>();
	const briefFile = (fileName: string) => {
		if (!briefs.has(fileName)) {
			const path = join(dir, fileName);
			briefs.set(fileName, existsSync(path) ? sections(readFileSync(path, "utf8")) : new Map());
		}
		return briefs.get(fileName) as Map<string, string>;
	};
	const stations: Record<string, Station> = {};
	for (const [id, value] of Object.entries((raw.stations ?? {}) as Record<string, Raw>)) {
		const where = `station ${id}`;
		const kind = value?.__station;
		const briefOf = () => {
			const brief = typeof value.brief === "string" ? [value.brief] : list(value.brief, `${where}: brief`);
			for (const ref of brief) {
				const { file: f, section } = splitRef(ref);
				if (!briefFile(f).has(section)) throw new Error(`${where}: no "## ${section}" in ${f}`);
			}
			return brief;
		};
		if (kind === "drive" || kind === "spawn") {
			const brief = briefOf();
			stations[id] = {
				kind,
				brief,
				tools: list(value.tools, `${where}: tools`),
				skills: list(value.skills, `${where}: skills`),
				output: shapeSchema(value.output, `${where}: output`),
			};
		} else if (kind === "run") {
			const argv = list(value.argv, `${where}: argv`);
			if (!argv.length) throw new Error(`${where}: run needs a command`);
			stations[id] = { kind, argv, net: value.net === true, timeout: typeof value.timeout === "number" ? value.timeout : 600 };
		} else if (kind === "ask") {
			stations[id] = { kind, title: typeof value.title === "string" ? value.title : id };
		} else if (kind === "tool") {
			if (typeof value.tool !== "string" || !value.tool) throw new Error(`${where}: tool needs a tool name`);
			stations[id] = { kind, tool: value.tool };
		} else if (kind === "think") {
			if (value.output === undefined) throw new Error(`${where}: think needs an output`);
			stations[id] = { kind, brief: briefOf(), output: shapeSchema(value.output, `${where}: output`) as JsonSchema };
		} else {
			throw new Error(`${where}: not made with drive, spawn, run, ask, tool or think`);
		}
	}
	const principlesPath = join(dir, "principles.md");
	const bundled = bundledSkills(dir);
	return {
		name,
		dir,
		hash: hashDir(dir),
		description: raw.description.trim(),
		modelInvocation: raw.modelInvocation === true,
		input: shapeSchema(raw.input ?? {}, "input") as JsonSchema,
		stations,
		principles: existsSync(principlesPath) ? readFileSync(principlesPath, "utf8").trim() : "",
		briefs: new Map([...briefs.entries()]),
		bundledSkills: bundled,
		run: raw.run as Rail["run"],
	};
}

export function briefText(rail: Rail, ref: string): string {
	const { file, section } = splitRef(ref);
	let map = rail.briefs.get(file);
	if (!map) {
		const path = join(rail.dir, file);
		map = existsSync(path) ? sections(readFileSync(path, "utf8")) : new Map();
		rail.briefs.set(file, map);
	}
	const text = map.get(section);
	if (text === undefined) throw new Error(`no "## ${section}" in ${file}`);
	return text;
}

export function preflight(rail: Rail, known: { tools?: Set<string>; callable?: Set<string>; skills?: Set<string> }): string[] {
	const problems: string[] = [];
	if (known.callable && !known.callable.has(STEP) && Object.values(rail.stations).some((station) => station.kind === "tool"))
		problems.push(`tool stations need ${STEP}, which is not active in this session`);
	for (const [id, station] of Object.entries(rail.stations)) {
		if (station.kind === "tool" && known.tools && !known.tools.has(station.tool)) problems.push(`station ${id}: unknown tool ${station.tool}`);
		else if (station.kind === "tool" && known.callable && !known.callable.has(station.tool)) problems.push(`station ${id}: tool ${station.tool} is not active in this session`);
		if (station.kind !== "drive" && station.kind !== "spawn") continue;
		if (known.tools) for (const tool of station.tools) if (!known.tools.has(tool)) problems.push(`station ${id}: unknown tool ${tool}`);
		if (known.skills) for (const skill of station.skills) if (!known.skills.has(skill) && !rail.bundledSkills.has(skill)) problems.push(`station ${id}: skill ${skill} is not installed`);
	}
	return problems;
}

/** A rail's input from the text after its name: a JSON object, or plain text for the first input field. */
export function parseRailInput(rail: Rail, text: string): unknown {
	const trimmed = text.trim();
	let value: unknown;
	if (trimmed.startsWith("{")) value = JSON.parse(trimmed);
	else {
		const first = (rail.input.required ?? [])[0] ?? Object.keys(rail.input.properties ?? {})[0];
		value = first && trimmed ? { [first]: trimmed } : {};
	}
	const problem = check(coerce(value, rail.input), rail.input, "input");
	if (problem) throw new Error(`${problem}. Input shape: ${JSON.stringify(rail.input.properties ?? {})}`);
	return coerce(value, rail.input);
}

/** Whether /rail check lists what keeps the rail from running: only for rails with tool or think stations, so other rails show what they showed before. */
export function checkListsProblems(rail: Rail): boolean {
	return Object.values(rail.stations).some((station) => station.kind === "tool" || station.kind === "think");
}

function skillText({ name, status, differs, reason }: SkillStatus): string {
	return `${name} (${status}${differs ? `; differs from ${differs}${reason ? `: ${reason}` : ""}` : ""})`;
}

/** One line per station: what /rail check shows before a rail runs. Each skill says where it comes from; installed is undefined while the host has not said which skills it has. */
export function describeRail(rail: Rail, installed?: Map<string, SkillRef>): string {
	const lines = [`${rail.name} (${rail.hash}): ${rail.description}`];
	// Output shapes show only for rails with tool or think stations: every other rail's /rail check text stays as it was.
	const shaped = Object.values(rail.stations).some((station) => station.kind === "tool" || station.kind === "think");
	const output = (schema: JsonSchema) => ` → ${shaped ? shapeText(schema) : "value"}`;
	for (const [id, station] of Object.entries(rail.stations)) {
		if (station.kind === "run") lines.push(`  ${id}: run ${station.argv.join(" ")}${station.net ? " [network]" : ""}`);
		else if (station.kind === "ask") lines.push(`  ${id}: ask`);
		else if (station.kind === "tool") lines.push(`  ${id}: tool ${station.tool}`);
		else if (station.kind === "think") lines.push(`  ${id}: think${output(station.output)}`);
		else
			lines.push(
				`  ${id}: ${station.kind} tools=${station.tools.join(",") || "none"}${station.skills.length ? ` skills=${station.skills.map((skill) => skillText(skillStatus(rail, skill, installed))).join(",")}` : ""}${station.output ? output(station.output) : ""}`,
			);
	}
	return lines.join("\n");
}
