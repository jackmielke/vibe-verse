#!/usr/bin/env node
/**
 * Photograph Snowline (/snowline) and prove its events can be finished.
 *
 *   node scripts/ski-shot.mjs <dir> [views|run|phone] [baseUrl]
 *
 * Under SwiftShader the page draws well under a frame a second, so nothing
 * here waits on the wall clock: `__ski.settle(s, auto)` steps the game (with
 * the autopilot that the bots ride), and `__ski.snapshot()` reads the frame.
 * `run` skis all three races on the autopilot and fails if one does not
 * finish. Exits non-zero on a page error or a shader error.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/tmp/ski-shots";
const mode = process.argv[3] ?? "views";
const base = process.argv[4] ?? "http://127.0.0.1:5190";
mkdirSync(dir, { recursive: true });

const phone = mode === "phone";
const card = mode === "card";
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext(phone
  ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }
  : card ? { viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) errors.push(m.text()); });

async function open(q) {
  await page.goto(`${base}/snowline?go&${q}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__ski, null, { timeout: 240000 });
}
async function shot(name, { hud = false } = {}) {
  if (hud) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(dir, `${name}-page.png`) });
  }
  const data = await page.evaluate(() => window.__ski.snapshot(0.9));
  writeFileSync(join(dir, `${name}.jpg`), Buffer.from(data.split(",")[1], "base64"));
  console.log("wrote", name);
}
const settle = (s, auto = false) => page.evaluate(([s, a]) => window.__ski.settle(s, a), [s, auto]);
const state = () => page.evaluate(() => window.__ski.state());

let failed = false;
if (mode === "views" || mode === "phone") {
  await open("event=downhill&sky=bluebird");
  await settle(0.5);
  await shot("01-start-gate");
  await settle(9, true);
  await shot("02-downhill-top");
  await settle(10, true);
  await shot("03-downhill-wall");
  console.log("state", JSON.stringify(await state()), JSON.stringify(await page.evaluate(() => window.__ski.info())));
  await page.evaluate(() => window.__ski.start("slalom"));
  await settle(14, true);
  await shot("04-slalom-gates");
  await page.evaluate(() => window.__ski.start("park"));
  await settle(3.4, true);
  for (let i = 0; i < 40; i++) {
    const st = await state();
    if (!st.grounded) break;
    await settle(0.1, true);
  }
  await settle(0.5, true);
  await shot("05-park-air");
  await page.evaluate(() => { window.__ski.sky("golden"); window.__ski.start("free"); });
  await settle(6, true);
  await shot("06-golden-free");
  await page.evaluate(() => { window.__ski.sky("night"); window.__ski.place(0, 1480); });
  await settle(4, true);
  await shot("07-night-finish");
  await page.evaluate(() => { window.__ski.sky("powder"); window.__ski.liftNow(); window.__ski.liftSeek(500); });
  await settle(2);
  await shot("08-powder-lift", { hud: true });
}
if (card) {
  // Candidates for the hub card: a carve through the gates, and air in the park.
  await open("event=slalom&sky=bluebird&shot");
  for (const t of [11, 1.5, 1.5]) { await settle(t, true); await shot(`card-slalom-${t}`); }
  await page.evaluate(() => { window.__ski.sky("golden"); window.__ski.start("park"); });
  await settle(3.4, true);
  for (let i = 0; i < 40; i++) { if (!(await state()).grounded) break; await settle(0.1, true); }
  for (const t of [0.3, 0.4, 0.4]) { await settle(t, true); await shot(`card-park-${t}-${Date.now() % 1000}`); }
}
if (mode === "run") {
  await open("event=downhill");
  for (const ev of ["downhill", "slalom", "park"]) {
    await page.evaluate((e) => window.__ski.start(e), ev);
    let st;
    for (let i = 0; i < 40; i++) {
      await settle(5, true);
      st = await state();
      if (st.phase === "done") break;
    }
    console.log(ev, st.phase, st.results ? `${st.results.display} medal ${st.results.medal} ${st.results.lines.join(" | ")}` : "", "missed", st.missed);
    if (st.phase !== "done") { failed = true; console.error(`${ev} did not finish`); }
  }
  await shot("run-finish", { hud: true });
}
if (errors.length) { console.error("errors:\n" + errors.join("\n")); failed = true; }
await browser.close();
process.exit(failed ? 1 : 0);
