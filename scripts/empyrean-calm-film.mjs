#!/usr/bin/env node
/**
 * A slow flythrough of the Still Pool, the gratitude lanterns and the Quiet Rim.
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
const OUT = process.argv[2] ?? "/opt/cursor/artifacts/empyrean-calm-flythrough.mp4";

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

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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

// Let the first shaders compile, then hide the HUD so the picture is the world.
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
 * Pitch is positive downward.
 */
const shots = [];
for (let i = 0; i < 16; i++) {
  const yaw = -0.7 + i * 0.07;
  shots.push({
    at: [POOL.x + 2, 623.2, POOL.z + 2],
    look: [yaw, 0.42],
    dist: 11,
    breath: i * (10 / 16),
    name: `pool-${String(i).padStart(2, "0")}`,
  });
}
for (let i = 0; i < 8; i++) {
  shots.push({
    at: [POOL.x, 628, POOL.z + 6],
    look: [-0.15 + i * 0.04, -0.55 - i * 0.03],
    dist: 5,
    breath: 4,
    name: `sky-${String(i).padStart(2, "0")}`,
  });
}
for (let i = 0; i < 8; i++) {
  shots.push({
    at: [RIM.x + 6, 622.4, RIM.z],
    look: [Math.PI / 2 + i * 0.05, 0.08 - i * 0.04],
    dist: 7,
    breath: 2,
    name: `rim-${String(i).padStart(2, "0")}`,
  });
}

let n = 0;
for (const shot of shots) {
  await page.evaluate((s) => {
    const d = window.__empyrean;
    d.freeze(true);
    d.seekBreath(s.breath);
    d.warp(s.at[0], s.at[1], s.at[2]);
    d.look(s.look[0], s.look[1]);
    d.dist(s.dist);
  }, shot);
  await page.waitForTimeout(n === 0 ? 4000 : 900);
  const file = `${FRAMES}/${String(n).padStart(2, "0")}.jpg`;
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  console.log(shot.name, file);
  n++;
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

const gif = OUT.replace(/\.mp4$/, ".gif");
execFileSync("ffmpeg", [
  "-y",
  "-framerate", "2",
  "-i", `${FRAMES}/%02d.jpg`,
  "-vf", "fps=2,scale=640:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse",
  gif,
], { stdio: "inherit" });

console.log("wrote", OUT);
