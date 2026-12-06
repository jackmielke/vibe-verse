#!/usr/bin/env node
/**
 * london-shot: photograph Defend London and play a raid on autopilot.
 * Dev server on 5184. Frames come from window.__london.snapshot() because
 * page.screenshot() is white for WebGL under SwiftShader.
 *
 *     node scripts/london-shot.mjs <outDir> [title|city|raid|plane|play|phone]...
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/london";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(300000);
let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { const t = m.text(); if (/WebGLProgram|Shader Error|ERROR: 0:/.test(t)) { errors++; console.log("SHADER", t.slice(0, 500)); } else if (m.type() === "error" && !/supabase|Failed to load|ERR_|net::/.test(t)) console.log("console", t.slice(0, 200)); });
await page.goto("http://127.0.0.1:5184/defend-london", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__london, null, { polling: 500 });
await page.waitForTimeout(3000);
const snap = async (name) => { const url = await page.evaluate(() => window.__london.snapshot()); writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name, JSON.stringify(await page.evaluate(() => { const s = window.__london.state(); return { phase: s.phase, wave: s.wave, hp: s.hp, score: s.score, left: s.left, raiders: s.raiders.length, bombs: s.bombs, chutes: s.chutes, frozen: s.frozen, mode: s.mode }; }))); };
const shot = (eye, look, fov = 60) => page.evaluate(([eye, look, fov]) => window.__london.shot({ eye, look, fov }), [eye, look, fov]);
if (want("title")) {
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/title-page.png` });
  await snap("title");
}
if (want("city")) {
  await shot([-60, 60, -260], [-150, 50, -60], 60);
  await snap("city-clock");
  await shot([-120, 40, 200], [-40, 40, 70], 60);
  await snap("city-wheel");
  await shot([300, 90, -320], [170, 40, -150], 55);
  await snap("city-dome");
  await page.evaluate(() => window.__london.shot(null));
}
if (want("raid") || want("play") || want("plane") || phone) {
  await page.evaluate(() => window.__london.start());
  await page.evaluate(() => window.__london.settle(12));
  await snap("raid-gun");
}
if (want("raid")) {
  await page.evaluate(() => { window.__london.spawn("zeppelin", 1.2); window.__london.settle(25); });
  const z = await page.evaluate(() => window.__london.state().raiders.find((r) => r.kind === "zeppelin"));
  console.log("zeppelin", JSON.stringify(z));
  await page.evaluate(() => { const w = window.__london.world(); return w; });
  await shot([-200, 160, -200], [0, 120, 0], 65);
  await snap("raid-wide");
  await page.evaluate(() => window.__london.shot(null));
  await page.evaluate(() => { window.__london.aimAt(0); window.__london.fire(true); window.__london.settle(0.6); });
  await snap("raid-firing");
  await page.evaluate(() => window.__london.fire(false));
  await page.evaluate(() => { window.__london.downAll(); window.__london.settle(1.5); });
  await shot([-160, 90, -160], [-60, 80, -40], 60);
  await snap("raid-chutes");
  await page.evaluate(() => window.__london.shot(null));
}
if (want("play")) {
  // Autopilot: aim at whatever is first and fire, until the wave clears.
  for (let i = 0; i < 160; i++) {
    const st = await page.evaluate(() => { const L = window.__london; L.aimAt(0); L.fire(true); L.settle(1); const s = L.state(); if (s.phase === "upgrade") L.pick(0); return { phase: s.phase, wave: s.wave, hp: s.hp, score: s.score, left: s.left, frozen: s.frozen }; });
    if (i % 10 === 0) console.log("t", i, JSON.stringify(st));
    if (st.wave >= 3 || st.phase === "over") break;
  }
  await snap("play");
}
if (want("plane")) {
  await page.evaluate(() => { window.__london.mode("plane"); window.__london.stick(0, -0.3); window.__london.settle(4); window.__london.stick(0.4, 0.1); window.__london.settle(5); window.__london.stick(0, 0.15); window.__london.settle(3); window.__london.stick(0, 0); window.__london.settle(0.5); });
  console.log("flight", JSON.stringify(await page.evaluate(() => window.__london.state().flight)));
  await snap("plane");
}
if (phone) {
  await page.screenshot({ path: `${OUT}/phone-hud.png` });
  await snap("phone");
}
console.log("errors:", errors);
await browser.close();
process.exit(errors ? 1 : 0);
