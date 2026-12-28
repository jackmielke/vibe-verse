#!/usr/bin/env node
/**
 * city-biz: photograph Vibe Biz Row for sale, buy every shop, wind the tills
 * on, collect, serve the line from behind the counter, upgrade, and shoot it
 * by day and night. Dev server on 5184.
 *
 *     node scripts/city-biz.mjs <outDir> [phone]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader). Exits non-zero if a rule did not hold.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-biz";
const phone = process.argv.includes("phone");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
const fail = (m) => { errors++; console.log("FAIL", m); };
page.on("pageerror", (e) => fail("pageerror " + String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /biz|shader|THREE|WebGL/i.test(m.text())) fail("console " + m.text().slice(0, 400)); });
await page.addInitScript(() => { try { localStorage.removeItem("city.biz"); } catch {} });
await page.goto("http://127.0.0.1:5184/city?spawn=biz&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityBiz && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("->", name); };
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const B = window => window.__cityBiz;
const views = {
  street: { eye: [2, 3.4, -14], look: [0, 3.2, -34], fov: 62 },
  aerial: { eye: [-18, 26, -6], look: [0, 2, -36], fov: 50 },
  counter: { eye: [-3.3, 2.2, -26.5], look: [-3.3, 1.4, -33], fov: 60 },
};
await page.evaluate(() => window.__citySky?.("day"));
for (const v of ["street", "aerial"]) { await shot(views[v]); await page.waitForTimeout(2500); await snap(`1-for-sale-${v}`); }
await shot(null);
// Stand at the taco window with too few coins, then enough.
await page.evaluate(() => { window.__cityBiz.coins(10); window.__cityWarp(-3.3, 0.5, -28.6); });
await page.waitForTimeout(3000);
const u0 = await page.evaluate(() => window.__cityBiz.ui());
console.log("ui at tacos", JSON.stringify(u0));
if (!u0 || u0.id !== "tacos" || u0.owned) fail("expected the unowned taco window card");
if (await page.evaluate(() => window.__cityBiz.buy("tacos"))) fail("bought with 10 coins");
await page.evaluate(() => window.__cityBiz.coins(5000));
for (const id of ["lemonade", "tacos", "boba", "dogspa"]) if (!(await page.evaluate((id) => window.__cityBiz.buy(id), id))) fail("could not buy " + id);
await page.evaluate(() => window.__cityBiz.rename("tacos", "Jack's Taco Palace"));
await page.waitForTimeout(9000);
const d1 = await page.evaluate(() => window.__cityBiz.debug());
console.log("after buying", JSON.stringify({ queues: d1.queues, customers: d1.customers }));
if (d1.queues.some((q) => q < 1)) fail("a shop opened with no line");
// Till: wind three hours on and collect.
await page.evaluate(() => window.__cityBiz.age(3));
const tillBefore = (await page.evaluate(() => window.__cityBiz.ui())).till;
const got = await page.evaluate(() => window.__cityBiz.collect("tacos"));
console.log("taco till", tillBefore, "collected", got);
if (!(got > 0)) fail(`expected coins from 3 h of tacos, got ${got}`);
// Behind the counter: serve.
await page.evaluate(() => window.__cityWarp(-3.3 + 0.2, 0.5, -31.9));
await page.waitForTimeout(4000);
const u1 = await page.evaluate(() => window.__cityBiz.ui());
console.log("behind the counter", JSON.stringify({ behind: u1?.behind, canServe: u1?.canServe, queue: u1?.queue }));
if (!u1?.behind) fail("not behind the counter");
const tip = await page.evaluate(() => window.__cityBiz.act());
await page.waitForTimeout(500);
const u2 = await page.evaluate(() => window.__cityBiz.ui());
console.log("served", u2?.served, u2?.flash);
if (u1?.canServe && u2?.served !== 1) fail("serve did not count");
// Upgrade the dog spa twice and the boba bar once.
for (const id of ["dogspa", "dogspa", "boba", "lemonade"]) await page.evaluate((id) => window.__cityBiz.upgrade(id), id);
await page.evaluate(() => window.__cityWarp(4, 0.5, -20));
await page.waitForTimeout(10000);
console.log("debug", JSON.stringify(await page.evaluate(() => { const d = window.__cityBiz.debug(); return { queues: d.queues, helpers: d.helpers, lvls: Object.fromEntries(Object.entries(d.save.shops).map(([k, v]) => [k, v.lvl])), paid: d.save.paid }; })));
for (const v of ["street", "aerial", "counter"]) { await shot(views[v]); await page.waitForTimeout(2500); await snap(`2-open-${v}`); }
await page.evaluate(() => window.__citySky?.("night"));
await page.waitForTimeout(3000);
for (const v of ["street", "aerial"]) { await shot(views[v]); await page.waitForTimeout(2500); await snap(`3-night-${v}`); }
await shot(null);
// The card, laid over the frame: stand at the taco window.
await page.evaluate(() => { window.__citySky?.("day"); window.__cityWarp(-3.3, 0.5, -28.4); });
await page.waitForTimeout(5000);
console.log("card", JSON.stringify(await page.evaluate(() => window.__cityBiz.ui())));
const html = await page.evaluate(() => document.querySelector("[data-biz]")?.outerHTML.length ?? 0);
if (!html) fail("no Biz card on the page");
await browser.close();
console.log(errors ? `${errors} problem(s)` : "ok");
process.exit(errors ? 1 : 0);
