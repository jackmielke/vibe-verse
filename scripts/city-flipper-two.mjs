#!/usr/bin/env node
/**
 * city-flipper-two: two players on the `local` transport in one browser
 * context. A rides a sea animal; B must draw it under A's ghost. Dev server
 * on 5184.  node scripts/city-flipper-two.mjs <outDir> [animal]
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-flipper-two";
const K = process.argv[3] ?? "orca";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
let fails = 0;
const check = (ok, label) => { console.log(ok ? "ok  " : "FAIL", label); if (!ok) fails++; };
const open = async () => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(600000);
  p.on("pageerror", (e) => { fails++; console.log("pageerror", String(e).slice(0, 300)); });
  await p.goto("http://127.0.0.1:5184/city?spawn=flipper&net=local&holiday=off", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => !!window.__cityFlipper && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
  return p;
};
const A = await open();
const B = await open();
await A.waitForTimeout(8000);
await A.evaluate((k) => window.__cityFlipper.choose(k), K);
await A.evaluate(() => window.__cityFlipper.sim({}, 3.6));
await A.evaluate(() => window.__cityFlipper.sim({ fwd: true }, 1.0));
let seen = [];
for (let i = 0; i < 40 && !seen.length; i++) {
  await B.waitForTimeout(1500);
  seen = await B.evaluate(() => window.__cityFlipper.remotes());
}
check(seen.length === 1 && seen[0].k === K, `B draws A's ${K} (${JSON.stringify(seen)})`);
const a = await A.evaluate(() => window.__cityFlipper.player());
if (seen[0]) check(Math.hypot(seen[0].p[0] - a[0], seen[0].p[2] - a[2]) < 12, "near where A is");
// B looks at A from a boat's distance.
await B.evaluate((s) => { const p = s.p; window.__cityShot(() => ({ eye: [p[0] + 9, p[1] + 3.5, p[2] - 6], look: [p[0], p[1] - 0.5, p[2]], fov: 50 })); }, seen[0] ?? { p: a });
await B.waitForTimeout(4000);
const url = await B.evaluate(() => window.__cityDebug.snapshot());
writeFileSync(`${OUT}/seen-by-friend.png`, Buffer.from(url.split(",")[1], "base64"));
await A.evaluate(() => window.__cityFlipper.leave());
let gone = false;
for (let i = 0; i < 30 && !gone; i++) {
  await B.waitForTimeout(1500);
  gone = (await B.evaluate(() => window.__cityFlipper.remotes())).length === 0;
}
check(gone, "the animal goes when A climbs off");
await browser.close();
console.log(fails ? `${fails} failed` : "all ok");
process.exit(fails ? 1 : 0);
