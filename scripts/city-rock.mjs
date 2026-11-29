#!/usr/bin/env node
/**
 * city-rock: play the Rock Break (src/city/quests/rockBreak.ts) and photograph it.
 *
 *     node scripts/city-rock.mjs <outDir>
 *
 * Dev server on 5184 (`npx vite --port 5184 --host 127.0.0.1`). Frames come
 * from `__cityDebug.snapshot()` (page.screenshot() is blank under
 * SwiftShader). Hook: `window.__cityQuests.dev().rock(op, arg)` with ops
 * start, keys, escape, boat, seek, hurtGuard, soak, quit.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-rock";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let bad = 0;
page.on("pageerror", (e) => {
  bad++;
  console.log("pageerror", String(e).slice(0, 400));
});
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityQuests && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const R = (op, arg) => page.evaluate(([op, arg]) => window.__cityQuests.dev().rock(op, arg), [op, arg]);
const ui = async () => JSON.stringify(await page.evaluate(() => window.__cityQuests.ui()));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const shot = (eye, look, fov = 50) => page.evaluate((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
const unshot = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const settle = async (ms) => { await render(false); await page.waitForTimeout(ms); await render(true); };

const s0 = await R();
const [cx, cy, cz] = s0.cage;
console.log("cage", s0.cage, "guards", JSON.stringify(s0.guards));
await warp(cx + 1, cy + 0.3, cz + 4.5);
await settle(4000);
console.log("near lou:", await ui());
await page.evaluate(() => window.__cityCam?.(6, 0.25, Math.PI));
await settle(2500);
await snap("01-lou-in-his-cage");
await shot([cx + 14, cy + 9, cz + 18], [cx, cy + 1, cz - 2], 55);
await settle(2500);
await snap("02-guards-on-patrol");
await unshot();
console.log("act:", await page.evaluate(() => window.__cityQuests.act()));
await settle(600);
console.log("dialog:", await ui());
console.log("accept:", await page.evaluate(() => window.__cityQuests.act()));
await settle(1500);
let st = await R();
console.log("phase", st.phase, "lights", JSON.stringify(st.lights));
console.log("tracker:", await ui());
// Overview of the island with the searchlights on in daylight.
await shot([cx + 40, cy + 30, cz + 55], [cx + 4, cy, cz + 18], 55);
await settle(2500);
await snap("03-searchlights-and-keys");
await unshot();
// Walk into a guard's view: he should chase and spray.
const g = st.guards[2];
await warp(g.x + 3, g.y + 0.3, g.z + 3);
await settle(5000);
st = await R();
console.log("after meeting guard: alarm", st.alarm.toFixed(0), "soak", st.soak.toFixed(0), JSON.stringify(st.guards[2]));
await page.evaluate(() => window.__cityCam?.(7, 0.3, 0.6));
await settle(1200);
await snap("04-guard-sprays-you");
// Splat him.
await R("hurtGuard", 2);
await R("hurtGuard", 2);
await settle(2500);
st = await R();
console.log("guard down:", JSON.stringify(st.guards[2]));
await snap("05-guard-splatted");
// Soak through: back to the yard.
await R("soak", 100);
await settle(2000);
st = await R();
console.log("after caught: phase", st.phase, "player", JSON.stringify((await page.evaluate(() => window.__cityQuests.dev())).last));
// Keys and the gate.
await R("keys");
await warp(cx + 1, cy + 0.3, cz + 3.2);
await settle(3000);
console.log("at gate:", await ui());
console.log("unlock:", await page.evaluate(() => window.__cityQuests.act()));
await settle(3000);
st = await R();
console.log("phase", st.phase, "lou", st.lou);
await page.evaluate(() => window.__cityCam?.(7, 0.35, 2.4));
await settle(2000);
await snap("06-lou-is-out");
// To the raft.
const [rx, ry, rz] = st.raft;
await warp(rx + 1.5, ry + 0.3, rz);
await settle(5000);
console.log("at raft:", await ui());
console.log("board:", await page.evaluate(() => window.__cityQuests.act()));
await settle(3000);
st = await R();
console.log("boat:", st.phase, st.u.toFixed(3), st.boat, "chase", st.chase);
await R("seek", 0.35);
await settle(5000);
st = await R();
console.log("mid-ride:", st.u.toFixed(3), "chase", st.chase, "hp", st.chaseHp, await ui());
await page.evaluate(() => window.__cityCam?.(9, 0.3, 0.3));
await settle(1500);
await snap("07-getaway-boat-chase");
await R("seek", 0.97);
await settle(6000);
st = await R();
console.log("end:", st.phase, "player", JSON.stringify((await page.evaluate(() => window.__cityQuests.dev())).last));
await snap("08-free-at-the-pier");
console.log("log:", JSON.stringify((await page.evaluate(() => window.__cityQuests.log())).quests.at(-1)));
console.log("errors", bad);
await browser.close();
process.exit(bad ? 1 : 0);
