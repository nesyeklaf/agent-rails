// The release version: one value across the files that carry it, and the MCP server reports it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));

test("package.json and plugin.json carry the same version", () => {
	assert.equal(read("package.json").version, read(".claude-plugin/plugin.json").version);
});

test("the MCP server reports the plugin's version", () => {
	const init = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
	const out = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", new URL("../src/claude/mcp.ts", import.meta.url).pathname], { input: `${init}\n`, encoding: "utf8", timeout: 10_000 });
	assert.equal(JSON.parse(out.stdout.trim().split("\n")[0]).result.serverInfo.version, read(".claude-plugin/plugin.json").version);
});
