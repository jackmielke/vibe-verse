/**
 * Write a studio film out as JSON for the recorder and the cutter.
 *
 *   npx vite-node scripts/studio/dump.mts <film id> > film.json
 *   npx vite-node scripts/studio/dump.mts <film id> --voices [voice dir]
 *   npx vite-node scripts/studio/dump.mts --list
 *
 * `--voices` prints the ElevenLabs jobs (voice id, model, text, file name)
 * and, given the voice dir, which files are still missing. It also checks the
 * script against the bible's writing rules (no em dashes on screen).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { FILMS } from "../../src/studio/films";
import { PLAYERS, SHOWS, LOOKS, FONTS, RULES } from "../../src/studio/bible";
import { lineDur } from "../../src/city/story/script";

const args = process.argv.slice(2);
if (args[0] === "--list" || !args[0]) {
  for (const f of Object.values(FILMS)) console.log(`${f.id.padEnd(20)} ${f.show.padEnd(10)} ${f.title} (${f.scenes.length} scenes)`);
  process.exit(args[0] ? 0 : 1);
}
const film = FILMS[args[0]];
if (!film) {
  console.error(`no film called ${args[0]}. Films: ${Object.keys(FILMS).join(", ")}`);
  process.exit(1);
}
const show = SHOWS[film.show];
if (!show) throw new Error(`film ${film.id} names show ${film.show}, which is not in the bible`);

const problems: string[] = [];
const scenes = film.scenes.map((s) => {
  const c = s.cut;
  return {
    id: c.id,
    dur: c.dur,
    look: s.look ?? show.look,
    grade: LOOKS[s.look ?? show.look],
    out: s.out ?? "cut",
    trim: s.trim ?? [0, 0],
    sfx: s.sfx ?? [],
    shots: c.shots.map((x) => x.at),
    lines: c.lines.map((l, i) => {
      const p = PLAYERS[l.who];
      if (/[—–]/.test(l.text)) problems.push(`${c.id} line ${i}: em/en dash in "${l.text}"`);
      return {
        i,
        at: l.at,
        dur: lineDur(l),
        who: l.who,
        name: p?.name ?? l.who,
        color: p?.color ?? "#ffffff",
        mood: l.mood ?? "calm",
        text: l.text,
        voice: p?.voice ?? null,
        file: `${c.id}-${i}.mp3`,
      };
    }),
  };
});
if (/[—–]/.test([film.title, film.kicker ?? "", ...(film.end ?? [])].join(" "))) problems.push("em/en dash in the title or end card");

const out = { id: film.id, title: film.title, kicker: film.kicker ?? "", show: { key: film.show, ...show }, fonts: FONTS, stage: film.stage ?? null, sky: film.sky ?? null, music: film.music ?? null, amb: film.amb ?? null, end: film.end ?? [film.title.toUpperCase()], scenes, rules: RULES, problems };

if (args[1] === "--voices") {
  const dir = args[2];
  let missing = 0;
  for (const s of scenes) {
    for (const l of s.lines) {
      if (!l.voice) {
        console.log(`  (captions only) ${l.file} ${l.who}: ${l.text}`);
        continue;
      }
      const have = dir ? existsSync(join(dir, l.file)) : false;
      if (!have) missing++;
      console.log(`${have ? "ok " : "-- "} ${l.file.padEnd(16)} ${l.voice.id} ${l.voice.model ?? "eleven_v4"}  [${l.mood}] ${l.text}`);
    }
  }
  for (const p of problems) console.log(`!! ${p}`);
  console.log(dir ? `${missing} missing` : "pass a voice dir to see which are missing");
  process.exit(0);
}
for (const p of problems) console.error(`!! ${p}`);
console.log(JSON.stringify(out, null, 1));
