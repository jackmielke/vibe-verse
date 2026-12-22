#!/usr/bin/env node
/**
 * Photograph Planet Blueprint, and play it through.
 *
 *   node scripts/city-blueprint.mjs <dir> [views|inside|play|home|rides|slide|walk|dock|phone] [name,name]
 *
 * views:  the planet from the city, the pier and close up.
 * inside: the canyons, the tunnel, the Filing Room, the First Garden.
 * play:   all six builds carried home and the last drawer; exits 1 if a step does not land.
 * home:   the same places afterwards: pinwheels, birds, lanterns, fish, petals.
 * rides:  the vine, the slide, the swing and the root, a few moments of each.
 * slide:  the Pour, hopped on half way down and from the top: jumps, spray, the sea.
 * walk:   holds W on the stairs and against a wall, on the real collision.
 * dock:   the Volt Roadster flown at the round door is parked for you.
 * phone:  a few places with the HUD on an emulated phone.
 *
 * Dev server on 5184 (BASE to change it). SKY=day|sunset|night. Names after
 * the mode pick shots.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = process.argv[2] ?? "/tmp/blueprint";
const mode = process.argv[3] ?? "views";
const only = process.argv[4]?.split(",");
const base = process.env.BASE ?? "http://127.0.0.1:5184";
mkdirSync(dir, { recursive: true });
const phone = mode === "phone";

const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: Number(process.env.W ?? 1120), height: Number(process.env.H ?? 630) } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("console", (m) => m.type() === "error" && /shader|WebGL|THREE|TypeError/i.test(m.text()) && errors.push(m.text().slice(0, 600)));
page.on("pageerror", (e) => errors.push(String(e).slice(0, 400)));
const t0 = Date.now();
await page.goto(`${base}/city?spawn=blueprint&holiday=off&sky=${process.env.SKY ?? "day"}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityBlueprint && window.__cityDebug?.snapshot && window.__cityLandmarks, null, { polling: 500 });
await page.waitForFunction(() => window.__cityBlueprint.state().zone !== null, null, { polling: 500 });
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const B = (f, a) => page.evaluate(f, a);
const frames = (n = 2) => page.evaluate((k) => new Promise((res) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : res(null)); f(); }), n);
const save = (name, u) => writeFileSync(`${dir}/${name}.png`, Buffer.from(u.split(",")[1], "base64"));
const snap = async (name) => {
  save(name, await B(() => window.__cityDebug.snapshot()));
  console.log(name, JSON.stringify(await B(() => ({ calls: window.__cityBlueprint.calls(), zone: window.__cityBlueprint.state().zone, at: window.__cityBlueprint.at().map((v) => +v.toFixed(1)) }))));
};
/** The page with its HUD, laid over the WebGL frame (a screenshot alone comes back blank here). */
const hud = async (name) => {
  await B(() => {
    const i = document.createElement("img");
    i.id = "bp-under";
    i.src = window.__cityDebug.snapshot();
    i.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:0;pointer-events:none";
    const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    c.style.visibility = "hidden";
    c.parentElement.insertBefore(i, c.nextSibling);
    return i.decode();
  });
  await page.screenshot({ path: `${dir}/${name}.png` });
  await B(() => {
    document.getElementById("bp-under").remove();
    for (const c of document.querySelectorAll("canvas")) c.style.visibility = "";
  });
  console.log(name);
};
const want = (n) => !only || only.includes(n);
/** World coordinates. */
const shot = async (name, eye, look, fov = 55) => {
  if (!want(name)) return;
  await B((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
  await frames(3);
  await snap(name);
};
const C = [-520, 130, 120];
/** Stand somewhere and look, planet coordinates. */
const from = async (name, stand, eye, look, fov = 66) => {
  if (!want(name)) return;
  await B((s) => window.__cityBlueprint.put(...s), stand);
  await shot(name, eye.map((v, i) => v + C[i]), look.map((v, i) => v + C[i]), fov);
};
const free = () => B(() => window.__cityLandmarks.shot(null));
const spot = (i, s, d, up = 0) => B(([a, b, c, u]) => { const p = window.__cityBlueprint.spot(a, b, c); return [p[0], p[1] + u, p[2]]; }, [i, s, d, up]);
const fails = [];
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) fails.push(what);
};

if (mode === "views") {
  await shot("front", [-330, 176, 20], C, 60);
  await shot("low", [-370, 30, 10], [-520, 118, 120], 66);
  await shot("plaza", [0, 7, 20], [-520, 130, 120], 45);
  await shot("pier", [-330, 9, -50], [-520, 110, 110], 62);
  await shot("top", [-420, 300, 20], [-520, 190, 120], 55);
  await shot("back", [-730, 190, 250], C, 58);
}
if (mode === "inside" || mode === "home") {
  if (mode === "home") await B(() => window.__cityBlueprint.home("all", true));
  const st = await B(() => window.__cityBlueprint.spots());
  for (const [i, n] of [[0, "steps"], [1, "cut"], [2, "pour"]]) {
    await from(`${n}-low`, await spot(i, 0.1, 9), await spot(i, 0.085, 9, 2.6), await spot(i, 0.2, 12, 3));
    await from(`${n}-yard`, await spot(i, 0.31, 9), await spot(i, 0.285, 8, 3.4), await spot(i, 0.4, 13, 1));
    await from(`${n}-high`, await spot(i, 0.8, 9), await spot(i, 0.82, 9, 4), await spot(i, 0.68, 13, 1));
  }
  const d = st.quill;
  const n = Math.hypot(d[0], d[2]), D = [d[0] / n, d[2] / n];
  await B(() => window.__cityBlueprint.go("door"));
  const o = await B(() => window.__cityBlueprint.at()), m = Math.hypot(o[0], o[2]), T = [o[0] / m, o[2] / m];
  await from("tunnel", o, [T[0] * 88, d[1] + 5, T[1] * 88], [0, d[1] + 7, 0], 62);
  await from("hall", [D[0] * 25, d[1], D[1] * 25], [D[0] * 27, d[1] + 6, D[1] * 27], [0, d[1] + 6, 0], 74);
  await from("garden", [D[0] * 26, 50, D[1] * 26], [D[0] * 27, 55, D[1] * 27], [0, 56, 0], 72);
}
if (mode === "play") {
  await B(() => window.__cityBlueprint.reset());
  const st = await B(() => window.__cityBlueprint.spots());
  const go = async (p) => { await B((q) => window.__cityBlueprint.put(q[0], q[1] + 0.1, q[2]), p); await frames(2); };
  await go(st.last);
  await B(() => window.__cityBlueprint.act());
  check(!(await B(() => window.__cityBlueprint.state().form)), "the last drawer is stuck until the six are home");
  for (let i = 0; i < 6; i++) {
    await go(st.drawers[i]);
    check(/Carry/.test((await B(() => window.__cityBlueprint.near())) ?? ""), `drawer ${i} offers its build`);
    await page.keyboard.press("e");
    await frames(1);
    check(!!(await B(() => window.__cityBlueprint.state().carrying)), `drawer ${i}: carrying it`);
    if (i === 0) await hud("carrying");
    await go(st.owners[i]);
    if (i === 0) await hud("give");
    await page.keyboard.press("e");
    await frames(1);
    check((await B(() => window.__cityBlueprint.state().save.home.length)) === i + 1, `build ${i} is home`);
    if (i === 0 || i === 5) await hud(`thanks-${i}`);
  }
  await go(st.last);
  await page.keyboard.press("e");
  await frames(1);
  await page.waitForTimeout(300);
  check(await B(() => window.__cityBlueprint.state().form), "the last drawer opens");
  await hud("first-form");
  await page.getByRole("button", { name: "Put it back" }).last().click();
  await frames(2);
  check(await B(() => window.__cityBlueprint.state().save.last), "the tree flowers");
  await hud("bloom");
}
if (mode === "rides") {
  await B(() => window.__cityBlueprint.home("all"));
  const st = await B(() => window.__cityBlueprint.spots());
  await free();
  const ride = async (kind, where, times, end) => {
    if (!want(kind)) return;
    if (typeof where === "string") await B((w) => window.__cityBlueprint.go(w), where);
    else await B((q) => window.__cityBlueprint.put(q[0], q[1] + 0.1, q[2]), where);
    await frames(2);
    const label = await B(() => window.__cityBlueprint.near());
    await B(() => window.__cityBlueprint.act());
    await frames(1);
    check((await B(() => window.__cityBlueprint.state().travel)) !== null, `${kind}: "${label}" starts`);
    for (const t of times) {
      await B((v) => window.__cityBlueprint.seek(v), t);
      await frames(2);
      await snap(`${kind}-${t}`);
    }
    await B((v) => window.__cityBlueprint.seek(v), end);
    await frames(3);
    check((await B(() => window.__cityBlueprint.state().travel)) === null, `${kind} ends`);
    await frames(3);
    await snap(`${kind}-end`);
  };
  await ride("vine", "pier", [1, 6.5, 11], 13);
  await ride("slide", st.slide, [0.4, 6, 14, 21.6, 23], 40);
  await ride("swing", st.swing, [2, 4.2, 8], 60);
  await ride("root", st.rootUp, [3], 60);
}
if (mode === "slide") {
  const at = async (name, t, n) => {
    if (!want(name)) return;
    // Seek a little early and let it run, so the spray is really thrown.
    await B((v) => window.__cityBlueprint.seek(v), t - n * 0.05);
    await frames(n);
    await snap(name);
  };
  await free();
  const half = await spot(2, 0.6, 12.8);
  await B((q) => window.__cityBlueprint.put(q[0], q[1] + 0.1, q[2]), half);
  await frames(3);
  check(/lily pad/.test((await B(() => window.__cityBlueprint.near())) ?? ""), "standing in the water half way down offers a lily pad");
  if (want("prompt")) {
    await page.waitForTimeout(600);
    console.log("prompt says:", await B(() => document.querySelector("[data-bp]")?.innerText ?? "nothing"), await B(() => JSON.stringify(document.querySelector("[data-bp]")?.getBoundingClientRect())));
    await hud("prompt");
  }
  await page.keyboard.press("e");
  await frames(2);
  const st = await B(() => window.__cityBlueprint.state());
  check(st.travel === "slide" && st.t > 4 && st.t < 10, `and starts from there (${st.t?.toFixed(1)} s in)`);
  const view = () => page.evaluate(() => document.querySelector("[data-testid=view-switch]")?.dataset.view ?? null);
  await page.waitForTimeout(400);
  check((await view()) === "first", "the ride opens in first person, and the switch says so");
  await at("eyes", 8.4, 7);
  await at("eyes-jump", 9.75, 9);
  await at("eyes-drop", 12, 7);
  await at("eyes-lip", 17.3, 5);
  for (const t of [16.6, 17]) await at(`eyes-${t}`, t, 4);
  await at("eyes-fly", 19, 5);
  await page.keyboard.press("v");
  await page.waitForFunction(() => document.querySelector("[data-testid=view-switch]")?.dataset.view === "third", null, { timeout: 8000 }).catch(() => {});
  check((await view()) === "third", "V switches to third person");
  await at("rapids", 8.4, 7);
  await at("jump", 9.75, 9);
  await at("land", 10.3, 9);
  await at("drop", 12, 7);
  await at("lip", 17.3, 5);
  await at("fly", 18.8, 5);
  await B((v) => window.__cityBlueprint.seek(v), 21.8);
  await frames(6);
  check((await B(() => window.__cityBlueprint.state().travel)) === null, "it ends at the raft");
  if (want("raft")) await snap("raft");
}
if (mode === "walk") {
  await free();
  // Up the Long Steps, holding W and turning with the canyon.
  await B(() => window.__cityBlueprint.go("steps"));
  await frames(3);
  const a = await B(() => window.__cityBlueprint.at());
  await page.keyboard.down("w");
  const end = Date.now() + 35000;
  let s = 0.075;
  while (Date.now() < end) {
    s = await B(() => {
      const L = window.__cityBlueprint, p = L.at();
      let best = 0, bd = 1e9;
      for (let k = 0.03; k < 0.97; k += 0.004) { const q = L.spot(0, k, 9), d = Math.hypot(q[0] - p[0], (q[1] - p[1]) * 2, q[2] - p[2]); if (d < bd) { bd = d; best = k; } }
      const n = L.spot(0, best + 0.03, 9);
      L.turn(Math.atan2(-(n[0] - p[0]), -(n[2] - p[2])));
      return best;
    });
    await frames(1);
  }
  await page.keyboard.up("w");
  const b = await B(() => window.__cityBlueprint.at());
  check(b[1] - a[1] > 3, `climbed ${(b[1] - a[1]).toFixed(1)} m of stairs on foot (s ${s.toFixed(3)})`);
  await snap("walk");
  await B(() => window.__cityBlueprint.go("hall"));
  await page.keyboard.down("w");
  await frames(12);
  await page.keyboard.up("w");
  check((await B(() => window.__cityBlueprint.state().zone)) === "hall", "the hall's walls hold");
}
if (mode === "dock") {
  await B(() => window.__cityRoadster.go());
  await frames(2);
  await B(() => window.__cityRoadster.board());
  await frames(3);
  // Coming in from the west, on the far side from the door.
  await B(() => window.__cityRoadster.place(-611, 150, 120, 0, "air"));
  await frames(2);
  check((await B(() => window.__cityBlueprint.state().travel)) === "dock", "the round door takes the car in");
  await snap("dock");
}
if (phone) {
  const st = await B(() => window.__cityBlueprint.spots());
  await free();
  for (const w of ["door", "hall", "steps", "garden"]) {
    if (!want(w)) continue;
    await B((v) => window.__cityBlueprint.go(v), w);
    await frames(6);
    await hud(`phone-${w}`);
  }
  await B((q) => window.__cityBlueprint.put(q[0], q[1] + 0.1, q[2]), st.drawers[2]);
  await frames(3);
  await hud("phone-drawer");
}
for (const e of [...new Set(errors)].slice(0, 6)) console.log("ERROR", e);
if (errors.length) fails.push("console errors");
console.log(fails.length ? `${fails.length} failed` : "all good", `${((Date.now() - t0) / 1000).toFixed(0)} s`);
await browser.close();
process.exit(fails.length ? 1 : 0);
