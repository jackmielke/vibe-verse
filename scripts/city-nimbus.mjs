#!/usr/bin/env node
/**
 * city-nimbus: check Nimbus, the voice character on Vibe Island's plaza.
 * Lands on the island, finds Nimbus, walks up, opens the chat with T, presses
 * Talk out loud (the sandbox cannot reach Supabase or ElevenLabs, so the call
 * itself is expected to fail politely), then runs every client tool exactly
 * as a spoken request would and photographs the results. Dev server on 5184.
 *
 *     node scripts/city-nimbus.mjs <outDir>
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-nimbus";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ["microphone"] });
const page = await ctx.newPage();
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => { errors.push(String(e)); console.log("pageerror", String(e).slice(0, 400)); });
await page.goto("http://127.0.0.1:5184/city?spawn=island&sky=day", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityFolk && !!window.__cityVoice && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(10000);
const snap = async (name) => {
  const url = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("→", name);
};
const fail = (m) => { console.log("FAIL", m); process.exitCode = 1; };
const nim = (await page.evaluate(() => window.__cityFolk.where())).find((p) => p.id === "nimbus");
console.log("nimbus at", nim, "player", JSON.stringify(await page.evaluate(() => window.__cityPos())));
if (!nim || nim.y < 119 || nim.y > 123) fail("Nimbus is not standing on the island plaza");
await snap("01-arrival");

await page.evaluate(([x, y, z]) => window.__cityWarp(x - 0.6, y + 0.3, z + 2.4), [nim.x, nim.y, nim.z]);
await page.waitForTimeout(4000);
const near = await page.evaluate(() => window.__cityFolk.near());
console.log("near", near);
if (near !== "nimbus") fail("Nimbus is not in reach after walking up");
await page.keyboard.press("KeyT");
await page.waitForTimeout(2500);
await page.evaluate(() => window.__cityCam(5, 0.1, -0.25));
await page.evaluate(() => window.__cityFolk.say("nimbus", "Oh! Hi. I'm Nimbus, I run the weather around here. Want an aurora?"));
await page.evaluate(() => window.__cityVoice.talk(1));
await page.waitForTimeout(1500);
await snap("02-up-close-glowing");
await page.evaluate(() => window.__cityVoice.talk(0));
const btn = page.getByRole("button", { name: /Talk out loud/ });
if (!(await btn.count())) fail("no Talk out loud button in the panel");
await btn.click();
await page.waitForTimeout(15000);
console.log("call state", JSON.stringify(await page.evaluate(() => { const s = window.__cityVoice.state(); return { status: s.status, error: s.error }; })));
await snap("03-panel");

for (const [name, args] of [
  ["set_sky", { look: "aurora" }],
  ["set_weather", { kind: "snow" }],
  ["start_airshow", {}],
  ["list_places", {}],
  ["teleport_player", { place: "space needle" }],
  ["teleport_player", { place: "carrier" }],
  ["teleport_player", { place: "narnia" }],
]) {
  const out = await page.evaluate(([n, a]) => window.__cityVoice.tools[n](a), [name, args]);
  console.log(name, JSON.stringify(args), "→", String(out).slice(0, 220));
  if (name === "set_sky") { await page.waitForTimeout(6000); await snap("04-aurora-snow"); }
}
await page.waitForTimeout(8000);
console.log("player on the carrier", JSON.stringify(await page.evaluate(() => window.__cityPos())));
await snap("05-carrier");
const back = await page.evaluate(() => window.__cityVoice.tools.teleport_player({ place: "take me back to the lobby" }));
console.log("back →", back);
await page.waitForTimeout(6000);
console.log("player back", JSON.stringify(await page.evaluate(() => window.__cityPos())));
if (errors.length) fail(`${errors.length} page errors`);
await browser.close();
