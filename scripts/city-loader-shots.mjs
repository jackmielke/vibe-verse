#!/usr/bin/env node
/**
 * city-loader-shots — the stills behind Vibe City's loading screen.
 *
 *     node scripts/city-loader-shots.mjs [outDir] [look ...]
 *
 * One frame per sky (day, sunset, night, aurora), each clear and snowed in,
 * from the same wide camera, written as src/assets/city-loader/<look>[-snow].jpg.
 * The loading screen picks the one that matches what the city is doing right
 * now (world_settings), so the blur you wait behind is the sky you arrive in.
 * Same pipeline as city-card.mjs: pose `__cityCam`, then read the world's own
 * frame through `__cityDebug.snapshot()`, never a page screenshot.
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUT = resolve(process.argv[2] ?? "src/assets/city-loader");
const LOOKS = process.argv.slice(3).length ? process.argv.slice(3) : ["day", "sunset", "night", "aurora"];
const EYE = JSON.parse(process.env.EYE ?? "[250, 62, 230]");
const LOOK = JSON.parse(process.env.LOOK ?? "[-10, 48, -10]");
const SNOW = process.env.SNOW !== "0";
const PORT = Number(process.env.CITY_PORT ?? 5181);
const BASE = `http://127.0.0.1:${PORT}`;

async function up(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status === 404) return true;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const server = (await up(BASE, 1200))
  ? null
  : spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, BROWSER: "none" },
    });
if (server && !(await up(BASE, 180000))) {
  console.error("dev server never came up");
  process.exit(1);
}

const exe = process.env.CHROME ?? "/opt/pw-browsers/chromium";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
mkdirSync(OUT, { recursive: true });

async function shoot(look, snow) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`${BASE}/city?fresh=1&sky=${look}&quality=high`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("canvas", { timeout: 120000 });
  await page.waitForFunction(
    () => typeof window.__cityCam === "function" && window.__cityDebug?.snapshot,
    null,
    { timeout: 180000 },
  );
  await page.waitForTimeout(20000);
  if (snow) await page.evaluate(() => window.__citySnow?.(1));
  // A fixed establishing shot through the dev camera: eye on the bay side,
  // low enough that the towers stand against the sky, which is the part that
  // changes between looks. `__cityCam` orbits the player and gets pulled in
  // by whatever is between it and them (the plaza's Christmas tree, today).
  await page.evaluate(([eye, look]) => window.__cityShot?.(() => ({ eye, look, fov: 52, player: false })), [EYE, LOOK]);
  await page.waitForTimeout(6000);
  if (snow) await page.evaluate(() => window.__citySnow?.(1));
  if (process.env.DEBUG) console.log(JSON.stringify(await page.evaluate(() => window.__cityDebug.camPose?.())));
  const dataUrl = await page.evaluate(() => window.__cityDebug.snapshot());
  const jpeg = await page.evaluate(async (d) => {
    const img = new Image();
    img.src = d;
    await img.decode();
    const W = 1280;
    const H = Math.round((img.height / img.width) * W);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    c.getContext("2d").drawImage(img, 0, 0, W, H);
    return c.toDataURL("image/jpeg", 0.8);
  }, dataUrl);
  const file = resolve(OUT, `${look}${snow ? "-snow" : ""}.jpg`);
  writeFileSync(file, Buffer.from(jpeg.split(",")[1], "base64"));
  console.log(`wrote ${file}`);
  await page.close();
}

for (const look of LOOKS) {
  await shoot(look, false);
  if (SNOW) await shoot(look, true);
}

await browser.close();
server?.kill();
