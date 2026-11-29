import { chromium } from "playwright";
const W = Number(process.env.W ?? 1200);
const BASE = `http://127.0.0.1:5184`;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.625) } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=hub${process.env.Q ?? ""}`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityDebug?.census && !!window.__cityWarp, null, { timeout: 300000 });
await page.waitForTimeout(10000);
await page.evaluate(() => window.__cityDay?.(true));
const views = JSON.parse(process.env.VIEWS ?? JSON.stringify([
  ["plaza", [2, 0.2, 2], [26, 0.42, 0.8]],
  ["plaza-far", [2, 0.2, 2], [120, 0.5, 0.8]],
  ["street-long", [-140, 0.2, -20], [8, 0.08, Math.PI / 2]],
  ["sky", [0, 0.2, 0], [300, 0.9, 0.8]],
]));
for (const [name, p, cam] of views) {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([p, cam]) => { window.__cityWarp(...p); window.__cityCam(...cam); }, [p, cam]);
    await page.waitForTimeout(800);
  }
  const c = await page.evaluate(() => window.__cityDebug.census());
  console.log(`\n=== ${name}`, JSON.stringify({ ...c, top: undefined, heavy: undefined }));
  for (const h of c.heavy ?? []) console.log("   heavy", JSON.stringify(h));
  for (const [k, g] of c.top.slice(0, Number(process.env.TOP ?? 14))) console.log("  ", k.padEnd(34), JSON.stringify(g));
}
console.log(errors.length ? errors.join("\n") : "no errors");
await browser.close();
