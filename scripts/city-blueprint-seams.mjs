#!/usr/bin/env node
/**
 * Look for places on Planet Blueprint where a room behind a doorway is not
 * drawn, so you see the empty inside of the ball instead (Jack, Dec 22 2026).
 *
 *   node scripts/city-blueprint-seams.mjs <dir>
 *
 * Stands you in and around every way into the First Garden and the Filing Room
 * with the camera a few metres behind, photographs each, and exits 1 if the
 * room beyond is hidden. Dev server on 5184 (BASE to change it).
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = process.argv[2] ?? "/tmp/blueprint-seams";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
page.setDefaultTimeout(300000);
await page.goto(`${process.env.BASE ?? "http://127.0.0.1:5184"}/city?spawn=blueprint&holiday=off&sky=day`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityBlueprint?.state().zone && window.__cityDebug?.snapshot && window.__cityLandmarks, null, { polling: 500 });
const frames = (n) => page.evaluate((k) => new Promise((res) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : res(null)); f(); }), n);
const C = [-520, 130, 120];
let bad = 0;
/** Feet and camera, metres out from the back wall of canyon i at s (minus is inside the doorway). */
const look = async (name, room, i, s, feet, eye, up = 0) => {
  const [p, e, l] = await page.evaluate(([i, s, feet, eye]) => {
    const B = window.__cityBlueprint, q = B.spot(i, s, 9), r = Math.hypot(q[0], q[2]), at = (d) => [(q[0] / r) * (r - 9 + d), q[1], (q[2] / r) * (r - 9 + d)];
    return [at(feet), at(eye), at(-25)];
  }, [i, s, feet, eye]);
  await page.evaluate((v) => window.__cityBlueprint.put(...v), [p[0], p[1] + 0.05 + up, p[2]]);
  await page.evaluate((v) => window.__cityLandmarks.shot(v), { eye: e.map((v, k) => v + C[k] + (k === 1 ? 2.4 + up : 0)), look: l.map((v, k) => v + C[k] + (k === 1 ? 2.4 : 0)), fov: 75 });
  await frames(3);
  const st = await page.evaluate(() => window.__cityBlueprint.state());
  writeFileSync(`${dir}/${name}.png`, Buffer.from((await page.evaluate(() => window.__cityDebug.snapshot())).split(",")[1], "base64"));
  if (!st[room]) bad++;
  console.log(st[room] ? "ok  " : "FAIL", name, `zone ${st.zone}, ${room} drawn: ${st[room]}`);
};
for (let i = 0; i < 3; i++) {
  await look(`gate-${i}`, "crown", i, 0.95, -1.5, 7);
  await look(`corridor-${i}`, "hall", i, 0.5, -4, 7);
}
await look("gate-far", "crown", 0, 0.95, 60, 64);
await look("corridor-far", "hall", 0, 0.5, 60, 64);
// The very ends of each canyon, for a floor that stops short.
for (let i = 0; i < 3; i++) for (const [n, s, e, l] of [["top", 0.945, 0.93, 0.995], ["prow", 0.05, 0.065, 0.004]]) {
  const v = await page.evaluate(([i, s, e, l]) => [window.__cityBlueprint.spot(i, s, 9), window.__cityBlueprint.spot(i, e, 10), window.__cityBlueprint.spot(i, l, 10)], [i, s, e, l]);
  await page.evaluate((p) => window.__cityBlueprint.put(p[0], p[1] + 0.05, p[2]), v[0]);
  await page.evaluate((o) => window.__cityLandmarks.shot(o), { eye: v[1].map((c, k) => c + C[k] + (k === 1 ? 4 : 0)), look: v[2].map((c, k) => c + C[k]), fov: 80 });
  await frames(3);
  writeFileSync(`${dir}/${n}-${i}.png`, Buffer.from((await page.evaluate(() => window.__cityDebug.snapshot())).split(",")[1], "base64"));
}
await browser.close();
console.log(bad ? `${bad} see through` : "all good");
process.exit(bad ? 1 : 0);
