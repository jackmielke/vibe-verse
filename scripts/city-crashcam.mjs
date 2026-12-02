#!/usr/bin/env node
/**
 * city-crashcam: a jet crash plays out before you are put back.
 *
 *     node scripts/city-crashcam.mjs <outDir>
 *
 * Needs a dev server on 5184. Flies a jet low into the bay, then checks the
 * wreck holds the camera for a while (frames of the tumble and the boom),
 * the screen fades to black, and you come back on the carrier as it lifts.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-crashcam";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
const fail = [];
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityJets && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const J = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityJets[fn](...a), [fn, a]);
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) fail.push(what); };
const fade = () => page.evaluate(() => { const el = document.querySelector("[data-jet-fade]"); return el ? Number(el.style.opacity) : 0; });

await J("line", ["angel", "spearhead", "trident", "starwing", "nomad", "lancer"], [0, 0, 0, 0, 0, 0]);
await J("board", 0);
await page.waitForTimeout(1500);
await J("place", 320, 0.4, 700, 0, 70);
let st = await J("state");
for (let i = 0; i < 60 && !st.wrecked; i++) { await page.waitForTimeout(1000); st = await J("state"); }
check(st.wrecked, "crash starts a wreck instead of putting you back");
let shots = 0, maxT = 0, sawFade = 0;
for (let i = 0; i < 200 && st.wrecked; i++) {
  maxT = Math.max(maxT, st.wreckT);
  sawFade = Math.max(sawFade, await fade());
  if (shots < 4 && st.wreckT > shots * 1.1) await snap(`0${++shots}-wreck-${st.wreckT.toFixed(1)}`);
  await page.waitForTimeout(700);
  st = await J("state");
}
check(maxT > 3.5, `wreck played out (${maxT.toFixed(2)} s)`);
check(sawFade > 0.3, `screen faded (${sawFade.toFixed(2)})`);
check(!st.flying, "back on foot after");
await page.waitForTimeout(1500);
await snap("05-back");
let f = await fade();
for (let i = 0; i < 30 && f > 0; i++) { await page.waitForTimeout(700); f = await fade(); }
check(f === 0, "fade lifted");
await snap("06-lifted");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
