#!/usr/bin/env node
/**
 * city-snow — photograph and exercise snow play on /city.
 *
 *     node scripts/city-snow.mjs [outDir]
 *
 * Needs the dev server on 5184. Boots Christmas with full snow, then:
 * penguins up close, a snowball in flight, a palace at 40 and at 0 hp, the
 * sled run part way down, and the Vibe Ferry carrying the player off the
 * pier. Prints the HUD state and checks the ferry actually moved you.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-snow");
const W = Number(process.env.W ?? 1000);
const H = Math.round(W * 0.625);
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && !/WebSocket|ERR_TUNNEL|Failed to load/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub&holiday=christmas`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__citySnowPlay, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__cityDay(true); window.__citySnow(1); });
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
    await page.waitForTimeout(400);
  }
};
const X = -492, Z = -134, T = 4.4;
const step = (s) => process.env.ONLY ? process.env.ONLY.split(",").includes(s) : true;

if (step("penguins")) {
  console.log("· penguins up close, joining Ember at its mat");
  const g = await page.evaluate(() => window.__citySnowPlay.gate(2).toArray());
  await warp(g[0], T, g[2], [9, 0.35, 2.4]);
  await render(true);
  await page.waitForTimeout(6000);
  await shot("penguins-close");
  console.log("   hud", JSON.stringify(await page.evaluate(() => { const h = window.__citySnowPlay.hud(); return { f: h.faction, hp: h.hp, msg: h.msg, island: h.onIsland }; })));
}
if (step("throw")) {
  console.log("· snowball at the Glacier palace");
  const p = await page.evaluate(() => window.__citySnowPlay.palace(0).toArray());
  await warp(X - 6, T, Z, [14, 0.3, 1.57]);
  await render(true);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([x, z]) => window.__citySnowPlay.throwAt(x, 6, z), [p[0], p[2]]);
    await page.waitForTimeout(250);
  }
  await page.screenshot({ path: `${OUT}/throw.png`, timeout: 180000 });
  console.log("   balls in flight", await page.evaluate(() => window.__citySnowPlay.balls()));
  await page.waitForTimeout(4000);
  console.log("   hud", JSON.stringify(await page.evaluate(() => { const h = window.__citySnowPlay.hud(); return { hp: h.hp, pts: h.pts }; })));
  await render(false);
}
if (step("damage")) {
  console.log("· palace damage stages");
  const p = await page.evaluate(() => window.__citySnowPlay.palace(1).toArray());
  await page.evaluate(() => window.__citySnowPlay.damage(1, 60));
  // From the middle of the island, looking out at it.
  const yaw = Number(process.env.YAW ?? 2.6);
  await warp(X + (p[0] - X) * 0.35, T, Z + (p[2] - Z) * 0.35, [20, 0.45, yaw]);
  await shot("palace-40", 3500);
  await page.evaluate(() => window.__citySnowPlay.damage(1, 60));
  await shot("palace-fallen", 5000);
  console.log("   hud", JSON.stringify(await page.evaluate(() => { const h = window.__citySnowPlay.hud(); return { hp: h.hp, msg: h.msg }; })));
}
if (step("sled")) {
  console.log("· sled run");
  const s = await page.evaluate(() => window.__citySnowPlay.sledStart().toArray());
  await warp(s[0], T, s[2], [10, 0.4, 0.5]);
  await page.evaluate(() => window.__citySnowPlay.sled());
  await render(true);
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${OUT}/sled-${i}.png`, timeout: 180000 });
    console.log(`   → sled-${i}.png`, JSON.stringify(await page.evaluate(() => window.__cityDebug?.snapshot?.()?.player ?? null)));
  }
  await render(false);
}
if (step("ferry")) {
  console.log("· ferry");
  const b = await page.evaluate(() => window.__cityBay());
  await page.evaluate(() => window.__cityBay().seekFerry(0));
  await page.waitForTimeout(1500);
  const at = await page.evaluate(() => window.__cityBay().ferryAt());
  console.log("   ferry at", at.map((v) => v.toFixed(1)).join(","));
  await warp(at[0], 1.8, at[2], [22, 0.5, 0.9]);
  await render(true);
  await page.waitForTimeout(2000);
  console.log("   info", JSON.stringify(await page.evaluate(() => window.__cityBay().ferry)));
  await page.screenshot({ path: `${OUT}/ferry-0.png`, timeout: 180000 });
  await page.waitForTimeout(20000);
  const me = await page.evaluate(() => window.__cityDebug?.snapshot?.()?.player ?? null);
  const at2 = await page.evaluate(() => window.__cityBay().ferryAt());
  console.log("   me", JSON.stringify(me));
  console.log("   ferry later", at2.map((v) => v.toFixed(1)).join(","), "info", JSON.stringify(await page.evaluate(() => window.__cityBay().ferry)));
  await page.screenshot({ path: `${OUT}/ferry-1.png`, timeout: 180000 });
  await render(false);
  void b;
}
console.log(errors.length ? `errors:\n${[...new Set(errors)].slice(0, 30).join("\n")}` : "no page errors");
await browser.close();
