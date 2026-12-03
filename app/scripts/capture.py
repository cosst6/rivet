"""Record the dashboard while scripts/crash-test.sh kills and restarts the server.
Usage: python scripts/capture.py  (needs: pip install playwright; playwright install chromium)"""
import os, shutil, subprocess, time
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
OUT = APP.parent / "media"; OUT.mkdir(exist_ok=True)
RUN = "demo-" + str(int(time.time()))
env = {**os.environ, "RUN": RUN, "KILL_AT": "16", "DOWN_FOR": "7"}
test = subprocess.Popen(["./scripts/crash-test.sh"], cwd=APP, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1100, "height": 900}, record_video_dir=str(OUT / "_v"), record_video_size={"width": 1100, "height": 900})
    pg = ctx.new_page()
    for _ in range(60):  # wait for the dashboard process
        try:
            pg.goto(f"http://127.0.0.1:3000/?run={RUN}"); break
        except Exception:
            time.sleep(1)
    shot = {"running": False, "down": False}
    t0 = time.time()
    while time.time() - t0 < 300:
        txt = pg.inner_text("#srv")
        done = pg.inner_text("#done")
        if not shot["running"] and done.startswith("1") and "/" in done and int(done.split("/")[0]) >= 10:
            pg.screenshot(path=str(OUT / "1-running.png")); shot["running"] = True
        if shot["running"] and not shot["down"] and "down" in txt:
            time.sleep(1.5); pg.screenshot(path=str(OUT / "2-server-killed.png")); shot["down"] = True
        if "completed" in txt:
            time.sleep(2); pg.screenshot(path=str(OUT / "3-resumed-and-finished.png")); break
        time.sleep(0.5)
    video = pg.video.path(); ctx.close(); b.close()
shutil.move(video, OUT / "demo.webm"); shutil.rmtree(OUT / "_v", ignore_errors=True)
print(test.communicate()[0])
