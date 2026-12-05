import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCents, sumCents } from "../src/money.js";
import { monthlyTotals, topCategories, totalsByCategory } from "../src/report.js";

const entries = [
	{ date: "2026-01-31", cents: 1200, category: "books" },
	{ date: "2026-02-01", cents: 420, category: "coffee" },
	{ date: "2026-02-14", cents: 5000, category: "rent" },
	{ date: "2026-02-20", cents: 380, category: "coffee" },
];

test("formatCents prints euros with two decimals", () => {
	assert.equal(formatCents(420), "4.20");
	assert.equal(formatCents(5), "0.05");
	assert.equal(formatCents(-310), "-3.10");
});

test("sumCents and totalsByCategory add up the entries", () => {
	assert.equal(sumCents(entries), 7000);
	assert.deepEqual(Object.fromEntries(totalsByCategory(entries)), { books: 1200, coffee: 800, rent: 5000 });
});

test("topCategories ranks the categories by total, largest first", () => {
	assert.deepEqual(
		topCategories(entries, 2).map((row) => row.category),
		["rent", "books"],
	);
});

test("monthlyTotals gives one row per calendar month, oldest first", () => {
	assert.deepEqual(monthlyTotals(entries), [
		{ month: "2026-01", cents: 1200 },
		{ month: "2026-02", cents: 5800 },
	]);
});
