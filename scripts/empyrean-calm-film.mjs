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
 * Pitch is positive downward. The lens sits at
 * target + (sin(yaw), sin(pitch), cos(yaw)) * dist and looks back at the body,
 * so a lantern between the lens and the body is yaw = +PI/2 when the body is
 * west of it.
 */
const shots = [];
// Orbit the pool from above so the rise, the column and the rings fill the frame.
for (let i = 0; i < 12; i++) {
  const yaw = -0.5 + i * 0.2;
  shots.push({
    at: [POOL.x + Math.sin(yaw) * 7, 622.5, POOL.z + Math.cos(yaw) * 7],
    look: [yaw, 0.82],
    dist: 16,
    breath: (i / 12) * 10,
    name: `pool-${String(i).padStart(2, "0")}`,
    still: i === 5 ? "empyrean-still-pool.jpg" : "",
  });
}
// The body stays west of one lantern. The lens is east of it, so the paper
// sits between them and the character does not stand inside the shell.
const focus = { x: POOL.x - 18, y: 622 + 30, z: POOL.z + 10 };
for (let i = 0; i < 12; i++) {
  shots.push({
    at: [focus.x - 5.5, focus.y - 0.3, focus.z + (i - 5.5) * 0.55],
    look: [Math.PI / 2 + (i - 5.5) * 0.025, -0.02 + (i - 5.5) * 0.012],
    dist: 15,
    breath: 4,
    name: `lantern-${String(i).padStart(2, "0")}`,
    still: i === 5 ? "empyrean-lantern-sky.jpg" : "",
  });
}
// Quiet Rim: stand south-east of the beacon and look west. A steeper pitch
// fills the frame with paving and loses the column on the horizon; this one
// keeps the lantern head, the beam and the rings beside an ordinary bench.
for (let i = 0; i < 8; i++) {
  const yaw = Math.PI / 2 + (i - 3.5) * 0.018;
  shots.push({
    at: [RIM.x + 5, 622.2, RIM.z + 3],
    look: [yaw, 0.12],
    dist: 11,
    breath: 3,
    name: `rim-${String(i).padStart(2, "0")}`,
    still: i === 3 ? "empyrean-quiet-rim.jpg" : "",
  });
}

// EMP_ONLY=rim,horizon reshoots those beats and leaves the other frames in place.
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
  await page.evaluate((s) => {
    const d = window.__empyrean;
    d.freeze(true);
    d.seekBreath(s.breath);
    d.warp(s.at[0], s.at[1], s.at[2]);
    d.look(s.look[0], s.look[1]);
    d.dist(s.dist);
  }, shot);
  // Warp clears the camera's placed flag, so the next frame snaps. Wait for
  // that frame: a wall-clock pause under SwiftShader often screenshots the
  // picture from before the snap.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if (firstShot) await page.waitForTimeout(1500);
  firstShot = false;
  const file = `${FRAMES}/${String(n).padStart(2, "0")}.jpg`;
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  if (shot.still) {
    await page.screenshot({ path: `${STILLS}/${shot.still}`, type: "jpeg", quality: 86 });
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
    await page.waitForTimeout(4000);
    await garden.evaluate(() => {
      const w = document.getElementById("welcome");
      if (w) w.hidden = true;
      document.getElementById("lanternAsk")?.setAttribute("hidden", "");
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${STILLS}/horizon-lanterns.jpg`, type: "jpeg", quality: 86 });
    console.log("still horizon-lanterns.jpg");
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

const gif = OUT.replace(/\.mp4$/, ".gif");
execFileSync("ffmpeg", [
  "-y",
  "-framerate", "2",
  "-i", `${FRAMES}/%02d.jpg`,
  "-vf", "fps=2,scale=640:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse",
  gif,
], { stdio: "inherit" });

console.log("wrote", OUT);
