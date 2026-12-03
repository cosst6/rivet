// A small, fixed test set: 40 arithmetic word problems with known answers.
// Generated from a seed so every run uses exactly the same cases.
export type Case = { id: number; question: string; expected: number };

function rng(seed: number) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296;
		return seed / 4294967296;
	};
}

const items = ["apples", "books", "tickets", "boxes", "coins", "pens"];

export function buildDataset(n = 40, seed = 7): Case[] {
	const r = rng(seed);
	const out: Case[] = [];
	for (let id = 0; id < n; id++) {
		const a = 2 + Math.floor(r() * 40);
		const b = 2 + Math.floor(r() * 12);
		const item = items[Math.floor(r() * items.length)];
		if (r() < 0.5) {
			out.push({ id, question: `A shop has ${a} ${item} and gets ${b} more. How many now?`, expected: a + b });
		} else {
			out.push({ id, question: `${b} friends each buy ${a} ${item}. How many in total?`, expected: a * b });
		}
	}
	return out;
}
