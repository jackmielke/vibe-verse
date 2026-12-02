#!/usr/bin/env node
/**
 * city-oddballs: the six odd aircraft on the carrier (Honeybug, Manta, Dart,
 * Skydisc, Origami, Comet) and their blasters.
 *
 *     node scripts/city-oddballs.mjs <outDir>
 *
 * Needs a dev server on 5184. Puts them on the deck, photographs the line
 * and each one close up, then flies a spread and a heavy blaster over the
 * bay and photographs the bolts.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-oddballs";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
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
const sched = await J("schedule");
await J("showAt", sched.length + 30);
const kinds = ["honeybug", "manta", "dart", "skydisc", "origami", "comet", "angel", "trident"];
await J("line", kinds, [0, 0, 0, 1, 0, 0, 0, 0]);
const spots = await J("spots");
await shot([190, 30, 600], [217, 16, 680], 55);
await page.waitForTimeout(3500);
await snap("00-line");
for (const [i, k] of (process.env.FIRE_ONLY ? [] : kinds.slice(0, 6).entries())) {
  const [x, y, z] = spots[i];
  await shot([x - 16, y + 7, z - 9], [x, y + 1.5, z], 50);
  await page.waitForTimeout(3000);
  await snap(`0${i + 1}-${k}`);
}
await page.evaluate(() => window.__cityLandmarks.shot(null));
for (const [slot, name] of [[0, "spread"], [5, "heavy"], [1, "rapid"]]) {
  await J("board", slot);
  await page.waitForTimeout(1200);
  await J("place", 300, 80, 600, 0, 60);
  await page.waitForTimeout(800);
  await page.keyboard.down("KeyR");
  await page.waitForTimeout(1500);
  // From the side and ahead, so the bolts are in frame at a low frame rate.
  const st = await J("state");
  const p = st.pos;
  await shot([p[0] + 60, p[1] + 6, p[2] + 120], [p[0], p[1], p[2] + 150], 60);
  await page.waitForTimeout(600);
  await snap(`10-fire-${name}`);
  await page.evaluate(() => window.__cityLandmarks.shot(null));
  await page.keyboard.up("KeyR");
  await J("act");
  await page.waitForTimeout(3000);
}
console.log("errors:", errors);
await browser.close();
process.exit(errors ? 1 : 0);
