#!/usr/bin/env node
/**
 * city-rivet: visit Atomic Acres (Rivet the robot, the saucer, the
 * Replicator) and play its power cell quest, photographing each step.
 *
 *     node scripts/city-rivet.mjs <outDir>
 *
 * Dev server on 5184 (`npx vite --port 5184 --host 127.0.0.1`). Frames come
 * from `__cityDebug.snapshot()` because page.screenshot() does not composite
 * the canvas under SwiftShader. Hooks: `__cityQuests` (ui, act, choose, dev),
 * `__cityWarp`, `__cityLandmarks.shot`, and `__cityQuests.dev().rivet(op)`
 * with op charge | hunt | collect | finish | ride | replicate | menu.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-rivet";
const NIGHT = process.argv.includes("--night");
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
page.on("console", (m) => {
  const t = m.text();
  if (/THREE\.|shader|WebGL/i.test(t) && m.type() !== "log") console.log("console", m.type(), t.slice(0, 300));
});
await page.addInitScript(() => { try { localStorage.setItem("city.vibecoinBalance", "500"); } catch {} });
await page.goto("http://127.0.0.1:5184/city?spawn=hub", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityQuests && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
await page.evaluate((n) => window.__cityDay?.(!n), NIGHT);
const snap = async (name) => {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const Q = (fn, a) => page.evaluate(([fn, a]) => window.__cityQuests[fn](a), [fn, a]);
const R = (op) => page.evaluate((op) => JSON.parse(JSON.stringify(window.__cityQuests.dev().rivet(op))), op);
const warp = (x, y, z) => page.evaluate(([x, y, z]) => window.__cityWarp(x, y, z), [x, y, z]);
const pos = () => page.evaluate(() => window.__cityPos().p);
const shot = (eye, look, fov = 50) => page.evaluate((s) => window.__cityLandmarks.shot(s), { eye, look, fov });
const unshot = () => page.evaluate(() => window.__cityLandmarks.shot(null));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const settle = async (ms) => { await render(false); await page.waitForTimeout(ms); await render(true); };
const ui = async () => JSON.stringify(await Q("ui"));

const d0 = await R();
console.log("rivet:", JSON.stringify(d0));
const [rx, ry, rz] = d0.rivet;
// The wide shot from the plaza side.
await warp(rx + 6, 0.3, rz + 1);
await settle(3000);
console.log("standing at:", JSON.stringify(await pos()));
await shot([-12, 6, 14], [-40, 4, 0], 55);
await settle(3000);
await snap("01-atomic-acres");
await shot([rx + 3.2, 1.9, rz + 1.2], [rx, 1.4, rz], 42);
await settle(3000);
await snap("02-rivet");
await unshot();
// Walk up and talk.
await warp(rx + 2, 0.3, rz);
await settle(2500);
console.log("near rivet:", await ui());
console.log("act:", await Q("act"));
await settle(600);
console.log("dialog:", await ui());
await snap("03-talk");
// Replicate.
await Q("choose", "replicate");
await settle(1500);
await shot([d0.booth[0] + 3, 1.8, d0.booth[2] + 1], [d0.booth[0], 1.1, d0.booth[2]], 45);
await settle(3500);
await snap("04-replicator");
console.log("after replicate:", await ui());
await unshot();
await Q("choose", "bye");
// The quest.
await R("menu");
await Q("choose", "job");
await settle(300);
console.log("job:", await ui());
await Q("choose", "accept");
await settle(500);
const d1 = await R();
console.log("hunt:", JSON.stringify(d1.cells), await ui());
const [cx, cy, cz] = d1.cells[0];
await warp(cx + 3, 0.3, cz + 3);
await settle(2500);
await shot([cx + 4, 2, cz + 4], [cx, 1, cz], 50);
await settle(2500);
await snap("05-power-cell");
await unshot();
await warp(cx, 0.3, cz);
await settle(2000);
console.log("after pickup:", JSON.stringify((await R()).state.got));
await R("collect");
await warp(rx + 2, 0.3, rz);
await settle(2500);
console.log("at rivet with cells:", await ui());
console.log("act:", await Q("act"));
await settle(800);
console.log("thanks:", await ui());
console.log("log:", JSON.stringify((await Q("log")).quests.at(-1)));
await snap("06-thanks");
await Q("choose", "bye");
// The beam ride.
await warp(d0.pad[0] + 1, 0.3, d0.pad[2]);
await settle(2500);
console.log("on pad:", await ui());
console.log("act:", await Q("act"));
await settle(4500);
console.log("riding at:", JSON.stringify(await pos()), JSON.stringify((await R()).state));
await shot([-24, 4, 12], [-40, 5, 0], 55);
await settle(1000);
await snap("07-beam");
// `__cityShot` with player: true keeps the avatar drawn (the landmarks' shot hides it).
await page.evaluate(() => window.__cityShot(() => ({ eye: [-32, 3.5, 6], look: [-40, 4.6, 0], fov: 50, player: true })));
await settle(800);
await snap("08-beam-close");
await page.evaluate(() => window.__cityShot(null));
await unshot();
await settle(8000);
console.log("after ride:", JSON.stringify(await pos()), JSON.stringify((await R()).state));
console.log("errors:", errors.length);
await browser.close();
process.exit(errors.length ? 1 : 0);
