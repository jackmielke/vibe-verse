#!/usr/bin/env node
/**
 * city-jets — the Vibe Angels: the Diamond's show and Angel Field.
 *
 *     node scripts/city-jets.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Pins the show clock (`__cityJets.showAt(t)`) so the Diamond is where the
 * camera is looking, photographs the airfield, walks up to a parked jet,
 * checks the "Fly a Vibe Angel" pill, presses E, and then flies: on the deck,
 * over the bay and over the towers. Frames come from `__cityDebug.snapshot()`
 * because `page.screenshot()` is blank for this canvas under SwiftShader.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-jets";
mkdirSync(OUT, { recursive: true });
const W = Number(process.env.W ?? 1280);
const H = Number(process.env.H ?? 760);
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, ...(process.env.TOUCH ? { hasTouch: true, isMobile: true } : {}) });
page.setDefaultTimeout(400000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityJets && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const J = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityJets[fn](...a), [fn, a]);
const shot = (eye, look, fov = 55) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);

// The Diamond, mid-loop over the surf, from the runway.
const lap = (await J("state")).lap;
for (const [t, name, eye] of [
  [5.6, "01-diamond-loop", [20, 8, 330]],
  [lap * 0.62, "02-diamond-roll", null],
  [lap * 0.38, "03-diamond-turn", null],
]) {
  await J("showAt", t);
  // Let the smoke build up over a few frames at a pinned clock: step it.
  for (let k = 0; k < 14; k++) { await J("showAt", t - (14 - k) * 0.35); await page.waitForTimeout(250); }
  await J("showAt", t);
  const lead = await J("show", 0);
  const p = lead.pos;
  const e = eye ?? [p[0] + 90, p[1] - 30, p[2] + 110];
  await shot(e, p, 50);
  await page.waitForTimeout(2500);
  console.log(name, lead.phase, p.map((v) => v.toFixed(0)).join(","));
  await snap(name);
}
await J("showAt", null);

// Angel Field from the air, then from the walkway.
const ent = await J("entrance");
await shot([ent[0] - 70, 60, ent[2] + 40], [ent[0], 0, ent[2] + 120], 55);
await page.waitForTimeout(3000);
await snap("04-angel-field");
await shot([ent[0] + 2, 3.5, ent[2] + 6], [ent[0] - 6, 2, ent[2] + 50], 60);
await page.waitForTimeout(3000);
await snap("05-walkway");
await page.evaluate(() => window.__cityLandmarks.shot(null));

// Walk up to the first parked jet.
await page.evaluate(([x, z]) => window.__cityWarp(x, 2.4, z), [ent[0] - 7, 214]);
await page.waitForTimeout(4000);
const pos = await page.evaluate(() => window.__cityPos?.() ?? null);
console.log("by the jet:", JSON.stringify(pos), "ui", JSON.stringify(await J("ui")), "pill:", !!(await page.$("text=Fly a Vibe Angel")));
await snap("06-parked");
await page.keyboard.press("KeyE");
await page.waitForTimeout(3000);
let st = await J("state");
console.log("after E:", JSON.stringify(st));
await snap("07-on-the-deck");
// Off the deck: hold W until airborne.
await page.keyboard.down("KeyW");
for (let i = 0; i < 40 && (await J("state")).rolling; i++) await page.waitForTimeout(1000);
await page.waitForTimeout(3000);
await page.keyboard.up("KeyW");
st = await J("state");
console.log("climbing:", st.rolling, st.pos?.map((v) => v.toFixed(1)).join(","), "speed", st.speed.toFixed(1));
await snap("08-takeoff");
// Over the bay, banked, smoke on.
await J("place", 20, 120, 330, Math.PI, 55);
await page.keyboard.down("KeyD");
await page.waitForTimeout(5000);
await snap("09-banking-over-the-bay");
await page.keyboard.up("KeyD");
// Over the towers.
await J("place", 0, 140, 160, Math.PI, 55);
await page.waitForTimeout(6000);
st = await J("state");
console.log("over the city:", st.pos?.map((v) => v.toFixed(1)).join(","), "bank", st.bank.toFixed(2), "smoke puffs", st.smoke);
await snap("10-over-the-city");
console.log("hud:", !!(await page.$("[data-jet-hud]")));
// Eject.
await page.keyboard.press("KeyE");
await page.waitForTimeout(3000);
st = await J("state");
console.log("after eject:", st.flying, "player", JSON.stringify(await page.evaluate(() => window.__cityPos?.() ?? null)));
await snap("11-ejected");
console.log("errors:", errors);
await browser.close();
