#!/usr/bin/env node
/**
 * city-bench: sit on a bench in Vibe City and photograph it.
 *
 *     node scripts/city-bench.mjs <outDir> [index ...]
 *
 * Indexes are into `__cityBenches.list()` (0 to 3 are the gallery's, then the
 * park's, then the ashram's zen garden bench); default 0 and 4. For each: walk
 * up beside it, press E, check the pill says Stand up, photograph from behind
 * and from the side, then walk off and check you stood up.
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-bench";
const PICK = process.argv.slice(3).map(Number);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=gallery&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityDebug?.snapshot && !!window.__cityBenches, null, { polling: 1000 });
await page.waitForTimeout(15000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (n) => { const u = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${n}.png`, Buffer.from(u.split(",")[1], "base64")); console.log("->", n); };
const pill = () => page.evaluate(() => document.querySelector("[data-bench-pill]")?.textContent ?? null);
const benches = await page.evaluate(() => window.__cityBenches.list());
console.log(benches.length, "benches");
for (const i of PICK.length ? PICK : [0, 4]) {
  const b = benches[i];
  // Stand just in front of it.
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const out = b.depth + 0.6;
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [b.x + fx * out, b.top - 0.3, b.z + fz * out]);
  await page.evaluate((y) => window.__cityCam(3.5, 0.25, y), b.yaw + Math.PI);
  await page.waitForTimeout(7000);
  const near = await pill();
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(10000);
  const seated = await pill();
  const pos = await page.evaluate(() => window.__cityPos().p);
  console.log(`bench ${i}: near=${near} seated=${seated} pos=${JSON.stringify(pos)}`);
  if (!/Sit/.test(near ?? "") || !/Stand/.test(seated ?? "")) bad++;
  await snap(`bench-${i}-back`);
  await page.evaluate((y) => window.__cityCam(3.2, 0.12, y), b.yaw + Math.PI / 2);
  await page.waitForTimeout(5000);
  await snap(`bench-${i}-side`);
  await page.evaluate((y) => window.__cityCam(3.2, 0.15, y), b.yaw);
  await page.waitForTimeout(5000);
  await snap(`bench-${i}-front`);
  await page.keyboard.down("KeyS"); await page.waitForTimeout(5000); await page.keyboard.up("KeyS");
  await page.waitForTimeout(3000);
  const after = await pill();
  console.log(`  after walking: ${after}`);
  if (/Stand/.test(after ?? "")) bad++;
}
await browser.close();
process.exit(bad ? 1 : 0);
