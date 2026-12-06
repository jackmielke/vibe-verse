#!/usr/bin/env node
/**
 * city-cntower — photograph the CN Tower in Vibe City and do what a visitor
 * does: ride a car to the main pod, stand on the Glass Floor, go out on the
 * EdgeWalk, take the SkyPod lift, look through the binoculars.
 *
 *     node scripts/city-cntower.mjs <outDir> [--night]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Frames come from `__cityDebug.snapshot()`; rides run with drawing off.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-cntower";
mkdirSync(OUT, { recursive: true });
const NIGHT = process.argv.includes("--night");
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox","--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=cntower", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityLandmarks && !!window.__cityDebug?.snapshot);
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const s = (await page.evaluate(() => window.__cityLandmarks.sites())).find((x) => x.key === "cntower");
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const L = (fn, a) => page.evaluate(([fn, a]) => window.__cityLandmarks[fn](a), [fn, a]);
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const waitRide = async () => { await render(false); for (let i = 0; i < 60; i++) { await page.waitForTimeout(1000); const st = await L("state"); if (!st.riding) break; } await render(true); };
const warp = ([x, y, z]) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), [x, y, z]);
const shot = (eye, look, fov = 55) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);

await page.waitForTimeout(1500);
await snap("00-spawn");
for (const night of NIGHT ? [false, true] : [false]) {
  await page.evaluate((d) => window.__cityDay(d), !night);
  await page.waitForTimeout(1500);
  await shot(s.eye, s.look);
  await page.waitForTimeout(1500);
  await snap(night ? "01-tower-night" : "01-tower");
  await shot([s.street[0] - 60, 150, s.street[2] - 70], [s.street[0], 100, s.street[2]]);
  await page.waitForTimeout(1500);
  await snap(night ? "02-pod-night" : "02-pod");
  await shot([0, 120, 140], [s.street[0], 80, s.street[2]], 50);
  await page.waitForTimeout(1500);
  await snap(night ? "03-skyline-night" : "03-skyline");
}
await page.evaluate(() => { window.__cityLandmarks.shot(null); window.__cityDay(true); });

// Ride up.
await warp(s.car);
await page.waitForTimeout(2500);
console.log("car near:", JSON.stringify(await L("near")));
console.log("act:", await L("act"));
await waitRide();
console.log("after ride:", JSON.stringify(await L("state")));
await page.evaluate(() => window.__cityCam(8, 0.4, 0.8));
await page.waitForTimeout(1500); await snap("04-pod-inside");

// The Glass Floor: stand on it and look down.

await warp(s.glass);
await page.waitForTimeout(2000);
console.log("glass pos:", JSON.stringify(await page.evaluate(() => window.__cityPos())));
{
  const [px, py, pz] = s.glass;
  await shot([px + (px - s.pod[0]) * 0.1, py + 3.6, pz + (pz - s.pod[2]) * 0.1], [px + (px - s.pod[0]) * 0.6, py - 30, pz + (pz - s.pod[2]) * 0.6], 70);
  await page.waitForTimeout(1500); await snap("05-glass-floor");
  await page.evaluate(() => window.__cityLandmarks.shot(null));
}

// EdgeWalk.
await warp(s.edgeDoor);
await page.waitForTimeout(2000);
console.log("edge door near:", JSON.stringify(await L("near")));
console.log("act:", await L("act"));
await page.waitForTimeout(2500);
console.log("on ledge near:", JSON.stringify(await L("near")));
await page.evaluate(() => window.__cityCam(7, 0.25, 1.6));
await page.waitForTimeout(1500); await snap("06-edgewalk");
await shot([s.ledge[0] + 18, s.ledge[1] + 6, s.ledge[2] + 18], [s.ledge[0], s.ledge[1] + 1, s.ledge[2]], 45);
await page.waitForTimeout(1500); await snap("07-edgewalk-outside");
await page.evaluate(() => window.__cityLandmarks.shot(null));
console.log("back in act:", await L("act"));
await page.waitForTimeout(2000);

// SkyPod.
await warp(s.skyCar);
await page.waitForTimeout(2000);
console.log("sky car near:", JSON.stringify(await L("near")));
console.log("act:", await L("act"));
await waitRide();
console.log("skypod:", JSON.stringify(await L("state")));
await page.evaluate(() => window.__cityCam(7, 0.35, 0.5));
await page.waitForTimeout(1500); await snap("08-skypod");
await shot([s.sky[0] * 0.5 + s.pod[0] * 0.5 + 25, 128, s.sky[2] + 25], [s.sky[0], 132, s.sky[2]], 45);
await page.waitForTimeout(1500); await snap("08b-skypod-outside");
await page.evaluate(() => window.__cityLandmarks.shot(null));

const sites2 = (await page.evaluate(() => window.__cityLandmarks.sites())).find((x) => x.key === "cntower");
await warp(sites2.binoculars);
await page.waitForTimeout(2000);
console.log("scope near:", JSON.stringify(await L("near")));
await L("act"); await page.waitForTimeout(2000); await snap("09-scope"); await L("act");
await browser.close();
