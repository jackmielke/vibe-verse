#!/usr/bin/env node
/**
 * city-dogfight: the Rascals.
 *
 *     node scripts/city-dogfight.mjs <outDir>
 *
 * Needs a dev server on 5184. Boards a jet, puts it over the bay, presses G,
 * checks three Rascals appear and close in and the HUD pill shows, then
 * flies straight and level until they either shoot it down (which must end
 * in the crash cinematic) or time runs out.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-dogfight";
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
await J("board", 0);
await page.waitForTimeout(1500);
await J("place", 250, 90, 950, Math.PI, 55);
await page.waitForTimeout(1000);
await page.keyboard.press("KeyG");
await page.waitForTimeout(1500);
let d = await J("dogfight");
check(d.on && d.rascals.filter((r) => r.alive).length === 3, `three Rascals called in ${JSON.stringify(d.rascals.map((r) => r.pos.map(Math.round)))}`);
check(await page.evaluate(() => !!document.querySelector("[data-dogfight]")), "dogfight pill on screen");
await snap("01-called");
let shots = 1, wrecked = false;
for (let i = 0; i < 60; i++) {
  await page.waitForTimeout(1000);
  d = await J("dogfight");
  const st = await J("state");
  if (st.wrecked) { wrecked = true; break; }
  if (!d.on) break;
  if (i % 12 === 6 && shots < 5) await snap(`0${++shots}-fight-hp${d.hp}`);
}
console.log("end:", JSON.stringify({ on: d.on, hp: d.hp, wrecked }));
check(d.hp < 5, "the Rascals landed hits");
if (d.hp === 0) check(wrecked, "shot down plays the crash");
await page.waitForTimeout(1500);
await snap("09-end");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
