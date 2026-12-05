#!/usr/bin/env node
/**
 * city-sf-sky: check that /city's sky follows San Francisco's sun and fades
 * rather than cuts (src/city/sfClock.ts, src/city/skyFade.ts).
 *
 *     node scripts/city-sf-sky.mjs <outDir>
 *
 * Dev server on 5184. Prints what the clock put up on arrival, then shoots
 * sunrise (lit from the east), noon and sunset (over the sea), and three
 * frames through a day-to-sunset fade. Frames come from
 * `__cityDebug.snapshot()`: page.screenshot() is white under SwiftShader.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-sf-sky";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySkyClock && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(6000);
console.log("arrival", JSON.stringify(await page.evaluate(() => window.__citySkyClock.state())));
console.log("button", await page.evaluate(() => document.querySelector('[data-testid="sky-button"]')?.textContent + " | " + document.querySelector('[data-testid="sky-button"]')?.getAttribute("title")));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (eye, look, fov = 60) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
// Dec 5 2026, Pacific time.
const pst = (h, m = 0) => Date.UTC(2026, 11, 5, h + 8, m);
const WEST = [[-150, 30, 150], [-600, 40, 60], 60];
const EAST = [[-150, 30, 150], [400, 40, 60], 60];
const SKYLINE = [[-150, 30, 150], [40, 40, -60], 60];
for (const [name, ms, view] of [["sunrise-east", pst(7, 15), EAST], ["noon", pst(12), SKYLINE], ["sunset-west", pst(16, 45), WEST], ["night", pst(21), SKYLINE]]) {
  console.log(name, JSON.stringify(await page.evaluate((t) => window.__citySkyClock.at(t, 0), ms)));
  await shot(...view);
  await page.waitForTimeout(2500);
  await snap(name);
}
// Tonight's aurora: find a moment inside it, then shoot it after the lights creep in.
const auroraAt = await page.evaluate(() => {
  for (let t = Date.UTC(2026, 11, 6, 1); t < Date.UTC(2026, 11, 6, 16); t += 10 * 60_000) if (window.__citySkyClock.clock(t).look === "aurora") return t;
  return null;
});
console.log("aurora at", auroraAt && new Date(auroraAt).toISOString());
if (auroraAt) {
  await page.evaluate((t) => window.__citySkyClock.at(t, 0), auroraAt + 30 * 60_000);
  await shot([-150, 30, 150], [40, 80, -400], 70);
  await page.waitForTimeout(4000);
  await snap("aurora-north");
}
// A fade: noon cut, then the sunset arriving over 40 s of simulated time.
await page.evaluate((t) => window.__citySkyClock.at(t, 0), pst(12));
await shot(...WEST);
await page.waitForTimeout(2000);
await page.evaluate((t) => window.__citySkyClock.at(t, 40), pst(16, 45));
for (let i = 0; i < 4; i++) {
  const st = await page.evaluate(() => window.__citySkyClock.state());
  await snap(`fade-${i}`);
  console.log("fade", i, st.look, "progress", st.progress.toFixed(2));
  await page.waitForTimeout(11000);
}
await page.evaluate(() => window.__citySkyClock.follow());
await page.waitForTimeout(1500);
console.log("follow", JSON.stringify(await page.evaluate(() => window.__citySkyClock.state())));
await browser.close();
