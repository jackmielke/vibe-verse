#!/usr/bin/env node
/**
 * city-roadster: photograph the Volt Skyport and fly the Volt Roadster.
 * Dev server on 5184.
 *
 *     node scripts/city-roadster.mjs <outDir> [views|fly|skyway|courier|phone]...
 *
 * SwiftShader draws well under a frame a second, so the car is stepped with
 * `__cityRoadster.sim(input, seconds)` (30 Hz, no drawing) and only the
 * photos wait for a frame. `skyway` flies the whole course on a simple
 * autopilot (steer at the next target, climb or sink to its height) and
 * fails if it hits anything or cannot finish: that is the check that the
 * rings are flyable, not just pretty.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-roadster";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const phone = ONLY.includes("phone");
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
let fails = 0;
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /roadster|shader|THREE|WebGL/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 400)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=roadster&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityRoadster && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name, wait = 2500) => {
  await page.evaluate(() => window.__cityRoadster.snapCam());
  await page.waitForTimeout(wait);
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const R = (fn, arg) => page.evaluate(([fn, arg]) => window.__cityRoadster[fn](...(arg ?? [])), [fn, arg]);
const shot = (s) => page.evaluate((s) => window.__cityLandmarks.shot(s), s);
const ui = async (label) => { const u = await R("ui"); console.log(label, JSON.stringify(u)); return u; };
const check = (ok, label) => { console.log(ok ? "ok  " : "FAIL", label); if (!ok) fails++; };

if (want("views")) {
  await shot({ eye: [128, 26, -46], look: [156, 2, -84], fov: 55 });
  await snap("skyport-aerial", 4000);
  await shot({ eye: [146, 2.2, -74], look: [154, 0.8, -86], fov: 50 });
  await snap("turntable");
  await shot({ eye: [172, 4, -62], look: [160, 1, -82], fov: 55 });
  await snap("pad-and-showroom");
  await shot(null);
  await snap("spawn");
  await ui("near?");
}

if (want("fly") || want("skyway") || want("courier") || phone) {
  // Walk up to the car and get in.
  const st = await R("state");
  await page.evaluate(([x, y, z]) => window.__cityWarp(x + 2.5, y + 0.3, z + 2.5), [st.pos.x, st.pos.y, st.pos.z]);
  await page.waitForTimeout(1500);
  const u0 = await ui("by the car");
  check(u0.near, "standing by the car offers Get in");
  if (phone) await snap("phone-near");
  await R("act");
  await page.waitForTimeout(800);
  const u1 = await ui("in the car");
  check(u1.inCar && u1.mode === "drive", "in the car, on its wheels");
  await snap(phone ? "phone-drive" : "drive-cam");
}

if (want("fly") || phone) {
  await R("sim", [{ throttle: 0.6 }, 1.5]);
  await snap(phone ? "phone-rolling" : "rolling", 1500);
  await R("sim", [{ lift: 1 }, 0.4]);
  await snap(phone ? "phone-takeoff" : "takeoff", 1500);
  await R("sim", [{ lift: 1 }, 2.5]);
  const u = await ui("climbed");
  check(u.mode === "air" && u.ft > 30, "lifted off and climbed");
  await snap(phone ? "phone-hover" : "hover");
  await R("sim", [{ throttle: 1, boost: 1 }, 4]);
  await snap("boost", 1500);
  await R("sim", [{ throttle: 0.6, steer: 1 }, 1.2]);
  await snap("bank", 1500);
}

/** Fly at the next target until the run ends. */
async function autopilot(label, maxS) {
  const res = await page.evaluate(async (maxS) => {
    const r = window.__cityRoadster;
    let bumps = 0;
    let lastBump = 99;
    const trace = [];
    let lastStep = -1;
    for (let i = 0; i < maxS * 10; i++) {
      const u = r.ui();
      if (!u.run) return { done: true, u, bumps, trace };
      const p0 = r.state().pos;
      if (u.run.step !== lastStep || i % 100 === 0) {
        lastStep = u.run.step;
        trace.push([Math.round(u.run.time), u.run.step, Math.round(p0.x), Math.round(p0.y), Math.round(p0.z), u.target?.dist, u.target?.up]);
      }
      const tg = u.target;
      const st = r.state();
      lastBump = st.bumpAge;
      if (lastBump < 0.1) bumps++;
      let input = { throttle: 0, steer: 0, lift: 0, sink: 0, boost: 0 };
      if (tg) {
        const steer = Math.max(-1, Math.min(1, tg.rel * 2.5));
        const landing = u.run.landing || u.run.game === "courier";
        const near = tg.dist < 30;
        // Courier stops and the pad: arrive over it high enough, then come straight down.
        const wantUp = landing && near ? (tg.dist < 3.5 ? (tg.up > 1 ? tg.up : -999) : tg.up > -2 ? tg.up + 4 : 0) : landing ? 14 + tg.up : tg.up;
        input = {
          // Slow for the corners, like a person would.
          // Close in: turn on the spot first, then creep over it.
          throttle: landing && near ? (Math.abs(tg.rel) > 0.4 && tg.dist > 3 ? (Math.hypot(st.vel.x, st.vel.z) > 1 ? -1 : 0) : tg.dist > 2.5 ? Math.min(0.5, tg.dist / 25) : Math.hypot(st.vel.x, st.vel.z) > 0.5 ? -0.6 : 0)
            : Math.abs(tg.rel) > 0.6 ? (Math.hypot(st.vel.x, st.vel.z) > 14 ? -1 : 0.2)
            : Math.abs(tg.rel) > 0.25 ? 0.3
            : landing && tg.dist < 60 ? 0.4 : 1,
          steer,
          lift: wantUp > 1.5 ? 1 : 0,
          sink: wantUp < -1.5 ? 1 : 0,
          boost: 0,
        };
        // Pressed against a wall: back off and climb over it.
        if (st.bumpAge < 0.6) { input.lift = 1; input.sink = 0; input.throttle = -0.5; }
        // Landing needs to be gentle.
        if (landing && near && st.vel.y < -9) input.sink = 0;
        if (st.mode === "drive" && (!(landing && near) || tg.up > 2)) input.lift = 1;
      }
      r.sim(input, 0.1);
    }
    return { done: false, u: r.ui(), bumps, trace };
  }, maxS);
  console.log(label, JSON.stringify(res));
  return res;
}

if (want("skyway")) {
  // Start from the street below the start ring, in the air.
  const rings = await R("rings");
  await R("place", [rings[0][0] + 30, 15, rings[0][2], Math.PI / 2, "air"]);
  await R("sim", [{}, 0.5]);
  // Fly through ring 0 to start.
  await page.evaluate(() => {
    const r = window.__cityRoadster;
    for (let i = 0; i < 80 && !r.ui().run; i++) {
      const tg = r.ui().target;
      r.sim({ throttle: 0.7, steer: tg ? Math.max(-1, Math.min(1, tg.rel * 2.5)) : 0, lift: tg && tg.up > 1 ? 1 : 0, sink: tg && tg.up < -1 ? 1 : 0 }, 0.1);
    }
  });
  const started = await ui("after the start ring");
  check(started.run?.game === "skyway", "flying through the start ring starts the Skyway");
  const out = await autopilot("skyway", 240);
  check(out.done && out.u.result?.game === "skyway", "autopilot finished the Skyway and landed on the pad");
  check(out.bumps <= 3, `few bumps on the way (${out.bumps})`);
  await snap("skyway-done");
}

if (want("courier")) {
  await R("place", [165, 0.1, -60, 0, "drive"]);
  await R("courier");
  const u = await ui("courier start");
  check(u.run?.game === "courier" && u.run.total > 0, "courier run starts with rooftops");
  console.log("route", JSON.stringify(await R("route")));
  await R("sim", [{ lift: 1 }, 2]);
  await snap("courier-beam");
  const out = await autopilot("courier", 300);
  check(out.done && out.u.result?.game === "courier", "autopilot landed on every rooftop and back on the pad");
}

if (phone) await snap("phone-end");
console.log(`errors: ${errors}, fails: ${fails}`);
await browser.close();
process.exit(errors || fails ? 1 : 0);
