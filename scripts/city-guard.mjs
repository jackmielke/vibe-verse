#!/usr/bin/env node
/**
 * city-guard — what the Glitch Guard costs and what it hides.
 *
 *     node scripts/city-guard.mjs <outDir> [high|balanced|low|lowest]
 *
 * For each view it writes `<view>-full.jpg` (size cull off) and
 * `<view>-guard.jpg` (the tier's cull on), plus the census numbers, so "did it
 * hide anything you can see" is a side-by-side rather than a feeling. Dev
 * server on 5184 (`npx vite --port 5184 --host 127.0.0.1`).
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-guard");
const TIER = process.argv[3] ?? "high";
const W = Number(process.env.W ?? 1200);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.625) } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && /shader|THREE|WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub&quality=${TIER}${process.env.Q ?? ""}`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityGuard && !!window.__cityWarp, null, { timeout: 300000 });
await page.waitForTimeout(10000);
await page.evaluate(() => window.__cityDay?.(true));
const views = JSON.parse(process.env.VIEWS ?? JSON.stringify([
  ["plaza", [2, 0.2, 2], [26, 0.42, 0.8]],
  ["plaza-far", [2, 0.2, 2], [120, 0.5, 0.8]],
  ["street", [-140, 0.2, -20], [8, 0.08, Math.PI / 2]],
  ["sky", [0, 0.2, 0], [300, 0.9, 0.8]],
]));
const save = (name, url) => writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
for (const [name, p, cam] of views) {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([p, cam]) => { window.__cityWarp(...p); window.__cityCam(...cam); }, [p, cam]);
    await page.waitForTimeout(800);
  }
  save(`${name}-full`, await page.evaluate(() => window.__cityGuard.shot(false)));
  save(`${name}-guard`, await page.evaluate(() => window.__cityGuard.shot(true)));
  const c = await page.evaluate(() => window.__cityDebug?.census?.());
  console.log(name, JSON.stringify(c ? { guard: c.guard, calls: c.info.calls, tris: c.info.triangles, programs: c.info.programs } : null));
}
console.log(errors.length ? `errors:\n${errors.join("\n")}` : "no shader or page errors");
await browser.close();
process.exit(errors.length ? 1 : 0);
