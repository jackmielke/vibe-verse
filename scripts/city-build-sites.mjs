#!/usr/bin/env node
/**
 * city-build-sites: two players on the `local` transport. One starts a
 * (pretend) Ask Vibey build; both should see the build site go up, the
 * scaffold rise, the gold finish and the fade once the real thing "arrives".
 * Dev server on 5184.
 *
 *     node scripts/city-build-sites.mjs <outDir>
 *
 * Frames come through `__cityDebug.snapshot()`. Exits non-zero if the second
 * player never sees the site or a stage does not land.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-build-sites";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
let errors = 0;
const fail = (m) => { errors++; console.log("FAIL", m); };
const open = async (name) => {
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  page.on("pageerror", (e) => fail(`${name} pageerror ` + String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && /site|shader|THREE|WebGL/i.test(m.text())) fail(`${name} console ` + m.text().slice(0, 300)); });
  await page.goto("http://127.0.0.1:5184/city?net=local&holiday=off&spawn=hub", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__cityBuildSites && !!window.__cityDebug?.snapshot && !!window.__cityLandmarks, null, { polling: 1000 });
  return page;
};
const a = await open("A");
const b = await open("B");
await a.waitForTimeout(8000);
await a.evaluate(() => window.__citySky?.("day"));
const snap = async (page, name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("->", name); };
const id = await a.evaluate(() => window.__cityBuildSites.fake("Add a giant rubber duck to the plaza that squeaks when you jump on it", "Kai"));
const s = (await a.evaluate(() => window.__cityBuildSites.list()))[0];
console.log("site", JSON.stringify(s));
if (!s) fail("no site on the builder's page");
const view = { eye: [s.x + 11, s.y + 6.5, s.z + 11], look: [s.x, s.y + 3.5, s.z], fov: 55 };
const shotAt = (page) => page.evaluate((v) => window.__cityLandmarks.shot(v), view);
// B is told by the play message.
let seen = false;
for (let i = 0; i < 30 && !seen; i++) { seen = (await b.evaluate((id) => window.__cityBuildSites.list().some((x) => x.id === id), id)); if (!seen) await b.waitForTimeout(1000); }
if (!seen) fail("player B never saw the site");
else console.log("B sees it");
await shotAt(a); await a.waitForTimeout(4000); await snap(a, "1-just-started");
await a.evaluate((id) => window.__cityBuildSites.age(id, 3), id);
await a.evaluate((id) => window.__cityBuildSites.set(id, "running", "Claude is testing"), id);
await a.waitForTimeout(6000); await snap(a, "2-three-minutes-in");
const bs = await b.evaluate((id) => window.__cityBuildSites.list().find((x) => x.id === id), id);
console.log("B's copy", JSON.stringify(bs));
if (bs?.step !== "Claude is testing") fail("B did not get the step");
await shotAt(b); await b.waitForTimeout(5000); await snap(b, "3-what-B-sees");
await a.evaluate((id) => window.__cityBuildSites.set(id, "shipped"), id);
await a.waitForTimeout(700); await snap(a, "4-built-burst");
await a.waitForTimeout(4000); await snap(a, "5-built");
const d = await a.evaluate(() => window.__cityBuildSites.debug());
console.log("debug", JSON.stringify(d));
if (d[0]?.stage !== "built") fail("not built");
await a.evaluate((id) => window.__cityBuildSites.arrive(id), id);
await a.waitForTimeout(3000); await snap(a, "6-arrived-fading");
await shotAt(a);
console.log(errors ? `${errors} problem(s)` : "ok");
await browser.close();
process.exit(errors ? 1 : 0);
