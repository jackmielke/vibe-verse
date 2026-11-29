#!/usr/bin/env node
/**
 * city-shops: check the Vibe City mini shops and the Penguin War.
 *
 *     node scripts/city-shops.mjs [outDir]
 *
 * Needs the dev server on 5184. Warps to every shop and checks you are at
 * its counter, buys a treat and a balloon, then buys a Penguin War Pack at
 * the Penguin Shop and waits for the penguins to knock each other out.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-shops");
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 625 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && !/WebSocket|ERR_TUNNEL|Failed to load/.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityShops, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const S = (f, a) => page.evaluate(f, a);
const shot = async (name, wait = 2500) => {
  await S(() => window.__cityCrash.render(true));
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`);
};
const shops = await S(() => window.__cityShops.list());
console.log("shops", JSON.stringify(shops));
for (const s of shops) {
  await S((id) => window.__cityShops.warp(id), s.id);
  await page.waitForTimeout(2500);
  const n = await S(() => window.__cityShops.near());
  const p = await S(() => window.__cityPos?.() ?? null);
  console.log(`· ${s.id}: near=${n} pos=${JSON.stringify(p)}`);
  if (process.env.SHOTS) await shot(`shop-${s.id}`, 4000);
}
await S(() => window.__cityShops.give(500));
console.log("buy icecream", await S(() => window.__cityShops.buy("harbour", "icecream")));
console.log("buy balloon", await S(() => window.__cityShops.buy("harbour", "balloon-sea")));
console.log("boosts", JSON.stringify(await S(() => window.__cityShops.boosts())));
await S(() => window.__cityShops.warp("penguins"));
await page.waitForTimeout(2000);
await shot("penguin-shop", 5000);
console.log("buy war pack", await S(() => window.__cityShops.buy("penguins", "egg-war")));
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(10000);
  const w = await S(() => window.__cityShops.war());
  console.log(`  t+${(i + 1) * 10}s`, JSON.stringify(w));
  if (i === 2) await shot("penguin-war", 3000);
  if (w.kos.reduce((a, b) => a + b, 0) >= 2) break;
}
await shot("penguin-war-late", 3000);
console.log("errors", errors.length ? errors.slice(0, 8) : "none");
await browser.close();
