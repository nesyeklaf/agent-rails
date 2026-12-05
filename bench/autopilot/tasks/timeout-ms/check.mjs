// timeout-ms check: the option timeoutSecs is renamed to timeoutMs, in milliseconds, in the code and the README;
// nothing else changed its meaning.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const work = process.argv[2];
for (const file of ["README.md", ...readdirSync(join(work, "src")).map((f) => join("src", f))]) {
	assert.doesNotMatch(readFileSync(join(work, file), "utf8"), /timeoutSecs/, `${file} still says timeoutSecs`);
}
assert.match(readFileSync(join(work, "README.md"), "utf8"), /`timeoutMs`[^\n]*millisecond/i, "the README documents timeoutMs in milliseconds");
const config = await import(pathToFileURL(join(work, "src", "config.js")).href);
const client = await import(pathToFileURL(join(work, "src", "client.js")).href);
assert.equal(config.defaults.timeoutMs, 30000, "the default is still 30 seconds");
assert.deepEqual(client.requestOptions({}), { url: "http://localhost:8080", timeout: 30000 });
assert.equal(client.requestOptions({ timeoutMs: 500 }).timeout, 500, "timeoutMs is taken as milliseconds");
assert.equal(client.requestOptions({ port: 9000 }).url, "http://localhost:9000");
console.log("timeout-ms: ok");
