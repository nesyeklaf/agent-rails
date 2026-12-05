import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAmount, parseLedger, parseLine } from "../src/parse.js";

test("parseAmount reads euros as whole cents", () => {
	assert.equal(parseAmount("12"), 1200);
	assert.equal(parseAmount("12.5"), 1250);
	assert.equal(parseAmount("0.05"), 5);
	assert.equal(parseAmount("-3.10"), -310);
	assert.throws(() => parseAmount("3,10"), /not an amount/);
});

test("parseLine takes date, amount and category, and files an empty category under other", () => {
	assert.deepEqual(parseLine("2026-03-02,4.20,coffee", 1), { date: "2026-03-02", cents: 420, category: "coffee" });
	assert.deepEqual(parseLine("2026-03-02,1,", 1), { date: "2026-03-02", cents: 100, category: "other" });
	assert.throws(() => parseLine("02.03.2026,4.20,coffee", 7), /line 7: not a date/);
});

test("parseLedger skips blank lines", () => {
	assert.equal(parseLedger("2026-03-02,4.20,coffee\n\n2026-03-03,12,books\n").length, 2);
});

test("parseLedger reads a ledger saved with Windows line endings", () => {
	const entries = parseLedger("2026-03-02,4.20,coffee\r\n2026-03-03,12,books\r\n");
	assert.deepEqual(
		entries.map((entry) => entry.category),
		["coffee", "books"],
	);
});
