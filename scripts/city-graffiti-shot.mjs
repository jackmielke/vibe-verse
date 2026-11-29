// Paint a few pieces on the back of the Penguin Shop, photograph them through
// the renderer, and photograph the paint studio itself (it is DOM, so a page
// screenshot shows it, unlike the WebGL canvas behind it).
//   node scripts/city-graffiti-shot.mjs [outDir]   (dev server on :5184)
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-graffiti";
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({ ...(existsSync(exe) ? { executablePath: exe } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`${e}`));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityGraffiti && !!window.__cityShops, null, { timeout: 300000, polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { window.__cityDay?.(true); window.__cityCrash.render(true); });
const X = Number(process.env.X ?? 141), Z = Number(process.env.Z ?? 180.2), YAW = Number(process.env.YAW ?? Math.PI);
for (let i = 0; i < 3; i++) { await page.evaluate(([x, z]) => window.__cityWarp(x, 0.2, z), [X, Z]); await page.waitForTimeout(500); }
await page.evaluate((y) => window.__cityGraffiti.face(y), YAW);
console.log("ahead", JSON.stringify(await page.evaluate(() => window.__cityGraffiti.ahead())));
await page.waitForTimeout(1500);
console.log("pill before can out (want 0)", await page.locator("[data-testid=paint-wall]").count());
console.log("broke spray (want false)", await page.evaluate(() => window.__cityGraffiti.spray({ text: "BROKE" })));
await page.evaluate(() => window.__cityShops.give(200));
const tags = [
  { text: "JACK", color: "#ff3d7f", style: "bubble", width: 2.2 },
  { text: "VIBEZ", color: "#3fa4ff", style: "wild", width: 1.4 },
  { text: "PENGU", color: "#ffd23f", style: "drip", width: 3.4 },
];
console.log("balance", await page.evaluate(() => window.__cityGraffiti.balance()));
for (const t of tags) console.log("spray", t.style, await page.evaluate(([t, y]) => (window.__cityGraffiti.face(y), window.__cityGraffiti.spray(t)), [t, YAW]));
console.log("count", await page.evaluate(() => window.__cityGraffiti.count()));
await page.evaluate(() => window.__cityGraffiti.canOut(true));
for (let i = 0; i < 6; i++) { await page.evaluate((y) => window.__cityGraffiti.face(y), YAW); await page.waitForTimeout(500); }
console.log("pill with can out (want 1)", await page.locator("[data-testid=paint-wall]").count());
await page.evaluate((y) => window.__cityCam?.(7, 0.15, y), Number(process.env.CAMYAW ?? 0));
await page.waitForTimeout(6000);
if (await page.evaluate(() => !!window.__cityDebug?.snapshot)) {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/wall.png`, Buffer.from(url.split(",")[1], "base64"));
}
// The studio: open it, draw a stroke, add letters, a stamp, and screenshot.
console.log("studio", await page.evaluate((y) => (window.__cityGraffiti.face(y), window.__cityGraffiti.studio()), YAW));
await page.waitForSelector("[data-testid=paint-studio]");
const box = await page.locator("[data-testid=paint-studio] canvas").boundingBox();
const drag = async (pts) => {
  await page.mouse.move(box.x + pts[0][0] * box.width, box.y + pts[0][1] * box.height);
  await page.mouse.down();
  for (const [x, y] of pts.slice(1)) await page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 8 });
  await page.mouse.up();
};
await page.getByRole("button", { name: /Letters/ }).click();
await page.getByRole("button", { name: "Add", exact: true }).click();
await page.getByRole("button", { name: /Spray/ }).first().click();
await page.getByLabel("Colour #3ee07a").click();
await drag([[0.05, 0.85], [0.3, 0.7], [0.5, 0.9], [0.95, 0.75]]);
await page.getByRole("button", { name: /Drips/ }).click();
await page.getByLabel("Colour #3fa4ff").click();
await drag([[0.1, 0.12], [0.5, 0.18], [0.9, 0.1]]);
await page.getByRole("button", { name: /Stamp/ }).click();
await drag([[0.88, 0.5]]);
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/studio.png` });
const before = await page.evaluate(() => window.__cityGraffiti.count());
await page.getByRole("button", { name: /Spray it on the wall/ }).click();
await page.waitForTimeout(800);
console.log("studio sprayed (count up by 1)", before, "→", await page.evaluate(() => window.__cityGraffiti.count()));
console.log("studio closed (want 0)", await page.locator("[data-testid=paint-studio]").count());
console.log("designs saved", await page.evaluate(() => JSON.parse(localStorage.getItem("vibe.city.paint.designs") ?? "[]").length));
await page.waitForTimeout(5000);
if (await page.evaluate(() => !!window.__cityDebug?.snapshot)) {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/wall-after.png`, Buffer.from(url.split(",")[1], "base64"));
}
console.log("errors", errors.slice(0, 5));
await browser.close();
