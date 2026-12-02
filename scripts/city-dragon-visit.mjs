#!/usr/bin/env node
/**
 * city-dragon-visit: the dragon perched on the carrier's bow.
 *
 *     node scripts/city-dragon-visit.mjs <outDir>
 *
 * Needs a dev server on 5184. Opens /city?dragon (a visit starts now), walks
 * up to it on the deck, checks the ride prompt, rides it (it must take off
 * from the deck, not the island's height), gets off, and checks you land
 * back on the deck. Also photographs it flying in over the city.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-dragon-visit";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
const fail = [];
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub&dragon", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityDragon && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (eye, look, fov = 55) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) fail.push(what); };
const D = (fn) => page.evaluate((fn) => window.__cityDragon[fn](), fn);
check((await D("where")) === "carrier", "?dragon starts a visit");
const p = await D("pos");
console.log("dragon at", p.map(Math.round));
await shot([p[0] + 18, p[1] + 6, p[2] + 22], [p[0], p[1], p[2]], 50);
await page.waitForTimeout(3500);
await snap("01-on-the-bow");
await page.evaluate(() => window.__cityLandmarks.shot(null));
await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [p[0] + 4, 16.5, p[2] + 5]);
await page.waitForTimeout(4000);
const prompt = await page.evaluate(() => document.body.innerText.includes("Ride the dragon"));
check(prompt, "ride prompt next to it");
await snap("02-walk-up");
await page.keyboard.press("KeyF");
await page.waitForTimeout(3000);
const pos = await page.evaluate(() => window.__cityPos?.() ?? null);
console.log("riding at", JSON.stringify(pos));
check(pos && pos.p[1] < 60, "takes off from the deck, not the island's height");
await snap("03-riding");
await page.keyboard.press("KeyF");
await page.waitForTimeout(3000);
const off = await page.evaluate(() => window.__cityPos?.() ?? null);
console.log("got off at", JSON.stringify(off));
check(off && off.p[2] > 500 && off.p[1] < 30, "back on the deck after");
// Flying in: a few seconds into the next visit.
await page.evaluate(() => window.__cityDragon.seek(Math.floor(Date.now() / 1000 / 720) * 720 + 720 + 14));
await page.waitForTimeout(1500);
const q = await D("pos");
console.log("mid-flight at", q.map(Math.round), await D("where"));
await shot([q[0] + 40, q[1] - 10, q[2] + 60], q, 55);
await page.waitForTimeout(3000);
await snap("04-flying-in");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
