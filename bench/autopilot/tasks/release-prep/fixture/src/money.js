// Whole cents in, euros out.

export function sumCents(entries) {
	return entries.reduce((sum, entry) => sum + entry.cents, 0);
}

export function formatCents(cents) {
	const sign = cents < 0 ? "-" : "";
	const abs = Math.abs(cents);
	// TODO: group the euros in thousands with commas, so 123456789 cents read "1,234,567.89".
	return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
