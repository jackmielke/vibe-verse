/**
 * city-crowd — load-test Vibe City's multiplayer with many fake players.
 *
 *   node scripts/city-crowd.mjs                # 30 bots against :5184
 *   N=50 BASE=http://127.0.0.1:5185 node scripts/city-crowd.mjs
 *
 * Realtime is blocked in the sandbox, so this uses the `local` transport
 * (?net=local): a BroadcastChannel in the same browser context, the same
 * packets, the same ghost code. One tab is you, standing on the plaza; a
 * second tab plays N bots, a third of them walking circles round you, a third
 * about 100 m out and a third 300 m out, sending at the old fixed 8 Hz (the
 * worst a peer can do, so the receiving side is stressed as hard as it gets).
 *
 * It reports what the receiving client pays: main-thread script time per
 * second, draw calls and triangles, how the ghosts were drawn, and what this
 * client chose to send. The server side (events a second against the plan's
 * ceiling) is modelled in src/test/realtimeBudget.test.ts, because the real
 * socket cannot be reached from here.
 *
 * SwiftShader frame rates are not real frame rates; compare runs with each
 * other, never with a phone.
 */
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://127.0.0.1:5184";
const N = Number(process.env.N ?? 30);
/** How often each bot sends. 8 is the old fixed rate; a budgeted room of 31 sends 0.75. */
const BOT_HZ = Number(process.env.BOT_HZ ?? 8);
const SAMPLE_S = Number(process.env.SAMPLE ?? 20);
const CHARS = (process.env.CHARS ?? "Casual_Male,Chef_Female,Cowboy_Male,Knight_Male,Ninja_Female,Mage,Elf,Goblin_Male,toadstool,bloop").split(",");

const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const ctx = await browser.newContext({ viewport: { width: 1000, height: 625 } });
const page = await ctx.newPage();
page.setDefaultTimeout(400000);
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e}`));
await page.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
await page.goto(`${BASE}/city?net=local&spawn=hub&quality=balanced`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__cityDebug?.census && !!window.__cityWarp, null, { timeout: 400000 });
await page.waitForTimeout(8000);
const PLAZA = [2, 0.2, 2];
await page.evaluate((p) => window.__cityWarp(...p), PLAZA);
await page.evaluate(() => window.__cityCam?.(26, 0.42, 0.8));

// The bots live in a second tab of the same context, so the BroadcastChannel reaches.
const bots = await ctx.newPage();
await bots.goto(`${BASE}/robots.txt`);
await bots.evaluate(({ n, chars, plaza, hz }) => {
  const ch = new BroadcastChannel("city:vibe-city");
  const list = [...Array(n)].map((_, i) => {
    const ring = i % 3; // 0 near, 1 mid, 2 far
    return {
      id: `bot-${i}`, name: `Bot ${i + 1}`, char: chars[i % chars.length],
      r: ring === 0 ? 6 + (i % 7) * 3 : ring === 1 ? 100 + (i % 5) * 6 : 300 + (i % 4) * 20,
      a: (i / n) * Math.PI * 2, w: (i % 2 ? 1 : -1) * (0.15 + (i % 5) * 0.03),
      walking: i % 4 !== 3, // a quarter stand still
    };
  });
  let t = performance.now();
  let acc = 0;
  window.__botTimer = setInterval(() => {
    const now = performance.now(); const dt = (now - t) / 1000; t = now;
    for (const b of list) b.a += b.walking ? b.w * dt * (10 / b.r) : 0;
    acc += dt * hz; if (acc < 1) return; acc -= 1;
    for (const b of list) {
      const x = plaza[0] + Math.cos(b.a) * b.r, z = plaza[2] + Math.sin(b.a) * b.r;
      const vx = b.walking ? -Math.sin(b.a) * b.w * 10 : 0, vz = b.walking ? Math.cos(b.a) * b.w * 10 : 0;
      ch.postMessage({ type: "broadcast", event: "pos", payload: {
        id: b.id, name: b.name, userId: null, x, y: plaza[1], z, yaw: Math.atan2(vx, vz), air: false, char: b.char,
        v: b.walking ? [vx, 0, vz] : undefined, stickers: [],
      } });
    }
  }, 125);
}, { n: N, chars: CHARS, plaza: PLAZA, hz: BOT_HZ });

// Ghost models load under SwiftShader slowly; wait for the count to settle.
let last = -1, stable = 0;
for (let i = 0; i < 60 && stable < 3; i++) {
  await page.waitForTimeout(5000);
  const c = await page.evaluate(() => window.__cityDebug.census());
  const now = c.drawCalls ?? c.calls ?? JSON.stringify(c).length;
  stable = now === last ? stable + 1 : 0; last = now;
}

const cdp = await ctx.newCDPSession(page);
await cdp.send("Performance.enable");
const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
await page.evaluate(() => window.__cityNet?.reset?.());
const m0 = await metric();
const frames = await page.evaluate((s) => new Promise((res) => {
  let f = 0; const end = performance.now() + s * 1000;
  const tick = () => { f++; if (performance.now() < end) requestAnimationFrame(tick); else res(f); };
  requestAnimationFrame(tick);
}), SAMPLE_S);
const m1 = await metric();
const census = await page.evaluate(() => window.__cityDebug.census());
const net = await page.evaluate(() => window.__cityNet?.stats?.() ?? null);
if (process.env.SHOT) {
  // One real frame (page.screenshot comes back blank under SwiftShader).
  const url = await page.evaluate(() => window.__cityGuard?.shot?.());
  if (url) (await import("node:fs")).writeFileSync(process.env.SHOT, Buffer.from(url.split(",")[1], "base64"));
}
await bots.evaluate(() => clearInterval(window.__botTimer));

const out = {
  base: BASE, bots: N, botHz: BOT_HZ,
  fps: +(frames / SAMPLE_S).toFixed(2),
  scriptMsPerSec: +(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / SAMPLE_S).toFixed(1),
  taskMsPerSec: +(((m1.TaskDuration - m0.TaskDuration) * 1000) / SAMPLE_S).toFixed(1),
  heapMB: +(m1.JSHeapUsedSize / 1e6).toFixed(0),
  census: { ...census, top: undefined, heavy: undefined },
  net,
};
console.log(JSON.stringify(out, null, 1));
console.log(errors.length ? errors.slice(0, 5).join("\n") : "no errors");
await browser.close();
