#!/usr/bin/env node
/**
 * lounge-walk: walk through the door of The World's lounge and back, looking at
 * both pictures laid over each other the way the page lays them. Dev server on
 * PORT (5184).
 *
 *     node scripts/lounge-walk.mjs <dir> [day|sunset|night] [in|out|film] [seconds,...] [phone]
 *
 * `in` and `out` photograph the seconds asked for; `film` steps the whole trip
 * at 24 frames a second (fps=, w=, h=, lq= change it). Fails if it does not get
 * in, or does not get out again.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const [OUT = "/tmp/lounge-walk", ...a] = process.argv.slice(2); mkdirSync(OUT, { recursive: true });
const opt = Object.fromEntries(a.filter((x) => x.includes("=")).map((x) => x.split("="))); const phone = a.includes("phone"), look = ["day", "sunset", "night"].find((x) => a.includes(x)) ?? "day", what = ["in", "out", "film"].find((x) => a.includes(x)) ?? "in";
const pins = (a.find((x) => /^[\d.]+(,[\d.]+)*$/.test(x)) ?? (what === "in" ? "0,0.9,1.6,2.2,3" : "1.5,2.4,3.3,4.75")).split(",").map(Number); const W = +(opt.w ?? (phone ? 390 : 1280)), H = +(opt.h ?? (phone ? 844 : 720)), fps = +(opt.fps ?? 24);
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, ...(phone ? { isMobile: true, hasTouch: true } : {}) }); page.setDefaultTimeout(400000); let errors = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); }); page.on("console", (m) => { if (m.type() === "error" && /lounge|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 600)); } });
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5184}/city?spawn=lounge&holiday=off&lq=${opt.lq ?? 3}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__threshold && !!window.__cityCruise && !!window.__cityDebug?.snapshot, null, { polling: 1000 }); await page.waitForTimeout(5000); await page.evaluate((l) => window.__citySky(l), look); await page.waitForTimeout(6000);
const pin = (t) => page.evaluate((t) => window.__threshold.pin(t), t), phase = () => page.evaluate(() => window.__threshold.state().phase); let n = 0;
/** Both pages at the same moment: the city, and the room over it where the room is drawn. */
const both = async (name) => {
  const url = await page.evaluate(async ([W, H]) => { const v = getComputedStyle(document.querySelector("[data-lounge] canvas") ?? document.body).visibility !== "hidden"; const city = window.__cityDebug.snapshot(), room = v && window.__lounge?.again?.(); const im = (x) => new Promise((k) => { const i = new Image(); i.onload = () => k(i); i.src = x; }); const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.drawImage(await im(city), 0, 0, W, H); if (room) g.drawImage(await im(room), 0, 0, W, H); return c.toDataURL("image/jpeg", 0.93); }, [W, H]);
  writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(url.split(",")[1], "base64"));
};
const next = () => page.evaluate(() => new Promise((k) => requestAnimationFrame(() => requestAnimationFrame(k)))); const frame = async () => both(`f${String(n++).padStart(4, "0")}`);
const step = async (from, to) => { for (let t = from; t < to; t += 1 / fps) { await pin(t); await next(); await frame(); } };
if (what === "film") for (let i = 0; i < fps * 0.6; i++) { await next(); await frame(); }
await page.evaluate(() => window.__cityCruise.act()); await page.waitForFunction(() => window.__threshold.state().phase === "approach");
if (what === "film") { await pin(0); await page.waitForFunction(() => window.__threshold.state().ready); for (let t = 0; (await phase()) === "approach" && t < 6; t += 1 / fps) { await pin(t); await next(); if ((await phase()) === "approach") await frame(); } await pin(0); }
await page.waitForFunction(() => window.__threshold.state().phase === "in", null, { polling: 100 });
if (what === "in") for (const t of pins) { await pin(t); await page.waitForTimeout(2500); await both(`${look}-in-${t}`); }
if (what === "film") await step(0, 3.3);
await pin(null); await page.waitForSelector("[data-lounge=ready]"); console.log("inside", JSON.stringify(await page.evaluate(() => window.__lounge.state().at)));
if (what === "film") for (let i = 0; i < fps * 2; i++) { const u = await page.evaluate((k) => { window.__lounge.settle(1 / 30); return window.__lounge.shot(1, 0.93); }, i); writeFileSync(`${OUT}/f${String(n++).padStart(4, "0")}.jpg`, Buffer.from(u.split(",")[1], "base64")); }
await page.waitForTimeout(1500); await page.evaluate(() => window.__lounge.goOut()); await page.waitForFunction(() => window.__threshold.state().phase === "out", null, { polling: 50 });
if (what === "out") for (const t of pins) { await pin(t); await page.waitForTimeout(2500); await both(`${look}-out-${t}`); }
if (what === "film") { await step(0, 4.76); await pin(0); for (let t = 0; (await phase()) === "back" && t < 3; t += 1 / fps) { await pin(t); await next(); await frame(); } }
await pin(null); await page.waitForFunction(() => window.__threshold.state().phase === "idle", null, { polling: 200 }); await page.waitForSelector("[data-lounge]", { state: "detached" }); await page.waitForTimeout(3000); await both(`${look}-after`);
const p = await page.evaluate(() => window.__cityDebug.player()); const ok = Math.abs(p[1] - 35) < 1.6 && p[0] > 90; console.log("on deck", p.slice(0, 3).map((v) => v.toFixed(1)).join(" "), ok, "errors", errors); await browser.close(); process.exit(ok && !errors ? 0 : 1);
