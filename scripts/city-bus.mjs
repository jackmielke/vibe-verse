#!/usr/bin/env node
/**
 * city-bus: photograph the Party Bus and prove two players ride it together.
 *
 *     node scripts/city-bus.mjs <outDir> [solo]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Two pages share one browser context on the `local` transport (a
 * BroadcastChannel), so they hear each other exactly as two real players
 * would. Player A arrives with `?spawn=bus`, calls the crew; player B gets
 * the card and hops on. Frames come through `__cityDebug.snapshot()`
 * (page.screenshot() is blank under SwiftShader). The bus runs on the wall
 * clock, so the script seeks it instead of waiting.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-bus";
const SOLO = process.argv.includes("solo");
const SKY = process.env.SKY ?? "sunset";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
let errors = 0;
const open = async (name, spawn) => {
  const page = await ctx.newPage();
  page.setDefaultTimeout(400000);
  await page.addInitScript((n) => localStorage.setItem("city.playerName", n), name);
  page.on("pageerror", (e) => { errors++; console.log(name, "pageerror", String(e.stack ?? e).slice(0, 700)); });
  page.on("console", (m) => { if (m.type() === "error" && /bus|shader|THREE|partyBus/i.test(m.text())) { errors++; console.log(name, "console", m.text().slice(0, 300)); } });
  await page.goto(`http://127.0.0.1:5184/city?net=local&room=bus-test&holiday=off&sky=${SKY}${spawn ? `&spawn=${spawn === true ? "bus" : spawn}` : ""}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__cityBus && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
  return page;
};
const snap = async (page, name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (page, s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const st = (page) => page.evaluate(() => window.__cityBus.state());

const a = await open("Jack", true);
const ONLY_B = process.argv.includes("pair");
await a.waitForTimeout(15000);
// Make sure A actually ended up on the bus (the spawn hook may beat the world).
if (!(await a.evaluate(() => window.__cityBus.riding()))) await a.evaluate(() => window.__cityBus.join());
await a.waitForTimeout(3000);
console.log("A riding", await a.evaluate(() => window.__cityBus.riding()), await a.evaluate(() => window.__cityBus.ride()), JSON.stringify(await a.evaluate(() => window.__cityBus.ui())));

// A wide hero shot of the bus from the street, ahead of it.
const hero = async (page, name, dist = 16, height = 6, side = 7) => {
  await page.evaluate(() => window.__cityBus.freeze(true));
  const s = await st(page);
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
  await shot(page, { eye: [s.x + fx * dist + rx * side, height, s.z + fz * dist + rz * side], look: [s.x, 2.6, s.z], fov: 55 });
  await page.waitForTimeout(5000);
  await snap(page, name);
  await page.evaluate(() => window.__cityBus.freeze(false));
};
await hero(a, "01-bus-hero");
// Over the deck.
{
  await a.evaluate(() => window.__cityBus.freeze(true));
  const s = await st(a);
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  await shot(a, { eye: [s.x - fx * 9, 10, s.z - fz * 9], look: [s.x + fx * 1, 3.4, s.z + fz * 1], fov: 55 });
  await a.waitForTimeout(4000);
  await snap(a, "02-deck-from-behind");
  await a.evaluate(() => window.__cityBus.freeze(false));
}
await shot(a, null);
await a.waitForTimeout(3000);
await snap(a, "03-riding-own-camera");

if (!SOLO) {
  const b = await open("Kai", "hub");
  await b.waitForTimeout(15000);
  console.log("B sees peers", await b.evaluate(() => window.__cityBus.riders()));
  await a.evaluate(() => window.__cityBus.call());
  await b.waitForTimeout(4000);
  const invited = await b.evaluate(() => !!document.querySelector("[data-party-bus]")?.textContent?.includes("calling the crew"));
  console.log("B got the call card:", invited);
  await snap(b, "04-friend-gets-the-call");
  // Press the card's Hop on button like a person would.
  // The HUD is HTML, so page.screenshot() shows the card (the canvas under it is blank here).
  await b.screenshot({ path: `${OUT}/04b-call-card-hud.png` });
  // Click it from inside the page: a Playwright click outlives a SwiftShader frame.
  const clicked = await b.evaluate(() => {
    const btn = [...document.querySelectorAll("[data-party-bus] button")].find((x) => x.textContent?.includes("Hop on"));
    btn?.click();
    return !!btn;
  });
  console.log("B pressed Hop on:", clicked);
  if (!clicked) await b.evaluate(() => window.__cityBus.join());
  await b.waitForTimeout(6000);
  console.log("B riding", await b.evaluate(() => window.__cityBus.riding()), "A sees riders", await a.evaluate(() => window.__cityBus.riders()), "B sees riders", await b.evaluate(() => window.__cityBus.riders()));
  await b.waitForTimeout(6000);
  await hero(b, "05-two-on-the-bus-from-B", 12, 7, 6);
  await hero(a, "06-two-on-the-bus-from-A", 12, 7, -6);
  await shot(a, null);
  await shot(b, null);
  // Drive on: seek A's and B's clocks together and check both still aboard.
  for (const p of [a, b]) await p.evaluate(() => window.__cityBus.seek(20));
  await a.waitForTimeout(8000);
  console.log("after 20 s: A", await a.evaluate(() => window.__cityBus.riding()), "B", await b.evaluate(() => window.__cityBus.riding()), JSON.stringify(await st(a)));
  await snap(b, "07-riding-together");
  // Hop off.
  await b.evaluate(() => window.__cityBus.act());
  await b.waitForTimeout(3000);
  console.log("B after hop off", await b.evaluate(() => window.__cityBus.riding()), await b.evaluate(() => window.__cityDebug?.player?.() ?? null));
}
console.log("errors:", errors);
await browser.close();
