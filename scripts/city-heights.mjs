#!/usr/bin/env node
/**
 * city-heights: photograph Vibe Heights (the apartment tower in /city) and
 * ride its elevator: lobby to the Sky Deck and back, then a show home tour
 * and back down. Dev server on 5184.
 *
 *     node scripts/city-heights.mjs <outDir> [views|ride|home|night]...
 *
 * City frames come through `__cityDebug.snapshot()` and the home's through
 * `__apt.snapshot()` (page.screenshot() is blank under SwiftShader).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-heights";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /heights|shader|THREE|WebGL|apartment/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=heights&holiday=off&returning", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityHeights && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (s) => page.evaluate((s) => window.__cityShot(s ? () => s : null), s);
const C = [40, 40];
const at = (x, y, z) => [C[0] + x, y, C[1] + z];
const state = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => window.__cityHeights.state())));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);

if (want("views")) {
  const views = [
    ["aerial", { eye: at(110, 80, -150), look: at(0, 60, 0), fov: 50 }],
    ["street", { eye: at(-14, 2, -26), look: at(0, 20, -8), fov: 62 }],
    ["entrance", { eye: at(-2, 2.2, -22), look: at(0, 3.5, -10), fov: 60 }],
    ["lobby", { eye: at(-9, 3.2, -8.5), look: at(2, 2.2, 8), fov: 68 }],
    ["elevators", { eye: at(0, 2.0, 2), look: at(0, 2.0, 12), fov: 64 }],
    ["desk", { eye: at(1, 2.0, -5), look: at(9, 1.6, 1), fov: 60 }],
    ["lounge", { eye: at(-2, 2.4, 6), look: at(-9, 1.6, -1), fov: 62 }],
    ["deck", { eye: at(6, 150, -9), look: at(-2, 146, 4), fov: 66 }],
    ["crown", { eye: at(-40, 150, -60), look: at(0, 135, 0), fov: 50 }],
  ];
  for (const [name, v] of views) {
    await shot(v);
    await page.waitForTimeout(2500);
    await snap(name);
  }
  await shot(null);
}

if (want("night")) {
  await page.evaluate(() => window.__cityNight?.(true));
  for (const [name, v] of [
    ["night-aerial", { eye: at(-120, 100, -150), look: at(0, 60, 0), fov: 50 }],
    ["night-street", { eye: at(-14, 2, -40), look: at(0, 18, -8), fov: 62 }],
    ["night-lobby", { eye: at(-9, 3.2, -8.5), look: at(2, 2.2, 8), fov: 68 }],
  ]) {
    await shot(v);
    await page.waitForTimeout(3000);
    await snap(name);
  }
  await shot(null);
  await page.evaluate(() => window.__cityDay?.(true));
}

if (want("ride")) {
  await warp(...at(-3.2, 0.5, 9.8));
  await page.waitForTimeout(3000);
  console.log("near", JSON.stringify(await page.evaluate(() => window.__cityHeights.near())));
  await page.evaluate(() => window.__cityHeights.open("lift"));
  await page.waitForTimeout(1500);
  await state("panel");
  await page.evaluate(() => window.__cityHeights.go("deck"));
  await page.waitForTimeout(1200);
  await state("riding");
  await page.waitForTimeout(6000);
  await state("after");
  const pos = await page.evaluate(() => window.__cityDebug.camPose());
  console.log("player after deck ride", pos.px ?? "", JSON.stringify(pos).slice(0, 200));
  await page.waitForTimeout(3000);
  await snap("arrived-deck");
  await page.evaluate(() => window.__cityHeights.go("lobby"));
  await page.waitForTimeout(8000);
  await state("back");
  await snap("arrived-lobby");
}

if (want("home")) {
  await warp(...at(3.2, 0.5, 9.8));
  await page.waitForTimeout(2500);
  for (const tier of ["penthouse", "studio"]) {
    await page.evaluate((t) => window.__cityHeights.go(t), tier);
    await page.waitForTimeout(5000);
    await page.waitForFunction(() => !!window.__apt?.snapshot, null, { polling: 500, timeout: 120000 });
    await page.waitForTimeout(6000);
    await state(`home-${tier}`);
    for (const [name, m, v] of [["arrive", null, null], ["walk", "walk", [0.5, 0.25, 4.2]], ["dollhouse", "decorate", [0.6, 0.92, tier === "penthouse" ? 19 : 11]]]) {
      if (m) await page.evaluate(([m, v]) => { window.__apt.mode(m); window.__apt.view(...v); }, [m, v]);
      await page.waitForTimeout(2500);
      const url = await page.evaluate(() => window.__apt.snapshot(1280, 760));
      writeFileSync(`${OUT}/home-${tier}-${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
      console.log("→", `home-${tier}-${name}`);
    }
    await page.evaluate(() => window.__cityHeights.leave());
    await page.waitForTimeout(9000);
    await state(`left-${tier}`);
  }
  await snap("after-home");
}

// Listing photos for the leasing board: every show home from fixed spots,
// nobody in frame, written straight into public/heights/listing/.
if (want("listing")) {
  const dir = process.env.LISTING_DIR || "public/heights/listing";
  mkdirSync(dir, { recursive: true });
  const ROOMS = { studio: [4.2, 3.4, 3.1], loft: [6, 4.5, 3.6], penthouse: [8, 6, 4.4] };
  await warp(...at(3.2, 0.5, 9.8));
  await page.evaluate((l) => window.__citySky?.(l), process.env.LOOK || "sunset");
  await page.waitForTimeout(6000);
  for (const tier of (process.env.TIERS || "studio,loft,penthouse").split(",")) {
    const [hx, hz, h] = ROOMS[tier];
    await page.evaluate((t) => window.__cityHeights.go(t), tier);
    await page.waitForTimeout(5000);
    await state(`listing-${tier}`);
    await page.waitForFunction(() => !!window.__apt?.photo, null, { polling: 500, timeout: 120000 });
    await page.waitForTimeout(6000);
    const eyeY = Math.min(1.7, h - 0.5);
    const shots = [
      ["1-living", "day", [hx - 0.5, eyeY, hz - 0.5], [-hx * 0.35, 0.9, -hz * 0.55], 72, false],
      ["2-view", "sunset", [hx * 0.15, 1.45, hz - 0.6], [-hx * 0.1, 1.25, -hz], 70, false],
      ["3-corner", "day", [-hx + 0.5, eyeY, hz - 0.5], [hx * 0.4, 0.9, -hz * 0.45], 72, false],
      ["4-night", "night", [-hx * 0.3, 1.4, hz * 0.35], [hx * 0.2, 1.3, -hz], 70, false],
      ["5-plan", "day", [0, Math.max(hx, hz) * 2.5, hz * 1.2], [0, 0, -0.2], 45, true],
    ];
    for (const [name, view, eye, look, fov, plan] of shots) {
      await page.evaluate((v) => { const a = window.__apt.state(); a.view = v; window.__apt.replace(a); }, view);
      await page.waitForTimeout(2500);
      const url = await page.evaluate(([e, l, f, p]) => window.__apt.photo(e, l, { w: 1200, h: 720, fov: f, plan: p }), [eye, look, fov, plan]);
      writeFileSync(`${dir}/${tier}-${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
      console.log("→", `${tier}-${name}`);
    }
    if (tier === "penthouse") {
      // The mirror, with you in front of it.
      await page.evaluate(() => { window.__apt.mode("walk"); window.__apt.teleport(6.3, 2.6, -Math.PI / 2); window.__apt.view(-Math.PI / 2 + 0.5, 0.15, 2.6); });
      await page.waitForTimeout(3000);
      const m = await page.evaluate(() => window.__apt.snapshot(1200, 720));
      writeFileSync(`${OUT}/mirror.jpg`, Buffer.from(m.split(",")[1], "base64"));
      console.log("→ mirror", JSON.stringify(await page.evaluate(() => window.__cityHeights.state())));
    }
    await page.evaluate(() => window.__cityHeights.leave());
    await page.waitForTimeout(9000);
  }
  // The building itself, from the street.
  await page.evaluate(([e, l]) => window.__cityShot(() => ({ eye: e, look: l, fov: 62 })), [at(-14, 2, -26), at(0, 20, -8)]);
  await page.waitForTimeout(4000);
  const ext = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${dir}/building.jpg`, Buffer.from(ext.split(",")[1], "base64"));
  console.log("→ building");
}

// The listing and the SOLD moment (DOM over the city, so page.screenshot works).
if (want("sale")) {
  await page.evaluate(() => window.__cityHeights.listing("penthouse"));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/listing.png` });
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/listing-lower.png` });
  console.log("→ listing");
  await page.evaluate(() => { window.__cityHeights.listing(null); window.__cityHeights.celebrate("penthouse"); });
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${OUT}/sold-mid.png` });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${OUT}/sold.png` });
  console.log("→ sold");
  await page.evaluate(() => window.__cityHeights.celebrate(null));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.__cityHeights.listing("studio"));
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/listing-phone.png` });
  await page.evaluate(() => { window.__cityHeights.listing(null); window.__cityHeights.celebrate("studio"); });
  await page.waitForTimeout(3700);
  await page.screenshot({ path: `${OUT}/sold-phone.png` });
  console.log("→ phone");
}

console.log("errors", errors);
await browser.close();
process.exit(errors ? 1 : 0);
