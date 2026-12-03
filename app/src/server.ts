// Durable Eval Runner: one Rivet Actor per evaluation run.
// Each test case is a workflow STEP. Rivet saves every finished step, so if
// the server crashes, the run resumes at the next unfinished case instead of
// starting over, and no model call is paid for twice.
import { appendFileSync } from "node:fs";
import { actor, event, setup } from "rivetkit";
import { db } from "rivetkit/db";
import { Loop, workflow } from "rivetkit/workflow";
import { buildDataset } from "./dataset.ts";
import { askModel, modelName } from "./model.ts";

const CALL_LOG = process.env.CALL_LOG ?? "calls.log"; // one line per model call, for the "no repeated work" check

export type Row = { id: number; question: string; expected: number; output: number | null; correct: number; ms: number; saved_at: number };
export type Report = {
	runId: string; model: string; total: number; done: number; correct: number;
	accuracy: number | null; status: "running" | "completed"; rows: Row[]; startedAt: number; finishedAt: number | null;
};

export const evalRun = actor({
	db: db({
		onMigrate: async (db) => {
			await db.execute(`CREATE TABLE IF NOT EXISTS results (
				id INTEGER PRIMARY KEY, question TEXT, expected REAL, output REAL,
				correct INTEGER, ms INTEGER, saved_at INTEGER)`);
			await db.execute("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
		},
	}),
	createState: () => ({ startedAt: Date.now(), finishedAt: null as number | null }),
	events: { progress: event<Report>() },

	actions: {
		getReport: async (c): Promise<Report> => report(c),
	},

	run: workflow(async (ctx) => {
		const cases = buildDataset();
		await ctx.loop({
			name: "cases",
			state: { i: 0 },
			run: async (lc, s: { i: number }) => {
				const tc = cases[s.i];
				await lc.step({
					name: `case-${tc.id}`,
					maxRetries: 8, // flaky model API: retry with backoff
					retryBackoffBase: 200,
					run: async (c) => {
						const t0 = Date.now();
						appendFileSync(CALL_LOG, `${c.key[0]} ${tc.id} ${Date.now()}\n`);
						const output = await askModel(tc);
						const correct = Number(output === tc.expected);
						await c.db.execute(
							"INSERT OR REPLACE INTO results VALUES (?, ?, ?, ?, ?, ?, ?)",
							tc.id, tc.question, tc.expected, output, correct, Date.now() - t0, Date.now(),
						);
						c.broadcast("progress", await report(c));
					},
				});
				return s.i + 1 >= cases.length ? Loop.break(undefined) : Loop.continue({ i: s.i + 1 });
			},
		});
		await ctx.step("finish", async (c) => {
			c.state.finishedAt = Date.now();
			c.broadcast("progress", await report(c));
		});
	}),
});

async function report(c: any): Promise<Report> {
	const [agg] = await c.db.execute("SELECT count(*) AS done, coalesce(sum(correct),0) AS correct FROM results");
	const rows = await c.db.execute("SELECT * FROM results ORDER BY id");
	return {
		runId: String(c.key[0]), model: modelName, total: 40,
		done: Number(agg.done), correct: Number(agg.correct),
		accuracy: agg.done ? Number(agg.correct) / Number(agg.done) : null,
		status: c.state.finishedAt ? "completed" : "running",
		rows, startedAt: c.state.startedAt, finishedAt: c.state.finishedAt,
	};
}

export const registry = setup({ use: { evalRun } });
registry.start();
