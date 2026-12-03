// The "model" being evaluated.
//
// By default this is a SIMULATED model so the demo runs with no API key:
// it is slow (250–650 ms), flaky (fails 20% of calls with a fake rate-limit
// error, like real LLM APIs), and wrong on some questions.
// Set GEMINI_API_KEY to evaluate a real model instead.
import type { Case } from "./dataset.ts";

export class RateLimitError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function simulated(c: Case): Promise<number> {
	await sleep(250 + Math.random() * 400);
	if (Math.random() < 0.2) throw new RateLimitError("429: rate limited (simulated)");
	// Wrong on multiplication questions with a big first number (a fixed, known weakness).
	const m = c.question.match(/^(\d+) friends each buy (\d+)/);
	if (m && Number(m[2]) > 30) return c.expected + Number(m[1]);
	return c.expected;
}

async function gemini(c: Case): Promise<number> {
	const r = await fetch(
		`https://generativelanguage.googleapis.com/v1beta/models/${process.env.LLM_MODEL ?? "gemini-2.5-flash"}:generateContent?key=${process.env.GEMINI_API_KEY}`,
		{
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ contents: [{ parts: [{ text: `${c.question} Reply with only the number.` }] }] }),
		},
	);
	if (r.status === 429 || r.status >= 500) throw new RateLimitError(`${r.status} from model API`);
	if (!r.ok) throw new Error(`model API error ${r.status}`);
	const j = (await r.json()) as any;
	return Number(String(j.candidates?.[0]?.content?.parts?.[0]?.text ?? "").replace(/[^\d.-]/g, ""));
}

export const modelName = process.env.GEMINI_API_KEY ? (process.env.LLM_MODEL ?? "gemini-2.5-flash") : "simulated-model";
export const askModel = process.env.GEMINI_API_KEY ? gemini : simulated;
