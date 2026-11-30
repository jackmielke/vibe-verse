#!/usr/bin/env node
/**
 * city-blasters: the jets' blasters, the target drones, and Master Moss and
 * Bloop on the carrier deck.
 *
 *     node scripts/city-blasters.mjs <outDir>
 *
 * Needs a dev server on 5184. Boards a Spearhead, puts it behind a drone,
 * holds R and checks a drone goes down; then photographs the sage and the
 * droid by the island. Frames via `__cityDebug.snapshot()`.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-blasters";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
const fail = [];
page.on("pageerror", (e) => { errors++; console.log("pageerror", String(e).slice(0, 400)); });
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) { errors++; console.log("console", m.text().slice(0, 300)); } });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityJets && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("→", name); };
const J = (fn, ...a) => page.evaluate(([fn, a]) => window.__cityJets[fn](...a), [fn, a]);
const shot = (eye, look, fov = 55) => page.evaluate(([eye, look, fov]) => window.__cityLandmarks.shot({ eye, look, fov }), [eye, look, fov]);
const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) fail.push(what); };

const sched = await J("schedule");
await J("showAt", sched.length + 30);

// The sage and the droid, forward of the island.
await page.evaluate(() => window.__cityWarp(215, 16.6, 652));
await page.waitForTimeout(4000);
const folk = await page.evaluate(() => window.__cityFolk?.where?.() ?? null);
const moss = folk?.find((f) => f.id === "moss");
const bloop = folk?.find((f) => f.id === "bloop");
console.log("moss", JSON.stringify(moss), "bloop", JSON.stringify(bloop));
check(moss && Math.abs(moss.y - 16) < 0.6, "Master Moss stands on the deck");
check(bloop && Math.abs(bloop.y - 16) < 0.6, "Bloop rolls on the deck");
for (const [name, eye, look, fov] of [
  ["01-moss-bloop", [213.5, 17.6, 637.5], [219, 16.6, 646], 45],
  ["02-moss-close", [218.2, 16.9, 641.5], [219.5, 16.6, 644], 40],
  ["02b-moss-front", [220.5, 17.0, 647.2], [219.5, 16.6, 644], 40],
  ["02c-bloop-front", [221, 17.2, 645.5], [223, 16.5, 642], 40],
  ["03-deck-wide", [205, 22, 625], [219, 17, 655], 55],
]) {
  await shot(eye, look, fov);
  await page.waitForTimeout(3500);
  await snap(name);
}
await page.evaluate(() => window.__cityLandmarks.shot(null));

// Blasters.
await J("line", ["spearhead", "angel", "trident", "starwing", "nomad", "lancer"], [0, 0, 1, 0, 0, 0]);
await J("board", 0);
await page.waitForTimeout(1500);
const drones = await J("drones");
check(drones.length === 6 && drones.every((d) => d.up), "six drones up");
const d0 = drones[0].pos;
// Sit 70 m behind drone 0, level, nose on it, slow.
const ang = Math.atan2(d0[0] - 200, d0[2] - 690);
const px = d0[0] + Math.sin(ang) * 0 - 70 * Math.sin(ang);
const pz = d0[2] - 70 * Math.cos(ang);
const yaw = Math.atan2(d0[0] - px, d0[2] - pz);
await J("place", px, d0[1], pz, yaw, 60);
await page.keyboard.down("KeyR");
let downed = false;
for (let i = 0; i < 25 && !downed; i++) {
  await page.waitForTimeout(700);
  if (i === 3) await snap("04-blasters");
  if (i === 5) { const st = await J("state"); const p = st.pos; await shot([p[0] + 25 * Math.cos(yaw), p[1] + 4, p[2] - 25 * Math.sin(yaw)], [p[0] + 30 * Math.sin(yaw), p[1], p[2] + 30 * Math.cos(yaw)], 50); await page.waitForTimeout(400); await snap("04b-blasters-side"); await page.evaluate(() => window.__cityLandmarks.shot(null)); }
  const now = await J("drones");
  downed = now.some((d) => !d.up);
  if (!downed) {
    const n = now[0].pos;
    await J("place", n[0] - 45 * Math.sin(yaw), n[1], n[2] - 45 * Math.cos(yaw), yaw, 60);
    if (i < 3) console.log("drone", n.map(Math.round).join(","), "jet", JSON.stringify((await J("state")).pos?.map?.(Math.round)));
  }
}
await page.keyboard.up("KeyR");
check(downed, "a drone went down");
await page.waitForTimeout(1500);
await snap("05-after");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
