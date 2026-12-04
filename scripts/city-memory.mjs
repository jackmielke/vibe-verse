#!/usr/bin/env node
/**
 * city-memory: roughly how much GPU memory /city holds on an emulated phone,
 * by top-level group, and the JS heap. Phones (iOS above all) kill a tab that
 * goes over its budget and reload it, which reads as "it sent me back".
 *
 *     node scripts/city-memory.mjs [route] [waitSeconds]
 */
import { chromium, devices } from "playwright";
const BASE = `http://127.0.0.1:${Number(process.env.PORT ?? 5173)}`;
const route = process.argv[2] ?? "/city";
const wait = Number(process.argv[3] ?? 60) * 1000;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--enable-precise-memory-info"] });
const ctx = await browser.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
page.setDefaultTimeout(300000);
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityDebug?.memory, null, { timeout: 300000 });
await page.waitForTimeout(wait);
const m = await page.evaluate(() => ({ ...window.__cityDebug.memory(), diet: window.__cityCanvasDiet?.(), heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576) }));
console.log(JSON.stringify({ ...m, rows: undefined, big: undefined }));
for (const r of m.rows.slice(0, 30)) console.log("  ", r[0].padEnd(40), "geo", String(r[1]).padStart(6), "tex", String(r[2]).padStart(6));
for (const b of m.big ?? []) console.log("   tex", String(b[1]).padStart(6), b[0]);
await browser.close();
