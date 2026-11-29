#!/usr/bin/env node
/**
 * city-flicker-sweep — depth-precision flicker around everything new.
 *
 *     node scripts/city-flicker-sweep.mjs <outDir>
 *
 * The same probe as `city-flicker.mjs` (render one frame twice with the near
 * plane nudged two parts in ten thousand; every pixel that changes is decided
 * by depth rounding, i.e. z-fighting), pointed at the arcade, the concert, the
 * landmarks, Cape Vibe and the Christmas/parade street instead of the plaza
 * from 700 m. Writes the worst pair of each view so the speckle can be found.
 * Dev server on 5184.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-flicker-sweep");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
page.setDefaultTimeout(300000);
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub&quality=high&holiday=christmas&parade`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityDebug?.snapshot && !!window.__cityArcade && !!window.__cityConcert, null, { timeout: 300000 });
await page.waitForTimeout(10000);
await page.evaluate(() => window.__cityDay?.(true));
const at = await page.evaluate(() => ({
  arcade: window.__cityArcade.entrance(),
  concert: window.__cityConcert.entrance(),
  launch: window.__cityLaunch?.entrance?.(),
  golf: window.__cityGolf?.entrance?.(),
}));
console.log("spots", JSON.stringify(at));
const views = [
  ["plaza-tree", [2, 0.2, 2], [40, 0.35, 0.8]],
  ["parade-street", [-60, 0.2, -16], [30, 0.2, Math.PI / 2]],
  ["arcade", at.arcade, [25, 0.3, 0.4]],
  ["arcade-far", at.arcade, [120, 0.5, 0.4]],
  ["concert", at.concert, [35, 0.35, 1.6]],
  ["concert-far", at.concert, [140, 0.55, 1.6]],
  ["district-high", [0, 0.2, 0], [400, 0.9, 0.6]],
];
if (at.launch) views.push(["cape-vibe", at.launch, [60, 0.35, 0.3]]);
for (const [name, p, cam] of views) {
  if (!p) continue;
  for (let i = 0; i < 4; i++) {
    await page.evaluate(([p, cam]) => { window.__cityWarp(p[0], p[1] + 0.2, p[2]); window.__cityCam(...cam); }, [p, cam]);
    await page.waitForTimeout(900);
  }
  const r = await page.evaluate(async () => {
    const near = window.__cityDebug.camPose().near;
    const load = (url) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = url; });
    const a = window.__cityDebug.snapshot(near);
    const b = window.__cityDebug.snapshot(near * 1.0002);
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const c = document.createElement("canvas");
    c.width = ia.width; c.height = ia.height;
    const x = c.getContext("2d");
    x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data;
    x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    const out = x.createImageData(c.width, c.height);
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
      const hit = d > 30;
      if (hit) n++;
      out.data[i] = hit ? 255 : da[i] * 0.4; out.data[i + 1] = hit ? 0 : da[i + 1] * 0.4; out.data[i + 2] = hit ? 0 : da[i + 2] * 0.4; out.data[i + 3] = 255;
    }
    x.putImageData(out, 0, 0);
    return { pct: (100 * n) / (c.width * c.height), near, map: c.toDataURL("image/jpeg", 0.8), frame: a };
  });
  writeFileSync(`${OUT}/${name}-map.jpg`, Buffer.from(r.map.split(",")[1], "base64"));
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.frame.split(",")[1], "base64"));
  console.log(`${name.padEnd(16)} ${r.pct.toFixed(3)}% of pixels decided by depth rounding (near ${r.near.toFixed(3)})`);
}
await browser.close();
