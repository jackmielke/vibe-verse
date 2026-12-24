/**
 * Photographs the Life Star's bridge from fixed places.
 *
 *   node scripts/bridge-shot.mjs <dir> [names=start,helm] [dawn=0.58,1] [w=1280] [n=4] [ev=0] [lamp=1] [debug=1] [phone]
 *
 * Needs a dev server on :8080 (npm run dev). The draw loop is held, so a frame
 * is drawn only when it is asked for. Fails if three logged a shader error.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const [dir, ...rest] = process.argv.slice(2); const opt = Object.fromEntries(rest.filter((a) => a.includes("=")).map((a) => a.split("="))); const phone = rest.includes("phone");
export const VIEWS = {
  start: [[3.55, 1.62, -0.35], [-4.6, 1.3, 0.25], 60], helm: [[-1.3, 1.6, 0.7], [-4.6, 1.15, -0.9], 58], down: [[0.6, 1.62, 0.1], [-0.4, 0, 0], 64],
  moss: [[1.7, 1.6, 1.2], [0.4, 1.45, 4.1], 56], left: [[0.9, 1.5, 0.6], [-1.6, 1.0, 3.3], 56], back: [[-2.2, 1.6, 0.2], [4.4, 1.4, -0.2], 60], window: [[-2.3, 1.62, 0.5], [-6.5, 1.9, -0.5], 62],
};
const W = +(opt.w ?? 1280), H = phone ? Math.round((W * 844) / 390) : Math.round((W * 9) / 16); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) }); const p = await c.newPage(); let bad = 0;
p.on("console", (m) => { const t = m.text(); if ((m.type() === "error" && !/WebSocket|Failed to load/.test(t)) || /THREE|bridge/i.test(t)) { console.log("console:", t.slice(0, 1500)); if (/THREE.WebGLProgram/.test(t)) bad = 1; } }); p.on("pageerror", (e) => { console.log("page:", String(e).slice(0, 500)); bad = 1; });
const t0 = Date.now(); await p.goto(`http://127.0.0.1:${opt.port ?? 8080}/life-star-bridge?shot&hold&lq=${opt.lq ?? 3}`, { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-bridge=ready]", { timeout: 150000 }); console.log("ready", ((Date.now() - t0) / 1000).toFixed(1) + "s");
if (opt.ev) await p.evaluate((k) => window.__bridge.ev(k), +opt.ev);
for (const dw of (opt.dawn ?? "0.58").split(",")) { await p.evaluate(([t, l]) => window.__bridge.dawn(t, l), [+dw, +(opt.lamp ?? 1)]);
  for (const g of (opt.debug ?? "0").split(",")) for (const n of (opt.names ?? "start").split(",")) { const v = VIEWS[n]; const t = Date.now(); const d = await p.evaluate(([e, a, f, n, g]) => { window.__bridge.look(e, a, f); if (g >= 0) window.__bridge.debug(g); return window.__bridge.shot(n); }, [...v, +(opt.n ?? 1), opt.debug ? +g : -1]); fs.writeFileSync(`${dir}/${n}_${dw}${+g ? "_d" + g : ""}.jpg`, Buffer.from(d.split(",")[1], "base64")); console.log(n, dw, ((Date.now() - t) / 1000).toFixed(1) + "s"); } }
console.log(JSON.stringify(await p.evaluate(() => window.__bridge.state()))); await b.close(); process.exit(bad);
