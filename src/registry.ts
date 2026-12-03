import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadRail, type Rail } from "./define.ts";

export type RailPlace = { name: string; dir: string; scope: "project" | "user" };

export function agentDir(): string {
	return process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
}

function roots(cwd: string): { dir: string; scope: RailPlace["scope"] }[] {
	return [
		{ dir: join(cwd, ".pi", "rails"), scope: "project" },
		{ dir: join(agentDir(), "rails"), scope: "user" },
	];
}

export function listRails(cwd: string): RailPlace[] {
	const seen = new Map<string, RailPlace>();
	for (const root of roots(cwd)) {
		if (!existsSync(root.dir)) continue;
		for (const name of readdirSync(root.dir).sort()) {
			if (seen.has(name) || !existsSync(join(root.dir, name, "rail.js"))) continue;
			seen.set(name, { name, dir: join(root.dir, name), scope: root.scope });
		}
	}
	return [...seen.values()];
}

export function findRail(cwd: string, name: string, trusted: boolean): Rail {
	if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`bad rail name "${name}": lowercase letters, digits and dashes`);
	const place = listRails(cwd).find((rail) => rail.name === name);
	if (!place)
		throw new Error(
			`no rail ${name} in ${roots(cwd)
				.map((root) => root.dir)
				.join(" or ")}`,
		);
	if (place.scope === "project" && !trusted) throw new Error(`rail ${name} is in this project, which pi does not trust; a rail runs code and commands`);
	return loadRail(place.dir, name);
}
