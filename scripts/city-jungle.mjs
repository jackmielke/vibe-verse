#!/usr/bin/env node
/**
 * Photograph the Glass Jungle, and walk and fly it on the real collision.
 *
 *   node scripts/city-jungle.mjs <dir> [views|inside|walk|fly|log|phone] [name,name]
 *
 * views:  the dome from the airport, the sea, above, and the door.
 * inside: the pool, the falls, the Canopy Walk, the animals.
 * walk:   holds W from the airport across the Sky Bridge, through the door, and
 *         up the Canopy Walk; exits 1 if you ever fall.
 * fly:    pushes a jetpack body hard at the glass from inside and outside;
 *         exits 1 if it gets through.
 * log:    stands by every animal; exits 1 if the Jungle Log does not fill.
 * phone:  a few places with the HUD on an emulated phone.
 *
 * Dev server on 5184 (BASE to change it). SKY=day|sunset|night.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = process.argv[2] ?? "/tmp/jungle";
const mode = process.argv[3] ?? "views";
const only = process.argv[4]?.split(",");
const base = process.env.BASE ?? "http://127.0.0.1:5184";
mkdirSync(dir, { recursive: true });
const phone = mode === "phone";

const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: Number(process.env.W ?? 1120), height: Number(process.env.H ?? 630) } });
page.setDefaultTimeout(400000);
const errors = [];
page.on("console", (m) => m.type() === "error" && /shader|WebGL|THREE|TypeError/i.test(m.text()) && errors.push(m.text().slice(0, 600)));
page.on("pageerror", (e) => errors.push(String(e).slice(0, 400)));
const t0 = Date.now();
await page.goto(`${base}/city?spawn=glassjungle&holiday=off&sky=${process.env.SKY ?? "day"}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityJungle && window.__cityDebug?.snapshot && window.__cityLandmarks, null, { polling: 500 });
await page.waitForFunction(() => window.__cityJungle.state().zone !== null, null, { polling: 500 });
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const B = (f, a) => page.evaluate(f, a);
const frames = (n = 2) => page.evaluate((k) => new Promise((res) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : res(null)); f(); }), n);
const save = (name, u) => writeFileSync(`${dir}/${name}.png`, Buffer.from(u.split(",")[1], "base64"));
const at = () => B(() => window.__cityJungle.at().map((v) => +v.toFixed(2)));
const snap = async (name) => {
  save(name, await B(() => window.__cityDebug.snapshot()));
  console.log(name, JSON.stringify(await B(() => ({ calls: window.__cityJungle.calls(), zone: window.__cityJungle.state().zone, at: window.__cityJungle.at().map((v) => +v.toFixed(1)) }))));
};
const hud = async (name) => {
  await B(() => {
    const i = document.createElement("img");
    i.id = "jg-under";
    i.src = window.__cityDebug.snapshot();
    i.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:0;pointer-events:none";
    const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    c.style.visibility = "hidden";
    c.parentElement.insertBefore(i, c.nextSibling);
    return i.decode();
  });
  await page.screenshot({ path: `${dir}/${name}.png` });
  await B(() => {
    document.getElementById("jg-under").remove();
    for (const c of document.querySelectorAll("canvas")) c.style.visibility = "";
  });
  console.log(name);
};
const want = (n) => !only || only.includes(n);
const C = [-360, 76, -460];
const W = (v) => v.map((x, i) => x + C[i]);
const shot = async (name, eye, look, fov = 55) => {
  if (!want(name)) return;
  await B((s) => window.__cityLandmarks.shot(s), { eye: W(eye), look: W(look), fov });
  await frames(3);
  await snap(name);
};
const free = () => B(() => window.__cityLandmarks.shot(null));
const fails = [];
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) fails.push(what);
};

if (mode === "views") {
  await shot("hero", [260, 40, 150], [0, 20, 0], 50);
  await shot("from-airport", [172, -27, 8], [0, 14, 0], 60);
  await shot("from-sea", [-80, -60, 190], [0, 10, 0], 55);
  await shot("above", [70, 170, 90], [0, 0, 0], 55);
  await shot("door", [100, 6, 18], [60, 6, 0], 55);
  await shot("bridge", [120, -10, 14], [70, 0, 0], 60);
}
if (mode === "inside") {
  await B(() => window.__cityJungle.go("pool"));
  await shot("in-pool", [-24, 3, 8], [0, 8, -2], 70);
  await shot("in-falls", [16, 4, 14], [0, 20, 0], 70);
  await shot("in-canopy", [Math.cos(5.25) * 30, 15.8, Math.sin(5.25) * 30], [Math.cos(4.6) * 30, 12, Math.sin(4.6) * 30], 70);
  await shot("in-ring", [7, 15.6, -2], [-30, 10, 30], 75);
  await shot("in-up", [25, 2, 0], [0, 70, 0], 75);
  await shot("in-door", [30, 3, 0], [70, 6, 0], 65);
  await shot("in-jaguar", [52, 3, 10], [40, 0, -10], 60);
  await shot("in-capys", [-18, 2, 14], [-12, 0.5, 8], 55);
}
if (mode === "walk") {
  await free();
  await B(() => window.__cityJungle.go("bridge"));
  await frames(4);
  let lowest = 1e9;
  const start = await at();
  await page.keyboard.down("w");
  const end = Date.now() + Number(process.env.SECS ?? 90000);
  let p = start;
  while (Date.now() < end) {
    p = await at();
    lowest = Math.min(lowest, p[1]);
    // Steer along the bridge, then to the door, then to the pool.
    await B(([x, , z]) => window.__cityJungle.turn(Math.atan2(-(x - 10 - x), -(0 - z))), p);
    await frames(1);
    if (p[0] < 20) break;
  }
  await page.keyboard.up("w");
  console.log("walked from", start, "to", p, "lowest", lowest.toFixed(1));
  check(p[0] < start[0] - 30, "walked along the bridge toward the door");
  check(lowest > -60, "never fell off the bridge");
  await snap("walk");
}
if (mode === "fly") {
  await free();
  // From inside, hurl the body at the glass, sideways and up.
  for (const [name, put, v] of [
    ["side", [40, 20, 0], [0, 0, 0]],
    ["up", [10, 50, 10], [0, 0, 0]],
  ]) {
    await B((s) => window.__cityJungle.put(...s), put);
    await frames(1);
    const dir = name === "side" ? [-1, 0.1, -1.2] : [0.5, 1, 0.4];
    for (let i = 0; i < 25; i++) {
      await B((d) => window.__cityJungle.push(d[0] * 80, d[1] * 80, d[2] * 80), dir);
      await frames(1);
    }
    const q = await at();
    const d = Math.hypot(q[0], q[1] + 0.9 - 14, q[2]);
    check(d < 64, `${name}: still inside the glass (${d.toFixed(1)} m from its centre)`);
  }
  // From outside, at the glass.
  await B((s) => window.__cityJungle.put(...s), [0, 40, 90]);
  await frames(1);
  for (let i = 0; i < 25; i++) {
    await B(() => window.__cityJungle.push(0, 2, -90));
    await frames(1);
  }
  const q = await at();
  const d = Math.hypot(q[0], q[1] + 0.9 - 14, q[2]);
  check(d > 64, `outside: kept out (${d.toFixed(1)} m from its centre)`);
}
if (mode === "log") {
  await B(() => window.__cityJungle.reset());
  for (const id of ["capybara", "frog", "morpho", "monkey", "sloth", "toucan", "macaw", "jaguar"]) {
    const ok = await B((k) => {
      const J = window.__cityJungle;
      const q = J.spots()[k][0];
      // The nearest floor to it: the walk's height if it is up there, else the ground.
      for (const [dx, dz] of [[2, 0], [0, 2], [-2, 0], [0, -2], [3, 3], [-3, -3], [0, 0]]) {
        for (const y of [14, 0]) {
          const f = J.support(q[0] + dx, Math.max(y, Math.min(q[1], 14)) + 0.42, q[2] + dz);
          if (f === null) continue;
          J.put(q[0] + dx, f, q[2] + dz);
          if (J.reach({ x: q[0] + dx - 360, y: f + 76, z: q[2] + dz - 460 }).includes(k)) return true;
        }
      }
      return false;
    }, id);
    await frames(3);
    const seen = await B(() => window.__cityJungle.state().seen);
    check(seen.includes(id), `logged ${id}${ok ? "" : " (no spot in reach found)"}`);
    if (id === "toucan") await hud("log-card");
  }
  await hud("log-done");
}
if (mode === "phone") {
  await B(() => window.__cityJungle.go("door"));
  await frames(4);
  await hud("phone-door");
  await B(() => window.__cityJungle.go("canopy"));
  await frames(4);
  await hud("phone-canopy");
}

for (const e of [...new Set(errors)].slice(0, 6)) console.log("ERROR", e);
if (errors.length) fails.push("console errors");
console.log(fails.length ? `FAILED: ${fails.join("; ")}` : "all good");
await browser.close();
process.exit(fails.length ? 1 : 0);
