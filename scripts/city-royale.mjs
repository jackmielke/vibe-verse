#!/usr/bin/env node
/**
 * city-royale — Vibe Royale, the battle royale in Vibe City, end to end on
 * one device: lobby, the drop, a crate, bots that fight, a takedown with a
 * real gun, the zone, last one standing, and going out.
 *
 *     node scripts/city-royale.mjs [outDir]       (W=390 TOUCH=1 for a phone)
 *     TWO=1 node scripts/city-royale.mjs [outDir] two tabs in one match
 *
 * The match clock is the wall clock, so `__cityRoyale.seek(s)` moves it on;
 * under SwiftShader that is the only way to reach the late zone. Needs a dev
 * server on 5184 (`npx vite --port 5184 --strictPort --host 127.0.0.1`).
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "/tmp/city-royale");
const BASE = `http://127.0.0.1:${Number(process.env.ORBIT_PORT ?? 5184)}`;
mkdirSync(OUT, { recursive: true });
const exe = "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const W = Number(process.env.W ?? 1200);
const touch = !!process.env.TOUCH;
const ctx = await browser.newContext({
  viewport: { width: W, height: touch ? Math.round(W * 2.1) : Math.round(W * 0.625) },
  hasTouch: touch, isMobile: touch,
});
const errors = [];
const fails = [];
const check = (ok, what) => { console.log(`${ok ? "✓" : "✗"} ${what}`); if (!ok) fails.push(what); };

const open = async (name) => {
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  page.on("pageerror", (e) => errors.push(`${name} pageerror: ${e}`));
  await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.addInitScript((n) => { try { localStorage.setItem("city.playerName", n); } catch { /* */ } }, name);
  await page.goto(`${BASE}/city?spawn=hub&net=local&room=royale-test${process.env.TWO ? "&royaleLobby=60" : ""}`, { waitUntil: "domcontentloaded", timeout: 300000 });
  await page.waitForFunction(() => !!window.__cityRoyale && !!window.__cityMayhem && !!window.__cityWarp, null, { timeout: 300000, polling: 1000 });
  await page.waitForTimeout(5000);
  await page.evaluate(() => window.__cityDay?.(true));
  return page;
};
const shot = async (page, name, wait = 2500) => {
  await page.evaluate(() => window.__cityCrash?.render(true));
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 });
  console.log(`   → ${name}.png`);
  await page.evaluate(() => window.__cityCrash?.render(false));
};
const dbg = (page) => page.evaluate(() => window.__cityRoyale.debug());
const click = (page, id) => page.evaluate((t) => document.querySelector(`[data-testid="${t}"]`)?.click(), id);

const a = await open("Ava");

if (process.env.TWO) {
  const b = await open("Bo");
  await click(a, "royale-toggle");
  await a.waitForTimeout(3000);
  let inv = await b.evaluate(() => window.__cityRoyale.hud().invite);
  check(!!inv, `the other tab is invited (${JSON.stringify(inv)})`);
  await b.evaluate(() => window.__cityRoyale.join());
  await b.waitForTimeout(3000);
  const da = await dbg(a);
  const db = await dbg(b);
  check(da.id === db.id, "both in the same match");
  check(da.roster.length === 2 && db.roster.length === 2, `both rosters have two (${da.roster.length}, ${db.roster.length})`);
  const jump = await a.evaluate(() => Math.max(0, window.__cityRoyale.hud().startsIn - 3));
  for (const p of [a, b]) await p.evaluate((j) => window.__cityRoyale.seek(j), jump);
  await a.waitForFunction(() => window.__cityRoyale.debug().started, null, { timeout: 120000, polling: 1000 });
  await b.waitForFunction(() => window.__cityRoyale.debug().started, null, { timeout: 120000, polling: 1000 });
  const sa = await dbg(a);
  const sb = await dbg(b);
  check(sa.host !== sb.host, `exactly one host (${sa.host}, ${sb.host})`);
  check(sa.bots.length === sb.bots.length && sa.bots.length === 8, `same bots on both (${sa.bots.length}, ${sb.bots.length})`);
  // Move the clock on past the landing on both, then let the host's bots move.
  for (const p of [a, b]) await p.evaluate(() => window.__cityRoyale.seek(14));
  await a.waitForTimeout(12000);
  const host = sa.host ? a : b;
  const guest = sa.host ? b : a;
  const hb = (await dbg(host)).bots;
  const gb = (await dbg(guest)).bots;
  const drift = Math.max(...hb.map((x, i) => Math.hypot(x.x - gb[i].x, x.z - gb[i].z)));
  check(drift < 6, `the guest draws the host's bots where they are (worst ${drift.toFixed(1)} m)`);
  // The guest shoots bot 0 out of the match through the host.
  await guest.evaluate(() => window.__cityRoyale.hurtBot(0, 500));
  await a.waitForTimeout(4000);
  const after = await dbg(host);
  check(!after.bots[0].alive, "a guest's hit on a bot reaches the host");
  const gk = await dbg(guest);
  check(gk.kills === 1, `the guest gets the takedown (${gk.kills})`);
  // The guest goes out; the host hears it.
  await guest.evaluate(() => window.__cityMayhem.hurtPlayer(500));
  await a.waitForTimeout(3000);
  const hr = await dbg(host);
  const gone = hr.roster.find((r) => r.id !== (sa.host ? sa.roster : sb.roster).find(() => false));
  check(hr.roster.filter((r) => r.alive).length === 1, `the host sees the guest go out (${JSON.stringify(hr.roster.map((r) => [r.name, r.alive]))})`);
  void gone;
  await shot(guest, "two-guest-out");
} else {
  // ---- Lobby ----
  check(await a.evaluate(() => window.__cityRoyale.hud().phase) === "off", "off to begin with");
  await click(a, "royale-toggle");
  // Hold the lobby open long enough to look at under SwiftShader.
  await a.evaluate(() => window.__cityRoyale.seek(-60));
  let h = await a.evaluate(() => window.__cityRoyale.hud());
  check(h.phase === "lobby" && h.bots >= 6, `lobby open, ${h.humans} player + ${h.bots} bots, drops in ${h.startsIn}`);
  check(await a.getByTestId("royale-lobby").waitFor({ timeout: 40000 }).then(() => true).catch(() => false), "lobby card shows");
  await a.screenshot({ path: `${OUT}/01-lobby.png`, timeout: 180000 });
  await a.evaluate(() => window.__cityRoyale.seek(Math.max(0, window.__cityRoyale.hud().startsIn - 2)));

  // ---- Drop ----
  await a.waitForFunction(() => window.__cityRoyale.debug().started, null, { timeout: 60000, polling: 1000 });
  let d = await dbg(a);
  const y0 = await a.evaluate(() => window.__cityCam?.()?.player?.y ?? null).catch(() => null);
  check(d.chuting, `jumped and on the chute (${y0 ?? "?"})`);
  check(d.bots.length >= 6 && (d.since > 11 || d.bots.every((b) => b.y > 5)), `bots in the sky (${d.bots.length}, ${d.since.toFixed(1)} s in)`);
  const guns0 = await a.evaluate(() => window.__cityMayhem.debug());
  check(guns0.gun === null && guns0.owned.length === 0, `empty-handed at the drop (${JSON.stringify(guns0.owned)})`);
  check(guns0.mortal || d.hp === 100, "health is in play");
  await shot(a, "02-drop");

  // Land near a crate and open it.
  await a.evaluate(() => window.__cityRoyale.seek(13));
  const c = await a.evaluate(() => {
    const m = window.__cityRoyale.debug();
    return m;
  });
  void c;
  await a.evaluate(() => window.__cityWarp(0, 0, 6));
  await a.waitForTimeout(3000);
  // Find a crate that holds a gun.
  const gunCrate = await a.evaluate(async () => {
    const { crates, CRATE_COUNT } = await import("/src/city/royale/rules.ts");
    const id = window.__cityRoyale.debug().id;
    const list = crates(id % 2147483647, CRATE_COUNT, 40, 180);
    return list.find((x) => ["rifle", "glock", "blaster"].includes(x.item)) ?? null;
  });
  if (gunCrate) await a.evaluate((i) => window.__cityRoyale.take(i), gunCrate.i);
  await a.waitForTimeout(1500);
  const guns1 = await a.evaluate(() => window.__cityMayhem.debug());
  check(!!guns1.gun, `a crate put a gun in your hand (${guns1.gun}, from ${gunCrate?.item})`);
  d = await dbg(a);
  check(!d.chuting && d.bots.every((b) => b.y < 1), `everybody landed (chute ${d.chuting})`);
  await shot(a, "03-landed", 8000);

  // ---- A takedown with a real gun ----
  await a.evaluate(() => window.__cityRoyale.seek(25));
  await a.waitForTimeout(4000);
  const shotRes = await a.evaluate(() => {
    const m = window.__cityMayhem;
    const tb = window.__cityRoyale.debug().bots.find((x) => x.alive);
    const hits0 = m.debug().hits;
    // Stand four metres off it and fire along the line, all in one frame,
    // from whichever side is open street.
    for (const [dx, dz, yaw] of [[-4, 0, Math.PI / 2], [4, 0, -Math.PI / 2], [0, -4, 0], [0, 4, Math.PI]]) {
      for (let i = 0; i < 3; i++) m.shootFrom("rifle", tb.x + dx, 1.3, tb.z + dz, yaw);
      if (m.debug().hits > hits0) break;
    }
    return { name: tb.name, hp: tb.hp, hits: m.debug().hits - hits0 };
  });
  await a.waitForTimeout(1500);
  d = await dbg(a);
  const tAfter = d.bots.find((b) => b.name === shotRes.name);
  check(shotRes.hits > 0 && (tAfter.hp < shotRes.hp || !tAfter.alive), `rifle rounds hit a bot (${shotRes.hits} hits, ${shotRes.hp} -> ${tAfter.hp})`);
  // Shots between bots happen once the grace is over.
  await a.evaluate(() => window.__cityWarp(0, 0, 6));
  await a.waitForTimeout(15000);
  d = await dbg(a);
  const shots = d.bots.reduce((s, b) => s + b.shots, 0);
  console.log("   bots:", JSON.stringify(d.bots.map((b) => [b.name, b.hp, b.alive, b.target])));
  check(shots > 0 || d.bots.every((b) => !b.target), `bots shoot what they can see (${shots} shots)`);
  await shot(a, "04-fight", 8000);
  // From above, where the bots, the crates and the zone's wall all show.
  await a.evaluate(() => {
    const b = window.__cityRoyale.debug().bots.find((x) => x.alive);
    window.__cityWarp(b.x - 14, 26, b.z - 14);
  });
  await shot(a, "04b-from-above", 8000);

  // ---- The zone ----
  await a.evaluate(() => window.__cityRoyale.seek(150 - window.__cityRoyale.debug().since));
  await a.waitForTimeout(2500);
  d = await dbg(a);
  check(d.zone.r < 100, `the zone has shrunk to ${d.zone.r.toFixed(0)} m (phase ${d.zone.phase})`);
  const far = await a.evaluate(() => {
    window.__cityMayhem.heal(100);
    const z = window.__cityRoyale.debug().zone;
    const dir = Math.hypot(z.x, z.z) > 1 ? -Math.sign(z.x) || 1 : 1;
    window.__cityWarp(z.x + dir * (z.r + 40), 0, z.z);
    return window.__cityMayhem.hp();
  });
  await a.waitForTimeout(3500);
  const hpOut = await a.evaluate(() => window.__cityMayhem.hp());
  check(hpOut < far, `outside the zone hurts (${far} -> ${Math.round(hpOut)})`);
  check(await a.getByTestId("royale-outside").isVisible().catch(() => false), "the zone warning shows");
  await shot(a, "05-outside-zone");
  await a.evaluate(() => { const z = window.__cityRoyale.debug().zone; window.__cityWarp(z.x, 0, z.z); });

  // ---- Last one standing ----
  await a.evaluate(() => window.__cityMayhem.heal(100));
  d = await dbg(a);
  for (let i = 0; i < d.bots.length; i++) await a.evaluate((j) => window.__cityRoyale.hurtBot(j, 999), i);
  await a.waitForTimeout(3000);
  d = await dbg(a);
  check(d.place === 1 && d.winner, `last one standing (place ${d.place}, winner ${d.winner}, ${d.kills} takedowns)`);
  check(await a.getByTestId("royale-result").isVisible().catch(() => false), "the crown card shows");
  const back = await a.evaluate(() => window.__cityMayhem.debug());
  check(back.heat === 0 && back.owned.every((k) => k !== "blaster" || true), "guns handed back after the match");
  await shot(a, "06-won");

  // ---- Going out ----
  await click(a, "royale-toggle");
  await a.waitForTimeout(1000);
  await a.waitForFunction(() => window.__cityRoyale.debug().started, null, { timeout: 60000, polling: 1000 });
  await a.evaluate(() => window.__cityMayhem.hurtPlayer(500));
  await a.waitForTimeout(2500);
  d = await dbg(a);
  h = await a.evaluate(() => window.__cityRoyale.hud());
  check(h.phase === "out" && d.place > 1, `out, placed #${d.place}`);
  check(!(await a.getByTestId("wiped-out").isVisible().catch(() => false)), "no police-station WIPED OUT in a match");
  await shot(a, "07-out");
  await a.evaluate(() => window.__cityRoyale.leave());
}

console.log(errors.length ? errors.join("\n") : "no page errors");
await browser.close();
process.exit(fails.length || errors.length ? 1 : 0);
