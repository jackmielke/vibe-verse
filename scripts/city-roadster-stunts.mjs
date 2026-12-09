#!/usr/bin/env node
/**
 * city-roadster-stunts: photograph the stunt beach and run the Volt Loop and
 * the Car Hop. Dev server on 5184.
 *
 *     node scripts/city-roadster-stunts.mjs <outDir> [views|loop|hop|slow|map]...
 *
 * The car is stepped with `__cityRoadster.sim` (no frames), so each stunt is
 * paused at its big moments for a photo. Fails if a stunt does not start,
 * does not end on the wheels, or a slow car goes through the ramp.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-stunts";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let fails = 0;
page.on("pageerror", (e) => { fails++; console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=roadster&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityRoadster && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const R = (fn, arg) => page.evaluate(([fn, arg]) => window.__cityRoadster[fn](...(arg ?? [])), [fn, arg]);
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const check = (ok, label) => { console.log(ok ? "ok  " : "FAIL", label); if (!ok) fails++; };
const snap = async (name, wait = 3000) => {
  await page.waitForTimeout(wait);
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const page2 = async (name) => { await page.waitForTimeout(2500); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log("→", name); };

if (want("views")) {
  await shot({ eye: [222, 26, -40], look: [194, 8, -76], fov: 55 });
  await snap("loop-aerial", 5000);
  await shot({ eye: [212, 4, -52], look: [194, 9, -80], fov: 60 });
  await snap("loop-runin");
  await shot({ eye: [210, 7, 46], look: [194, 1, 20], fov: 55 });
  await snap("hop");
  await shot({ eye: [130, 3, -50], look: [150, 6, -70], fov: 60 });
  await snap("pylon");
  await shot({ eye: [10, 30, 30], look: [154, 30, -86], fov: 50 });
  await snap("beacon-from-plaza");
  await shot(null);
}

if (want("loop") || want("hop") || want("slow")) {
  await R("board");
  await page.waitForTimeout(500);
}

const pose = async () => { const s = await R("state"); const st = await R("stunt"); return { s, st }; };

if (want("loop")) {
  await R("runUp", ["loop", 22]);
  await R("sim", [{ throttle: 1 }, 0.4]);
  let p = await pose();
  check(p.st?.kind === "loop", `loop started (${p.st?.phase})`);
  await R("sim", [{ throttle: 1 }, 0.62]);
  await snap("loop-climb");
  for (let i = 0; i < 40; i++) { p = await pose(); if (p.st?.phase === "hang") break; await R("sim", [{}, 0.1]); }
  check(p.st?.phase === "hang", "hangs upside down at the lip");
  console.log("  at", p.s.pos, "pitch", p.s.pitch.toFixed(2));
  await snap("loop-hang");
  await R("sim", [{}, 1.1]);
  await snap("loop-roll");
  for (let i = 0; i < 60; i++) { p = await pose(); if (!p.st) break; await R("sim", [{}, 0.1]); }
  const u = await R("ui");
  check(!p.st && p.s.mode === "drive" && Math.abs(p.s.roll) < 0.01, `landed on its wheels at z ${p.s.pos.z.toFixed(1)} y ${p.s.pos.y.toFixed(2)}`);
  check(u.inCar, "still in the car");
  await snap("loop-landed");
}

if (want("hop")) {
  await R("runUp", ["hop", 20]);
  await R("sim", [{ throttle: 1 }, 0.5]);
  let p = await pose();
  check(p.st?.kind === "hop", `hop started (${p.st?.phase})`);
  for (let i = 0; i < 30; i++) { p = await pose(); if (p.st?.phase === "fly" && p.st.pos.z < 20) break; await R("sim", [{}, 0.05]); }
  console.log("  over the cars at", p.s.pos, "roll", p.s.roll.toFixed(2));
  check(p.s.pos.y > 3, "clears the cars");
  await snap("hop-over");
  for (let i = 0; i < 60; i++) { p = await pose(); if (!p.st) break; await R("sim", [{}, 0.1]); }
  check(!p.st && p.s.mode === "drive", `hop landed at z ${p.s.pos.z.toFixed(1)}`);
  check(p.s.pos.z < 12, "landed past the cars");
}

if (want("slow")) {
  await R("runUp", ["loop", 6]);
  await R("sim", [{ throttle: 0.15 }, 3]);
  const p = await pose();
  const u = await R("ui");
  check(!p.st, "a slow car does not loop");
  check(p.s.pos.z > -77, `and stops at the ramp (z ${p.s.pos.z.toFixed(1)}, note "${u.note}")`);
}

if (want("map")) {
  const st = await R("state");
  if ((await R("ui")).inCar) { await R("land"); await R("act"); }
  await page.evaluate(() => window.__cityWarp?.(0, 1.5, 0));
  await page.waitForTimeout(3000);
  await page2("minimap");
  await page.keyboard.press("KeyM");
  await page2("fullmap");
  const r = await page.evaluate(() => window.__cityLiveMap.goPin("roadster"));
  check(r.ok, "Go there on the pin works");
  await page.waitForTimeout(2000);
  const me = await page.evaluate(() => window.__cityRoadster.player());
  check(Math.hypot(me[0] - 158, me[2] + 79.5) < 8, `landed by the car (${me.map((v) => v.toFixed(1))})`);
}

console.log(fails ? `${fails} FAILED` : "all ok");
await browser.close();
process.exit(fails ? 1 : 0);
