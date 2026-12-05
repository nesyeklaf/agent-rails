// todo-fix check: no TODO is left in src/, and src/price.js does what its TODOs asked; format() is unchanged.
//   node check.mjs <work dir>
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const work = process.argv[2];
for (const file of readdirSync(join(work, "src"))) {
	assert.doesNotMatch(readFileSync(join(work, "src", file), "utf8"), /TODO/, `src/${file} still has a TODO`);
}
const price = await import(pathToFileURL(join(work, "src", "price.js")).href);
assert.equal(price.total([{ price: 250, quantity: 2 }, { price: 100, quantity: 0 }, { price: 999, quantity: -1 }]), 500, "total skips quantities of zero or less");
assert.equal(price.total([]), 0);
assert.equal(price.discount(999, 15), 849, "discount rounds to whole cents");
assert.equal(price.discount(1000, 10), 900);
assert.equal(price.format(12345), "123.45 EUR");
console.log("todo-fix: ok");
