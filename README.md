# Rivet: a durable eval runner, and a docs fix

Two things I built after reading through [Rivet](https://github.com/rivet-dev/rivet)'s code, docs and examples:

1. **Durable Eval Runner**: an AI evaluation that survives a server crash, built on Rivet Workflows.
2. **Example README fix**: 29 of 89 file links in Rivet's example READMEs were broken. Here is a patch that fixes 20 of them, plus a checker so it can't silently happen again.

[![Demo: the server is killed at 16/40 cases and the run resumes](media/demo.gif)](media/demo.mp4)

*The server gets `kill -9` at 16 of 40 cases, then restarts, and the run picks up at case 17 ([full video](media/demo.mp4)).*

---

## 1. Durable Eval Runner

### The problem

Evaluating an AI model means sending hundreds of test cases to a slow, flaky, paid API. If the process dies at case 300 of 500, a normal script starts again from case 1, and you pay for 300 calls twice. Rivet's Workflows are built for exactly this ("multi-step operations that replay instead of starting over"), so I built an eval runner on them and tested it with real crashes.

### How it works

- **One Rivet Actor per eval run.** Results live in the actor's own SQLite database.
- **Each test case is one workflow step.** Rivet saves each finished step, so after a crash the workflow replays the saved steps instantly and only runs the cases that hadn't finished.
- **Flaky-API retries per step:** `maxRetries: 8` with backoff, so a rate-limit error retries only that case.
- **Live dashboard** in a separate process: it keeps showing results while the server is down, then picks up again.

```ts
run: workflow(async (ctx) => {
  await ctx.loop({ name: "cases", state: { i: 0 }, run: async (lc, s) => {
    await lc.step({ name: `case-${s.i}`, maxRetries: 8, retryBackoffBase: 200, run: async (c) => {
      const output = await askModel(cases[s.i]);              // slow, flaky, paid
      await c.db.execute("INSERT OR REPLACE INTO results ...", /* ... */);
      c.broadcast("progress", await report(c));               // live update
    }});
    return s.i + 1 >= cases.length ? Loop.break(undefined) : Loop.continue({ i: s.i + 1 });
  }});
}),
```

Full code: [`app/src/server.ts`](app/src/server.ts)

### Crash test results (measured)

The same 40-case eval with the same simulated model, killed with `kill -9` (no clean shutdown) after *k* finished cases, then restarted:

| Killed after | Finished cases re-run: **Rivet** | Finished cases re-run: plain script | Model calls: Rivet | Model calls: plain script |
|---|---|---|---|---|
| 8 cases | **0** | 8 | 51 | 67 |
| 15 cases | **0** | 15 | 56 | 64 |
| 28 cases | **0** | 28 | 61 | 90 |

All runs finished 40/40 with the same accuracy (82.5%). Call counts vary a little between runs because the simulated API fails at random, which forces retries. Raw output: [`app/results/`](app/results).

A "re-run" is a model call for a case after its result was already saved: wasted money. It's counted from a log of every model call ([`app/src/dashboard.ts`](app/src/dashboard.ts)).

### Something I hit while testing

In 1 of about 12 server starts during my crash tests (each start came right after a `kill -9`), the local engine failed to start ("Services failed to start: process exited with status 1"). Starting it again worked. This looks related to [#5946](https://github.com/rivet-dev/rivet/issues/5946), about actors not coming back after the local engine is killed. The crash test now records and retries this instead of hiding it (`server_start_failures` in the output).

### Run it

```bash
cd app && npm install
npm run crash-test          # starts server + dashboard, kills the server at case 15, restarts, prints results
# watch it live at http://127.0.0.1:3000/?run=<run id printed at the start>
npm run naive-crash-test    # same test for a plain script without Rivet
```

The model is **simulated** so this runs with no API key: 250–650 ms per call, 20% fake rate-limit errors, and wrong on one kind of question on purpose. Set `GEMINI_API_KEY` to evaluate a real model instead ([`app/src/model.ts`](app/src/model.ts)).

| Running | Server killed (results stay visible) | Resumed and finished |
|---|---|---|
| ![](media/1-running.png) | ![](media/2-server-killed.png) | ![](media/3-resumed-and-finished.png) |

---

## 2. Example README fix

Rivet's examples are the first thing a new developer opens, and AI coding tools read them too. I wrote a checker for every link from `examples/*/README.md` to a file in the repo:

**29 of 89 links were broken, in 18 of the 38 examples** ([`docs-fix/before.txt`](docs-fix/before.txt)).

The usual cause: code moved from `src/actors.ts`, `src/server.ts` or `src/backend/registry.ts` into a single `src/index.ts`, and the READMEs weren't updated. Hello World's README still described a "Minimal Hono server" in a file that no longer exists.

**The fix:** [`docs-fix/0001-fix-example-readme-links.patch`](docs-fix/0001-fix-example-readme-links.patch)

- Repoints 20 links to where the code is now (14 READMEs).
- Adds [`scripts/docs/check-example-links.mjs`](docs-fix/check-example-links.mjs) (Node, no dependencies), which exits with an error on any broken link, so it can run in CI.

**After the patch: 9 broken links remain** ([`docs-fix/after.txt`](docs-fix/after.txt)). I left them because they need a maintainer's decision, not a guess:

- `examples/queue-sandbox/` has a README describing 6 actors but **contains no code at all**.
- READMEs for `ai-agent-effect`, `turso` and `workflow-sdk` describe test files that don't exist.

To apply the patch to a Rivet checkout: `git am 0001-fix-example-readme-links.patch`

---

## Stack

TypeScript, RivetKit 3.1.2 (Actors, Workflows, SQLite, events), Node 22, Playwright (recording), ffmpeg.
