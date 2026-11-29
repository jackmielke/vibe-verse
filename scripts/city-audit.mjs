#!/usr/bin/env node
/**
 * city-audit — photograph every corner of Vibe World from one boot.
 *
 *     node scripts/city-audit.mjs [outDir] [holiday] [W]
 *
 * Needs the dev server on 5184. VIEWS below is the list of places; ONLY=a,b
 * shoots a subset. Snow settles over ~15 s of sim time, so with a holiday of
 * christmas it forces full cover through __cityHoliday first.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-audit");
const HOLIDAY = process.argv[3] ?? "christmas";
const W = Number(process.argv[4] ?? 1100);
const H = Number(process.env.H ?? Math.round(W * 0.625));
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, ...(process.env.MOBILE ? { isMobile: true, hasTouch: true } : {}) });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=hub&holiday=${HOLIDAY}${process.env.EXTRA ?? ""}`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__cityHoliday, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate((night) => window.__cityDay(!night), !!process.env.NIGHT);
if (HOLIDAY === "christmas") await page.evaluate(() => window.__citySnow(1));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const shot = async (name, wait = 2500) => {
  await render(true);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`);
  await render(false);
};
const warp = async (x, y, z, cam) => {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([x, y, z, cam]) => { window.__cityWarp(x, y, z); if (cam) window.__cityCam(...cam); }, [x, y, z, cam]);
    await page.waitForTimeout(500);
  }
};
const IX = 330, IY = 120, IZ = -30;
const VIEWS = {
  // Standing inside a building with the camera high and steep frames its roof.
  plaza: [2, 0.2, 2, [30, 0.45, 0.8]],
  plazaTop: [0, 0.2, 0, [55, 1.4, 0]],
  rink: [2, 0.2, 2, [26, 0.6, 0.9]],
  arcade: [40, 0.2, 0, [46, 1.15, 0.4]],
  warehouse: [80, 0.2, 0, [50, 1.15, 0.4]],
  police: [-80, 0.2, 0, [50, 1.15, -0.4]],
  bowl: [160, 0.2, 80, [60, 1.0, 0.3]],
  kartgp: [-40, 0.2, 60, [30, 0.6, 0.6]],
  bridge: [-260, 11.5, -140, [45, 0.5, -1.0]],
  island: [IX, IY + 0.4, IZ, [60, 0.9, 0.2]],
  golf: [IX + 100, IY + 0.4, IZ, [55, 1.0, 0.5]],
  cape: [IX + 22, IY + 0.4, IZ + 90, [70, 0.8, 0]],
  // The bay: Penguin Point (bridge landing), its palaces and sled run, The
  // Rock on its own island, and the ferry pier.
  penguins: [-492, 4.4, -134, [95, 1.0, 0.4]],
  palace: [-492 - 14, 4.4, -134, [26, 0.45, -1.6]],
  sled: [-509, 4.4, -100, [30, 0.5, 0.6]],
  rock: [-340, 4.4, -300, [80, 0.75, 0.7]],
  pier: [-214, 1.7, -176, [40, 0.6, 0.9]],
};
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
for (const [name, [x, y, z, cam]] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  console.log(`· ${name}`);
  await warp(x, y, z, cam);
  await shot(name);
}
console.log(errors.length ? `errors:\n${[...new Set(errors)].slice(0, 30).join("\n")}` : "no page errors");
await browser.close();
