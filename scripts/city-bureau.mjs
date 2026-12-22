#!/usr/bin/env node
/**
 * city-bureau — photograph The Bureau Strikes on /city and play its rules.
 *
 *     node scripts/city-bureau.mjs [outDir] [W]
 *
 * Needs a dev server on port 5184 (ORBIT_PORT). The raid runs off the wall
 * clock; `__cityBureau.seek("warning"|"raid"|"late"|"wrap")` jumps there and
 * fast-forwards. ONLY=a,b picks steps. Fails if a step does not land: the
 * squads must leave, a building must go ON HOLD, the tape must come off with
 * E, and the Bureau Report must open.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-bureau");
const W = Number(process.argv[3] ?? 1280);
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.5625) } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && /shader|THREE|WebGL|bureau/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=bureau&bureau=warning`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__cityBureau, null, { timeout: 300000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const dbg = () => page.evaluate(() => window.__cityBureau.debug());
const fails = [];
const check = (ok, what) => { console.log(`   ${ok ? "✓" : "✗"} ${what}`); if (!ok) fails.push(what); };
const shot = async (name, wait = 3000) => {
  await render(true);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`);
  await render(false);
};
const warp = async (x, y, z, cam) => {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(([x, y, z, cam]) => { window.__cityWarp(x, y, z); if (cam) window.__cityCam(...cam); }, [x, y, z, cam]);
    await page.waitForTimeout(500);
  }
};
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const want = (k) => !only || only.includes(k);
const seek = (w) => page.evaluate((w) => window.__cityBureau.seek(w), w);

if (want("warning")) {
  console.log("· the warning: inspectors lined up on the forecourt");
  await seek("warning");
  await page.waitForTimeout(4000);
  const d = await dbg();
  check(d.clock.phase === "warning" && d.units.length >= 10, `warning with ${d.units.length} inspectors (${d.plan?.directive})`);
  await warp(42, 0.2, -18, [9, 0.2, 0.15]);
  await shot("01-forecourt");
}
if (want("raid")) {
  console.log("· the raid: squads out on the streets");
  await seek("raid");
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__cityBureau.seek("late"));
  await page.waitForTimeout(4000);
  const d = await dbg();
  const walking = d.units.filter((u) => u.state === "walk" || u.state === "post");
  check(walking.length >= 4, `${walking.length} inspectors out at 2:50`);
  check(d.held.length >= 1, `ON HOLD after 2:50: ${d.held.join(", ")}`);
  const u = walking.find((w) => w.state === "walk") ?? walking[0];
  if (u) {
    await warp(u.x + 4, 0.2, u.z + 6, [7, 0.18, 0.6]);
    await shot("02-squad");
  }
}
if (want("held")) {
  console.log("· a building ON HOLD, guarded; knock the guards over, rip the tape");
  await seek("late");
  await page.waitForTimeout(3000);
  let d = await dbg();
  const key = d.held[0];
  check(!!key, `a held building (${key})`);
  if (key) {
    const sq = d.plan.squads.findIndex((s) => d.record && d.record.targets[d.plan.squads.indexOf(s)] === key);
    const spot = await page.evaluate((k) => {
      const t = { arcade: [56.5, 0, 1, 0], bizrow: [0, -23.5, 0, 1], chinatown: [-40, -23.5, 0, 1], market: [-120, -23.5, 0, 1], burj: [0, -63.5, 0, 1], heights: [40, 23.5, 0, -1], dude: [80, 23.5, 0, -1], eiffel: [23.5, 80, -1, 0], skyport: [160, -63.5, 0, 1], cntower: [-120, -103.5, 0, 1], gallery: [103.5, 160, -1, 0] }[k];
      return t;
    }, key);
    void sq;
    const [sx, sz, nx, nz] = spot;
    // Stand out in the street looking back at the barricade.
    await warp(sx + nx * 6, 0.2, sz + nz * 6, [6, 0.15, Math.atan2(nx, nz)]);
    await shot("03-on-hold");
    const near = await page.evaluate(() => window.__cityBureau.hud().near);
    // Walk up to the tape.
    await warp(sx - nx * 0.2, 0.2, sz - nz * 0.2, [5, 0.2, Math.atan2(nx, nz)]);
    let h = await page.evaluate(() => window.__cityBureau.hud());
    check(!!h.near, `at the tape: ${JSON.stringify(h.near)} (from the street: ${JSON.stringify(near)})`);
    // Knock every guard over with thrown snowballs (several tries, SwiftShader is slow).
    for (let k = 0; k < 14 && h.near?.guarded; k++) {
      const us = (await dbg()).units.filter((u) => (u.state === "post" || u.state === "walk") && Math.hypot(u.x - sx, u.z - sz) < 8);
      for (const u of us) await page.evaluate(([x, z]) => window.__citySnowWar.throwAt(x, 0.8, z), [u.x, u.z]);
      await page.waitForTimeout(2500);
      h = await page.evaluate(() => window.__cityBureau.hud());
    }
    check(h.near && !h.near.guarded, "guards knocked over");
    await shot("04-guards-down", 1500);
    await page.keyboard.down("KeyE");
    for (let k = 0; k < 40; k++) {
      await page.waitForTimeout(1000);
      d = await dbg();
      if (!d.held.includes(key)) break;
    }
    await page.keyboard.up("KeyE");
    check(!d.held.includes(key), `ripped the tape off ${key}`);
    check(d.record?.freed?.some((f) => f.key === key), `the record names who freed it: ${JSON.stringify(d.record?.freed)}`);
    await shot("05-freed", 1500);
  }
}
if (want("wrap")) {
  console.log("· the end, and the Bureau Report");
  // Three seconds before the end, so this page sees the clock run out.
  await seek("end");
  await page.waitForFunction(() => window.__cityBureau.debug().clock.phase === "wrap", null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  const d = await dbg();
  check(!!d.record?.outcome, `outcome ${d.record?.outcome}, held at end ${JSON.stringify(d.record?.heldAtEnd)}`);
  await warp(47, 0.2, -22, [4.6, 0.05, 0]);
  await shot("06-board", 3000);
  await page.evaluate(() => window.__cityBureau.read(true));
  await page.waitForSelector('[data-testid="bureau-reader"] img', { timeout: 30000 });
  const img = await page.$('[data-testid="bureau-reader"] img');
  const src = await img.getAttribute("src");
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${OUT}/07-bureau-report.jpg`, Buffer.from(src.split(",")[1], "base64"));
  console.log("   → 07-bureau-report.jpg");
  check(src.length > 50000, "the Bureau Report page drew");
  await page.screenshot({ path: `${OUT}/08-reader.png` });
  await page.evaluate(() => window.__cityBureau.read(false));
}
if (errors.length) console.log("errors:\n" + errors.join("\n"));
await browser.close();
if (fails.length || errors.some((e) => e.startsWith("pageerror"))) {
  console.log(`FAILED: ${fails.join("; ")}`);
  process.exit(1);
}
console.log("ok");
