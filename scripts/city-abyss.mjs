#!/usr/bin/env node
/**
 * city-abyss: photograph the Deep Blue. Atlantis from the gate, from above and
 * at the temple, the Hall of Air, Barnacle Bottom, the Bubble Dome from
 * inside, the Sub Pen, and the Vibe Nautilus at the helm. Dev server on 5184.
 *
 *     node scripts/city-abyss.mjs <outDir> [gate|over|poseidon|temple|hall|town|dome|pen|helm|xmas]...
 *
 * Under SwiftShader each frame takes seconds, so every shot waits; set
 * WAIT=ms to change it. Reads frames through __cityDebug.snapshot() because
 * page.screenshot() comes back white for this canvas.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-abyss";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
const WAIT = Number(process.env.WAIT ?? 7000);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(400000);
let shaderErrors = 0;
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
page.on("console", (m) => {
  const t = m.text();
  if (/THREE\.WebGLProgram|Shader Error|ERROR: 0:/.test(t)) { shaderErrors++; console.log("SHADER", t.slice(0, 600)); }
  else if (m.type() === "error" && !/supabase|Failed to load|ERR_|WebSocket|net::|isReady/.test(t)) console.log("console", t.slice(0, 300));
});
const q = ONLY.includes("xmas") ? "&holiday=christmas" : "";
await page.goto(`http://127.0.0.1:5184/city?spawn=sub&sky=day${q}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityDebug?.snapshot && !!window.__cityAbyss && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(6000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name, JSON.stringify(await page.evaluate(() => window.__cityAbyss.ui()))); };
const shot = (eye, look, fov = 60) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const free = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const A = { x: 360, z: 700 };
const T = { x: 92, z: 700 };

if (want("pen")) {
  await shot([238, 6, 585], [254, 0, 602], 55);
  await page.waitForTimeout(WAIT);
  await snap("pen");
}
if (want("gate")) {
  await warp(A.x - 150, -16, A.z);
  await shot([A.x - 150, -18, A.z + 4], [A.x - 90, -40, A.z], 65);
  await page.waitForTimeout(WAIT);
  await snap("atlantis-gate");
}
if (want("over")) {
  await warp(A.x - 60, -22, A.z + 60);
  await shot([A.x - 70, -20, A.z + 70], [A.x, -52, A.z], 70);
  await page.waitForTimeout(WAIT);
  await snap("atlantis-over");
}
if (want("poseidon")) {
  await warp(A.x - 84, -40, A.z + 8);
  await shot([A.x - 82, -44, A.z + 10], [A.x - 56, -42, A.z], 62);
  await page.waitForTimeout(WAIT);
  await snap("atlantis-poseidon");
  await shot([A.x - 98, -48, A.z - 16], [A.x - 92, -54, A.z + 6], 62);
  await page.waitForTimeout(WAIT);
  await snap("atlantis-houses");
}
if (want("temple")) {
  await warp(A.x + 24, -42, A.z + 18);
  await shot([A.x + 26, -44, A.z + 20], [A.x, -40, A.z], 60);
  await page.waitForTimeout(WAIT);
  await snap("atlantis-temple");
}
if (want("hall")) {
  await free();
  await page.evaluate(() => window.__cityAbyss.spawn("hall"));
  await page.waitForTimeout(WAIT + 4000);
  console.log("hall air", await page.evaluate(() => [window.__cityAbyss.air(), window.__cityAbyss.swimming(), window.__cityAbyss.me()]));
  await snap("atlantis-hall");
}
if (want("town")) {
  await free();
  await warp(T.x - 30, -10, T.z - 36);
  await shot([T.x - 34, -12, T.z - 40], [T.x, -20, T.z], 65);
  await page.waitForTimeout(WAIT);
  await snap("town");
  await shot([T.x + 40, -14, T.z + 44], [T.x + 10, -20, T.z + 20], 65);
  await page.waitForTimeout(WAIT);
  await snap("town-diner");
}
if (want("dome")) {
  await free();
  await page.evaluate(() => window.__cityAbyss.spawn("dome"));
  await page.waitForTimeout(WAIT + 4000);
  console.log("dome air", await page.evaluate(() => [window.__cityAbyss.air(), window.__cityAbyss.swimming(), window.__cityAbyss.me()]));
  await snap("dome-inside");
}
if (want("helm")) {
  await free();
  await page.evaluate(() => window.__cityAbyss.spawn("atlantis"));
  await page.waitForTimeout(WAIT + 3000);
  console.log("sub", JSON.stringify(await page.evaluate(() => window.__cityAbyss.sub())));
  await snap("helm");
}
console.log("shader errors:", shaderErrors);
await browser.close();
process.exit(shaderErrors ? 1 : 0);
