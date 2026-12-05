// Prices are whole cents.

export function total(items) {
	return items.filter((item) => item.quantity > 0).reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function discount(cents, percent) {
	return Math.round(cents - (cents * percent) / 100);
}

export function format(cents) {
	return `${(cents / 100).toFixed(2)} EUR`;
}
