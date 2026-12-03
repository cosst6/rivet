// Baseline WITHOUT Rivet: a normal loop that keeps results in memory.
// If the process dies, a restart has no record of what finished, so it starts over.
import { appendFileSync } from "node:fs";
import { buildDataset } from "./dataset.ts";
import { askModel } from "./model.ts";

const RUN = process.env.RUN ?? "naive";
const LOG = process.env.CALL_LOG ?? "calls.log";
const results: { id: number; correct: boolean }[] = [];
for (const tc of buildDataset()) {
	for (let attempt = 1; ; attempt++) {
		appendFileSync(LOG, `${RUN} ${tc.id} ${Date.now()}\n`);
		try {
			const out = await askModel(tc);
			results.push({ id: tc.id, correct: out === tc.expected });
			console.log(`case ${tc.id} done`);
			break;
		} catch {
			if (attempt >= 8) throw new Error("gave up");
			await new Promise((r) => setTimeout(r, 200 * 2 ** (attempt - 1)));
		}
	}
}
const ok = results.filter((r) => r.correct).length;
console.log(JSON.stringify({ done: results.length, accuracy: +((100 * ok) / results.length).toFixed(1) }));
