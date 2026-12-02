#!/usr/bin/env node
/**
 * city-lookalikes: visit some of Vibe City's hidden lookalikes and locals,
 * open a chat with each and photograph it. Dev server on 5184.
 *
 *     node scripts/city-lookalikes.mjs <outDir> [id ...]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-lookalikes";
const IDS = process.argv.slice(3).length ? process.argv.slice(3) : ["wader", "gandolf", "bulk", "rex", "local-dana"];
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
await page.goto("http://127.0.0.1:5184/city?spawn=hub&sky=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFolk && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
for (const id of IDS) {
  const at = async () => (await page.evaluate(() => window.__cityFolk.where())).find((p) => p.id === id);
  let p = await at();
  if (!p) { console.log("no such person", id); continue; }
  await page.evaluate(([x, y, z]) => window.__cityWarp(x + 2.2, y + 1, z + 2.2), [p.x, p.y, p.z]);
  await page.waitForTimeout(15000); // body build + GLB fetch under SwiftShader
  p = await at();
  await page.evaluate(([x, y, z]) => window.__cityWarp(x + 2, y + 1, z + 2), [p.x, p.y, p.z]);
  await page.waitForTimeout(3000);
  console.log(id, "near:", await page.evaluate(() => window.__cityFolk.near()));
  await page.evaluate(() => window.__cityCam(6.5, 0.2, Math.PI * 0.75));
  await page.keyboard.press("KeyT");
  await page.waitForTimeout(4000);
  const panel = await page.evaluate(() => [...document.querySelectorAll("form")].map((f) => f.parentElement?.innerText).join(" | "));
  console.log("  panel:", panel.replace(/\s+/g, " ").slice(0, 220));
  await snap(id);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
}
await browser.close();
