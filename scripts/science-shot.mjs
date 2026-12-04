import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/claude-0/shots";
const PLAN = JSON.parse(process.argv[3] ?? "[]");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(400000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { const t = m.text(); if (/error|shader|glb|gltf/i.test(t)) console.log("console", t.slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub&sky=" + (process.env.SKY ?? "day") + (process.env.Q ?? ""), { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFolk && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(6000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
for (const s of PLAN) {
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), s.at);
  await page.waitForTimeout(s.wait ?? 12000);
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), s.at);
  await page.evaluate(([d, p, y]) => window.__cityCam(d, p, y), s.cam);
  await page.waitForTimeout(4000);
  if (s.key) { await page.keyboard.press(s.key); await page.waitForTimeout(3000); }
  console.log(s.name, "folk near:", await page.evaluate(() => window.__cityFolk.near()?.id ?? window.__cityFolk.near()));
  await snap(s.name);
  if (s.key) { await page.keyboard.press("Escape"); await page.waitForTimeout(800); }
}
await browser.close();
