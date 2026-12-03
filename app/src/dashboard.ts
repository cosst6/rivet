// Live dashboard for an eval run. Runs as its own process, so it keeps
// working (and shows "server down") while the Rivet server is killed.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createClient } from "rivetkit/client";
import type { registry } from "./server.ts";

const RIVET = process.env.RIVET_ENDPOINT ?? "http://127.0.0.1:6420";
const CALL_LOG = process.env.CALL_LOG ?? "calls.log";
const client = createClient<typeof registry>(RIVET);

// Every model call is logged as "<run> <case> <time>".
function callLog(runId: string): { id: string; t: number }[] {
	if (!existsSync(CALL_LOG)) return [];
	return readFileSync(CALL_LOG, "utf8").split("\n").map((l) => l.split(" "))
		.filter((p) => p[0] === runId).map((p) => ({ id: p[1], t: Number(p[2]) }));
}

let lastReport: any = null; // keep showing finished results while the server is down

async function status(runId: string) {
	const log = callLog(runId);
	let server = "up";
	try {
		lastReport = await Promise.race([
			client.evalRun.getOrCreate([runId]).getReport(),
			new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2000)),
		]);
	} catch {
		server = "down";
	}
	// tries = calls before the result was saved; reruns = calls AFTER it was saved (wasted work)
	const rows = (lastReport?.rows ?? []).map((r: any) => {
		const mine = log.filter((c) => c.id === String(r.id));
		return { ...r, tries: mine.filter((c) => c.t <= r.saved_at).length, reruns: mine.filter((c) => c.t > r.saved_at).length };
	});
	const report = lastReport ? { ...lastReport, rows } : null;
	return { server, report, calls: log.length, reruns: rows.reduce((a: number, r: any) => a + r.reruns, 0) };
}

createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", "http://x");
	if (url.pathname === "/api/status") {
		const runId = url.searchParams.get("run") ?? "demo";
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify(await status(runId)));
		return;
	}
	res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
	res.end(readFileSync(new URL("./dashboard.html", import.meta.url)));
}).listen(Number(process.env.PORT ?? 3000), () => console.log("dashboard on http://127.0.0.1:3000"));
