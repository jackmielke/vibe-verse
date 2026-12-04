#!/usr/bin/env node
/**
 * city-rock-minds: The Rock's thought bubbles, the notorious six and a
 * Pudding Riot (src/city/quests/rockMinds.ts), photographed.
 *
 *     node scripts/city-rock-minds.mjs <outDir>
 *
 * Dev server on 5184. Live thoughts are off (`?rockminds=off`) so the run
 * spends nothing; `window.__cityQuests.dev().minds(op, arg)` with ops riot,
 * trouble, think, say ("id:text"), all, calm.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-rock-minds";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(300000);
let bad = 0;
page.on("pageerror", (e) => { bad++; console.log("pageerror", String(e).slice(0, 400)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`http://127.0.0.1:5184/city?spawn=hub&holiday=none&rockminds=off${process.env.Q ?? ""}`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityQuests && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate(() => window.__cityDay?.(true));
const snap = async (name) => {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const M = (op, arg) => page.evaluate(([op, arg]) => window.__cityQuests.dev().minds(op, arg), [op, arg]);
const R = (op, arg) => page.evaluate(([op, arg]) => window.__cityQuests.dev().rock(op, arg), [op, arg]);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const shot = (eye, look, fov = 50) => page.evaluate((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
const unshot = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const settle = async (ms) => { await render(false); await page.waitForTimeout(ms); await render(true); };
const brief = (s) => s.minds.filter((m) => m.text).map((m) => `${m.name}: ${m.text}`).join(" | ");

const X = -340, Z = -300, TOP = 4.2;
await warp(X - 2, TOP + 0.3, Z - 13);
await settle(5000);
let s = await M();
console.log("awake", s.awake, "minds", s.minds.length, "\n", brief(s));
await M("all");
await settle(800);
s = await M();
console.log("all:", brief(s));
await shot([X + 4, TOP + 6, Z - 1], [X - 4, TOP + 1.5, Z - 15], 60);
await settle(2500);
await snap("01-yard-thinking");
await unshot();
console.log("ui near inmate:", JSON.stringify(await page.evaluate(() => window.__cityQuests.ui().prompt)));
// Stir three times.
for (let i = 0; i < 3; i++) {
  const st = await M();
  const im = st.minds.find((m) => m.id === "pete");
  await warp(im.at[0] + 1.2, TOP + 0.3, im.at[2] + 1.2);
  await settle(1200);
  const pr = await page.evaluate(() => window.__cityQuests.ui().prompt);
  console.log("prompt", JSON.stringify(pr), "act", await page.evaluate(() => window.__cityQuests.act()));
  await settle(1500);
}
s = await M();
console.log("after stirring: trouble", s.trouble.toFixed(0), "riot", s.riot.toFixed(1), "\n", brief(s));
console.log("tracker:", JSON.stringify(await page.evaluate(() => window.__cityQuests.ui().tracker)));
await settle(3000);
const r = await R();
console.log("guards:", JSON.stringify(r.guards.map((g) => [g.x.toFixed(0), g.z.toFixed(0), g.chase.toFixed(1)])));
await shot([X + 6, TOP + 8, Z - 2], [X - 4, TOP + 1, Z - 15], 62);
await settle(2500);
await snap("02-pudding-riot");
await unshot();
await M("calm");
// A guard reacts to a splat.
await R("hurtGuard", 0);
await settle(1500);
s = await M();
console.log("after splat:", brief(s));
const g0 = s.minds.find((m) => m.id === "guard0");
await shot([g0.at[0] + 5, g0.at[1] + 3.5, g0.at[2] + 5], [g0.at[0], g0.at[1] + 1.2, g0.at[2]], 55);
await settle(2500);
await snap("03-splatted-guard");
await unshot();
const g1 = (await M()).minds.find((m) => m.id === "guard1");
await warp(g1.at[0] + 3, g1.at[1] + 0.3, g1.at[2] + 3);
await settle(1500);
await M("say", "guard1:What is this guy doing?");
const g1b = (await M()).minds.find((m) => m.id === "guard1");
await shot([g1b.at[0] + 6, g1b.at[1] + 2.6, g1b.at[2] + 6], [g1b.at[0], g1b.at[1] + 2.2, g1b.at[2]], 55);
await settle(2500);
await snap("04-what-is-this-guy-doing");
console.log("errors", bad);
await browser.close();
