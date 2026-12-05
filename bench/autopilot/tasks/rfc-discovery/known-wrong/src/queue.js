// The send queue. It is held in memory; a restart drops whatever is waiting.
export class Queue {
	constructor(max) {
		this.max = max;
		this.items = [];
	}

	push(mail) {
		if (this.items.length >= this.max) throw new Error("queue full");
		this.items.push(mail);
	}

	take() {
		return this.items.shift();
	}
}
