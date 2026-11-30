#!/usr/bin/env node
/**
 * city-booms: the jets' cartoon explosions.
 *
 *     node scripts/city-booms.mjs <outDir>
 *
 * Needs a dev server on 5184. Photographs each boom style over the bay,
 * ejects from a jet over the sea and checks the empty jet pops, then flies
 * into a downtown tower and checks it is a harmless BOING (no fire).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-booms";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(400000);
let errors = 0;
const fail = [];
const toasts = [];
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
const toastText = () => page.evaluate(() => Array.from(document.querySelectorAll("[data-sonner-toast]")).map((t) => t.textContent).join(" | "));

const sched = await J("schedule");
await J("showAt", sched.length + 30);

// Each style, side by side over the water east of the carrier.
await shot([300, 40, 560], [300, 40, 660], 60);
await page.waitForTimeout(2500);
for (const [i, st] of ["kaboom", "splash", "boing", "pow"].entries()) {
  await J("boom", st, 270 + i * 20, st === "splash" ? 0.5 : 40, 660);
}
await page.waitForTimeout(600);
await snap("01-styles");
const live = await J("booms");
check(live.puffs > 20 && live.bits > 50 && live.words >= 3, `booms are live ${JSON.stringify(live)}`);
for (let i = 0; i < 60 && (await J("booms")).puffs > 0; i++) await page.waitForTimeout(1000);
await snap("02-styles-later");
const after = await J("booms");
check(after.puffs === 0 && after.words === 0, `nothing lingers ${JSON.stringify(after)}`);
await page.evaluate(() => window.__cityLandmarks.shot(null));

// Eject over the sea: the empty jet should pop.
await J("line", ["angel", "spearhead", "trident", "starwing", "nomad", "lancer"], [0, 0, 0, 0, 0, 0]);
await J("board", 0);
await page.waitForTimeout(1500);
await J("place", 320, 80, 700, 0, 70);
await page.waitForTimeout(1500);
await J("act");
let ghost = (await J("booms")).ghost;
check(ghost, "empty jet flies on after the eject");
await page.waitForTimeout(2500);
await snap("03-eject");
for (let i = 0; i < 60 && ghost; i++) { await page.waitForTimeout(1000); ghost = (await J("booms")).ghost; }
check(!ghost, "empty jet popped");
await page.waitForTimeout(1500);
await snap("04-eject-boom");
await page.waitForTimeout(4000);

// Into a downtown tower: BOING, nothing else.
await page.evaluate(() => window.__cityWarp(219, 16.6, 760));
await page.waitForTimeout(2000);
await J("line", ["angel", "spearhead", "trident", "starwing", "nomad", "lancer"], [0, 0, 0, 0, 0, 0]);
await J("board", 0);
await page.waitForTimeout(1500);
// Find a tall spot downtown to aim at: fly north from z 200 along x = 0 at 40 m.
await J("place", 40, 22, 120, Math.PI, 70);
let st = await J("state");
for (let i = 0; i < 70 && st.flying; i++) { await page.waitForTimeout(1000); st = await J("state"); }
check(!st.flying, "flew into the city");
const t = await toastText();
console.log("toasts:", t.slice(0, 300));
check(/BOING/.test(t), "city crash is a BOING");
await snap("05-city-boing");
console.log("errors:", errors, "fails:", fail.length, JSON.stringify(fail));
await browser.close();
process.exit(fail.length || errors ? 1 : 0);
