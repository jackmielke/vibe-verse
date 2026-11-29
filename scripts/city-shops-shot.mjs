// Photograph the Penguin Shop from a few camera yaws, with a brawl in front.
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-shops";
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ ...(existsSync(exe) ? { executablePath: exe } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 625 } });
page.setDefaultTimeout(240000);
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityShops, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__cityDay?.(true); window.__cityShops.warp("penguins"); });
await page.waitForTimeout(1500);
await page.evaluate(() => { for (let i = 0; i < 4; i++) { window.__cityShops.hatchAt(0, 134 + i * 1.5, 164); window.__cityShops.hatchAt(2, 134 + i * 1.5, 158); } });
await page.evaluate(() => window.__cityCrash.render(true));
await page.waitForTimeout(25000);
for (const yaw of (process.env.YAWS ?? "0,3.14").split(",").map(Number)) {
  await page.evaluate((y) => window.__cityCam(16, 0.32, y), yaw);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/yaw-${yaw}.png` });
  console.log("shot", yaw, JSON.stringify(await page.evaluate(() => window.__cityShops.war())));
}
await browser.close();
