// Sets the release version: node --experimental-strip-types scripts/version.ts 0.3.0
// The version lives in package.json (pi) and .claude-plugin/plugin.json (Claude Code, which /plugin update compares);
// the MCP server reads plugin.json. test/version.test.ts fails when the two disagree.
import { readFileSync, writeFileSync } from "node:fs";

export const VERSION_FILES = ["package.json", ".claude-plugin/plugin.json"];

const next = process.argv[2];
if (!next || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(next)) {
	console.error("usage: scripts/version.ts <major.minor.patch>");
	process.exit(1);
}
const root = new URL("../", import.meta.url);
for (const file of VERSION_FILES) {
	const url = new URL(file, root);
	const text = readFileSync(url, "utf8");
	const updated = text.replace(/("version":\s*")[^"]*(")/, `$1${next}$2`);
	if (updated === text && !text.includes(`"version": "${next}"`)) throw new Error(`no version field in ${file}`);
	writeFileSync(url, updated);
	console.log(`${file}: ${next}`);
}
