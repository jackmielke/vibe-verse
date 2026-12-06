#!/usr/bin/env node
/**
 * city-livemap — two players on the `local` transport, one browser context:
 * checks the minimap shows the other player, the full map lists them, and
 * "Go" lands you beside them.
 *
 *     node scripts/city-livemap.mjs [outDir]
 */
import { chromium, devices } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-livemap");
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const phone = process.env.PHONE === "1";
const ctx = await browser.newContext(phone ? { ...devices["iPhone 13"] } : { viewport: { width: Number(process.env.W ?? 1280), height: 800 } });
const open = async (name, spawn) => {
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  page.on("pageerror", (e) => console.log(`[${name}] pageerror`, e.message.slice(0, 160)));
  await page.addInitScript((n) => localStorage.setItem("city.playerName", n), name);
  await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto(`${BASE}/city?spawn=${spawn}&net=local&holiday=off`, { waitUntil: "domcontentloaded", timeout: 300000 });
  await page.waitForFunction(() => !!window.__cityWarp, null, { timeout: 300000 });
  return page;
};
let bad = 0;
const a = await open("Jack", "chinatown");
const b = await open("Kai", "market");
// Kai stands about 90 m east of Jack on the ground.
await b.evaluate(() => window.__cityWarp(-20, 1, -60));
await a.evaluate(() => window.__cityWarp(-60, 1, -20));
await a.waitForSelector('[data-testid="live-minimap"]', { timeout: 300000 });
// Let a few packets cross (SwiftShader frames are slow).
await a.waitForFunction(() => (document.querySelector('[data-testid="live-minimap"]')?.getAttribute("aria-label") ?? "").includes(" 1 other"), null, { timeout: 240000 }).catch(() => { console.log("minimap never counted Kai"); bad++; });
await a.screenshot({ path: `${OUT}/01-minimap.png`, ...(process.env.FULL ? {} : { clip: { x: 0, y: 40, width: 300, height: 300 } }) });
await a.bringToFront();
await a.keyboard.press("KeyM");
await a.waitForSelector('[data-testid="live-map"]');
await a.waitForTimeout(3000);
await a.screenshot({ path: `${OUT}/02-full-map.png` });
const listed = await a.locator('[data-testid="live-map"] aside').innerText();
console.log("player list:\n" + listed);
if (!/Kai/.test(listed)) { console.log("Kai missing from the list"); bad++; }
await a.getByTitle("Go to them").first().click();
await a.waitForTimeout(4000);
const where = await a.evaluate(() => window.__cityNet?.stats?.());
console.log("net stats after:", JSON.stringify(where));
const r = await a.evaluate(() => ({ me: window.__cityLiveMap.me(), kai: window.__cityLiveMap.peers()[0] }));
const gap = r.kai ? Math.hypot(r.me.x - r.kai.x, r.me.z - r.kai.z) : Infinity;
console.log(`after Go: ${gap.toFixed(1)} m from Kai`);
if (!(gap < 8)) bad++;
console.log(bad ? `FAIL ${bad}` : "ok");
await browser.close();
process.exit(bad ? 1 : 0);
