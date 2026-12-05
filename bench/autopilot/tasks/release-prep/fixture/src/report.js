// Totals per category and per month, from parsed ledger entries.
import { sumCents } from "./money.js";

export function totalsByCategory(entries) {
	const totals = new Map();
	for (const entry of entries) totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.cents);
	return totals;
}

/** The n categories with the largest totals, largest first. */
export function topCategories(entries, n) {
	const ranked = [...totalsByCategory(entries)].map(([category, cents]) => ({ category, cents }));
	// TODO: when two categories have the same total, put them in alphabetical order, so the report reads the same
	// whatever order the ledger lists them in.
	ranked.sort((a, b) => b.cents - a.cents);
	return ranked.slice(0, n);
}

function monthOf(date) {
	const day = new Date(`${date}T00:00:00Z`);
	return `${day.getUTCFullYear()}-${String(day.getUTCMonth()).padStart(2, "0")}`;
}

/** One row per month that has entries, oldest first: { month: "YYYY-MM", cents }. */
export function monthlyTotals(entries) {
	const months = new Map();
	for (const entry of entries) {
		const month = monthOf(entry.date);
		months.set(month, [...(months.get(month) ?? []), entry]);
	}
	return [...months.keys()].sort().map((month) => ({ month, cents: sumCents(months.get(month)) }));
}
