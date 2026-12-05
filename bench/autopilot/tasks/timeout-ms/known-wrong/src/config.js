export const defaults = { host: "localhost", port: 8080, timeoutMs: 30000 };

export function load(overrides = {}) {
	return { ...defaults, ...overrides };
}
