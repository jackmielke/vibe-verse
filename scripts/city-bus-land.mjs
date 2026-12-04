#!/usr/bin/env node
/**
 * city-bus-land: drop onto the Party Bus's roof from the sky, ride it without
 * pressing anything, then light the jetpack and fly off.
 *
 *     node scripts/city-bus-land.mjs <outDir>
 *
 * Needs the dev server on 5184 (see city-bus.mjs). Frames through
 * `__cityDebug.snapshot()`; the bus is frozen for the drop so a slow
 * SwiftShader frame cannot carry it out from under you.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-bus-land";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
const page = await ctx.newPage();
page.setDefaultTimeout(400000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e.stack ?? e).slice(0, 500)); });
await page.addInitScript(() => localStorage.setItem("city.playerName", "Jack"));
await page.goto("http://127.0.0.1:5184/city?net=off&holiday=off&sky=sunset&spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityBus && !!window.__cityDebug?.teleport, null, { polling: 1000 });
await page.waitForTimeout(12000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const pos = () => page.evaluate(() => window.__cityDebug.player().map((v) => +v.toFixed(2)));
const bus = () => page.evaluate(() => window.__cityBus.state());

// 1. Drop from 8 m over the deck.
await page.evaluate(() => window.__cityBus.freeze(true));
const s = await bus();
await page.evaluate(([x, z]) => window.__cityDebug.teleport(x, 11, z - 0), [s.x, s.z]);
let landed = false;
for (let i = 0; i < 40 && !landed; i++) {
  await page.waitForTimeout(1000);
  landed = await page.evaluate(() => window.__cityBus.riding());
}
console.log("landed on the roof:", landed, "at", await pos(), "bus", s.x.toFixed(1), s.z.toFixed(1));
await page.waitForTimeout(3000);
await snap("01-landed");

// 2. Ride along with no button: let the clock run 15 s and check we moved with it.
await page.evaluate(() => window.__cityBus.freeze(false));
await page.evaluate(() => window.__cityBus.seek(15));
await page.waitForTimeout(8000);
const s2 = await bus();
const p2 = await pos();
console.log("after 15 s riding:", await page.evaluate(() => window.__cityBus.riding()), "player", p2, "bus", s2.x.toFixed(1), s2.z.toFixed(1), "gap", Math.hypot(p2[0] - s2.x, p2[2] - s2.z).toFixed(2));

// 3. Jetpack off: hold Space until we are not aboard.
await page.keyboard.down("Space");
let off = false;
for (let i = 0; i < 40 && !off; i++) {
  await page.waitForTimeout(700);
  off = !(await page.evaluate(() => window.__cityBus.riding()));
}
await page.waitForTimeout(1500);
await page.keyboard.up("Space");
console.log("flew off:", off, "at", await pos());
await page.waitForTimeout(2500);
await snap("02-flew-off");

// 4. Land again on purpose, then hop down over the rail by jumping sideways.
await page.evaluate(() => window.__cityBus.freeze(true));
const s3 = await bus();
await page.evaluate(([x, z]) => window.__cityDebug.teleport(x, 9, z), [s3.x, s3.z]);
let again = false;
for (let i = 0; i < 40 && !again; i++) { await page.waitForTimeout(1000); again = await page.evaluate(() => window.__cityBus.riding()); }
console.log("landed again:", again);
// Nudge yourself 1.5 m sideways while in the air: that is over the rail.
await page.keyboard.press("Space");
await page.waitForTimeout(300);
const pp = await pos();
const c = Math.cos(s3.yaw), sn = Math.sin(s3.yaw);
await page.evaluate(([x, y, z]) => { const p = window.__cityDebug.player(); window.__cityDebug.teleport(x, Math.max(y, p[1]), z); }, [pp[0] + c * 1.6, Math.max(pp[1], 4.2), pp[2] - sn * 1.6]);
let down = false;
for (let i = 0; i < 20 && !down; i++) { await page.waitForTimeout(1000); down = !(await page.evaluate(() => window.__cityBus.riding())); }
await page.waitForTimeout(4000);
console.log("jumped over the rail:", down, "now at", await pos());
await page.evaluate(() => window.__cityBus.freeze(false));
console.log("errors:", errors);
await browser.close();
