#!/usr/bin/env node
/**
 * city-biz-carts: the Vibe Biz carts out in the city (pier, Vibe Park, the
 * Fair, marina) and the tycoon card. For each cart: stand in front of it,
 * photograph it for sale, check the card, buy it, upgrade it, photograph it
 * open. Then the card and the My businesses panel as DOM shots. Dev server on
 * 5184.
 *
 *     node scripts/city-biz-carts.mjs <outDir> [ids...]
 *
 * Frames come through `__cityDebug.snapshot()` (page.screenshot() is blank
 * under SwiftShader); the card shots are DOM only. Exits non-zero if a rule
 * did not hold.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-biz-carts";
const only = process.argv.slice(3);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
page.setDefaultTimeout(600000);
let errors = 0;
const fail = (m) => { errors++; console.log("FAIL", m); };
page.on("pageerror", (e) => fail("pageerror " + String(e).slice(0, 400)));
page.on("console", (m) => { if (m.type() === "error" && /biz|shader|THREE|WebGL/i.test(m.text())) fail("console " + m.text().slice(0, 400)); });
await page.addInitScript(() => { try { localStorage.removeItem("city.biz"); } catch {} });
await page.goto("http://127.0.0.1:5184/city?spawn=biz&holiday=off", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityBiz?.carts && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
await page.waitForTimeout(8000);
const snap = async (name) => { const url = await page.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("->", name); };
await page.evaluate(() => { window.__citySky?.("day"); window.__cityBiz.coins(20000); });
const carts = await page.evaluate(() => window.__cityBiz.carts().map((c) => ({ id: c.id, x: c.pos.x, y: c.pos.y, z: c.pos.z })));
console.log("carts", JSON.stringify(carts));
if (carts.length !== 4) fail(`expected 4 carts, got ${carts.length}`);
for (const c of carts) {
  if (only.length && !only.includes(c.id)) continue;
  await page.evaluate((id) => window.__cityBiz.cart(id), c.id);
  await page.waitForTimeout(12000);
  await snap(`cart-${c.id}-for-sale`);
  const u = await page.evaluate(() => window.__cityBiz.ui());
  console.log(c.id, "card", JSON.stringify(u && { id: u.id, owned: u.owned, price: u.price, where: u.where, news: u.news.length }));
  if (!u || u.id !== c.id) { fail(`no card at the ${c.id} cart`); continue; }
  if (!(await page.evaluate((id) => window.__cityBiz.buy(id), c.id))) fail("could not buy " + c.id);
  await page.evaluate((id) => window.__cityBiz.upgrade(id), c.id);
  await page.evaluate(() => window.__citySky?.("night"));
  await page.waitForTimeout(6000);
  await snap(`cart-${c.id}-open-night`);
  await page.evaluate(() => window.__citySky?.("day"));
  const pos = await page.evaluate(() => window.__cityDebug?.player?.() ?? null);
  if (pos) console.log(c.id, "player", JSON.stringify(pos));
}
// The card and the panel, as the page draws them.
const first = carts.find((c) => !only.length || only.includes(c.id));
if (first) {
  await page.evaluate((id) => window.__cityBiz.cart(id), first.id);
  await page.waitForTimeout(4000);
  const card = await page.$("[data-biz]");
  if (!card) fail("no Biz card on the page");
  else {
    await card.screenshot({ path: `${OUT}/card.png` });
    await page.evaluate(() => [...document.querySelectorAll("[data-biz] button")].find((b) => /My businesses/.test(b.textContent || ""))?.click());
    await page.waitForTimeout(2500);
    const all = await page.$("[data-biz]");
    await all?.screenshot({ path: `${OUT}/portfolio.png` });
    if (!(await page.$("[data-biz-portfolio]"))) fail("My businesses did not open");
  }
  console.log("portfolio", JSON.stringify(await page.evaluate(() => { const p = window.__cityBiz.portfolio(); return { worth: p.worth, rows: p.rows.length, news: p.news.map((n) => n.headline) }; })));
}
await browser.close();
console.log(errors ? `${errors} problem(s)` : "ok");
process.exit(errors ? 1 : 0);
