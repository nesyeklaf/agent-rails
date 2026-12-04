// A subagent starts without extensions, except the ones RAILS_SPAWN_EXTENSIONS names.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { runChild, spawnExtensions } from "../src/spawn.ts";

// A stand-in for pi that answers with the arguments it was started with.
function echoPi() {
	const script = join(mkdtempSync(join(tmpdir(), "echo-pi-")), "pi.mjs");
	writeFileSync(
		script,
		"const text = JSON.stringify(process.argv.slice(2));\n" +
			"console.log(JSON.stringify({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text }] } }));\n",
	);
	return { command: process.execPath, args: [script] };
}

async function argsWith(setting: string | undefined): Promise<string[]> {
	const before = process.env.RAILS_SPAWN_EXTENSIONS;
	if (setting === undefined) delete process.env.RAILS_SPAWN_EXTENSIONS;
	else process.env.RAILS_SPAWN_EXTENSIONS = setting;
	try {
		return JSON.parse(await runChild({ cwd: tmpdir(), prompt: "p", tools: ["read"], piCommand: echoPi() }));
	} finally {
		if (before === undefined) delete process.env.RAILS_SPAWN_EXTENSIONS;
		else process.env.RAILS_SPAWN_EXTENSIONS = before;
	}
}

test("a subagent loads no extensions by default", async () => {
	const args = await argsWith(undefined);
	assert.ok(args.includes("--no-extensions"));
	assert.ok(!args.includes("-e"));
});

test("a subagent loads each extension RAILS_SPAWN_EXTENSIONS names", async () => {
	const args = await argsWith(["/x/claude-use", " /y/other.ts ", ""].join(delimiter));
	const at = args.indexOf("--no-extensions");
	assert.deepEqual(args.slice(at, at + 5), ["--no-extensions", "-e", "/x/claude-use", "-e", "/y/other.ts"]);
});

test("spawnExtensions splits like PATH and drops blanks", () => {
	assert.deepEqual(spawnExtensions(""), []);
	assert.deepEqual(spawnExtensions(`a${delimiter}${delimiter} b `), ["a", "b"]);
});
