#!/usr/bin/env node
/**
 * city-launch — Cape Vibe, the rocket launch island off Vibe Island's south rim.
 *
 *     node scripts/city-launch.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Photographs the pad, walks to the console, checks the Launch pill, presses
 * E, then seeks the flight clock through `__cityLaunch.seek(t)` and takes a
 * frame per phase from the launch camera (SwiftShader runs about a frame a
 * second, so waiting it out would take an hour). Then rides a second flight
 * to Mars and checks the player stepped out on the Mars pad.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-launch";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityLaunch && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const L = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityLaunch[fn](...a), [fn, a]);
const st0 = await L("state");
const [rx, ry, rz] = st0.rocket;
await page.evaluate(([x, y, z]) => window.__cityLandmarks.shot({ eye: [x - 150, y + 70, z - 150], look: [x - 10, y + 20, z - 40], fov: 55 }), st0.rocket);
await page.waitForTimeout(3000);
await snap("01-from-vibe-island");
await page.evaluate(([x, y, z]) => window.__cityLandmarks.shot({ eye: [x - 50, y + 18, z - 70], look: [x - 4, y + 40, z], fov: 55 }), st0.rocket);
await page.waitForTimeout(2500);
await snap("02-pad");
await page.evaluate(() => window.__cityLandmarks.shot(null));
const ent = await L("entrance");
await page.evaluate(([x, y, z]) => window.__cityWarp(x, y + 0.4, z + 4), ent);
await page.waitForTimeout(3000);
console.log("launch pill:", !!(await page.$("text=Launch Big Steel")), "ride pill:", !!(await page.$("text=Ride it to Mars")));
await page.keyboard.press("KeyE");
await page.waitForTimeout(2500);
let st = await L("state");
console.log("after E: t", st.t.toFixed(2), st.phase, "cine", st.cine);
for (const [t, name] of [[6, "03-countdown"], [11.6, "04-ignition"], [16, "05-liftoff"], [25.4, "06-hot-staging"], [36, "07-boostback"], [47.6, "08-catch-closing"], [50, "09-caught"]]) {
  await L("seek", t);
  await page.waitForTimeout(2600);
  st = await L("state");
  const ui = await L("ui");
  console.log(name, "t", st.t.toFixed(1), st.phase, "| booster", st.booster.map((v) => v.toFixed(0)).join(","), "| ship", st.ship.map((v) => v.toFixed(0)).join(","), "| arms", st.arms.toFixed(2), "carriage", st.carriage.toFixed(1), "|", ui.headline);
  await snap(name);
}
await L("free");
await L("seek", 69.9);
await page.waitForTimeout(3000);
st = await L("state");
console.log("after cycle:", st.phase, "t", st.t.toFixed(1));
// Ride to Mars.
await page.evaluate(([x, y, z]) => window.__cityWarp(x, y + 0.4, z + 4), ent);
await page.waitForTimeout(2500);
console.log("ride:", await L("launch", true));
for (const [t, name] of [[18, "10-ride-ascent"], [38, "11-ride-cruise"], [55, "12-ride-landing"]]) {
  await L("seek", t);
  await page.waitForTimeout(2600);
  await snap(name);
}
await L("seek", 58.4);
await page.waitForTimeout(4000);
const pos = await page.evaluate(() => window.__cityPos?.() ?? null);
st = await L("state");
console.log("after landing: riding", st.riding, "parked", st.parkedOnMars, "player", JSON.stringify(pos));
await snap("13-on-mars");
console.log("errors:", errors);
await browser.close();
