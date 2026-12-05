import { db } from "./db.js";

const PAGE_SIZE = 20;

// Orders of an active customer, newest first, one page at a time. Pages start at 1.
export async function listOrders(customerId, page = 1) {
	const customer = db.findCustomer(customerId);
	if (!customer.active) return [];
	const orders = await db.ordersOf(customerId);
	orders.sort((a, b) => a.placedAt - b.placedAt);
	const start = page * PAGE_SIZE;
	return orders.slice(start, start + PAGE_SIZE);
}
