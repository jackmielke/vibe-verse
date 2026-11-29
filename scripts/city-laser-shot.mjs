// Photograph the Comet Ray and Star Lance in hand, firing.
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-laser";
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ ...(existsSync(exe) ? { executablePath: exe } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 625 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`${e}`));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityMayhem, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(30000);
await page.evaluate(() => { window.__cityDay?.(true); window.__cityCrash.render(true); });
for (const g of ["glock", "rifle"]) {
  await page.evaluate((g) => { window.__cityMayhem.give(g); window.__cityCam(3.2, 0.12, 2.4); }, g);
  await page.waitForTimeout(3000);
  await page.keyboard.down("KeyR");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${g}.png` });
  await page.keyboard.up("KeyR");
  console.log("shot", g);
}
console.log("errors", errors.slice(0, 5));
await browser.close();
