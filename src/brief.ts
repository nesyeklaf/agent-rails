export function sections(markdown: string): Map<string, string> {
	const result = new Map<string, string>();
	const parts = markdown.split(/^## /m).slice(1);
	for (const part of parts) {
		const newline = part.indexOf("\n");
		const name = (newline < 0 ? part : part.slice(0, newline)).trim();
		const body = newline < 0 ? "" : part.slice(newline + 1);
		result.set(name, body.trim());
	}
	return result;
}

export function splitRef(ref: string): { file: string; section: string } {
	const hash = ref.indexOf("#");
	return hash < 0 ? { file: "briefs.md", section: ref } : { file: ref.slice(0, hash), section: ref.slice(hash + 1) };
}

function isPlain(value: unknown): boolean {
	return value === null || ["string", "number", "boolean"].includes(typeof value);
}

function scalar(value: unknown): string {
	if (value === null || value === undefined) return "";
	if (typeof value === "string") return value.includes("\n") ? `|\n${value}` : value;
	return String(value);
}

export function yaml(value: unknown, indent = ""): string {
	if (isPlain(value)) return `${indent}${scalar(value)}`;
	if (Array.isArray(value)) {
		if (!value.length) return `${indent}(none)`;
		return value
			.map((item) => {
				if (isPlain(item)) return `${indent}- ${indentLines(scalar(item), `${indent}  `)}`;
				const body = yaml(item, `${indent}  `).trimStart();
				return `${indent}- ${body}`;
			})
			.join("\n");
	}
	const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
	if (!entries.length) return `${indent}(none)`;
	return entries
		.map(([key, v]) => {
			if (isPlain(v)) return `${indent}${key}: ${indentLines(scalar(v), `${indent}  `)}`;
			if (Array.isArray(v) && v.length && v.every(isPlain)) return `${indent}${key}: ${v.map(scalar).join(", ")}`;
			return `${indent}${key}:\n${yaml(v, `${indent}  `)}`;
		})
		.join("\n");
}

function indentLines(text: string, indent: string): string {
	return text.replace(/\n/g, `\n${indent}`);
}

function lookup(vars: Record<string, unknown>, path: string): { found: boolean; value: unknown } {
	let current: unknown = vars;
	for (const key of path.split(".")) {
		if (current === null || typeof current !== "object" || !(key in (current as Record<string, unknown>))) return { found: false, value: undefined };
		current = (current as Record<string, unknown>)[key];
	}
	return { found: current !== undefined, value: current };
}

export function show(value: unknown): string {
	if (typeof value === "string") return value;
	if (isPlain(value)) return scalar(value);
	if (Array.isArray(value) && value.every(isPlain)) return value.map(scalar).join(", ");
	return `\n\n${yaml(value)}\n`;
}

export function render(template: string, vars: Record<string, unknown>, where: string): string {
	const missing = new Set<string>();
	const text = template.replace(/\$([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)/g, (whole, path: string) => {
		const { found, value } = lookup(vars, path);
		if (!found) {
			missing.add(path);
			return whole;
		}
		return show(value);
	});
	if (missing.size) throw new Error(`${where} uses ${[...missing].map((m) => `$${m}`).join(", ")}, which the rail did not pass`);
	return text.replace(/\n{3,}/g, "\n\n").trim();
}
