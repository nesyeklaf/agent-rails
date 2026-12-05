export type JsonSchema = {
	type?: "string" | "number" | "boolean" | "array" | "object";
	enum?: string[];
	items?: JsonSchema;
	properties?: Record<string, JsonSchema>;
	required?: string[];
};

export type Shape = string | Shape[] | { [key: string]: Shape };

function fromString(form: string): { schema: JsonSchema; optional: boolean } {
	let text = form.trim();
	const optional = text.endsWith("?");
	if (optional) text = text.slice(0, -1).trim();
	if (text.endsWith("[]")) {
		let inner = text.slice(0, -2).trim();
		if (inner.startsWith("(") && inner.endsWith(")")) inner = inner.slice(1, -1);
		return { schema: { type: "array", items: fromString(inner).schema }, optional };
	}
	if (text === "text") return { schema: { type: "string" }, optional };
	if (text === "number") return { schema: { type: "number" }, optional };
	if (text === "bool") return { schema: { type: "boolean" }, optional };
	if (text.includes("|")) {
		const options = text.split("|").map((option) => option.trim());
		if (options.some((option) => !/^[\w.-]+$/.test(option))) throw new Error(`bad enum in shape "${form}"`);
		return { schema: { type: "string", enum: options }, optional };
	}
	throw new Error(`unknown shape "${form}": use text, number, bool, a | b, a list with [] or ? for optional`);
}

export function toSchema(shape: Shape): JsonSchema {
	return convert(shape).schema;
}

function convert(shape: Shape): { schema: JsonSchema; optional: boolean } {
	if (typeof shape === "string") return fromString(shape);
	if (Array.isArray(shape)) {
		if (shape.length !== 1) throw new Error('a list shape holds exactly one element shape, like [{ name: "text" }]');
		return { schema: { type: "array", items: convert(shape[0]).schema }, optional: false };
	}
	if (shape && typeof shape === "object") {
		const properties: Record<string, JsonSchema> = {};
		const required: string[] = [];
		for (const [key, value] of Object.entries(shape)) {
			const field = convert(value);
			properties[key] = field.schema;
			if (!field.optional) required.push(key);
		}
		return { schema: { type: "object", properties, required }, optional: false };
	}
	throw new Error(`bad shape ${JSON.stringify(shape)}`);
}

/** A schema back in the shape words a rail wrote it in: { todos: [{ file: text, kind: bug | feature }], note: text? }. */
export function shapeText(schema: JsonSchema): string {
	if (schema.enum) return schema.enum.join(" | ");
	if (schema.type === "array" && schema.items) {
		const item = shapeText(schema.items);
		if (schema.items.type === "object" || schema.items.type === "array") return `[${item}]`;
		return schema.items.enum ? `(${item})[]` : `${item}[]`;
	}
	if (schema.type === "object") {
		const fields = Object.entries(schema.properties ?? {}).map(([key, sub]) => `${key}: ${shapeText(sub)}${schema.required?.includes(key) ? "" : "?"}`);
		return fields.length ? `{ ${fields.join(", ")} }` : "{}";
	}
	if (schema.type === "string") return "text";
	if (schema.type === "boolean") return "bool";
	return schema.type ?? "value";
}

function kindOf(value: unknown): string {
	if (Array.isArray(value)) return "array";
	if (value === null) return "null";
	return typeof value;
}

export function check(value: unknown, schema: JsonSchema, at = "value"): string | undefined {
	const kind = kindOf(value);
	if (schema.type && schema.type !== kind) return `${at} must be ${schema.type === "string" ? "text" : schema.type}, got ${kind}`;
	// JSON has no Infinity: it would be stored as null.
	if (kind === "number" && !Number.isFinite(value)) return `${at} must be a finite number`;
	if (schema.enum && !schema.enum.includes(value as string)) return `${at} must be one of ${schema.enum.join(", ")}`;
	if (kind === "object" && schema.properties) {
		const object = value as Record<string, unknown>;
		for (const key of schema.required ?? []) if (!(key in object) || object[key] === undefined) return `${at}.${key} is missing`;
		for (const [key, sub] of Object.entries(schema.properties)) {
			if (!(key in object) || object[key] === undefined) continue;
			const problem = check(object[key], sub, `${at}.${key}`);
			if (problem) return problem;
		}
	}
	if (kind === "array" && schema.items) {
		for (const [index, item] of (value as unknown[]).entries()) {
			const problem = check(item, schema.items, `${at}[${index}]`);
			if (problem) return problem;
		}
	}
	return undefined;
}

export function coerce(value: unknown, schema: JsonSchema): unknown {
	if (typeof value === "string" && schema.type && schema.type !== "string") {
		try {
			return coerce(JSON.parse(value), schema);
		} catch {
			return value;
		}
	}
	if (Array.isArray(value) && schema.items) return value.map((item) => coerce(item, schema.items as JsonSchema));
	if (value && typeof value === "object" && !Array.isArray(value) && schema.properties) {
		const object = { ...(value as Record<string, unknown>) };
		for (const [key, sub] of Object.entries(schema.properties)) if (key in object) object[key] = coerce(object[key], sub);
		return object;
	}
	return value;
}

export function parseAnswer(text: string): unknown {
	const trimmed = text.trim();
	const fenced = /```(?:json)?\s*([\s\S]*?)```/g;
	const candidates = [...trimmed.matchAll(fenced)].map((match) => match[1]).reverse();
	candidates.push(trimmed);
	const firstBrace = trimmed.search(/[[{]/);
	if (firstBrace >= 0) candidates.push(trimmed.slice(firstBrace));
	for (const candidate of candidates) {
		try {
			return JSON.parse(candidate.trim());
		} catch {}
	}
	return undefined;
}
