# The clip library

One short gameplay clip for every thing you can do in the Vibe Verse, filmed
on the frozen clock (`scripts/world-film.mjs`), at 1280x720 24 fps, plus a
searchable page where Jack picks favourites for trailers.

- `catalog.mjs` is the list. Each row is `[id, title, world, area, tags, plan]`;
  rows live in `catalog/*.mjs` by area. `plan: null` means "on the list, no
  plan yet". Ids are permanent: they name the files.
- `lib.mjs` has the plan builders: `city()` for Vibe City (sky, warp, `before`,
  a camera path or `own: true` for the game camera), `view()` / `drift()` to
  film an (eye, look) pair from the `scripts/city-*.mjs` checks, `world()` for
  everything else. Paths are JS bodies of `t` (seconds) run in the page.
- `catalog/imported.mjs` reuses shots from the card, trailer, GTA Junior and
  flight-film plan books.
- `run.mjs` films everything pending, three at a time (`loop.sh` keeps going
  while the catalog grows). Vite on 5184 first. Output goes to
  `/mnt/project-files/clip-library/` (clips, posters, sheets, status.json):
  video never goes in the repo. Always look at `sheets/<id>.jpg`; the gate
  only rejects frozen or black takes.
- `node scripts/clips/run.mjs <id>` re-takes one clip (take number goes up).
  Set `review: "retake"` in status.json for a weak one.
- `page/build.mjs` makes the page in /tmp/clip-page (640 px previews,
  catalog.json); it is published as a private artifact, and picks are stored
  in its database (`picks/<clip id>`).
- About 1.3 s a frame with three takes running, so a 4 s take is 4 to 5
  minutes including the /city boot. Don't edit `src/` while takes run (Vite
  hot reload kills them).

## Compilations (music cuts from the picks)

`python3 scripts/clips/compile.py scripts/clips/compilations/<name>.json` cuts
clips to a soundtrack cue with every cut on the beat, plus an optional opening
lower third and end card. The JSON holds the music, its bpm and first-beat
phase, and `[clip id, beats, start offset]` per shot. Output goes to
`/mnt/project-files/clip-library/compilations/`. Jack's favourites
(`favorites.json`) are the first place to pull shots from for Dailies,
trailers and films.
