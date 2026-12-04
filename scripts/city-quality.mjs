#!/usr/bin/env node
/**
 * city-quality — before/after frames and frame cost for the visual quality pass.
 *
 *     node scripts/city-quality.mjs <outDir> [W]
 *
 * Needs the dev server on 5184. ONLY=a,b shoots a subset, MOBILE=1 uses a
 * phone viewport, Q=&quality=low pins a Glitch Guard tier. Prints the census
 * (draw calls, triangles, programs, geometries, textures) per view and the
 * JS heap at the end.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-quality");
const W = Number(process.argv[3] ?? (process.env.MOBILE ? 390 : 1100));
const H = Number(process.env.H ?? (process.env.MOBILE ? 844 : Math.round(W * 0.625)));
const BASE = `http://127.0.0.1:${Number(process.env.PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--enable-precise-memory-info"],
});
const page = await browser.newPage({
  viewport: { width: W, height: H },
  ...(process.env.MOBILE ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}),
});
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=hub&holiday=none${process.env.Q ?? ""}`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityDebug?.census && !!window.__cityWarp && !!window.__cityCrash, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(10000);
await page.evaluate(() => window.__cityDay?.(true));
const VIEWS = {
  zooShore: [262, 1.8, -160, [40, 0.32, -1.2]],
  zooAir: [300, 1.8, -160, [120, 0.9, -0.6]],
  zooGround: [280, 1.8, -150, [9, 0.18, 2.4]],
  park: [-160, 0.2, 160, [10, 0.22, 0.6]],
  parkPlaza: [0, 0.2, 40, [12, 0.3, 2.2]],
  ashram: [140, 2.0, 240, [32, 0.4, 0.4]],
  ashramLawn: [124, 2.0, 238, [8, 0.2, 1.0]],
  placida: [150, 5.2, -385, [10, 0.22, 0.4]],
  rock: [-322, 4.4, -300, [10, 0.22, -1.6]],
  airportLawn: [-80, 42.4, -470, [10, 0.22, 3.0]],
  circus: [262, 3.0, 112, [10, 0.24, 2.6]],
  circusAir: [285, 3.0, 100, [110, 0.9, -0.4]],
  skyIsland: [-240, 85.2, -20, [10, 0.25, 0.8]],
  airport: [-136, 42.4, -366, [200, 0.7, 0.0]],
  plaza: [2, 0.2, 2, [30, 0.45, 0.8]],
};
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const report = {};
for (const [name, [x, y, z, cam]] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  for (let i = 0; i < 4; i++) {
    await page.evaluate(([x, y, z, cam]) => { window.__cityWarp(x, y, z); window.__cityCam(...cam); }, [x, y, z, cam]);
    await page.waitForTimeout(700);
  }
  // Grass streams in a few cells a frame; give it frames to arrive.
  await page.waitForTimeout(Number(process.env.SETTLE ?? 4000));
  const c = await page.evaluate(() => window.__cityDebug.census());
  const lawns = await page.evaluate(() => window.__cityLawns?.debug?.() ?? null);
  const t0 = Date.now();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const ms = Date.now() - t0;
  report[name] = { ...c.info, frame2ms: ms, lawns };
  console.log(name, JSON.stringify(report[name]));
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
}
const mem = await page.evaluate(() => performance.memory ? { usedMB: Math.round(performance.memory.usedJSHeapSize / 1e6), totalMB: Math.round(performance.memory.totalJSHeapSize / 1e6) } : null);
report.memory = mem;
console.log("memory", JSON.stringify(mem));
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
console.log(errors.length ? `errors:\n${[...new Set(errors)].slice(0, 20).join("\n")}` : "no page errors");
await browser.close();
