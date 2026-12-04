#!/usr/bin/env node
/**
 * Build the clip library page: /tmp/clip-page/{index.html, catalog.json,
 * p/<id>.jpg, v/<id>.mp4}. Previews are 640 px web copies of the HD takes
 * in $CLIP_OUT/clips; the page is published as an artifact from these files.
 *
 *   node scripts/clips/page/build.mjs            # prints which files changed
 */
import { CLIPS } from "../catalog.mjs";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = process.env.CLIP_OUT ?? "/mnt/project-files/clip-library";
const OUT = process.env.PAGE_OUT ?? "/tmp/clip-page";
for (const d of ["p", "v"]) mkdirSync(join(OUT, d), { recursive: true });
const status = existsSync(join(SRC, "status.json")) ? JSON.parse(readFileSync(join(SRC, "status.json"), "utf8")) : {};

const reviews = existsSync(join(SRC, "reviews.json")) ? JSON.parse(readFileSync(join(SRC, "reviews.json"), "utf8")) : {};
const changed = [];
const rows = CLIPS.map((c) => {
  const s = status[c.id] ?? {};
  const hd = join(SRC, "clips", `${c.id}.mp4`);
  let filmed = s.status === "ok" && existsSync(hd);
  if (filmed) {
    const v = join(OUT, "v", `${c.id}.mp4`), p = join(OUT, "p", `${c.id}.jpg`);
    const fresh = existsSync(v) && statSync(v).mtimeMs > statSync(hd).mtimeMs;
    if (!fresh) {
      spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", hd, "-vf", "scale=640:-2:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", "-an", v]);
      const poster = join(SRC, "posters", `${c.id}.jpg`);
      if (existsSync(poster)) spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", poster, "-vf", "scale=480:-2", "-q:v", "5", p]);
      changed.push(`v/${c.id}.mp4`, `p/${c.id}.jpg`);
    }
  }
  return {
    id: c.id, title: c.title, world: c.world, area: c.area, tags: c.tags,
    state: filmed ? (reviews[c.id]?.verdict === "retake" && reviews[c.id]?.take === s.take ? "retake" : "filmed") : c.plan ? (s.status === "failed" ? "failed" : "queued") : "planned",
    take: s.take ?? 0, secs: s.seconds ?? null,
  };
});
writeFileSync(join(OUT, "catalog.json"), JSON.stringify({ built: new Date().toISOString(), clips: rows }));
copyFileSync(join(here, "index.html"), join(OUT, "index.html"));
changed.push("catalog.json", "index.html");
writeFileSync(join(OUT, "changed.json"), JSON.stringify(changed));
const n = (k) => rows.filter((r) => r.state === k).length;
console.log(`${rows.length} clips: ${n("filmed")} filmed, ${n("retake")} retake, ${n("queued")} queued, ${n("failed")} failed, ${n("planned")} planned. ${changed.length} files changed.`);
