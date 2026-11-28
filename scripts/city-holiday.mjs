#!/usr/bin/env node
/**
 * city-holiday — photograph Vibe Island's holidays and the Vibe Day Parade.
 *
 *     node scripts/city-holiday.mjs [outDir] [christmas|thanksgiving] [W]
 *
 * Needs a dev server on port 5184 (the hooks are dev-only). Shots: the island
 * dressed for the holiday, the town tree, the parade route from the kerb and
 * from above, a balloon close up and the marching band. The parade's position
 * is a pure function of the clock, so `__cityHoliday.seek(s)` puts the
 * procession wherever a shot wants it; under SwiftShader that is the only way
 * to frame a balloon.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-holiday");
const HOLIDAY = process.argv[3] ?? "christmas";
const W = Number(process.argv[4] ?? 1200);
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.625) } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && /shader|THREE|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=hub&holiday=${HOLIDAY}&parade`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__cityHoliday, null, { timeout: 300000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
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
const state = await page.evaluate(() => window.__cityHoliday.state());
console.log("state", JSON.stringify(state));
const IX = 330, IY = 120, IZ = -30;
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const want = (k) => !only || only.includes(k);

if (want("island")) {
  console.log("· the island");
  await warp(IX, IY + 0.4, IZ + 6, [20, 0.3, 0.2]);
  await shot("01-island");
}
if (want("town")) {
  console.log("· the town plaza");
  await warp(2, 0.2, 2, [26, 0.42, 0.8]);
  await shot("02-town");
}
// Put the head of the parade a little east of the plaza.
const units = await page.evaluate(() => window.__cityHoliday.units());
console.log("units", units.length, units.slice(0, 4).map((u) => `${u.kind}@${u.x.toFixed(0)}`).join(" "));
if (want("kerb")) {
  console.log("· from the kerb");
  await page.evaluate(() => window.__cityHoliday.seekTo("float", 0, -50, true));
  await warp(-28, 0.2, -18, [16, 0.16, 1.75]);
  await shot("03-kerb");
}
if (want("above")) {
  console.log("· from above");
  await page.evaluate(() => window.__cityHoliday.seekTo("float", 0, 0, true));
  const u = await page.evaluate(() => window.__cityHoliday.units().find((x) => x.kind === "float"));
  await warp(u.x, 0.2, -4, [70, 0.55, 0.9]);
  await shot("04-above");
}
if (want("band")) {
  console.log("· the band");
  await page.evaluate(() => window.__cityHoliday.seekTo("band", 0, -50, true));
  await warp(-36, 0.2, -20, [10, 0.14, Math.PI / 2]);
  await shot("05-band");
}
if (want("balloons")) {
  for (let i = 0; i < 6; i++) {
    const u = await page.evaluate((i) => { window.__cityHoliday.seekTo("balloon", i, -50, true); return window.__cityHoliday.units().filter((x) => x.kind === "balloon")[i]; }, i);
    if (!u) break;
    console.log(`· balloon ${i} ${u.name} at ${u.x.toFixed(0)}`);
    await warp(-14, 0.2, -20, [34, 0.1, Math.PI / 2]);
    await shot(`06-balloon-${i}`);
  }
}
if (want("menu")) {
  console.log("· the Holiday menu in God mode");
  await page.getByTestId("god-mode").click();
  await page.waitForTimeout(800);
  await shot("07-menu", 800);
}
console.log(errors.length ? `errors:\n${errors.join("\n")}` : "no shader or page errors");
await browser.close();
process.exit(errors.length ? 1 : 0);
