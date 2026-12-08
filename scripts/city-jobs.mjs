#!/usr/bin/env node
/**
 * city-jobs: Gigi's Odd Jobs kiosk on Vibe Plaza, played the way a player
 * does, and every job address photographed from above.
 *
 *     node scripts/city-jobs.mjs <outDir> [kiosk|walk|pizza|taxi|addresses ...]
 *
 * Dev server on 5184 (`npx vite --port 5184`). Hooks: `__cityQuests.dev().jobs(op, arg)`
 * (start walk|pizza|taxi, sniff, bolt, poop, fare, pickup, dropoff, quit).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-jobs";
const ONLY = process.argv.slice(3);
const want = (k) => !ONLY.length || ONLY.includes(k);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(String(e));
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
const Q = (fn, a) => page.evaluate(([fn, a]) => window.__cityQuests[fn](a), [fn, a]);
const J = (op, arg) => page.evaluate(([op, arg]) => JSON.parse(JSON.stringify(window.__cityQuests.dev().jobs(op, arg))), [op, arg]);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const shot = (eye, look, fov = 50) => page.evaluate((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
const unshot = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const settle = async (ms) => { await render(false); await page.waitForTimeout(ms); await render(true); };
const ui = async () => JSON.stringify(await Q("ui"));
const fails = [];

if (want("kiosk")) {
  await warp(9.3, 0.2, -9.4);
  await settle(3000);
  console.log("near kiosk:", await ui());
  await shot([9.2, 2.4, -5.8], [10.9, 1.3, -11.4], 50);
  await settle(2500);
  await snap("kiosk");
  await unshot();
  await Q("act");
  await settle(500);
  const u = await Q("ui");
  console.log("dialog:", JSON.stringify(u.dialog));
  if (!u.dialog?.options?.some((o) => o.id === "walk")) fails.push("no job dialog at the kiosk");
  await Q("choose", "later");
}

if (want("walk")) {
  await warp(9.3, 0.2, -9.4);
  await settle(1500);
  await Q("act");
  await Q("choose", "walk");
  await settle(2500);
  console.log("walk:", JSON.stringify(await J()).slice(0, 300));
  await shot([8.6, 2.2, -5.6], [9.3, 0.6, -9.4], 45);
  await settle(2500);
  await snap("walk-start");
  await unshot();
  await J("bolt");
  await settle(1200);
  console.log("bolt ui:", await ui());
  await J("poop");
  await settle(4000);
  const st = await J();
  console.log("after poop:", JSON.stringify(st.detail).slice(0, 300));
  if (st.detail.poop) {
    const [x, , z] = [st.detail.poop.x, 0, st.detail.poop.z];
    await warp(x + 0.8, 0.2, z);
    await settle(1500);
    console.log("bag prompt:", await ui());
    await shot([x + 3, 2, z + 3], [x, 0.3, z], 45);
    await settle(2000);
    await snap("walk-poop");
    await unshot();
    await Q("act");
  } else fails.push("dog never squatted");
  for (let i = 0; i < 3; i++) {
    await J("sniff");
    await settle(4000);
  }
  const before = await page.evaluate(() => Number(localStorage.getItem("city.jobs") ? JSON.parse(localStorage.getItem("city.jobs")).paid : 0));
  await warp(10.6, 0.2, -9.5);
  await settle(3000);
  const after = await J();
  console.log("after walk:", after.state, JSON.stringify(after.saved));
  if (after.state !== "idle" || after.saved.paid <= before) fails.push("walk did not pay");
}

if (want("pizza")) {
  await warp(9.3, 0.2, -9.4);
  await settle(1500);
  await Q("act");
  await Q("choose", "pizza");
  await settle(1500);
  const st = await J();
  console.log("pizza to:", JSON.stringify(st.target));
  await shot([8.6, 2.6, -5.6], [9.3, 1.6, -9.4], 45);
  await settle(2500);
  await snap("pizza-on-head");
  await unshot();
  const a = st.target;
  await shot([a.x + 7, 5, a.z + 7], [a.x, 1, a.z], 50);
  await settle(2500);
  await snap("pizza-door");
  await unshot();
  await warp(a.x, 0.3, a.z);
  await settle(2500);
  const done = await J();
  console.log("after pizza:", done.state, JSON.stringify(done.saved));
  if (done.state !== "idle") fails.push("pizza not delivered on arrival");
}

if (want("taxi")) {
  await warp(9.3, 0.2, -9.4);
  await settle(1500);
  await Q("act");
  await Q("choose", "taxi");
  await J("fare");
  const st = await J();
  console.log("fare:", JSON.stringify(st.detail));
  const a = st.target;
  await shot([a.x + 6, 4, a.z + 6], [a.x, 1.2, a.z], 45);
  await settle(2500);
  await snap("taxi-fare-waving");
  await unshot();
  await J("pickup");
  await J("dropoff");
  const done = await J();
  console.log("after fare:", JSON.stringify(done.detail), JSON.stringify(done.saved));
  if (done.detail.rides !== 1) fails.push("fare did not complete");
  await J("quit");
}

if (want("addresses")) {
  const list = await page.evaluate(() => null);
  void list;
  // From jobsRules.ts.
  const A = [[26.9, 2], [-66.9, 4], [6, 66.9], [90, -26.9], [-45, -66.9], [-84, 66.9], [-66.9, -34], [66.9, 40], [40, 26.9], [-106.9, -40]];
  for (const [i, [x, z]] of A.entries()) {
    await shot([x, 34, z + 0.1], [x, 0, z], 40);
    await settle(2500);
    await snap(`addr-${i}`);
  }
  await unshot();
}

console.log(errors.length ? `${errors.length} page errors` : "no page errors");
console.log(fails.length ? `FAIL: ${fails.join("; ")}` : "all jobs checks passed");
await browser.close();
process.exit(fails.length || errors.length ? 1 : 0);
