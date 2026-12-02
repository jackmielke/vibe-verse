#!/usr/bin/env node
/**
 * city-indoor-cam: does the third-person camera stay inside the room?
 *
 *     node scripts/city-indoor-cam.mjs <outDir> [place ...]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Stands the player in each interior (cinema floors 1 and 2, the warehouse,
 * the police station, the arcade, the opera, the gallery, the ashram hall)
 * and swings the chase camera round eight yaws at a low and a steep pitch.
 * For each pose it asks `__cityDebug.indoorsAt()` whether the camera is in
 * the same building as the player. A camera outside is the bug Jack saw: the
 * walls are single-sided, so from out there you look through them at the
 * street. Exits non-zero if any pose escapes, and writes a frame per place.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-indoor-cam";
const ONLY = process.argv.slice(3);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.goto("http://127.0.0.1:5184/city?spawn=cinema", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityCinema && !!window.__cityDebug?.camPose && !!window.__cityWarp, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));

const PLACES = {
  cinema1: async () => page.evaluate(() => window.__cityCinema.spawn(1)),
  cinema2: async () => page.evaluate(() => window.__cityCinema.spawn(2)),
  warehouse: async () => page.evaluate(() => window.__cityWarp(76, 0.6, -2)),
  police: async () => page.evaluate(() => window.__cityWarp(-80, 0.6, 0)),
  arcade: async () => page.evaluate(() => window.__cityWarp(40, 0.6, 0)),
  opera: async () => page.evaluate(() => window.__cityOpera?.spawn?.()),
  gallery: async () => page.evaluate(() => window.__cityGallery?.spawn?.()),
  ashram: async () => page.evaluate(() => { window.__cityAshram?.spawn?.(); }),
};
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); };

let escapes = 0;
for (const [name, go] of Object.entries(PLACES)) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  await go();
  await page.waitForTimeout(3000);
  const p = await page.evaluate(() => window.__cityDebug.camPose());
  const where = await page.evaluate(([x, y, z]) => window.__cityDebug.indoorsAt(x, y + 1, z), [p.px, p.py, p.pz]);
  if (!where) { console.log(`${name}: player not indoors at`, p.px.toFixed(1), p.py.toFixed(1), p.pz.toFixed(1), "(skipped)"); continue; }
  let out = 0, n = 0, minD = 99;
  for (const pitch of [0.25, 0.95]) {
    for (let i = 0; i < 8; i++) {
      const yaw = (i / 8) * Math.PI * 2;
      await page.evaluate(([y, pt]) => window.__cityCam(9, pt, y), [yaw, pitch]);
      await page.waitForTimeout(1200);
      const c = await page.evaluate(() => window.__cityDebug.camPose());
      const cw = await page.evaluate(([x, y, z]) => window.__cityDebug.indoorsAt(x, y, z), [c.x, c.y, c.z]);
      const behind = await page.evaluate(() => window.__cityDebug.camBehindWall());
      const d = Math.hypot(c.x - c.px, c.y - c.py - 1.5, c.z - c.pz);
      minD = Math.min(minD, d);
      n++;
      if (cw !== where || behind) { out++; console.log(`  ${name} yaw ${yaw.toFixed(2)} pitch ${pitch}: camera in ${cw}${behind ? ' behind a wall' : ''} (${c.x.toFixed(1)}, ${c.y.toFixed(1)}, ${c.z.toFixed(1)})`); }
      if (i === 3 && pitch === 0.25) await snap(name);
    }
  }
  escapes += out;
  console.log(`${name} (${where}): ${n - out}/${n} poses inside, closest ${minD.toFixed(2)} m`);
}
await browser.close();
console.log(escapes ? `FAIL: ${escapes} poses left the building` : "OK: the camera never left the building");
process.exit(escapes ? 1 : 0);
