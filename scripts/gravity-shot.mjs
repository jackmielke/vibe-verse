#!/usr/bin/env node
/**
 * Photograph Gravity Isles (/gravity) and prove each isle's rule works.
 *
 *   node scripts/gravity-shot.mjs <dir> [views|play|phone|card] [baseUrl]
 *
 * Under SwiftShader the page draws well under a frame a second, so nothing
 * here waits on the wall clock: `__gravity.place` stands you somewhere,
 * `.sim(input, s)` steps the body without drawing, `.snapshot()` reads the
 * frame. `play` fails if the walk round Stickyside's edge, the bounce pad,
 * the flip or the zero-g drift does not happen.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/tmp/gravity-shots";
const mode = process.argv[3] ?? "views";
const base = process.argv[4] ?? "http://127.0.0.1:5184";
mkdirSync(dir, { recursive: true });

const phone = mode === "phone";
const card = mode === "card";
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext(phone
  ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }
  : card ? { viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE|program/i.test(m.text())) errors.push(m.text()); });

await page.goto(`${base}/gravity?go&isle=stick${process.env.Q ? "&" + process.env.Q : ""}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__gravity, null, { timeout: 240000 });
await page.evaluate(() => window.__gravity.pause(true));
await page.waitForTimeout(Number(process.env.WAIT ?? 15000));

async function shot(name, { hud = false } = {}) {
  if (hud) {
    await page.evaluate(() => window.__gravity.pause(false));
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.__gravity.pause(true));
    await page.screenshot({ path: join(dir, `${name}-page.png`) });
  }
  const data = await page.evaluate(() => window.__gravity.snapshot(0.9));
  writeFileSync(join(dir, `${name}.jpg`), Buffer.from(data.split(",")[1], "base64"));
  console.log("wrote", name);
}
const go = (k) => page.evaluate((k) => window.__gravity.go(k), k);
const place = (p, h) => page.evaluate(([p, h]) => window.__gravity.place(p, h), [p, h]);
const sim = (inp, s) => page.evaluate(([i, s]) => window.__gravity.sim(i, s), [inp, s]);
const look = (yaw, pitch) => page.evaluate(([y, p]) => window.__gravity.look(y, p), [yaw, pitch]);
const fail = [];

if (mode === "views" || mode === "card" || mode === "phone") {
  await place([4, 0.5, 20], [0, 0, -1]);
  await look(0, -0.22);
  await shot("01-stickyside", { hud: mode !== "card" });
  // Up the wall of the house: stand inside, walk at the west wall.
  await place([-10, 0.5, 15], [-1, 0, 0]);
  await sim({ move: [0, 1] }, 1.4);
  await look(0, -0.35);
  await shot("02-house-wall");
  // Under the island, upside down.
  await place([0, -6.5, 4], [0, 0, -1]);
  await look(0, -0.15);
  await shot("03-underside");
  // The Cube Moon from a bounce pad.
  await place([14, 0.5, -3], [0, 0, -1]);
  await sim({ move: [0, 1] }, 0.9);
  await sim({}, 2.5);
  await look(Math.PI, -0.3);
  await shot("04-cube-moon");
  await go("flip");
  await place([2, 0.5, 3], [0, 0, -1]);
  await look(0, 0.25);
  await shot("05-flipside", { hud: mode !== "card" });
  await sim({ flip: true }, 2.4);
  await look(0, -0.2);
  await shot("06-flipside-ceiling");
  await go("float");
  await place([0, 6.6, 9], [0, 0, -1]);
  await sim({ move: [0, 0.3] }, 1.2);
  await look(0.4, 0.05);
  await shot("07-floatside", { hud: mode !== "card" });
}

if (mode === "play") {
  await go("stick");
  await place([4, 0.5, 20], [0, 0, 1]);
  const s1 = await sim({ move: [0, 1] }, 8);
  console.log("walk off the edge:", s1.p.map((x) => x.toFixed(1)).join(", "), "up", s1.up.map((x) => x.toFixed(2)).join(", "));
  if (!(s1.up[1] < -0.9)) fail.push("did not walk round onto the underside");
  await place([14, 0.5, -3], [0, 0, -1]);
  await sim({ move: [0, 1] }, 0.9);
  const s2 = await sim({}, 3);
  console.log("bounce pad:", s2.p.map((x) => x.toFixed(1)).join(", "), "up", s2.up.map((x) => x.toFixed(2)).join(", "));
  if (!(s2.up[1] < -0.9 && s2.p[1] > 10)) fail.push("bounce pad did not land on the Cube Moon");
  await go("flip");
  await place([2, 0.5, 3], [0, 0, -1]);
  const s3 = await sim({ flip: true }, 2.5);
  console.log("flip:", s3.p.map((x) => x.toFixed(1)).join(", "));
  if (!(s3.p[1] > 17 && s3.grounded)) fail.push("flip did not land on the ceiling");
  await go("float");
  await place([0, 6.6, 9], [0, 0, -1]);
  const s4 = await sim({ move: [0, 1] }, 1);
  console.log("float:", s4.v.map((x) => x.toFixed(1)).join(", "));
  if (!(Math.hypot(...s4.v) > 3)) fail.push("no drift in zero-g");
  const found = await page.evaluate(() => window.__gravity.state().found);
  console.log("gems found on the way:", JSON.stringify(found));
}

await browser.close();
if (errors.length) { console.error("errors:\n" + errors.join("\n")); process.exit(1); }
if (fail.length) { console.error("failed:\n" + fail.join("\n")); process.exit(1); }
console.log("ok");
