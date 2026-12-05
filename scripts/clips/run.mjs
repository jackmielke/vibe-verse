#!/usr/bin/env node
/**
 * Film the clip library: every catalog entry with a plan and no good take yet.
 *
 *   node scripts/clips/run.mjs                    # everything pending, 3 workers
 *   node scripts/clips/run.mjs --workers 2 id id  # just these (re-takes them)
 *   node scripts/clips/run.mjs --match city-      # ids containing a string
 *
 * Each take is one `world-film.mjs` run (frozen clock, 1280x720, 24 fps).
 * Results land in $CLIP_OUT (default /mnt/project-files/clip-library):
 * clips/<id>.mp4, posters/<id>.jpg, previews/<id>.mp4 (480 px), sheets/<id>.jpg,
 * and status.json, which this process alone writes.
 * Start a dev server first (`npx vite --port 5184`), or each take boots one.
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { CLIPS } from "./catalog.mjs";

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : d; };
const WORKERS = Number(opt("--workers", 3));
const MATCH = opt("--match", null);
const OUT = resolve(process.env.CLIP_OUT ?? "/mnt/project-files/clip-library");
const PORT = process.env.SF_PORT ?? "5184";
/* One shared dev server for every worker. If a take boots its own, it kills it
   when it ends, and every other take in flight reloads mid-shot. */
const isUp = async () => { try { await fetch(`http://127.0.0.1:${PORT}/`); return true; } catch { return false; } };
if (!(await isUp())) {
  spawn("npx", ["vite", "--port", PORT, "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 240 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 500));
}
const ids = args.filter((a, i) => !a.startsWith("--") && !["--workers", "--match"].includes(args[i - 1]));
for (const d of ["clips", "posters", "previews", "sheets"]) mkdirSync(join(OUT, d), { recursive: true });

const statusPath = join(OUT, "status.json");
const status = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {};
// Merge on save: another runner may be writing the same file.
const save = (id) => {
  const disk = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {};
  if (id) disk[id] = status[id];
  Object.assign(status, disk);
  const tmp = `/tmp/clip-status-${process.pid}.json`;
  writeFileSync(tmp, JSON.stringify(disk, null, 1));
  copyFileSync(tmp, statusPath);
};

const byId = new Map(CLIPS.map((c) => [c.id, c]));
let queue;
if (ids.length) queue = ids.filter((id) => byId.get(id)?.plan);
else {
  queue = CLIPS.filter((c) => c.plan && (!MATCH || c.id.includes(MATCH)) && status[c.id]?.status !== "ok" && !(status[c.id]?.tries >= (/Execution context/.test(status[c.id]?.why ?? "") ? 4 : 2))).map((c) => c.id);
  // Then retakes: reviewed "retake" on the take that is there now (the plan has been changed since), at most 3 takes.
  const rp = join(OUT, "reviews.json");
  const reviews = existsSync(rp) ? JSON.parse(readFileSync(rp, "utf8")) : {};
  for (const c of CLIPS) {
    const r = reviews[c.id], s = status[c.id];
    if (c.plan && r?.verdict === "retake" && s?.status === "ok" && r.take === s.take && (s.take ?? 1) < 3 && (!MATCH || c.id.includes(MATCH))) queue.push(c.id);
  }
}
console.log(`${queue.length} takes, ${WORKERS} workers -> ${OUT}`);

function take(id) {
  return new Promise((done) => {
    const t0 = Date.now();
    Object.assign(status, existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {});
    const kid = spawn("node", ["scripts/world-film.mjs", id, "--out", "/tmp/clips/out"], {
      env: { ...process.env, FILM_PLANS: "scripts/clips/plans.mjs", SF_PORT: PORT },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    kid.stdout.on("data", (d) => (log += d));
    kid.stderr.on("data", (d) => (log += d));
    const kill = setTimeout(() => kid.kill("SIGKILL"), 25 * 60 * 1000);
    kid.on("close", (code) => {
      clearTimeout(kill);
      const mins = ((Date.now() - t0) / 60000).toFixed(1);
      const mp4 = `/tmp/clips/out/${id}.mp4`;
      const prev = status[id] ?? {};
      const tries = (prev.tries ?? 0) + 1;
      if (code === 0 && existsSync(mp4)) {
        const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).stdout.toString()) || 4;
        spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(dur * 0.45), "-i", mp4, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", `/tmp/clips/out/${id}.jpg`]);
        spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", "scale=480:-2:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-crf", "28", "-preset", "slow", "-movflags", "+faststart", "-an", `/tmp/clips/out/${id}-480.mp4`]);
        // Never lose an earlier take: Jack may have picked it.
        const old = join(OUT, "clips", `${id}.mp4`);
        if (existsSync(old) && prev.take) { mkdirSync(join(OUT, "takes"), { recursive: true }); copyFileSync(old, join(OUT, "takes", `${id}-t${prev.take}.mp4`)); }
        copyFileSync(mp4, join(OUT, "clips", `${id}.mp4`));
        copyFileSync(`/tmp/clips/out/${id}.jpg`, join(OUT, "posters", `${id}.jpg`));
        copyFileSync(`/tmp/clips/out/${id}-480.mp4`, join(OUT, "previews", `${id}.mp4`));
        const sheet = `/tmp/world-film-${id}/sheet.jpg`;
        if (existsSync(sheet)) copyFileSync(sheet, join(OUT, "sheets", `${id}.jpg`));
        status[id] = { ...prev, status: "ok", tries, take: (prev.take ?? 0) + 1, at: new Date().toISOString(), mins: Number(mins), seconds: Number(dur.toFixed(2)), review: null };
        console.log(`ok    ${id} (${mins} min)`);
      } else {
        const why = (log.match(/(too still[^\n]*|no canvas[^\n]*|failed: [^\n]*|PAGEERROR: [^\n]*|Timeout[^\n]*)/) || [])[0] || `exit ${code}`;
        status[id] = { ...prev, status: "failed", tries, at: new Date().toISOString(), why: why.slice(0, 200) };
        writeFileSync(`/tmp/clips/log-${id}.txt`, log);
        console.log(`FAIL  ${id} (${mins} min): ${why.slice(0, 120)}`);
      }
      save(id);
      done();
    });
  });
}

mkdirSync("/tmp/clips/out", { recursive: true });
async function worker(n) {
  // Stagger the boots: three /city loads at once starve each other.
  await new Promise((r) => setTimeout(r, n * 45000));
  while (queue.length) {
    const id = queue.shift();
    const disk = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, "utf8")) : {};
    const rv = existsSync(join(OUT, "reviews.json")) ? JSON.parse(readFileSync(join(OUT, "reviews.json"), "utf8"))[id] : null;
    const isRetake = rv?.verdict === "retake" && rv.take === disk[id]?.take;
    if (!ids.length && disk[id]?.status === "ok" && !isRetake) continue; // another runner got it
    await take(id);
  }
}
await Promise.all(Array.from({ length: WORKERS }, (_, n) => worker(n)));
console.log("all done");
