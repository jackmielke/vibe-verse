#!/usr/bin/env node
/**
 * city-biz-shared: two players in one shared Vibe Biz (the `?biz=local`
 * transport: town.ts over localStorage, shared by the tabs of one browser).
 * Kai buys the taco window; Jack sees Kai's name on it, is refused a buyout
 * while it is protected, then (with the clock wound past it) buys Kai out;
 * Kai is told and paid. Dev server on 5184.
 *
 *     node scripts/city-biz-shared.mjs <outDir>
 *
 * Exits non-zero if a rule did not hold.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/city-biz-shared";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
let errors = 0;
const fail = (m) => { errors++; console.log("FAIL", m); };
await ctx.addInitScript(() => {
  if (sessionStorage.getItem("biz-cleared")) return;
  sessionStorage.setItem("biz-cleared", "1");
  if (!localStorage.getItem("biz-test-started")) {
    for (const k of ["city.biz", "city.biz.town.local", "city.biz.wallets.local", "city.biz.ledger.local", "city.biz.lostSeen"]) localStorage.removeItem(k);
    localStorage.setItem("biz-test-started", "1");
  }
});
const open = async (who) => {
  const p = await ctx.newPage();
  p.setDefaultTimeout(600000);
  p.on("pageerror", (e) => fail(`${who} pageerror ` + String(e).slice(0, 300)));
  p.on("console", (m) => { if (m.type() === "error" && /biz/i.test(m.text())) fail(`${who} console ` + m.text().slice(0, 300)); });
  await p.goto(`http://127.0.0.1:5184/city?spawn=biz&holiday=off&biz=local&bizas=${who}`, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => !!window.__cityBiz && !!window.__cityDebug?.snapshot, null, { polling: 1000 });
  await p.waitForTimeout(6000);
  await p.evaluate(() => window.__cityBiz.sync());
  return p;
};
const snap = async (p, name) => { const url = await p.evaluate(() => window.__cityDebug.snapshot()); writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log("->", name); };
const at = (p) => p.evaluate(() => { window.__cityWarp(-3.3, 0.5, -28.6); });
const wait = (p, ms) => p.waitForTimeout(ms);

const kai = await open("Kai");
if ((await kai.evaluate(() => window.__cityBiz.mode())) !== "shared") fail("Kai is not in the shared city");
await kai.evaluate(() => window.__cityBiz.coins(1000));
await at(kai);
await wait(kai, 2500);
await kai.evaluate(() => window.__cityBiz.buy("tacos"));
await wait(kai, 3000);
const k1 = await kai.evaluate(() => window.__cityBiz.ui());
console.log("kai after buy", JSON.stringify({ owned: k1?.owned, name: k1?.name, balance: k1?.balance }));
if (!k1?.owned) fail("Kai does not own the taco window");

const jack = await open("Jack");
await jack.evaluate(() => window.__cityBiz.coins(2000));
await at(jack);
await wait(jack, 3000);
const j1 = await jack.evaluate(() => window.__cityBiz.ui());
console.log("jack sees", JSON.stringify({ owned: j1?.owned, ownerName: j1?.ownerName, name: j1?.name, buyout: j1?.buyout, protectedH: j1?.protectedH }));
if (j1?.owned || j1?.ownerName !== "Kai" || !(j1?.protectedH > 0)) fail("Jack should see Kai's protected shop");
await snap(jack, "1-jack-sees-kais-shop");
await jack.evaluate(() => window.__cityBiz.buy("tacos"));
await wait(jack, 1500);
if ((await jack.evaluate(() => window.__cityBiz.ui()))?.owned) fail("Jack bought out a protected shop");

// Wind the protection past: Kai bought it 25 hours ago.
await jack.evaluate(() => {
  const t = JSON.parse(localStorage.getItem("city.biz.town.local"));
  t.tacos.since -= 25 * 3600_000;
  t.tacos.s.t -= 3 * 3600_000;
  localStorage.setItem("city.biz.town.local", JSON.stringify(t));
});
await jack.evaluate(() => window.__cityBiz.sync());
await wait(jack, 1500);
const j2 = await jack.evaluate(() => window.__cityBiz.ui());
console.log("jack, protection over", JSON.stringify({ buyout: j2?.buyout, protectedH: j2?.protectedH }));
await jack.evaluate(() => window.__cityBiz.buy("tacos"));
await wait(jack, 500);
const armed = await jack.evaluate(() => window.__cityBiz.ui());
if (!armed?.confirmBuyout) fail("first press should arm the buyout");
await jack.evaluate(() => window.__cityBiz.buy("tacos"));
await wait(jack, 3000);
const j3 = await jack.evaluate(() => window.__cityBiz.ui());
console.log("jack after buyout", JSON.stringify({ owned: j3?.owned, name: j3?.name, balance: j3?.balance }));
if (!j3?.owned) fail("Jack could not buy Kai out");
if (!(j3.balance <= 2000 - j2.buyout)) fail("Jack was not charged the buyout");
await snap(jack, "2-jack-owns-it");

const before = (await kai.evaluate(() => window.__cityBiz.ui()))?.balance ?? 0;
await kai.bringToFront();
await kai.evaluate(() => window.__cityBiz.sync());
await wait(kai, 3000);
const k2 = await kai.evaluate(() => window.__cityBiz.ui());
console.log("kai after being bought out", JSON.stringify({ owned: k2?.owned, ownerName: k2?.ownerName, balance: k2?.balance, before }));
if (k2?.owned || k2?.ownerName !== "Jack") fail("Kai should see Jack owns it now");
if (!(k2.balance >= before + j2.buyout)) fail("Kai was not paid the buyout");
const toasts = await kai.evaluate(() => Array.from(document.querySelectorAll("[data-sonner-toast]")).map((t) => t.textContent));
console.log("kai toasts", JSON.stringify(toasts.slice(-3)));
if (!toasts.some((t) => /bought out/i.test(t ?? ""))) fail("Kai was not told about the buyout");
const pf = await kai.evaluate(() => window.__cityBiz.portfolio().market.find((m) => m.id === "tacos"));
if (pf?.owner !== "Jack") fail("the market list should name Jack");

await browser.close();
console.log(errors ? `${errors} problem(s)` : "ok");
process.exit(errors ? 1 : 0);
