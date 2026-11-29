// Spray a few tags on the back of the Penguin Shop and photograph them.
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-graffiti";
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ ...(existsSync(exe) ? { executablePath: exe } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 625 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`${e}`));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityGraffiti, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__cityDay?.(true); window.__cityCrash.render(true); });
const X = Number(process.env.X ?? 141), Z = Number(process.env.Z ?? 180.2), YAW = Number(process.env.YAW ?? Math.PI);
for (let i = 0; i < 3; i++) { await page.evaluate(([x, z]) => window.__cityWarp(x, 0.2, z), [X, Z]); await page.waitForTimeout(500); }
await page.evaluate((y) => window.__cityGraffiti.face(y), YAW);
console.log("ahead", JSON.stringify(await page.evaluate(() => window.__cityGraffiti.ahead())));
const tags = [
  { text: "JACK", color: "#ff3d7f", style: "bubble" },
  { text: "VIBEZ", color: "#3fa4ff", style: "wild" },
  { text: "PENGU", color: "#ffd23f", style: "drip" },
];
for (const t of tags) console.log("spray", t.style, await page.evaluate((t) => { return window.__cityGraffiti.spray(t); }, t));
console.log("count", await page.evaluate(() => window.__cityGraffiti.count()));
await page.waitForTimeout(1000);
await page.evaluate((y) => window.__cityCam(7, 0.15, y), Number(process.env.CAMYAW ?? 0));
await page.waitForTimeout(5000);
await page.screenshot({ path: `${OUT}/tags.png` });
await page.waitForTimeout(1500);
console.log("pill", await page.locator("text=Tag this wall").count());
console.log("errors", errors.slice(0, 5));
await browser.close();
