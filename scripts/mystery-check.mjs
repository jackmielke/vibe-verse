/**
 * The First Drawing, end to end in a real browser: the round door on Vibe Island is
 * crayon with no pieces, each found piece shows its card, the journal counts them,
 * and once all four are in the door opens The Attic.
 *
 *   node scripts/mystery-check.mjs <out dir>      (dev server on PORT, default 5184)
 *
 * Exits 1 if a step does not land. Pieces are found through window.__mystery;
 * each world's own spot is checked by that world's script.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const out = process.argv[2] || "/tmp/mystery"; mkdirSync(out, { recursive: true });
const PORT = process.env.PORT || 5184;
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1120, height: 630 } }); page.setDefaultTimeout(400000);
const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
let bad = 0; const check = (ok, what) => { console.log(ok ? "ok  " : "FAIL", what); if (!ok) bad++; };
await page.addInitScript(() => { if (!sessionStorage.getItem("mc")) { localStorage.removeItem("vv.firstDrawing"); sessionStorage.setItem("mc", "1"); } });
await page.goto(`http://127.0.0.1:${PORT}/city?spawn=firstdoor&holiday=off&sky=day`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityDebug?.snapshot && window.__mystery, null, { polling: 500 });
await page.waitForTimeout(12000);
const shot = async (n) => { const u = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(",")[1], "base64")); await page.screenshot({ path: `${out}/${n}_ui.png` }); };
const door = page.locator("[data-testid=first-door]");
await door.waitFor({ timeout: 60000 }).catch(() => {});
check((await door.textContent().catch(() => "")).includes("Look at"), "the door is only crayon with no pieces");
await shot("door-shut");
for (const id of ["pyramid", "ghost", "lifestar", "undersea"]) {
  await page.evaluate((i) => window.__mystery.find(i), id); await page.waitForTimeout(800);
  check(await page.getByText("Keep it").isVisible().catch(() => false), `found card for ${id}`);
  if (id === "lifestar") await page.screenshot({ path: `${out}/card.png` });
  await page.getByText("Keep it").click().catch(() => {}); await page.waitForTimeout(300);
}
check((await page.evaluate(() => window.__mystery.state().found.length)) === 4, "all four in the journal");
await page.waitForTimeout(1500);
check((await door.textContent().catch(() => "")).includes("Open the round door"), "the door opens once the drawing is whole");
await page.waitForTimeout(3000); await shot("door-open");
await door.click(); await page.waitForTimeout(2000);
await page.waitForFunction(() => window.__lounge?.state?.().ready, null, { timeout: 300000, polling: 1000 }).catch(() => {});
const st = await page.evaluate(() => window.__lounge?.state?.());
check(!!st?.ready, "The Attic opened over the city");
if (st?.ready) { await page.waitForTimeout(6000); const u = await page.evaluate(() => window.__lounge.shot(2)); writeFileSync(`${out}/attic.jpg`, Buffer.from(u.split(",")[1], "base64")); }  // page.screenshot() leaves WebGL blank here
check(await page.evaluate(() => window.__mystery.state().visited), "marked as visited");
check(!errors.length, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); process.exit(bad ? 1 : 0);
