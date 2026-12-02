#!/usr/bin/env node
/**
 * city-folk-probe: is every folk spot open ground? Boots /city, then for each
 * routine stop of every person reads the ground height and whether a wall is
 * there (`__cityFolk.probe`). Prints the bad ones and exits non-zero if any.
 * Also prints the bay's named spots. Dev server on 5184.
 *
 *     node scripts/city-folk-probe.mjs
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 400)));
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFolk?.probe && !!window.__cityBay, null, { polling: 1000 });
await page.waitForTimeout(6000);
console.log("bay", JSON.stringify(await page.evaluate(() => window.__cityBay())));
const extra = JSON.parse(process.env.SPOTS ?? "[]");
const res = await page.evaluate((extra) => {
  const out = [];
  // Nimbus floats over the island rail, which reads as a wall at chest height.
  for (const p of window.__cityFolk.defs()) if (p.id !== "nimbus") for (const st of p.routine) out.push({ id: p.id, y: p.y, at: st.to, ...window.__cityFolk.probe(st.to[0], st.to[1], p.y) });
  for (const [x, z, y] of extra) out.push({ id: "spot", y: y ?? 0.15, at: [x, z], ...window.__cityFolk.probe(x, z, y ?? 0.15) });
  return out;
}, extra);
let bad = 0;
for (const r of res) {
  const off = r.blocked || Math.abs(r.ground - r.y) > 1.2;
  if (off || r.id === "spot" || process.env.ALL) console.log(off ? "BAD " : "ok  ", r.id, r.at.join(","), "y", r.y, "ground", r.ground.toFixed(2), r.blocked ? "BLOCKED" : "");
  if (off) bad++;
}
console.log(`${res.length} stops, ${bad} bad`);
await browser.close();
process.exit(bad ? 1 : 0);
