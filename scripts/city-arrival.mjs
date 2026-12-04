#!/usr/bin/env node
/**
 * city-arrival: what asks for attention in the first minute on /city, on a phone.
 *
 *     node scripts/city-arrival.mjs ["?snowwar=warning"] [seconds]
 *
 * Needs a dev server on 5184. Enters through the flyover picker (or spawns
 * directly with ?spawn=), then prints every change to the toasts, the ride
 * prompt stack and the Snow War chip with seconds since Enter. SHOT=file.png
 * photographs the chip when it appears; DISMISS=1 presses its Not now.
 */
import { chromium } from "playwright";
const Q = process.argv[2] ?? "";
const SECS = Number(process.argv[3] ?? 40);
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 200)));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city${Q}`, { waitUntil: "domcontentloaded", timeout: 300000 });
if (!/spawn=/.test(Q)) {
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Enter Vibe/i.test(b.textContent || "")), null, { timeout: 300000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Enter Vibe/i.test(b.textContent || ""))?.click());
}
const t0 = Date.now();
let last = "", dismissed = false;
while ((Date.now() - t0) / 1000 < SECS) {
  const s = await page.evaluate(() => {
    const toasts = [...document.querySelectorAll("[data-sonner-toast]")].map((t) => (t.textContent || "").trim().slice(0, 50));
    const stack = document.querySelector('[data-testid="action-stack"]');
    const sw = document.querySelector('[data-testid="snow-war"]');
    return JSON.stringify({ toasts, stack: stack ? (stack.textContent || "").trim().slice(0, 40) : null, snow: sw ? (sw.textContent || "").trim().slice(0, 60) : null });
  }).catch((e) => "err " + e);
  if (s !== last) { console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), s); last = s; }
  if (!dismissed && process.env.SHOT && s.includes("SNOW WAR")) {
    await page.waitForTimeout(1500);
    const png = await page.evaluate(() => window.__sfShotDom?.() ?? null).catch(() => null);
    await page.screenshot({ path: process.env.SHOT }).catch(() => {});
    if (process.env.DISMISS) { await page.evaluate(() => document.querySelector('[data-testid="snow-war-notnow"]')?.click()); dismissed = true; console.log("   clicked ✕"); }
  }
  await page.waitForTimeout(500);
}
await browser.close();
