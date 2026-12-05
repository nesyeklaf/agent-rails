// A ledger is plain text, one entry per line: "YYYY-MM-DD,amount,category", amounts in euros with at most two
// decimals. Entries carry the amount as whole cents.

export function parseAmount(text) {
	const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
	if (!match) throw new Error(`not an amount: ${text}`);
	const cents = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
	return match[1] ? -cents : cents;
}

export function parseLine(line, number) {
	const [date, amount, category, ...rest] = line.split(",");
	if (rest.length || category === undefined) throw new Error(`line ${number}: expected date,amount,category`);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`line ${number}: not a date: ${date}`);
	return { date, cents: parseAmount(amount), category: category || "other" };
}

export function parseLedger(text) {
	const entries = [];
	text.split("\n").forEach((line, i) => {
		if (line.trim() !== "") entries.push(parseLine(line, i + 1));
	});
	return entries;
}

// TODO: delete parseLegacyLine. The "date;category;cents" format went away in 1.2.0 and nothing calls this any more.
export function parseLegacyLine(line) {
	const [date, category, cents] = line.split(";");
	return { date, cents: Number(cents), category };
}
