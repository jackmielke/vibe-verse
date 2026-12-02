#!/usr/bin/env node
/**
 * city-skyrings: the Sky Rings time trial round the carrier.
 *
 *     node scripts/city-skyrings.mjs <outDir>
 *
 * Needs a dev server on 5184. Photographs the course, then puts a jet just
 * short of the start ring pointing through it and checks the run starts and
 * the HUD pill shows.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-skyrings";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
const fail = [];
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityJets && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const J = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityJets[fn](...a), [fn, a]);
const shot = (eye, look, fov = 55) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) fail.push(what); };
const r = await J("rings");
const c0 = r.course[0];
await shot([c0.pos[0] + 120, c0.pos[1] + 60, c0.pos[2] - 80], [200, 50, 700], 70);
await page.waitForTimeout(3500);
await snap("01-course");
await shot([c0.pos[0] + 40, c0.pos[1] + 5, c0.pos[2] + 25], c0.pos, 55);
await page.waitForTimeout(3000);
await snap("02-start-ring");
await page.evaluate(() => window.__cityLandmarks.shot(null));
await J("board", 0);
await page.waitForTimeout(1500);
// 70 m short of the start ring, pointing through it.
const yaw = Math.atan2(c0.dir[0], c0.dir[2]);
await J("place", c0.pos[0] - c0.dir[0] * 70, c0.pos[1], c0.pos[2] - c0.dir[2] * 70, yaw, 55);
let ui = null;
for (let i = 0; i < 40 && !ui; i++) { await page.waitForTimeout(700); ui = (await J("rings")).ui; }
check(!!ui, `run started ${JSON.stringify(ui)}`);
await page.waitForTimeout(1500);
check(await page.evaluate(() => !!document.querySelector("[data-sky-rings]")), "rings pill on screen");
await snap("03-running");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
