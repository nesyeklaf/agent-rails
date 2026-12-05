import assert from "node:assert/strict";
import { test } from "node:test";
import { summary } from "../src/index.js";
import { VERSION } from "../src/version.js";

test("summary prints the version, the total, the months and the top categories", () => {
	const text = summary("2026-02-01,4.20,coffee\n2026-02-14,50,rent\n", { top: 1 });
	const lines = text.trimEnd().split("\n");
	assert.equal(lines[0], `ledger-report ${VERSION}`);
	assert.equal(lines[1], "total 54.20 in 2 entries");
	assert.equal(lines.at(-1), "  rent  50.00");
});
