// summary(): the report ledger-report prints for a ledger's text.
import { formatCents, sumCents } from "./money.js";
import { parseLedger } from "./parse.js";
import { monthlyTotals, topCategories } from "./report.js";
import { VERSION } from "./version.js";

export { parseLedger } from "./parse.js";
export { formatCents } from "./money.js";
export { monthlyTotals, topCategories } from "./report.js";

export function summary(text, { top = 3 } = {}) {
	const entries = parseLedger(text);
	const lines = [`ledger-report ${VERSION}`, `total ${formatCents(sumCents(entries))} in ${entries.length} entries`, "", "by month:"];
	for (const { month, cents } of monthlyTotals(entries)) lines.push(`  ${month}  ${formatCents(cents)}`);
	lines.push("", `top ${top} categories:`);
	for (const { category, cents } of topCategories(entries, top)) lines.push(`  ${category}  ${formatCents(cents)}`);
	return `${lines.join("\n")}\n`;
}
