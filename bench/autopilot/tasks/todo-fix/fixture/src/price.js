// Prices are whole cents.

export function total(items) {
	// TODO: skip items whose quantity is zero or less
	return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function discount(cents, percent) {
	// TODO: round the result to whole cents
	return cents - (cents * percent) / 100;
}

export function format(cents) {
	return `${(cents / 100).toFixed(2)} EUR`;
}
