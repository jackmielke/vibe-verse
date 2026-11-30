#!/usr/bin/env node
/**
 * city-fleet — the VVS Daybreak's flight line, the way a player gets to it.
 *
 *     node scripts/city-fleet.mjs <outDir>
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Sets the line to one of each type, photographs the ship, takes the tender
 * from Angel Field exactly as a player would (E by the boat), walks from
 * where it drops you to the nearest gold ring, checks the pill names the
 * jet, boards with E, takes off, then crashes into the sea and checks the
 * spot stays empty with a countdown. Frames via `__cityDebug.snapshot()`.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-fleet";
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
await J("showAt", sched.length + 30); // the Diamond parked
console.log("line:", JSON.stringify(await J("line", ["angel", "skylark", "lancer", "starwing", "spearhead", "trident"], [0, 0, 0, 0, 1, 0])));
const spots = await J("spots");

for (const [name, eye, look, fov] of process.env.SKIP_SHIP ? [] : [
  ["01-ship-aerial", [110, 70, 900], [200, 10, 660], 50],
  ["02-ship-side", [330, 14, 650], [200, 12, 660], 50],
  ["03-ship-bow", [215, 30, 450], [200, 14, 600], 50],
  ["04-flight-line", [195, 24, 800], [217, 16, 730], 55],
  ["05-island", [180, 26, 700], [219, 26, 670], 55],
]) {
  await shot(eye, look, fov);
  await page.waitForTimeout(3500);
  await snap(name);
}
await page.evaluate(() => window.__cityLandmarks.shot(null));
if (process.env.ONLY_SHIP) { await browser.close(); process.exit(errors ? 1 : 0); }

// Angel Field: no jets to fly here any more.
// The tender, the way a player takes it: walk out along the jetty from the street.
await page.evaluate(() => window.__cityWarp(20, 1.5, 192));
await page.waitForTimeout(2500);
for (const z of [200, 214, 226]) { await page.evaluate((z) => window.__cityWarp(20, 1.6, z), z); await page.waitForTimeout(900); }
await page.waitForTimeout(2000);
console.log("on the jetty:", JSON.stringify(await page.evaluate(() => window.__cityPos?.() ?? null)));
check(!(await J("ui")).near, "no jets on the shore");
await shot([40, 12, 185], [20, 0.5, 220], 50);
await page.waitForTimeout(3000);
await snap("05b-jetty");
await page.evaluate(() => window.__cityLandmarks.shot(null));
await page.waitForTimeout(3000);
check((await J("ui")).tender === "carrier", "tender pill on the jetty");
await page.keyboard.press("KeyE");
await page.waitForTimeout(3000);
const arrived = await page.evaluate(() => window.__cityPos?.() ?? null);
console.log("dropped at:", JSON.stringify(arrived));
await snap("06-off-the-tender");
// Walk to the nearest ring: from the drop point, straight at spot 3 (z 760).
const [sx, sy, sz] = spots[3];
const from = arrived.p;
for (let k = 1; k <= 6; k++) {
  const u = k / 6;
  const x = from[0] + (sx + 4 - from[0]) * u;
  const z = from[2] + (sz + 5 - from[2]) * u;
  await page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, sy + 0.5, z]);
  await page.waitForTimeout(700);
}
await page.waitForTimeout(2500);
const ui = await J("ui");
console.log("by spot 3:", JSON.stringify(ui.nearJet));
check(ui.near && ui.nearJet?.name === "Starwing", "near the Starwing");
check(!!(await page.$("text=Sunrise Starwing")), "pill says Fly the Sunrise Starwing");
await snap("07-by-the-starwing");
await page.keyboard.press("KeyE");
await page.waitForTimeout(2500);
let st = await J("state");
check(st.flying && st.kind === "starwing", "boarded the Starwing");
await page.keyboard.down("KeyW");
for (let i = 0; i < 70 && (await J("state")).rolling; i++) await page.waitForTimeout(1000);
await page.waitForTimeout(2500);
await page.keyboard.up("KeyW");
st = await J("state");
console.log("starwing:", JSON.stringify(st));
check(!st.rolling, "Starwing off the deck");
await snap("08-starwing-airborne");

// Crash it into the sea: the spot must stay empty.
await J("place", 300, 4, 760, 0, 60);
await page.keyboard.down("KeyS");
for (let i = 0; i < 20 && (await J("state")).flying; i++) await page.waitForTimeout(800);
await page.keyboard.up("KeyS");
st = await J("state");
check(!st.flying, "crashed out of the Starwing");
const line = await J("line");
check(line[3].readyAt > Date.now() + 200_000, "spot 3 waits about four minutes");
await page.evaluate(([x, y, z]) => window.__cityWarp(x + 4, y + 0.5, z + 5), spots[3]);
await page.waitForTimeout(3000);
const u2 = await J("ui");
check(!u2.near && u2.restockIn > 200, `countdown by the empty spot (${u2.restockIn}s)`);
check(!!(await page.$("text=Replacement jet in")), "countdown pill shows");
await snap("09-empty-spot");

if (process.env.SHORT) { console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail)); await browser.close(); process.exit(fail.length || errors ? 1 : 0); }
// The other three still fly: the Lancer.
await page.evaluate(([x, y, z]) => window.__cityWarp(x + 4, y + 0.5, z + 5), spots[2]);
await page.waitForTimeout(2500);
check((await J("ui")).nearJet?.name === "Lancer", "near the Lancer");
await page.keyboard.press("KeyE");
await page.waitForTimeout(2000);
await page.keyboard.down("ShiftLeft");
await page.keyboard.down("KeyW");
for (let i = 0; i < 70 && (await J("state")).rolling; i++) await page.waitForTimeout(1000);
await page.waitForTimeout(2000);
await page.keyboard.up("KeyW");
await page.keyboard.up("ShiftLeft");
st = await J("state");
console.log("lancer:", JSON.stringify(st));
check(st.kind === "lancer" && !st.rolling, "Lancer off the deck");
await snap("10-lancer");
await page.keyboard.press("KeyE"); // eject
await page.waitForTimeout(2000);

// Close-ups of every airframe on the deck.
const sets = [
  [["skylark", "golden", "lancer", "starwing", "spearhead", "trident"], [0, 0, 0, 2, 0, 0]],
  [["nomad", "spearhead", "trident", "starwing", "nomad", "spearhead"], [0, 3, 1, 4, 2, 4]],
];
for (const [si, [kinds, paints]] of sets.entries()) {
  await J("line", kinds, paints);
  for (let i = 0; i < 6; i++) {
    if (si === 0 && i < 3) continue;
    const [x, y, z] = spots[i];
    await shot([x - 13, y + 5, z + 9], [x, y + 1.5, z], 50);
    await page.waitForTimeout(3000);
    await snap(`11-${si}-${i}-${kinds[i]}`);
  }
}
await shot([150, 45, 830], [215, 16, 690], 50);
await page.waitForTimeout(3500);
await snap("12-whole-line");
await page.evaluate(() => window.__cityLandmarks.shot(null));
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
