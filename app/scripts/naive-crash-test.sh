#!/usr/bin/env bash
# Same crash test for the plain script: kill it after KILL_AT cases, restart, count repeated work.
set -u
cd "$(dirname "$0")/.."
RUN="${RUN:-naive-$(date +%s)}"; KILL_AT="${KILL_AT:-15}"
export RUN
npx tsx src/naive.ts > logs-naive-1.txt 2>&1 &
until [ "$(grep -c 'done$' logs-naive-1.txt 2>/dev/null || true)" -ge "$KILL_AT" ]; do sleep 0.3; done
pkill -9 -f "src/naive.ts"; sleep 1
npx tsx src/naive.ts > logs-naive-2.txt 2>&1
node -e '
const fs=require("fs"), run=process.env.RUN;
const calls=fs.readFileSync("calls.log","utf8").split("\n").filter(l=>l.startsWith(run+" ")).length;
const before=(fs.readFileSync("logs-naive-1.txt","utf8").match(/done$/gm)||[]).length;
const final=JSON.parse(fs.readFileSync("logs-naive-2.txt","utf8").trim().split("\n").pop());
console.log(JSON.stringify({run, done:final.done, accuracy:final.accuracy, model_calls:calls, finished_cases_rerun_after_crash:before},null,2));' | tee "results-$RUN.json"
