export const defaults = { host: "localhost", port: 8080, timeoutSecs: 30 };

export function load(overrides = {}) {
	return { ...defaults, ...overrides };
}
