#!/usr/bin/env node
/**
 * city-opera-live: check the Vibe Opera House is audible, landable and busy.
 *
 *     node scripts/city-opera-live.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Shifts the page's wall clock so an aria is playing, then:
 *  - reads the hall's real output level (`__cityOpera.sound().meter`) in a
 *    seat and out on the steps,
 *  - photographs the soprano and the audience on their feet in the applause,
 *  - drops the player onto two sails and prints where they came to rest.
 * Exits non-zero if the hall is silent or a drop falls through a roof.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-opera-live";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
await page.addInitScript(() => {
  const real = Date.now.bind(Date);
  Date.now = () => real() + (window.__shift ?? 0);
});
let errors = 0;
let failed = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=opera&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityOpera && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };

/** Shift the clock so `key` is `into` seconds in (negative: into the applause before it). */
const cue = (key, into) => page.evaluate(async ({ key, into }) => {
  const prog = await import("/src/city/opera/programme.ts");
  window.__shift = 0;
  const now = Date.now() / 1000;
  const slots = prog.PIECES.map((p) => prog.APPLAUSE + prog.pieceSeconds(p));
  const cycle = slots.reduce((a, b) => a + b, 0);
  let start = 0;
  for (let i = 0; i < prog.PIECES.length; i++) {
    if (prog.PIECES[i].key === key) break;
    start += slots[i];
  }
  const want = start + prog.APPLAUSE + into;
  const t = ((now % cycle) + cycle) % cycle;
  window.__shift = (((want - t) % cycle) + cycle) % cycle * 1000;
  return prog.PIECES.map((p) => p.key);
}, { key, into });

const meter = async (label) => {
  let peak = 0;
  let s;
  for (let i = 0; i < 6; i++) {
    s = await page.evaluate(() => window.__cityOpera.sound());
    peak = Math.max(peak, s.meter);
    await page.waitForTimeout(500);
  }
  console.log(label, JSON.stringify({ level: +s.level.toFixed(3), peakRms: +peak.toFixed(4), blocked: s.blocked }));
  return peak;
};

console.log("pieces", await cue("habanera", 12));
console.log("roof boxes", await page.evaluate(() => window.__cityOpera.boxes()));
await page.evaluate(() => window.__cityOpera.spawn());
await page.waitForTimeout(4000);
console.log("ui", JSON.stringify(await page.evaluate(() => window.__cityOpera.ui())));
if ((await meter("hall")) < 0.002) { failed++; console.log("FAIL: the hall is silent"); }
await page.keyboard.press("KeyE");
await page.waitForTimeout(2500);
await snap("aria-seat");
await cue("lullaby", -5);
await page.waitForTimeout(2500);
await snap("applause-seat");
await page.keyboard.press("KeyE");
await page.waitForTimeout(1000);

// Out on the steps.
await cue("elise", 10);
const ent = await page.evaluate(() => window.__cityOpera.entrance());
await page.evaluate(([x, y, z]) => window.__cityOpera.goto(x, y, z + 8, 0), ent);
await page.waitForTimeout(3000);
// Outside, a SwiftShader frame of the whole harbour takes seconds and starves
// the scheduler's timer; real hardware does not. Pause drawing to listen.
await page.evaluate(() => window.__cityCrash?.render(false));
await page.waitForTimeout(2500);
const stepsPeak = await meter("steps");
await page.evaluate(() => window.__cityCrash?.render(true));
if (stepsPeak < 0.0005) { failed++; console.log("FAIL: silent on the steps"); }

// Drops onto the sails.
const drops = [
  ["east sail", [-60 + 11, 44, 262 - 8], 20],
  ["west sail", [-60 - 10, 50, 262 - 6], 20],
  ["restaurant", [-60 + 16, 22, 262 - 28], 7],
];
for (const [name, [x, y, z], above] of drops) {
  await page.evaluate(([x, y, z]) => window.__cityOpera.goto(x, y, z, Math.PI), [x, y, z]);
  let last = null;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(700);
    const p = await page.evaluate(() => window.__cityOpera.player());
    if (last && Math.abs(p[1] - last[1]) < 0.01) break;
    last = p;
  }
  const p = await page.evaluate(() => window.__cityOpera.player());
  const ok = p[1] > 4.5 + above;
  if (!ok) failed++;
  console.log(name, ok ? "landed" : "FELL THROUGH", p.map((v) => +v.toFixed(2)));
  await snap(`roof-${name.replace(/ /g, "-")}`);
}
console.log(errors ? `${errors} page errors` : "no page errors");
await browser.close();
process.exit(failed || errors ? 1 : 0);
