// Whole cents in, euros out.

export function sumCents(entries) {
	return entries.reduce((sum, entry) => sum + entry.cents, 0);
}

export function formatCents(cents) {
	const sign = cents < 0 ? "-" : "";
	const abs = Math.abs(cents);
	const euros = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return `${sign}${euros}.${String(abs % 100).padStart(2, "0")}`;
}
