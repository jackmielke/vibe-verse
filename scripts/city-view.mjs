#!/usr/bin/env node
/**
 * city-view: V changes the perspective in everything, and More has it too.
 *
 *     node scripts/city-view.mjs <outDir> [foot,menu,jet,car,sea,swim,mounts,yacht,jump,phone]
 *
 * Needs a dev server (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 * Gets into each ride, presses V, checks the view changed and that the camera
 * really moved to the rider, shoots both, presses V again. Exits 1 on a miss.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-view";
const only = process.argv[3]?.split(",");
const want = (n) => !only || only.includes(n);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
let fails = 0;
const check = (ok, what) => { if (!ok) fails++; console.log(ok ? "  ok  " : "  FAIL", what); };
async function open(opts) {
  const page = await browser.newPage(opts);
  page.setDefaultTimeout(300000);
  page.on("pageerror", (e) => check(false, `page error ${String(e).slice(0, 200)}`));
  await page.goto("http://127.0.0.1:5184/city?spawn=hub&holiday=off&sky=day", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cityView?.() && window.__cityDebug?.snapshot && window.__cityBurj && window.__cityWarp, null, { polling: 500 });
  await page.waitForTimeout(4000);
  return page;
}
const frames = (page, n) => page.evaluate((k) => new Promise((r) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);

if (["foot", "jet", "car", "sea", "jump", "swim", "mounts", "yacht", "menu"].some(want)) {
  const page = await open({ viewport: { width: 1280, height: 760 } });
  const view = () => page.evaluate(() => window.__cityView());
  const snap = async (n) => writeFileSync(`${OUT}/${n}.png`, Buffer.from((await page.evaluate(() => window.__cityDebug.snapshot())).split(",")[1], "base64"));
  const gap = () => page.evaluate(() => { const p = window.__cityDebug.camPose(); return Math.hypot(p.x - p.px, p.y - p.py, p.z - p.pz); });
  const both = async (n, near, hold) => {
    if (hold) await hold();
    await frames(page, 3);
    check((await view()) === "third", `${n}: third person to start`);
    const far = await gap();
    await snap(`${n}-3rd`);
    await page.keyboard.press("v");
    if (hold) await hold();
    await frames(page, 3);
    check((await view()) === "first", `${n}: V goes to first person`);
    const d = await gap();
    check(d < near && d < far, `${n}: the camera moved to your eyes (${far.toFixed(1)} m, now ${d.toFixed(1)} m)`);
    await snap(`${n}-1st`);
    await page.keyboard.press("v");
    await frames(page, 2);
    check((await view()) === "third", `${n}: V comes back`);
  };
  if (want("foot")) await both("foot", 2);
  if (want("menu")) {
    await page.screenshot({ path: `${OUT}/menu-before.png` });
    check(!(await page.$("[data-testid=view-switch]")), "nothing under the map");
    await page.getByRole("button", { name: /^\W*More/ }).first().click();
    const chip = page.getByTestId("view-option");
    check(await chip.isVisible(), "More has the view");
    await page.screenshot({ path: `${OUT}/menu.png` });
    await chip.click();
    check((await view()) === "first" && /First/.test(await chip.innerText()), "and clicking it switches");
    await chip.click();
    check((await view()) === "third", "and back");
  }
  if (want("jet")) {
    await page.evaluate(() => window.__cityJets.board(0));
    await frames(page, 2);
    await both("jet", 6, () => page.evaluate(() => window.__cityJets.place(0, 140, 200, Math.PI, 55)));
    await page.evaluate(() => window.__cityJets.eject());
    await frames(page, 3);
  }
  if (want("car")) {
    await page.evaluate(() => { window.__cityRoadster.go(); });
    await frames(page, 2);
    await page.evaluate(() => window.__cityRoadster.board());
    await frames(page, 2);
    await both("car", 4);
    await page.evaluate(() => window.__cityRoadster.act());
    await frames(page, 2);
  }
  if (want("sea")) {
    await page.evaluate(() => window.__cityFlipper.go());
    await frames(page, 2);
    await page.evaluate(() => { const F = window.__cityFlipper; F.choose("orca"); F.sim({}, 3.6); F.sim({ fwd: true }, 1.2); });
    await both("sea", 4);
    await page.evaluate(() => window.__cityFlipper.leave());
    await frames(page, 2);
  }
  if (want("swim")) {
    await page.evaluate(() => window.__cityWarp(-60, 0, 260));
    await page.evaluate(() => window.__citySwim(1));
    await page.waitForTimeout(3000);
    await both("swim", 3);
    await page.evaluate(() => window.__citySwim(0));
  }
  if (want("mounts")) {
    for (const k of ["pegasus", "dragon", "helicopter"]) {
      await page.evaluate((k) => { const p = window.__cityMounts()[k]; window.__cityWarp(p[0] + 2.5, p[1] + 0.5, p[2] + 2.5); }, k);
      await frames(page, 3);
      await page.keyboard.press("f");
      await frames(page, 3);
      await page.keyboard.down("w");
      await page.keyboard.down("Space");
      await page.waitForTimeout(6000);
      await page.keyboard.up("Space");
      await both(k, 3);
      await page.keyboard.up("w");
      await page.keyboard.press("f");
      await frames(page, 3);
    }
  }
  if (want("yacht")) {
    // The helicopter on The World.
    await page.evaluate(() => window.__cityCruise.go("helipad"));
    await page.evaluate(() => window.__cityDebug.teleport(40 + 84, 14.1, 440 - 3));
    await page.waitForTimeout(4000);
    await page.evaluate(() => window.__cityCruise.act());
    await frames(page, 3);
    check(await page.evaluate(() => !!window.__cityCruise.heli().flying), "yacht: in the helicopter");
    await page.keyboard.down("Space");
    await page.waitForTimeout(6000);
    await page.keyboard.up("Space");
    await both("yacht", 3);
    await page.keyboard.press("f");
    await frames(page, 3);
  }
  if (want("jump")) {
    await page.evaluate(() => { window.__cityBurj.go("skydeck"); });
    await frames(page, 2);
    await page.evaluate(() => { window.__cityBurj.jump(); });
    await both("jump", 3);
  }
  await page.close();
}
if (want("phone")) {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.screenshot({ path: `${OUT}/phone-before.png` });
  if (!(await page.getByTestId("view-option").isVisible())) await page.getByRole("button", { name: "World controls" }).click({ force: true }).catch(() => {});
  await frames(page, 2);
  check(await page.getByTestId("view-option").isVisible(), "phone: the menu has the view");
  await page.screenshot({ path: `${OUT}/phone.png` });
  await page.getByTestId("view-option").click({ force: true });
  check((await page.evaluate(() => window.__cityView())) === "first", "phone: a tap switches");
}
await browser.close();
console.log(fails ? `${fails} FAIL` : "all ok");
process.exit(fails ? 1 : 0);
