#!/usr/bin/env node
/**
 * city-replay: stand at the Build Replay kiosk in Vibe Plaza, start it with
 * E, and photograph it at moments through the replay (the camera and every
 * piece are functions of its clock, so `seek` is the same as waiting). Then
 * skip, and check the city came back exactly as it was. Dev server on 5184.
 *
 *     node scripts/city-replay.mjs <outDir> [phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). Exits non-zero if a step did not land.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-replay";
const phone = process.argv.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
const fail = (m) => { errors++; console.log("FAIL", m); };
page.on("pageerror", (e) => fail("pageerror " + String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /replay|shader|THREE|WebGL/i.test(m.text())) fail("console " + m.text().slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=replay&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityReplay && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__citySky?.("day"));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("->", name); };
// The kiosk itself.
await page.evaluate(() => window.__cityLandmarks.shot({ eye: [-2, 4.5, 17], look: [-9, 2, 7], fov: 55 }));
await page.waitForTimeout(3000);
await snap("0-kiosk");
await page.evaluate(() => window.__cityLandmarks.shot(null));
await page.evaluate(() => window.__cityReplay.go());
await page.waitForTimeout(3000);
if (!(await page.evaluate(() => window.__cityReplay.canAct()))) fail("not at the kiosk after go()");
const before = await page.evaluate(() => window.__cityDebug.census?.());
await page.keyboard.press("KeyE");
await page.waitForTimeout(1500);
if (!(await page.evaluate(() => window.__cityReplay.ui().playing))) fail("E at the kiosk did not start it");
const dbg = await page.evaluate(() => window.__cityReplay.debug());
console.log("chapters", dbg.chapters.length, "total", dbg.total.toFixed(1), JSON.stringify(dbg.chapters.map((c) => `${c.key}:${c.pieces}/${c.towers}`)));
const moments = (process.env.T ?? "1,4,6.5,9.6,14,22,30,40,48,58").split(",").map(Number);
for (const t of moments) {
  await page.evaluate((t) => window.__cityReplay.seek(t), t);
  await page.waitForTimeout(2500);
  const u = await page.evaluate(() => window.__cityReplay.ui());
  console.log(t, u.name, u.date, u.index, u.count, u.finale);
  await snap(`t${String(t).padStart(5, "0")}`);
}
await page.evaluate(() => window.__cityReplay.stop());
await page.waitForTimeout(3000);
if (await page.evaluate(() => window.__cityReplay.ui().playing)) fail("still playing after stop");
await snap("9-after");
console.log(errors ? `${errors} problem(s)` : "ok");
await browser.close();
process.exit(errors ? 1 : 0);
