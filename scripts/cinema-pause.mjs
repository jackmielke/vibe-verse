#!/usr/bin/env node
/**
 * cinema-pause: check the Vibe Cinema's Pause and Full screen controls.
 *
 *     node scripts/cinema-pause.mjs <outDir> [phone]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Sits in Screen 1, clicks Pause and checks the video holds its frame, plays
 * on, opens Full screen (the projector's own <video> borrowed into the page),
 * pauses there with Space, exits, and resumes with K. Screenshots the DOM
 * views (the 3D canvas comes out of page.screenshot fine in /city).
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/cinema-pause";
mkdirSync(OUT, { recursive: true });
const MOBILE = process.argv[3] === "phone";
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext(MOBILE ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 760 } });
const page = await ctx.newPage();
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
await page.goto("http://127.0.0.1:5184/city?spawn=cinema", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCinema && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityCinema.spawn(1));
await page.waitForTimeout(3000);
await page.evaluate(() => window.__cityCinema.sit());
const dbg = () => page.evaluate(() => ({ d: window.__cityCinema.debug(), u: (({paused,canPause,at,title,picked,seated})=>({paused,canPause,at,title,picked,seated}))(window.__cityCinema.ui()) }));
for (let i = 0; i < 20; i++) { const x = await dbg(); console.log(JSON.stringify(x)); if (x.d && x.d.onScreen === "film" && !x.d.paused && x.d.time > 0.5) break; await page.waitForTimeout(5000); }
const shotPage = async (n) => { await page.screenshot({ path: `${OUT}/${n}.png` }); console.log("shot", n); };
await shotPage("seated");
console.log("buttons", await page.evaluate(() => [...document.querySelectorAll("[data-cinema-pause],[data-cinema-fullscreen]")].map((b) => b.textContent)));
await page.locator("[data-cinema-pause]").first().click();
await page.waitForTimeout(1000);
const a = await dbg(); console.log("after pause", JSON.stringify(a));
await page.waitForTimeout(8000);
const b = await dbg(); console.log("8s later", JSON.stringify(b));
await shotPage("paused");
await page.locator("[data-cinema-pause]").first().click();
await page.waitForTimeout(6000);
const c = await dbg(); console.log("resumed", JSON.stringify(c));
await page.locator("[data-cinema-fullscreen]").first().click();
await page.waitForTimeout(4000);
const fs = await page.evaluate(() => { const v = document.querySelector("[data-cinema-full] video"); const vs=[...document.querySelectorAll("[data-cinema-full] video")]; return { n: vs.length, vis: vs.map(v=>[v.style.opacity, v.paused, v.currentTime.toFixed(1), v.readyState, v.clientWidth, v.clientHeight]), fsEl: !!document.fullscreenElement }; });
console.log("fullscreen", JSON.stringify(fs), JSON.stringify(await dbg()));
await shotPage("full");
await page.keyboard.press("Space");
await page.waitForTimeout(1500);
console.log("space in full", JSON.stringify(await dbg()));
await shotPage("full-paused");
await page.locator("[data-cinema-full-exit]").click();
await page.waitForTimeout(2000);
console.log("exited", JSON.stringify(await page.evaluate(() => ({ full: !!document.querySelector("[data-cinema-full]"), inHolder: document.querySelectorAll("[data-cinema-decks] video").length }))), JSON.stringify(await dbg()));
await page.keyboard.press("KeyK");
await page.waitForTimeout(3000);
console.log("K resume", JSON.stringify(await dbg()));
await browser.close();
