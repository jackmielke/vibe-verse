/**
 * Photographs the Owner's Lounge from fixed places, the same ones
 * scripts/lounge/view.py path traces, so the two can be laid side by side.
 *
 *   node scripts/lounge-shot.mjs <dir> [golden|blue|mix|noon ...] [names=sofa,bar] [w=1280] [n=4] [debug=1,2] [t=27] [room=undersea|attic] [phone]
 *
 * `room=undersea` for the room below; `t` lets that many seconds go by first (27 puts the whale
 * in the middle of the glass).
 *
 * Needs a dev server on :8080 (npm run dev). The draw loop is held, so a frame
 * is drawn only when it is asked for.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const [dir, ...rest] = process.argv.slice(2); const opt = Object.fromEntries(rest.filter((a) => a.includes("=")).map((a) => a.split("="))); const looks = rest.filter((a) => ["golden", "blue", "mix", "noon"].includes(a)); const phone = rest.includes("phone");
export const VIEWS = { sofa: [[4.9, 1.58, 2.6], [-2.6, 1.05, -0.2], 50], door: [[5.4, 1.62, -2.1], [-3, 1.1, 1.6], 54], bar: [[-2.9, 1.55, 0.6], [0.6, 1.25, -3.6], 50], books: [[-2.4, 1.55, -1.3], [4.6, 1.2, 1.0], 50], piano: [[-0.6, 1.5, 0.5], [-4.2, 0.95, 2.9], 48], table: [[1.55, 1.05, -0.35], [0.35, 0.42, 1.05], 40], chair: [[0.9, 1.25, -0.9], [-1.3, 0.55, 1.7], 40], wall: [[-1.2, 1.55, -1.2], [1.9, 1.2, 4.5], 50], stool: [[-1.9, 1.2, -0.9], [0.1, 0.95, -2.9], 42], globe: [[3.0, 1.5, -1.6], [5.0, 0.95, -3.1], 42], sea: [[-2.4, 1.62, 0], [-7, 1.45, 0.3], 52] };
const ATT = { start: [[2.9, 1.56, 0.2], [-3.6, 1.35, 0], 62], drawing: [[0.3, 1.3, 0.7], [0.3, 0.62, 2.4], 50], window: [[0.6, 1.5, 0.4], [-3.6, 1.6, 0], 50], back: [[-2.6, 1.5, -0.3], [3.6, 1.0, 0.3], 62], up: [[1.5, 1.4, -0.6], [-1.5, 2.6, 0.8], 66] };
const SEA = { gallery: [[-5.6, 1.5, 0.9], [1.4, 1.5, -0.55], 62], bar: [[1.9, 1.5, -0.6], [5.7, 1.2, 1.2], 50], chairs: [[-0.2, 1.45, 0.9], [-1.9, 0.75, -2.4], 54], glass: [[0, 1.6, 0.6], [0, 2.4, -6], 66], up: [[-2, 1.5, 0.8], [1.5, 4.6, -4.5], 66], back: [[4.6, 1.55, -0.9], [-4, 1.3, 0.1], 60], scope: [[-3.4, 1.35, -0.5], [-5.2, 1.4, -2.6], 48], gram: [[-0.6, 1.35, 1.0], [0.4, 1.0, 2.5], 42], seat: [[-0.8, 1.12, -1.72], [0.6, 1.5, -6], 62], reef: [[1.0, 1.55, -1.2], [2.5, 0.6, -8], 44] };
const W = +(opt.w ?? 1280), H = phone ? Math.round((W * 844) / 390) : Math.round((W * 9) / 16); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) }); const p = await c.newPage(); let bad = 0;
p.on("console", (m) => { const t = m.text(); if ((m.type() === "error" && !/WebSocket|Failed to load/.test(t)) || /THREE|lounge/i.test(t)) { console.log("console:", t.slice(0, 1500)); if (/THREE.WebGLProgram/.test(t)) bad = 1; } }); p.on("pageerror", (e) => { console.log("page:", String(e).slice(0, 500)); bad = 1; });
const t0 = Date.now(); await p.goto(`http://127.0.0.1:${opt.port ?? 8080}/${opt.room === "undersea" ? "undersea-lounge" : opt.room === "attic" ? "the-attic" : "owners-lounge"}?shot&hold&lq=${opt.lq ?? 3}`, { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-lounge=ready]", { timeout: 100000 }); console.log("ready", ((Date.now() - t0) / 1000).toFixed(1) + "s");
for (const l of looks.length ? looks : ["golden"]) { await p.evaluate(([t, k]) => window.__lounge.evening(t, k), l === "golden" ? [0, 1] : l === "noon" ? [-1, 1] : l === "blue" ? [1, 0] : [1, 1]);
  if (opt.t) await p.evaluate((s) => void window.__lounge.settle(s), +opt.t);
  for (const g of (opt.debug ?? "0").split(",")) for (const n of (opt.names ?? "sofa").split(",")) { const v = (opt.room === "undersea" ? SEA : opt.room === "attic" ? ATT : VIEWS)[n]; const t = Date.now(); const d = await p.evaluate(([e, a, f, n, g]) => { window.__lounge.look(e, a, f); if (g >= 0) window.__lounge.debug(g); return window.__lounge.shot(n); }, [...v, +(opt.n ?? 1), opt.debug ? +g : -1]); fs.writeFileSync(`${dir}/${n}_${l}${+g ? "_d" + g : ""}.jpg`, Buffer.from(d.split(",")[1], "base64")); console.log(n, l, ((Date.now() - t) / 1000).toFixed(1) + "s"); } }
console.log(JSON.stringify(await p.evaluate(() => window.__lounge.state()))); await b.close(); process.exit(bad);
