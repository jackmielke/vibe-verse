#!/usr/bin/env node
/**
 * city-nightly — check and photograph the Nightly Show on /city.
 *
 *     node scripts/city-nightly.mjs [outDir] [W]
 *
 * Needs a dev server on port 5184 (ORBIT_PORT). The show runs off the wall
 * clock; `__cityNightly.seek(what, kind)` pulls it close. Fails if the call
 * chip does not show, Go there does not land you at the show, Big Steel does
 * not fly on a launch night, or the fireworks do not go up.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-nightly");
const W = Number(process.argv[3] ?? 1280);
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: W, height: Math.round(W * 0.5625) } });
page.setDefaultTimeout(240000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
page.on("console", (m) => { if (m.type() === "error" && /shader|THREE|WebGL|nightly/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?spawn=pier&nightly=call&nightlykind=concert`, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForFunction(() => !!window.__cityCrash && !!window.__cityWarp && !!window.__cityNightly, null, { timeout: 300000 });
await page.waitForTimeout(25000); // past the arrival hush
await page.evaluate(() => window.__cityDay?.(false));
const render = (on) => page.evaluate((v) => window.__cityCrash.render(v), on);
const dbg = () => page.evaluate(() => window.__cityNightly.debug());
const fails = [];
const check = (ok, what) => { console.log(`   ${ok ? "✓" : "✗"} ${what}`); if (!ok) fails.push(what); };
const shot = async (name, wait = 3000) => {
  await render(true);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`);
  await render(false);
};
const seek = (w, k) => page.evaluate(([w, k]) => window.__cityNightly.seek(w, k), [w, k]);
const cam = (d, p, y) => page.evaluate(([d, p, y]) => window.__cityCam(d, p, y), [d, p, y]);

console.log("· the call: a chip with Go there, the beam over the Bowl");
// It waits its turn behind the Snow War's and the Bureau's chips.
await page.waitForSelector('[data-testid="nightly-go"]', { timeout: 120000 }).catch(() => {});
check(await page.locator('[data-testid="nightly-go"]').count() > 0, "call chip with Go there");
check((await dbg()).beam, "beam stands while the call is out");
await cam(14, 0.12, -Math.PI / 2 + 0.6);
await shot("01-call-chip");
await page.click('[data-testid="nightly-go"]');
await page.waitForTimeout(3000);
check(await page.evaluate(() => window.__cityNightly.at()), "Go there lands you at the Vibe Bowl");

console.log("· concert finale: fireworks over the stage");
await seek("finale", "concert");
await page.waitForTimeout(9000);
let d = await dbg();
check(d.fireworks && d.points > 1000, `fireworks up (${d.points} stars, finale t ${d.finaleT})`);
await cam(10, -0.45, -Math.PI / 2);
await shot("02-concert-fireworks", 1500);
await page.waitForTimeout(6000);
await shot("03-concert-fireworks-later", 1500);

console.log("· launch night: Big Steel flies on the shared clock");
await seek("launch", "launch");
await page.waitForTimeout(1500);
await page.evaluate(() => window.__cityNightly.go());
await page.waitForTimeout(16000);
const ls = await page.evaluate(() => window.__cityLaunch?.state?.() ?? null);
check(!!ls && ls.t > 0, `launch clock running (${ls && ls.t?.toFixed?.(1)}, ${ls && ls.phase})`);
check(!!ls && !ls.cine, "no camera grab for spectators");
await cam(16, 0.05, Math.PI);
await shot("04-launch", 1500);
await seek("finale", "launch");
await page.waitForTimeout(9000);
d = await dbg();
check(d.fireworks, `launch-night fireworks (${d.points} stars)`);
await cam(12, -0.35, Math.PI);
await shot("05-launch-fireworks", 1500);

console.log("· bureau night: the call names the 8:30 raid");
await seek("call", "bureau");
await page.evaluate(() => window.__cityWarp?.(0, 0.3, 0));
await page.waitForTimeout(3000);
const txt = await page.locator('[data-testid="nightly"]').innerText().catch(() => "");
check(/Big Raid/.test(txt), `bureau call chip: ${txt.replace(/\s+/g, " ").slice(0, 90)}`);

check(errors.length === 0, `no shader or page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
if (fails.length) {
  console.log(`\n${fails.length} failed`);
  process.exit(1);
}
