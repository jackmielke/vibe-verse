#!/usr/bin/env node
/**
 * city-heist: play The Great Un-Filing (src/city/quests/heist.ts) and photograph it.
 *
 *     node scripts/city-heist.mjs <outDir> [quick]
 *
 * Dev server on 5184 (`npx vite --port 5184 --host 127.0.0.1`). Frames come
 * from `__cityDebug.snapshot()` (page.screenshot() is blank under
 * SwiftShader). Hook: `window.__cityQuests.dev().heist(op, arg)` with ops
 * start, gate, items, door, unfile, kite, flight, seek, denied, grace, quit.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-heist";
const QUICK = process.argv[3] === "quick";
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
page.on("console", (m) => {
  if (m.type() === "error" && /shader|heist|THREE/i.test(m.text())) console.log("console", m.text().slice(0, 300));
});
await page.goto("http://127.0.0.1:5184/city?spawn=heist", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityQuests && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const H = (op, arg) => page.evaluate(([op, arg]) => window.__cityQuests.dev().heist(op, arg), [op, arg]);
const ui = async () => JSON.stringify(await page.evaluate(() => window.__cityQuests.ui()));
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const shot = (eye, look, fov = 50) => page.evaluate((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
const unshot = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const settle = async (ms) => { await render(false); await page.waitForTimeout(ms); await render(true); };

let s = await H();
console.log("spots", JSON.stringify(s.spots));
await settle(4000);
console.log("at spawn:", await ui());
await snap("01-forecourt");
await shot([22, 22, -6], [40, 0, -41], 55);
await settle(2500);
await snap("02-aerial-no-roof");
await unshot();
// Talk to Vibey and accept.
const [vx, , vz] = s.spots.vibey;
await warp(vx + 1.5, 0.3, vz + 1.2);
await settle(3000);
console.log("near vibey:", await ui());
console.log("act:", await page.evaluate(() => window.__cityQuests.act()));
await settle(500);
console.log("dialog:", await ui());
await page.evaluate(() => window.__cityQuests.choose("go"));
await settle(1500);
s = await H();
console.log("phase", s.phase);
await snap("03-disguised");
// Desk clerk.
const [cx, , cz] = s.spots.clerk;
await warp(cx - 0.4, 0.3, cz + 1.6);
await settle(2500);
console.log("near clerk:", await ui());
await page.evaluate(() => window.__cityQuests.act());
await settle(400);
console.log("clerk dialog:", await ui());
await page.evaluate(() => window.__cityQuests.choose("medium"));
await settle(800);
s = await H();
console.log("gate open", s.gateOpen);
await shot([40, 12, -30], [40, 0, -40], 60);
await settle(2500);
await snap("04-records-room");
await unshot();
if (!QUICK) {
  // Get stamped DENIED: run in front of a clerk.
  const c1 = s.clerks[1];
  console.log("clerk1", c1);
  await H("denied");
  await settle(1200);
  s = await H();
  console.log("after denied caught=", s.caught);
}
// Items via their prompts.
for (const [key, dx] of [["form", -1], ["stamp", -1], ["note", 1.2]]) {
  const [x, , z] = s.spots[key];
  await H("grace", 30);
  await warp(x + dx, 0.3, z);
  await settle(2500);
  console.log(key, await ui());
  await page.evaluate(() => window.__cityQuests.act());
  await settle(500);
}
s = await H();
console.log("have", JSON.stringify(s.have));
// The red tape hall.
await shot([46, 6, -42], [38, 1, -46], 60);
await settle(2500);
await snap("05-red-tape");
await unshot();
const [dx, , dz] = s.spots.door;
await warp(dx, 0.3, dz + 0.6);
await settle(2500);
console.log("door:", await ui(), "beams", JSON.stringify((await H()).beams), "tangled", (await H()).tangled);
await page.evaluate(() => window.__cityQuests.act());
await settle(400);
console.log("pw:", await ui());
await page.evaluate(() => window.__cityQuests.choose("pw-right"));
await settle(300);
await page.evaluate(() => window.__cityQuests.choose("kachunk"));
await settle(3000);
s = await H();
console.log("door open", s.doorOpen);
await shot([40, 7, -43.5], [40, 1, -50], 62);
await settle(2500);
await snap("06-vault-open");
await unshot();
await warp(40, 0.3, -49.6);
await settle(2000);
console.log("vault:", await ui());
await page.evaluate(() => window.__cityQuests.act());
await settle(2500);
s = await H();
console.log("phase", s.phase);
await shot([24, 16, -24], [40, 6, -46], 60);
await settle(3000);
await snap("07-unfiled");
await unshot();
await H("kite");
await warp(34, 0.3, -33);
await H("grace", 0);
const before = (await H()).clerks;
await settle(3000);
s = await H();
console.log("chasers before", JSON.stringify(before), "after", JSON.stringify(s.clerks), "caught", s.caught);
await shot([46, 8, -30], [40, 0, -40], 60);
await settle(1500);
await snap("08-chase");
await unshot();
await H("flight");
await H("seek", 0.35);
await settle(2000);
await snap("09-kite-ride");
await H("seek", 0.995);
await settle(3000);
s = await H();
console.log("phase", s.phase, await ui());
await snap("10-home");
console.log("pageerrors", bad);
await browser.close();
process.exit(bad ? 1 : 0);
