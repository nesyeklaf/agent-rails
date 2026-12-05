import { load } from "./config.js";

export function requestOptions(overrides) {
	const config = load(overrides);
	return { url: `http://${config.host}:${config.port}`, timeout: config.timeoutSecs * 1000 };
}
