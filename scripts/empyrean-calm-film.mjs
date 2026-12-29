#!/usr/bin/env node
/**
 * A slow flythrough of the Still Pool, the gratitude lanterns, the Quiet Rim
 * and Horizon Garden.
 *
 * SwiftShader draws about a frame a second, so this does not record the live
 * loop. It places the body, seeks the breath clock, and grabs a still. The
 * film is those stills played back at one per second.
 *
 *   node scripts/empyrean-calm-film.mjs [out.mp4]
 */
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const PORT = Number(process.env.SF_PORT ?? 5177);
const BASE = `http://127.0.0.1:${PORT}`;
const FRAMES = process.env.EMP_DIR ?? "/tmp/empyrean-calm-frames";
const OUT = process.argv[2] ?? "/opt/cursor/artifacts/vibe-verse-flythrough.mp4";
const STILLS = "/opt/cursor/artifacts";

const POOL = { x: -32, z: -18 };
const RIM = { x: -318, z: 28 };

const LANTERNS = [
  ["Grateful for the morning light", -18, 30, 10],
  ["Grateful for a quiet hour", 16, 44, -16],
  ["Grateful for someone who stayed", -10, 62, 22],
  ["Grateful for this city of glass", 22, 38, 14],
  ["Grateful for warm hands", 6, 78, -20],
  ["Grateful for the long way home", -22, 52, -8],
  ["Grateful for enough time", 12, 26, 24],
];

/** Papers already high over the Halo, so a look-up from the cistern holds a cluster. */
const CLUSTER = [
  ["Grateful for the morning light", -18, 652, -8],
  ["Grateful for a quiet hour", 10, 664, -20],
  ["Grateful for someone who stayed", -6, 674, 12],
  ["Grateful for this city of glass", 16, 658, 6],
  ["Grateful for warm hands", -24, 668, 4],
  ["Grateful for enough time", 4, 682, -10],
];

async function up(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status === 404) return true;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const server = (await up(BASE, 800))
  ? null
  : spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
      stdio: ["ignore", "ignore", "inherit"],
      env: { ...process.env, BROWSER: "none" },
    });
if (server && !(await up(BASE, 180000))) {
  console.error("dev server never came up");
  process.exit(1);
}

const exe = existsSync("/opt/pw-browsers/chromium-1194/chrome-linux/chrome")
  ? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"
  : "/opt/google/chrome/chrome";
const browser = await chromium.launch({
  ...(existsSync(exe) ? { executablePath: exe } : {}),
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
    "--disable-dev-shm-usage",
  ],
});

mkdirSync(FRAMES, { recursive: true });
mkdirSync(dirname(OUT), { recursive: true });
mkdirSync(STILLS, { recursive: true });

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(180000);
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto(`${BASE}/empyrean`, { waitUntil: "domcontentloaded", timeout: 180000 });

let ready = false;
for (let attempt = 0; attempt < 8 && !ready; attempt++) {
  await page.getByText("Arrive", { exact: false }).first().click({ timeout: 20000 }).catch(() => {});
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    ready = await page.evaluate(() => typeof window.__empyrean === "object" && !!window.__empyrean.placeLantern).catch(() => false);
    if (ready) break;
    await page.waitForTimeout(1000);
  }
}
if (!ready) {
  console.error("world never came up");
  await browser.close();
  if (server) server.kill();
  process.exit(1);
}

await page.waitForTimeout(8000);
await page.keyboard.press("h");
await page.waitForTimeout(500);

await page.evaluate(({ pool, notes }) => {
  const d = window.__empyrean;
  d.freeze(true);
  d.day(0.75);
  d.weather("clear");
  for (const [text, dx, rise, dz] of notes) {
    d.placeLantern(text, pool.x + dx, 622 + rise, pool.z + dz);
  }
}, { pool: POOL, notes: LANTERNS });

/**
 * Body position, camera yaw/pitch, boom length, breath seconds.
 * Pitch is positive downward. The lens sits at
 * target + (sin(yaw), sin(pitch), cos(yaw)) * dist and looks back at the body.
 */
const shots = [];
// Orbit the pool from above so the rise, the ripples and the mist fill the frame.
for (let i = 0; i < 10; i++) {
  const yaw = -0.5 + i * 0.18;
  shots.push({
    at: [POOL.x + Math.sin(yaw) * 7, 622.5, POOL.z + Math.cos(yaw) * 7],
    look: [yaw, 0.82],
    dist: 16,
    breath: (i / 10) * 10,
    name: `pool-${String(i).padStart(2, "0")}`,
    still: i === 4 ? "empyrean-still-pool.jpg" : "",
  });
}
// Close on one lantern: paper, bamboo ribs, warm collar, inner flame.
const focus = { x: POOL.x - 18, y: 622 + 30, z: POOL.z + 10 };
for (let i = 0; i < 8; i++) {
  shots.push({
    at: [focus.x - 3.4, focus.y - 0.15, focus.z + (i - 3.5) * 0.28],
    look: [Math.PI / 2 + (i - 3.5) * 0.02, -0.04 + (i - 3.5) * 0.01],
    dist: 9,
    breath: 4,
    name: `lantern-${String(i).padStart(2, "0")}`,
    still: i === 3 ? "empyrean-lantern-close.jpg" : "",
  });
}
// Look up from the cistern so several papers share the sky between the towers.
for (let i = 0; i < 6; i++) {
  shots.push({
    at: [0, 623, 40],
    look: [0.05 + (i - 2.5) * 0.018, -0.62],
    dist: 16,
    breath: 2,
    name: `cluster-${String(i).padStart(2, "0")}`,
    still: i === 2 ? "empyrean-lantern-sky.jpg" : "",
    placeCluster: i === 0,
  });
}
// Quiet Rim from the east: crescent seat, bench and beacon share the frame,
// and the sunset sits to the right of the column rather than behind it.
for (let i = 0; i < 6; i++) {
  shots.push({
    at: [-314.2, 622.4, 29.2],
    look: [1.72 + (i - 2.5) * 0.012, 0.2],
    dist: 10,
    breath: 3,
    name: `rim-${String(i).padStart(2, "0")}`,
    still: i === 2 ? "empyrean-quiet-rim.jpg" : "",
  });
}

const only = (process.env.EMP_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const wantShot = (name) => only.length === 0 || only.some((p) => name.startsWith(p));
const wantHorizon = only.length === 0 || only.includes("horizon");

let n = 0;
let firstShot = true;
for (const shot of shots) {
  if (!wantShot(shot.name)) {
    n++;
    continue;
  }
  if (shot.placeCluster) {
    await page.evaluate(({ pool, notes }) => {
      const d = window.__empyrean;
      for (const [text, x, y, z] of notes) {
        d.placeLantern(text, x, y, z);
      }
    }, { pool: POOL, notes: CLUSTER });
  }
  await page.evaluate((s) => {
    const d = window.__empyrean;
    d.freeze(true);
    d.seekBreath(s.breath);
    d.warp(s.at[0], s.at[1], s.at[2]);
    d.look(s.look[0], s.look[1]);
    d.dist(s.dist);
  }, shot);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (firstShot) await page.waitForTimeout(1500);
  firstShot = false;
  const file = `${FRAMES}/${String(n).padStart(2, "0")}.jpg`;
  await page.screenshot({ path: file, type: "jpeg", quality: 82, timeout: 180000 });
  if (shot.still) {
    await page.screenshot({ path: `${STILLS}/${shot.still}`, type: "jpeg", quality: 86, timeout: 180000 });
    console.log("still", shot.still);
  }
  console.log(shot.name, file);
  n++;
}

if (wantHorizon) {
  await page.goto(`${BASE}/horizon`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForSelector("iframe", { timeout: 60000 });
  const garden = await (await page.locator("iframe").elementHandle()).contentFrame();
  if (!garden) {
    console.error("horizon frame never attached");
  } else {
    await garden.waitForFunction(() => typeof window.__horizon === "object" && window.__horizon.lanterns() >= 5, null, { timeout: 60000 });
    await garden.evaluate(() => {
      window.__horizon.framePond();
      const w = document.getElementById("welcome");
      if (w) w.hidden = true;
      document.getElementById("lanternAsk")?.setAttribute("hidden", "");
    });
    // The passport stamp sits over the pond for about three seconds.
    await page.waitForTimeout(4000);
    await page.evaluate(() => {
      document.querySelectorAll('[aria-live="polite"]').forEach((el) => el.remove());
    });
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(700);
      const file = `${FRAMES}/${String(n).padStart(2, "0")}.jpg`;
      await page.screenshot({ path: file, type: "jpeg", quality: 82, timeout: 180000 });
      if (i === 2) {
        await page.screenshot({ path: `${STILLS}/horizon-lanterns.jpg`, type: "jpeg", quality: 86, timeout: 180000 });
        console.log("still horizon-lanterns.jpg");
      }
      console.log(`horizon-${String(i).padStart(2, "0")}`, file);
      n++;
    }
  }
}

await browser.close();
if (server) server.kill();

execFileSync("ffmpeg", [
  "-y",
  "-framerate", "1",
  "-i", `${FRAMES}/%02d.jpg`,
  "-vf", "scale=1280:-2,format=yuv420p",
  "-c:v", "libx264",
  "-pix_fmt", "yuv420p",
  "-movflags", "+faststart",
  OUT,
], { stdio: "inherit" });

console.log("wrote", OUT, "frames", n);
