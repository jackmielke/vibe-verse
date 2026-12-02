#!/usr/bin/env node
/**
 * city-sealife: photograph the sea life around Vibe City. The resident blue
 * whale blowing and fluking, the whale shark at the surface and from below,
 * and one of each encounter (dolphins, a breaching humpback, a great white).
 * Dev server on 5184.
 *
 *     node scripts/city-sealife.mjs <outDir> [blue|shark|dolphins|humpback|white]...
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-sealife";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text().slice(0, 300)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub&sky=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySea && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const shot = (eye, look, fov = 50) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const state = () => page.evaluate(() => window.__citySea.state());
/** Frame a point from `dist` metres off to one side and `up` metres high. */
const frame = async (name, x, y, z, dist, up, side = 1, fov = 50) => {
  // From the open-ocean side, looking back toward the city.
  const a = Math.atan2(x, z) + side * 0.6;
  await shot([x + Math.sin(a) * dist, y + up, z + Math.cos(a) * dist], [x, y, z], fov);
  await page.waitForTimeout(3000);
  await snap(name);
};

if (want("blue")) {
  for (const [c, name, dist, up] of [[17.2, "blue-blow", 60, 10], [58, "blue-fluke", 50, 6]]) {
    await page.evaluate((c) => window.__citySea.hold(c), c);
    await page.waitForTimeout(1500);
    const [x, y, z] = await page.evaluate(() => window.__citySea.where("blue"));
    if (name === "blue-blow") await page.evaluate((c) => window.__citySea.hold(c), c);
    console.log(name, [x, y, z].map(Math.round), JSON.stringify(await state()));
    await frame(name, x, y, z, dist, up);
  }
}
if (want("shark")) {
  await page.evaluate(() => window.__citySea.hold(20));
  await page.waitForTimeout(1500);
  const [x, y, z] = await page.evaluate(() => window.__citySea.where("whaleShark"));
  console.log("shark", [x, y, z].map(Math.round));
  await frame("whale-shark", x, y, z, 22, 7);
  // From below: put the swimmer under it so the underwater atmosphere is on.
  await page.evaluate(([x, z]) => window.__cityWarp(x + 10, -4, z + 10), [x, z]);
  await page.waitForTimeout(1500);
  await shot([x + 12, -3.5, z + 12], [x, -1, z], 60);
  await page.waitForTimeout(3000);
  await snap("whale-shark-under");
  await page.evaluate(() => window.__cityWarp(0, 1, 0));
  await page.evaluate(() => window.__citySea.hold(null));
}
for (const kind of ["dolphins", "humpback", "greatWhite"]) {
  const key = kind === "greatWhite" ? "white" : kind;
  if (!want(key)) continue;
  await page.evaluate(() => window.__cityLandmarks.shot(null));
  // Encounters end once the player is far away, so stand on the marina pier first.
  await page.evaluate(() => window.__cityWarp(-222, 1.5, 61));
  await page.waitForTimeout(1500);
  console.log("spawned", await page.evaluate((k) => window.__citySea.spawn(k, { x: -300, y: 0, z: 100 }), kind));
  await page.waitForTimeout(kind === "humpback" ? 4000 : 2500);
  // The breach runs on simulated time, which crawls in a software renderer, so jump through it.
  for (const [i, k] of (kind === "humpback" ? [[0, 0.3], [1, 0.4], [2, 0.55]] : [[0, null]])) {
    if (k !== null) { await page.evaluate((k) => window.__citySea.breach(k), k); await page.waitForTimeout(1200); }
    const e = await page.evaluate(() => window.__citySea.encounter());
    console.log(kind, e, JSON.stringify(await state()));
    if (!e) break;
    await frame(`${key}${i ? "-" + i : ""}`, e[0], 0, e[1], kind === "humpback" ? 40 : 18, kind === "humpback" ? 5 : 4);
  }
}
await browser.close();
