#!/usr/bin/env node
/**
 * Photograph Glowtide (/glowtide) and prove a run can be played.
 *
 *   node scripts/glowtide-shot.mjs <dir> [views|phone|card] [baseUrl]
 *
 * Under SwiftShader the page draws well under a frame a second, so nothing
 * here waits on the wall clock: `__glowtide.settle(s)` rides the autopilot
 * without drawing, `.shot(kind)` forces a camera, `.snapshot()` reads the
 * frame. Exits non-zero on a page error, a shader error, or a ride that
 * passes no rings.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/tmp/glowtide-shots";
const mode = process.argv[3] ?? "views";
const base = process.argv[4] ?? "http://127.0.0.1:5191";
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
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE|program/i.test(m.text())) errors.push(m.text()); });

const q = process.env.Q ?? "";
await page.goto(`${base}/glowtide?go&${q}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__glowtide, null, { timeout: 240000 });
await page.evaluate(() => window.__glowtide.pause(true));

async function shot(name, { hud = false } = {}) {
  if (hud) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(dir, `${name}-page.png`) });
  }
  const data = await page.evaluate(() => window.__glowtide.snapshot(0.9));
  writeFileSync(join(dir, `${name}.jpg`), Buffer.from(data.split(",")[1], "base64"));
  console.log("wrote", name);
}
const settle = (s, auto = true) => page.evaluate(([s, a]) => window.__glowtide.settle(s, a), [s, auto]);
const setShot = (k) => page.evaluate((k) => window.__glowtide.shot(k), k);
const state = () => page.evaluate(() => window.__glowtide.state());

// Give the character's GLB a moment to arrive.
for (let i = 0; i < 60 && !(await state()).rig; i++) await page.waitForTimeout(1000);

await settle(1.5);
await shot("01-chase", { hud: true });
// Ride until the next ring is a high one, then catch the breach in the side camera.
let st = await state();
for (let i = 0; i < 40; i++) {
  st = await settle(0.5);
  if (st.rider.air && st.rider.vy > 3) break;
}
await setShot("breach");
await settle(0.25);
await shot("02-breach");
await settle(8);
await setShot("skim");
await settle(0.4);
await shot("03-skim");
await settle(6);
await setShot("ringback");
await settle(0.6);
await shot("04-ringback");
await settle(5);
await setShot("chase");
await shot("05-chase-later");
st = await state();
console.log("state", JSON.stringify({ t: st.t, rings: st.rings, score: st.score, rig: st.rig, skeleton: st.skeleton }));
if (st.rings < 3) { console.error("rode past no rings"); errors.push("no rings"); }

await browser.close();
if (errors.length) { console.error("errors:\n" + errors.join("\n")); process.exit(1); }
