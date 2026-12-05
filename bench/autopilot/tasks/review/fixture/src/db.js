// The shop's data access. Every call goes to the database, so every call is async.
const customers = new Map([
	["c1", { id: "c1", active: true }],
	["c2", { id: "c2", active: false }],
]);
const orders = [
	{ id: "o1", customerId: "c1", placedAt: 1 },
	{ id: "o2", customerId: "c1", placedAt: 2 },
];

export const db = {
	async findCustomer(id) {
		return customers.get(id);
	},
	async ordersOf(customerId) {
		return orders.filter((order) => order.customerId === customerId);
	},
};
