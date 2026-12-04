#!/usr/bin/env node
/**
 * city-snowwar — photograph the Snow War live event on /city.
 *
 *     node scripts/city-snowwar.mjs [outDir] [W]
 *
 * Needs a dev server on port 5184. The war runs off the wall clock, so
 * `__citySnowWar.seek("wave2")` jumps to any moment (it fast-forwards the
 * battle so far) instead of waiting twenty minutes. ONLY=a,b picks shots.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-snowwar");
const W = Number(process.argv[3] ?? 1280);
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.5625) } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && /shader|THREE|WebGL|snow/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=hub&snowwar=wave2`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__citySnowWar, null, { timeout: 300000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const shot = async (name, wait = 3000) => {
  await render(true);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`, JSON.stringify(await page.evaluate(() => { const d = window.__citySnowWar.debug(); return { phase: d.clock.phase, units: d.units.length, frost: d.frost, hp: d.fortressHp, outcome: d.outcome }; })));
  await render(false);
};
const warp = async (x, y, z, cam) => {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([x, y, z, cam]) => { window.__cityWarp(x, y, z); if (cam) window.__cityCam(...cam); }, [x, y, z, cam]);
    await page.waitForTimeout(500);
  }
};
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const want = (k) => !only || only.includes(k);
const seek = (w) => page.evaluate((w) => window.__citySnowWar.seek(w), w);
if (process.env.PEACE !== "0") await page.evaluate(() => window.__citySnowWar.peace(true));

// Camera yaw: the camera sits at the player + (sin yaw, cos yaw) * dist, so
// -PI/2 looks east up the street toward the Ice Fortress, +PI/2 looks west.
const E = -Math.PI / 2;
const Wd = Math.PI / 2;

if (want("overview")) {
  console.log("· the street from above, wave 2");
  await seek("wave2");
  await warp(95, 0.2, -20, [38, 0.5, E - 0.35]);
  await shot("01-overview");
}
if (want("squad")) {
  console.log("· the Frostwing marching");
  await seek("wave2");
  await page.waitForTimeout(1500);
  const u = await page.evaluate(() => window.__citySnowWar.debug().units);
  const lead = u.sort((a, b) => a.x - b.x)[0] ?? { x: 110, z: -20 };
  await warp(lead.x - 7, 0.2, -17.5, [3.5, 0.08, E - 0.55]);
  await shot("02-frostwing");
}
if (want("fort")) {
  console.log("· behind the first fort");
  await seek("wave2");
  await warp(97, 0.2, -16.5, [7, 0.25, E - 0.6]);
  await shot("03-fort");
}
if (want("fortress")) {
  console.log("· the Ice Fortress and the Admiral, wave 3");
  await seek("wave3");
  await warp(128, 0.2, -17, [5, 0.02, E - 0.5]);
  await shot("04-fortress");
}
if (want("sled")) {
  console.log("· on a snowmobile");
  await seek("battle");
  await warp(-12, 0.2, -23.2, [5, 0.2, Wd]);
  await page.evaluate(() => window.__citySnowWar.ride());
  await page.waitForTimeout(1500);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(6000);
  await page.keyboard.up("KeyW");
  await page.evaluate(() => window.__cityCam(6, 0.22, Math.PI / 2 + 0.6));
  await shot("05-snowmobile");
  console.log("   riding", JSON.stringify(await page.evaluate(() => window.__citySnowWar.debug().sleds)));
  await page.evaluate(() => window.__citySnowWar.ride());
}
if (want("depot")) {
  console.log("· the depot and the arch, warning");
  await seek("warning");
  await page.waitForTimeout(1500);
  await warp(-4, 0.2, -16, [14, 0.25, Math.PI * 0.85]);
  await shot("06-depot");
}
if (want("victory")) {
  console.log("· the fortress falls");
  await seek("wave3");
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__citySnowWar.hurtFortress(999));
  await warp(116, 0.2, -14.5, [8, 0.12, E - 0.45]);
  await page.waitForTimeout(2500);
  await shot("07-victory", 1500);
}
console.log(errors.length ? `errors:\n${errors.join("\n")}` : "no shader or page errors");
await browser.close();
process.exit(errors.length ? 1 : 0);
