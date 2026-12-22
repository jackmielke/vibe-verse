#!/usr/bin/env node
/**
 * Photograph the Life Star, and play it through.
 *
 *   node scripts/city-lifestar.mjs <dir> [views|rooms|scope|beam|play|fly|birth|raid|raidplay|raidhud|phone] [name,name]
 *
 * views: the planet from the city and close up, by day and by night.
 * rooms: every room, from one or two good spots.
 * scope: the six sights in the Far Eye.
 * beam:  the Life Beam and Pip at a few moments.
 * play:  the lift, the tubes, all six sparks; exits 1 if a step does not land.
 * fly:   a jet and the Volt Roadster dock.
 * birth: the awakening, then the mind awake.
 * raid:  the raid's film and the fight, photographed.
 * raidplay: press the button and fight it with the trigger held; then fly a
 *        seedship out. Exits 1 if the raid does not start, finish or pay out
 *        an ending, or the ship does not leave.
 * raidhud: the raid with its HUD, desktop or PHONE=1.
 * phone: a few rooms with the HUD on an emulated phone.
 *
 * Dev server on 5184 (BASE to change it). Names after the mode pick shots.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = process.argv[2] ?? "/tmp/lifestar";
const mode = process.argv[3] ?? "views";
const only = process.argv[4]?.split(",");
const base = process.env.BASE ?? "http://127.0.0.1:5184";
mkdirSync(dir, { recursive: true });
const phone = mode === "phone";
const small = phone || !!process.env.PHONE;

const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(small ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: Number(process.env.W ?? 1120), height: Number(process.env.H ?? 630) } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("console", (m) => m.type() === "error" && /shader|WebGL|THREE|TypeError/i.test(m.text()) && errors.push(m.text().slice(0, 600)));
page.on("pageerror", (e) => errors.push(String(e).slice(0, 400)));
const t0 = Date.now();
await page.goto(`${base}/city?spawn=lifestar&holiday=off&sky=${process.env.SKY ?? "day"}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityLifeStar && window.__cityDebug?.snapshot && window.__cityLandmarks, null, { polling: 500 });
await page.waitForFunction(() => window.__cityLifeStar.state().room === "dock", null, { polling: 500 });
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const frames = (n = 2) => page.evaluate((k) => new Promise((res) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : res(null)); f(); }), n);
const snap = async (name) => {
  const u = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${dir}/${name}.png`, Buffer.from(u.split(",")[1], "base64"));
  console.log(name, JSON.stringify(await page.evaluate(() => ({ calls: window.__cityLifeStar.calls(), ...(({ room, visible }) => ({ room, visible: visible.join("+") }))(window.__cityLifeStar.state()) }))));
};
const want = (n) => !only || only.includes(n);
const shot = async (name, s) => {
  if (!want(name)) return;
  await page.evaluate((v) => window.__cityLandmarks.shot(v), s);
  await frames(3);
  await snap(name);
};
/** A shot in the station's coordinates, with you standing at `stand` so the right rooms are drawn. */
const inside = async (name, stand, eye, look, fov = 60) => {
  if (!want(name)) return;
  await page.evaluate(([s, e, l, f]) => {
    const L = window.__cityLifeStar;
    L.put(...s);
    window.__cityLandmarks.shot({ eye: L.world(...e), look: L.world(...l), fov: f });
  }, [stand, eye, look, fov]);
  await frames(4);
  await snap(name);
};
const fails = [];
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) fails.push(what);
};

if (mode === "views") {
  await page.evaluate(() => window.__cityLifeStar.go("shore"));
  await shot("plaza", { eye: [0, 6, -20], look: [-60, 200, 450], fov: 60 });
  await shot("rooftop", { eye: [60, 90, -60], look: [-70, 330, 450], fov: 62 });
  await shot("front", { eye: [60, 440, 60], look: [-70, 420, 450], fov: 55 });
  await shot("mouth", { eye: [-90, 428, 215], look: [-70, 421, 330], fov: 60 });
  await shot("side", { eye: [-420, 520, 330], look: [-90, 420, 430], fov: 55 });
  await shot("top", { eye: [-20, 620, 330], look: [-70, 500, 450], fov: 60 });
  await shot("grass", { eye: [-150, 610, 300], look: [-90, 545, 385], fov: 55 });
  await shot("shore", { eye: [-14, 4, 176], look: [-20, 60, 230], fov: 70 });
  await shot("pip", { eye: [-120, 465, 100], look: [-162, 454, 150], fov: 55 });
}
if (mode === "rooms") {
  await inside("dock", [0, -16, -116], [-30, 8, -134], [14, -8, -92], 70);
  await inside("dock-out", [0, -16, -100], [14, -6, -90], [-6, 4, -140], 70);
  await inside("canteen", [50, -16, -103], [44, -11, -92], [62, -13, -106], 70);
  await inside("vent", [-50, -16, -103], [-44, -10, -92], [-61, -14, -105], 70);
  await inside("hall", [0, -16, -78], [2, -12.6, -82], [-1, -13, -50], 66);
  await inside("hall-close", [-5, -16, -65], [-3, -13.6, -64], [-9, -13.6, -67], 60);
  await inside("cradle", [0, -16, -34], [10, -6, -38], [0, 5, 0], 74);
  await inside("cradle-pit", [0, -16, -34], [22, 6, -30], [-3, -24, 6], 72);
  await inside("cradle-dome", [0, -16, -20], [0, -13, -22], [0, 14, 4], 78);
  await inside("grove", [50, -16, 0], [46, -8, 16], [90, -8, -4], 70);
  await inside("grove-spring", [60, -16, 10], [74, -11, 12], [58, -12, 24], 60);
  await inside("archive", [-52, -16, 0], [-46, -7, 8], [-90, -8, -4], 70);
  await inside("zero", [0, -16, 60], [-20, 16, 48], [6, -8, 96], 74);
  await inside("bridge", [0, 34, -72], [0, 41, -63], [0, 37, -110], 72);
  await inside("bridge-glass", [0, 34, -110], [0, 41, -102], [0, 30, -124], 72);
  await inside("bridge-side", [8, 34, -84], [24, 40, -72], [-12, 36, -104], 70);
  await inside("bridge-table", [0, 34, -88], [6, 38.6, -86], [-1, 35.6, -99], 60);
  await inside("bridge-back", [0, 34, -110], [-10, 38, -122], [4, 42, -62], 72);
}
if (mode === "scope") {
  await page.evaluate(() => window.__cityLifeStar.put(18, 34, -115.6));
  await frames(2);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.__cityLifeStar.act());
    await frames(3);
    await snap(`scope-${i}`);
  }
}
if (mode === "beam") {
  await page.evaluate(() => window.__cityLifeStar.put(0, 34, -112));
  for (const t of [2.2, 5, 8, 14]) {
    if (!want(`beam-${t}`)) continue;
    await page.evaluate(() => window.__cityLandmarks.shot({ eye: window.__cityLifeStar.world(60, 60, -395), look: window.__cityLifeStar.world(-40, 18, -215), fov: 62 }));
    await page.evaluate((s) => window.__cityLifeStar.beamAt(s), t - 0.5);
    await frames(2);
    await snap(`beam-${t}`);
  }
}
if (mode === "play") {
  const L = (fn, ...a) => page.evaluate(([f, x]) => new Function("L", "a", `return (${f})(L, ...a)`)(window.__cityLifeStar, x), [String(fn), a]);
  const until = (fn, ...a) => page.waitForFunction(([f, x]) => new Function("L", "a", `return (${f})(L, ...a)`)(window.__cityLifeStar, x), [String(fn), a], { polling: 200, timeout: 60000 }).then(() => true, () => false);
  await L((l) => l.reset());
  await L((l) => l.go("shore"));
  check(await until((l) => /Life Lift up/.test(l.near() ?? "")), "the pad on the shore offers the lift");
  await L((l) => (l.act(), l.liftSeek(12)));
  check(await until((l) => l.state().room === "dock" && !l.state().travel), "the lift lands you in the dock");
  await L((l) => l.put(-27, -16, -90));
  await L((l) => l.act());
  check(await until((l) => l.state().room === "bridge" && !l.state().travel), "a light tube takes you to the bridge");
  await L((l) => l.put(18, 34, -115.6));
  check(await until((l) => /Far Eye/.test(l.near() ?? "")), "the Far Eye is in reach");
  await L((l) => l.act());
  check(await L((l) => l.state().save.sparks.includes("curiosity")), "Curiosity");
  await L((l) => (l.unscope(), l.put(0, 34, -113)));
  await until((l) => /Life Beam/.test(l.near() ?? ""));
  await L((l) => l.act());
  check(await L((l) => l.state().beam !== null), "the Life Beam fires");
  for (let i = 0; i < 6; i++) {
    await L((l, k) => l.put((k % 2 ? 1 : -1) * 6.8, -16, -79 + Math.floor(k / 2) * 6.6), i);
    await until((l) => l.state().room === "hall" && l.near());
    await L((l) => l.act());
  }
  check(await L((l) => l.state().save.sparks.includes("language")), "Language");
  for (const [x, z] of [[62, -22], [98, 20], [104, -18]]) {
    await L((l, a, b) => l.put(a - 1.6, -16, b), x, z);
    await until((l) => l.state().room === "grove" && l.near());
    await L((l) => l.act());
    await frames(2);
  }
  check(await L((l) => l.state().save.sparks.includes("kindness")), "Kindness");
  for (let i = 0; i < 8; i++) {
    await L((l, k) => { const g = l.giggle(k); l.put(g[0], g[1] - 1, g[2]); }, i);
    if (!(await until((l, n) => l.state().caught >= n || l.state().save.sparks.includes("play"), i + 1))) break;
  }
  check(await L((l) => l.state().save.sparks.includes("play")), "Play");
  await L((l) => l.put(-76, -16, 0));
  await until((l) => l.state().room === "archive" && l.near());
  await L((l) => l.act());
  for (let n = 0; n < 12; n++) {
    if (!(await until((l) => l.song()?.phase === "walk"))) break;
    const s = await L((l) => l.song());
    await L((l) => l.put(-76, -16, 0));
    await frames(2);
    await L((l, p) => l.put(p[0], -16, p[1]), s.pads[s.next]);
    await frames(2);
    await L((l) => l.put(-76, -16, 0));
    await frames(2);
    if (await L((l) => l.state().save.sparks.includes("memory"))) break;
    if (await L((l) => l.song()?.phase === "won")) await until((l) => l.song()?.phase !== "won");
  }
  check(await L((l) => l.state().save.sparks.includes("memory")), "Memory");
  await L((l) => l.put(16, -40, 12));
  check(await until((l) => l.state().travel === "updraft"), "the updraft catches you in the pit");
  check(await until((l) => l.state().save.sparks.includes("courage") && !l.state().travel), "Courage");
  await L((l) => l.put(0, -16, -6));
  check(await until((l) => /Wake it up/.test(l.near() ?? "")), "six sparks, and the dais offers to wake it");
  await L((l) => l.act());
  await L((l) => l.settle(18));
  check(await until((l) => l.ui()?.choose), "it asks what it should be");
  await L((l) => l.choose("friend"));
  check(await L((l) => l.state().save.dream === "friend"), "it is a friend");
  await L((l) => l.put(0, 160, 0));
  check(await until((l) => l.at()[1] > 149), "you can stand on the hull");
}
if (mode === "fly") {
  // Fly a jet, then the flying car, at the open mouth: both end up on foot in the dock.
  const at = await page.evaluate(() => window.__cityLifeStar.world(0, 4, -185));
  for (const [what, hook] of [["a jet", "__cityJets"], ["the flying car", "__cityRoadster"]]) {
    await page.evaluate(() => window.__cityLifeStar.put(0, 34, -80));
    await frames(2);
    await page.evaluate(([h]) => window[h].board(), [hook]);
    await frames(2);
    await page.evaluate(([h, p]) => (h === "__cityJets" ? window[h].place(...p, Math.PI) : window[h].place(...p, Math.PI, "fly")), [hook, at]);
    const ok = await page.waitForFunction(() => window.__cityLifeStar.state().room === "dock" && !window.__cityLifeStar.state().travel, null, { polling: 200, timeout: 45000 }).then(() => true, () => false);
    check(ok, `${what} flown at the mouth is parked in the dock`);
    if (!ok) console.log(JSON.stringify(await page.evaluate(() => [window.__cityLifeStar.at(), window.__cityLifeStar.state().room, window.__cityLifeStar.state().travel])));
  }
}
if (mode === "birth") {
  await page.evaluate(() => {
    const L = window.__cityLifeStar;
    L.reset();
    for (const s of ["language", "curiosity", "memory", "kindness", "play", "courage"]) L.grant(s);
    L.put(0, -16, -7, Math.PI);
  });
  await frames(6);
  if (want("six")) await snap("six");
  await page.evaluate(() => window.__cityLifeStar.act());
  let at = 0;
  for (const t of [4, 9.4, 15, 18.5]) {
    await page.evaluate((s) => window.__cityLifeStar.settle(s), Math.max(0, t - at));
    at = t;
    await frames(3);
    await snap(`birth-${t}`);
  }
  await page.evaluate(() => window.__cityLifeStar.choose("explorer"));
  await frames(6);
  await inside("mind", [0, -16, -8], [3, -4, -26], [0, 7, 0], 60);
}
/** The page as a player sees it, HUD and all. */
const pageSnap = async (name) => {
  // The page, with the WebGL frame laid under it (screenshots come out blank otherwise).
  await page.evaluate(() => {
    const u = window.__cityDebug.snapshot();
    const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    let i = document.getElementById("__under");
    if (!i) {
      i = document.createElement("img");
      i.id = "__under";
      i.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none";
      c.parentElement.insertBefore(i, c.nextSibling);
    }
    i.src = u;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/${name}.png` });
  console.log(name);
};
if (mode === "raidhud") {
  // The raid with its bar, hint, Seeds button and end card (PHONE=1 for a phone).
  await page.evaluate(() => window.__cityLandmarks.shot(null));
  await page.evaluate(() => { const L = window.__cityLifeStar; L.raid.start(12, true); L.raid.at(14); L.put(0, -16, -98, Math.PI); L.raid.jump(0); L.raid.wind(5); });
  await page.waitForSelector("[data-star-raid]", { timeout: 60000 });
  await frames(2);
  await pageSnap("hud-fight");
  await page.evaluate((h) => { const L = window.__cityLifeStar; L.raid.end(h); L.raid.wind(4); }, process.env.END ?? "soup");
  await page.waitForSelector("[data-star-ending]", { timeout: 60000 });
  await frames(2);
  await pageSnap("hud-over");
}
if (mode === "raid") {
  const L = (fn, ...a) => page.evaluate(([f, x]) => new Function("L", "a", `return (${f})(L, ...a)`)(window.__cityLifeStar, x), [String(fn), a]);
  const seed = Number(process.env.SEED ?? 12);
  // The film, as whoever pressed the button sees it.
  for (const t of [1, 2.4, 4.2, 6.2, 9.6, 11.2, 12.9]) {
    if (!want(`film-${t}`)) continue;
    await page.evaluate(() => window.__cityLandmarks.shot(null));
    await L((l, s) => l.raid.start(s, true), seed);
    await L((l, k) => l.raid.at(k - 0.5), t);
    await frames(2);
    await L((l, k) => l.raid.at(k), t);
    await frames(2);
    await snap(`film-${t}`);
  }
  await L((l, s) => l.raid.start(s), seed);
  await L((l) => (l.raid.at(14), l.put(0, -16, -98, 0)));
  await frames(2);
  await L((l, w) => l.raid.jump(w), Number(process.env.WAVE ?? 1));
  await L((l) => l.raid.wind(9));
  await inside("fight", [0, -16, -98], [9, -11.5, -90], [-3, -13.5, -122], 60);
  const near = async (name, back, up, fov) => {
    if (!want(name)) return;
    await L((l) => (l.raid.start(12), l.raid.at(14)));
    await frames(1);
    await L((l) => (l.raid.jump(1), l.raid.wind(4)));
    await frames(1);
    await L((l) => l.raid.hold(true));
    const s = await L((l) => l.raid.state());
    const p = s?.at.at(-1);
    if (p) await inside(name, [0, -16, -98], [p[0] + back * 0.6, p[1] + up, p[2] + back], [p[0], p[1] - 0.1, p[2]], fov);
    await L((l) => l.raid.hold(false));
  };
  await near("skeleton", 4.2, 0.6, 50);
  await inside("hats", [0, -16, -92], [5, -14, -109], [-3, -14.8, -101], 55);
  await inside("berth", [0, -16, -98], [2, -11, -119], [-11, -13, -134], 60);
  await L((l) => l.raid.wind(10));
  await inside("fight-2", [0, -16, -98], [-14, -10, -94], [4, -14, -120], 62);
  await L((l) => (l.raid.jump(2), l.raid.wind(11)));
  await inside("captain", [0, -16, -98], [4, -12, -100], [0, -13, -130], 60);
  if (want("over")) await L((l, h) => l.raid.end(h), process.env.END ?? "soup");
  await L((l) => l.raid.wind(7));
  await inside("over", [0, -16, -98], [6, -11, -92], [2, -14, -112], 66);
}
if (mode === "raidplay") {
  const L = (fn, ...a) => page.evaluate(([f, x]) => new Function("L", "a", `return (${f})(L, ...a)`)(window.__cityLifeStar, x), [String(fn), a]);
  const until = (fn, ms = 60000) => page.waitForFunction((f) => new Function("L", `return (${f})(L)`)(window.__cityLifeStar), String(fn), { polling: 200, timeout: ms }).then(() => true, () => false);
  await L((l) => l.put(-18, 34, -115.5));
  check(await until((l) => /Press it anyway/.test(l.near() ?? "")), "the red button is in reach");
  await L((l) => l.act());
  check(await until((l) => l.raid.state()?.film), "pressing it starts the film");
  await L((l) => l.raid.at(13.7));
  check(await until((l) => l.raid.state()?.phase === "fight" && !l.raid.state().film && l.state().room === "dock"), "it leaves you in the dock, in the fight");
  await L((l) => l.trigger(true));
  let i = 0;
  while ((await L((l) => l.raid.state()?.phase)) === "fight" && i++ < 60) {
    // A little of the clock at a time, so the trigger is held through all of it.
    await L((l) => l.raid.wind(0.6));
    await frames(1);
  }
  const end = await L((l) => l.raid.state());
  console.log(JSON.stringify({ ...end, at: undefined }));
  check(end?.phase === "over" && end.how, `it ends: ${end?.how}`);
  check((end?.mine ?? 0) > 0, `you grew ${end?.mine} flower beds`);
  await L((l) => (l.trigger(false), l.raid.wind(3)));
  check(await until((l) => l.ui()?.raid?.end?.found >= 1), "the ending is on the card, and counted");
  await L((l) => l.raid.wind(40));
  check(await until((l) => !l.raid.state()), "the dock goes back to normal");
  await L((l) => l.put(-25, -16, -118.4));
  check(await until((l) => /Fly the/.test(l.near() ?? "")), "a parked seedship can be taken");
  await L((l) => l.act());
  check(await until((l) => l.podOut() === 0, 90000), "it flies you out of the mouth");
  await frames(8);
  await page.evaluate(() => window.__cityLandmarks.shot(null));
  await snap("flying");
  // The eye, zoomed all the way out in the Cradle, stays above the deck.
  await page.evaluate(() => window.__cityJets.eject?.());
  await L((l) => l.put(0, -16, -31, 0));
  await L((l) => l.zoom(60));
  await frames(6);
  const eye = await L((l) => l.eye());
  check(eye[1] > -15.7, `zoomed right out, the camera is at ${eye.map((v) => v.toFixed(1))}`);
  await snap("zoomed");
}
if (phone) {
  for (const [name, p, yaw] of [["phone-dock", [0, -16, -122], Math.PI], ["phone-hall", [-6.4, -16, -72], Math.PI / 2], ["phone-cradle", [0, -16, -33], Math.PI], ["phone-bridge", [0, 34, -113], 0], ["phone-zero", [0, -10, 62], Math.PI]]) {
    if (!want(name)) continue;
    await page.evaluate(([q, y]) => window.__cityLifeStar.put(...q, y), [p, yaw]);
    await frames(8);
    await pageSnap(name);
  }
}
if (errors.length) {
  console.log("ERRORS\n" + [...new Set(errors)].slice(0, 6).join("\n---\n"));
  fails.push("console errors");
}
await browser.close();
process.exit(fails.length ? 1 : 0);
