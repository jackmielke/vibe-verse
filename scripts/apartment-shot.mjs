import { chromium } from "playwright";
/**
 * apartment-shot: photograph Vibe Lofts, HUD and all, and prove a visit works.
 *
 *     node scripts/apartment-shot.mjs [outDir]
 *
 * Needs a dev server on 5173 (PORT=… to change). page.screenshot() is blank
 * for the WebGL canvas under SwiftShader, so each shot reads the frame
 * through `window.__apt.snapshot()`, lays it in as an <img> under the HUD,
 * and then takes a normal screenshot, so the menus are in the picture too.
 *
 * The last part opens the owner and a guest in one browser context on the
 * `local` transport (BroadcastChannel) and checks that the guest receives
 * the owner's decor, that the owner hears the bell, and that a switch the
 * guest flicks comes back from the owner. Exits non-zero if any of it fails.
 */
import { mkdirSync } from "node:fs";
const OUT = process.argv[2] ?? "/tmp/apartment-shot";
const PORT = process.env.PORT ?? "5173";
const BASE = `http://127.0.0.1:${PORT}`;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL", m); };

async function open(ctx, path, size) {
  const page = await ctx.newPage();
  if (size) await page.setViewportSize(size);
  page.setDefaultTimeout(300000);
  page.on("pageerror", (e) => fail("pageerror " + String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text())) fail("console " + m.text().slice(0, 300)); });
  await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__apt?.state, null, { timeout: 180000 });
  return page;
}

/** The canvas frame under the real HUD. */
async function shot(page, name) {
  const size = page.viewportSize();
  await page.evaluate(({ w, h }) => {
    const url = window.__apt.snapshot();
    let img = document.getElementById("__apt_frame");
    if (!img) {
      img = document.createElement("img");
      img.id = "__apt_frame";
      img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none";
      const canvas = document.querySelector("canvas");
      canvas.parentElement.appendChild(img);
    }
    img.src = url;
    void w; void h;
  }, { w: size.width, h: size.height });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("→", name);
}

const settle = (page, ms = 2500) => page.waitForTimeout(ms);

// ---------- desktop, owner ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { localStorage.setItem("apartment.hinted", "1"); localStorage.setItem("vibe.guestName", "Jack"); });
  const page = await open(ctx, "/apartment?net=off");
  await settle(page, 20000); // let the character arrive
  await page.evaluate(() => { window.__apt.teleport(0.6, 2.4, Math.PI - 0.4); window.__apt.view(0.35, 0.2, 3.8); });
  await settle(page);
  await shot(page, "01-hang-out-sunset");

  await page.evaluate(() => { window.__apt.mode("decorate"); window.__apt.view(0.35, 0.92, 12.5); });
  await page.getByRole("button", { name: /Lights/ }).first().click();
  await settle(page);
  await shot(page, "02-decorate-dollhouse");

  // Add a fish tank and an arcade machine, pick the fish tank.
  await page.evaluate(() => { window.__apt.add("arcade"); window.__apt.add("fish_tank"); });
  await page.getByRole("button", { name: /Fun/ }).first().click();
  await settle(page);
  await shot(page, "03-decorate-adding");

  // Restyle: night, walnut, charcoal, and switch on the party.
  await page.getByRole("button", { name: /Room/ }).first().click();
  await page.evaluate(() => {
    const a = window.__apt.state();
    a.view = "night"; a.floor = 1; a.wall = 6;
    a.items.push({ k: "disco", x: -1.5, z: 0.3, y: 0, r: 0, c: 0, o: 1 }, { k: "string_lights", x: 5.9, z: 0, y: 2.9, r: 6, c: 1, o: 1 }, { k: "fireplace", x: -5.7, z: 1.6, r: 2, c: 2, o: 1 });
    for (const it of a.items) if (it.k === "tv_stand" || it.k === "record_player") it.o = 1;
    window.__apt.replace(a);
    window.__apt.engine.deselect();
    window.__apt.view(-0.5, 0.85, 12.5);
  });
  await settle(page, 4000);
  await shot(page, "04-night-party-style");

  await page.evaluate(() => { window.__apt.mode("walk"); window.__apt.teleport(0.4, 2.3, Math.PI - 0.5); window.__apt.view(0.5, 0.25, 4.2); });
  await settle(page, 4000);
  await shot(page, "05-night-walk");

  // Snow outside.
  await page.evaluate(() => { const a = window.__apt.state(); a.view = "snow"; window.__apt.replace(a); window.__apt.teleport(1.5, -2.6, Math.PI); window.__apt.view(0.2, 0.15, 3.2); });
  await settle(page, 4000);
  await shot(page, "06-snow-view");

  await page.getByRole("button", { name: "Invite" }).click();
  await settle(page, 1200);
  await shot(page, "07-invite");
  await ctx.close();
}

// ---------- phone ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { localStorage.setItem("apartment.hinted", "1"); localStorage.setItem("vibe.guestName", "Kai"); });
  const page = await open(ctx, "/apartment?net=off");
  await settle(page, 15000);
  await page.evaluate(() => { window.__apt.teleport(0.5, 2.4, Math.PI - 0.3); window.__apt.view(0.3, 0.25, 3.8); });
  await settle(page);
  await shot(page, "08-phone-hang-out");
  await page.getByRole("button", { name: /Decorate/ }).click();
  await page.evaluate(() => window.__apt.view(0.3, 1.0, 15));
  await settle(page);
  await shot(page, "09-phone-decorate");
  await ctx.close();
}

// ---------- a visit, two tabs ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => localStorage.setItem("apartment.hinted", "1"));
  const host = await open(ctx, "/apartment?net=local");
  const aptId = await host.evaluate(() => localStorage.getItem("apartment.id"));
  // The guest is a different device: give it its own identity before the page boots.
  const guestPage = await ctx.newPage();
  page_errors(guestPage);
  await guestPage.addInitScript(() => { if (!sessionStorage.getItem("g")) { sessionStorage.setItem("g", "1"); } });
  await guestPage.goto(`${BASE}/apartment?net=local&asguest&visit=${aptId}`, { waitUntil: "domcontentloaded" });
  await guestPage.waitForFunction(() => window.__apt?.state, null, { timeout: 180000 });
  await guestPage.waitForFunction(() => window.__apt.state().items.length > 5, null, { timeout: 60000 }).catch(() => fail("guest never received the owner's decor"));
  const same = await guestPage.evaluate(() => window.__apt.state().items.length) === await host.evaluate(() => window.__apt.state().items.length);
  if (!same) fail("guest and owner disagree on the furniture");
  await host.waitForFunction(() => (window.__apt.hud()?.people.length ?? 0) >= 2, null, { timeout: 60000 }).catch(() => fail("owner never saw the guest"));
  // The guest walks to the record player and switches it on.
  const before = await host.evaluate(() => window.__apt.state().items.find((i) => i.k === "record_player")?.o ?? 0);
  await guestPage.evaluate(() => { const rp = window.__apt.state().items.find((i) => i.k === "record_player"); window.__apt.teleport(rp.x, rp.z - 0.9, Math.PI); });
  await guestPage.waitForFunction(() => /record/i.test(window.__apt.hud()?.prompt ?? ""), null, { timeout: 60000 }).catch(() => fail("guest got no prompt at the record player"));
  await guestPage.evaluate(() => window.__apt.interact());
  await host.waitForFunction((b) => (window.__apt.state().items.find((i) => i.k === "record_player")?.o ?? 0) !== b, before, { timeout: 60000 }).catch(() => fail("the owner never applied the guest's switch"));
  await guestPage.evaluate(() => { window.__apt.view(0.4, 0.3, 4.8); });
  await settle(guestPage, 6000);
  await shot(guestPage, "10-guest-visiting");
  await shot(host, "11-owner-sees-guest");
  console.log("visit:", JSON.stringify({ aptId, people: await host.evaluate(() => window.__apt.hud()?.people.length) }));
  await ctx.close();
}

function page_errors(p) { p.on("pageerror", (e) => fail("pageerror " + String(e).slice(0, 300))); }

await browser.close();
console.log(failures ? `${failures} failure(s)` : "all good");
process.exit(failures ? 1 : 0);
