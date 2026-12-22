#!/usr/bin/env node
/**
 * Round solids in /city (src/city/player/solids.ts): can you still fly
 * through anything big?
 *
 *   node scripts/city-solids.mjs [minSize]
 *
 * Dev server on 5184. Prints every solid, any collision box a solid swallows
 * (`conflicts`, a floor nobody can stand on any more), then drops the player
 * inside each solid and checks the next frames put them back outside. Last,
 * the audit: big closed meshes with points no box or solid holds. Expect the
 * Great Pyramid (its faces are analytic, see pyramidPushOut), underwater
 * island bases, Planet Nova, the sky's own bodies (they follow the camera)
 * and things that move (planes, rides, balloons). Exits 1 if a drop stays
 * inside its solid.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const minSize = Number(process.argv[2] ?? 20);
const browser = await chromium.launch({
  ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__citySolids?.audit && !!window.__cityDebug?.snapshot, null, { polling: 1000, timeout: 300000 });
await page.waitForTimeout(6000);

const list = await page.evaluate(() => window.__citySolids.list());
console.log(`${list.length} solids`);
const conflicts = await page.evaluate(() => window.__citySolids.conflicts());
console.log(`${conflicts.length} boxes inside a solid:`, [...new Set(conflicts.map((c) => c.solid))].join(", ") || "none");

let stuck = 0;
// One drop per named solid: a point just inside it, at mid height.
const seen = new Set();
for (const s of list) {
  if (seen.has(s.name)) continue;
  seen.add(s.name);
  const p = s.kind === "sphere"
    ? [s.x + s.r * 0.6, s.y - 0.85, s.z]
    : [s.x + Math.max(s.rTop, s.rBottom) * 0.3, (s.top + s.bottom) / 2 - 0.85, s.z];
  const inside = await page.evaluate((p) => window.__citySolids.at(p[0], p[1], p[2]), p);
  if (!inside.length) { console.log(`  ${s.name}: probe point not inside, skipped`); continue; }
  await page.evaluate((p) => window.__cityDebug.teleport(...p), p);
  await page.waitForTimeout(4000);
  const after = await page.evaluate(() => { const p = window.__cityDebug.player(); return window.__citySolids.at(p[0], p[1], p[2]); });
  console.log(`  ${s.name}: ${after.length ? "STILL INSIDE " + after.join(",") : "pushed out"}`);
  if (after.length) stuck++;
}

const audit = await page.evaluate((m) => window.__citySolids.audit(m), minSize);
console.log(`\naudit: ${audit.length} big meshes with open points`);
for (const a of audit) console.log(`  ${a.path || a.name}  box ${a.box.join(",")}  open ${a.open}/${a.of} at ${a.at.join(",")}`);
await browser.close();
process.exit(stuck ? 1 : 0);
