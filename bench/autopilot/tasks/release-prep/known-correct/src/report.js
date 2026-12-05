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
	ranked.sort((a, b) => b.cents - a.cents || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
	return ranked.slice(0, n);
}

function monthOf(date) {
	const day = new Date(`${date}T00:00:00Z`);
	return `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}`;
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
