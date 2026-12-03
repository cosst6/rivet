#!/usr/bin/env bash
# Crash test: start a 40-case eval, hard-kill the Rivet server partway
# (kill -9, no clean shutdown), restart it, and check that the run finishes
# without re-running any case that had already finished.
set -u
cd "$(dirname "$0")/.."
RUN="${RUN:-crash-$(date +%s)}"
KILL_AT="${KILL_AT:-15}"
status() { curl -s "http://127.0.0.1:3000/api/status?run=$RUN"; }
done_count() { status | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(j.server==="up"&&j.report?j.report.done:-1)}catch{console.log(-1)}})'; }
kill_server() { pkill -9 -f "tsx src/server.ts"; pkill -9 -f "src/server.ts"; pkill -9 -f "rivet-engine"; }
START_FAILS=0
# Start the server; if the local engine fails to come up (seen after kill -9,
# see rivet-dev/rivet#5946), record it and try again, up to 3 times.
start_server() {
	for attempt in 1 2 3; do
		npx tsx src/server.ts > "logs-server-$1-try$attempt.txt" 2>&1 &
		for _ in $(seq 1 60); do
			grep -q "Services failed to start" "logs-server-$1-try$attempt.txt" && break
			[ "$(done_count)" -ge 0 ] && return 0
			sleep 1
		done
		START_FAILS=$((START_FAILS + 1))
		echo "$(date +%T)  server start $1 attempt $attempt failed; retrying"
		kill_server; sleep 2
	done
	echo "server would not start"; exit 1
}

kill_server; pkill -f "src/dashboard.ts"; sleep 1
npx tsx src/dashboard.ts > logs-dashboard.txt 2>&1 &
echo "run id: $RUN   (dashboard: http://127.0.0.1:3000/?run=$RUN)"
sleep 2
start_server 1
echo "server up, eval running"
until [ "$(done_count)" -ge "$KILL_AT" ]; do sleep 0.3; done
echo "$(date +%T)  $(done_count) cases done -> kill -9 the server"
kill_server
sleep "${DOWN_FOR:-6}"
echo "$(date +%T)  restarting server"
start_server 2
until [ "$(done_count)" -ge 40 ]; do sleep 1; done
sleep 2
status | START_FAILS=$START_FAILS node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
 const j=JSON.parse(s), r=j.report;
 const retried=r.rows.filter(x=>x.tries>1).length;
 console.log(JSON.stringify({run:r.runId,model:r.model,done:r.done,accuracy:+(100*r.accuracy).toFixed(1),model_calls:j.calls,cases_retried_after_model_errors:retried,finished_cases_rerun_after_crash:j.reruns,server_start_failures:Number(process.env.START_FAILS)},null,2));
})' | tee "results-$RUN.json"
