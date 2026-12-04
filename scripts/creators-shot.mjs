#!/usr/bin/env node
/**
 * creators-shot: photograph /creators and a profile, desktop and phone.
 *
 *     node scripts/creators-shot.mjs <outDir> [baseUrl]
 *
 * A plain DOM page, so page.screenshot() works here (unlike the WebGL worlds).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/creators";
const BASE = process.argv[3] ?? "http://127.0.0.1:5184";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const errors = [];
for (const [name, vp, mobile] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  for (const route of ["/creators", "/creators/kai", "/creators/jack"]) {
    await page.goto(BASE + route, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    const file = `${OUT}/${name}${route.replace(/\//g, "-")}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log("→", file);
  }
  await ctx.close();
}
await browser.close();
if (errors.length) { console.log("page errors:\n" + errors.join("\n")); process.exit(1); }
