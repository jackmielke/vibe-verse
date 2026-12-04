# The Studio: making a Vibe Verse film

One pipeline for Vibe Life episodes, trailers, the Daily and short films.
Four steps, each one a command, each one re-runnable on its own.

```
src/studio/bible.ts          who everybody is: voice ids, colours, bodies, manner;
                             grades, fonts, and the shows (frame, fps, subtitle style)
src/studio/camera.ts         camera moves: dolly, orbit, crane, overShoulder, closeUp
src/studio/film.ts           the script format (a Film is scenes; a scene is a Story Mode Cut)
src/studio/films/<id>.ts     one file per film; register it in films/index.ts
scripts/studio/dump.mts      film -> JSON, voice job list, writing-rule checks
scripts/studio/shoot.mjs     the clean-capture recorder
scripts/studio/cut.py        frames + voices + music + subtitles -> finished mp4
scripts/studio/fonts/        the bible's fonts (OFL), so a cut looks the same anywhere
```

`src/studio/films/golden-hour.ts` is the worked example: two voices, three
scenes, every camera helper but orbit.

## 1. Write it

Copy `golden-hour.ts`. A scene is exactly what a Vibe Life episode cut is
(`shots`, `lines`, `cues`, walkers through `scene()` and `P()` from
`src/city/story/vibelife/kit.ts`), so anything an episode can do, a film can.
Use the camera helpers rather than hand-written eye/look pairs; every one of
them starts and lands at rest, and an orbit is a true arc, not a chain of
eases that stutters at each join.

Write for Jack: understated, dry, no hype narration or slogans, no em dashes
on screen. The bible's `manner` line says how each character talks. The dump
refuses nothing but warns about dashes.

## 2. Voice it

```
npx vite-node scripts/studio/dump.mts <film> --voices /tmp/studio/<film>/vo
```

lists every line with its voice id, its model and the file name the cutter
wants (`<scene>-<line>.mp3`). Generate them with the ElevenLabs connector
(`creative_generate_speech`, `eleven_v4`, put all of a film on one flow), and
use mood tags in the prompt (`[deadpan]`, `[curious]`); they are not spoken.
The status call returns each take's exact length and word timings: set each
line's `dur` to the real length and leave half a second or more before the
next line.

The cloud container cannot download from elevenlabsusercontent.com. Start a
Remote Control session on Jack's Mac in `/Users/jackmielke/dev/clips` that
curls the signed URLs into `studio/<film>/`, stop it, then
`device_stage_files` them across (they land in
`/mnt/user-data/uploads/clips/studio/<film>/`). Signed URLs last about three
hours.

## 3. Shoot it

```
npx vite-node scripts/studio/dump.mts <film> > /tmp/studio/<film>/film.json
node scripts/studio/shoot.mjs /tmp/studio/<film>/film.json /tmp/studio/<film>/scout --stills 1,5,9   # scout
node scripts/studio/shoot.mjs /tmp/studio/<film>/film.json /tmp/studio/<film>/frames                 # the take
```

Scout first: a still per time per scene costs seconds and is where every
framing problem shows up (a lamp post through the middle of the frame, a
head cut off, a house in the foreground). Then shoot. What the recorder does
so a take comes out clean is written at the top of `shoot.mjs`: frozen clock,
only the world canvas (no HUD, no minimap), a rehearsal pass so bodies and
shaders are loaded, automatic retakes of frames that jump or go blank, and a
pass that holds over one-frame flashes. `report.json` and each scene's
`sheet.jpg` say what happened; look at the sheet.

Under SwiftShader /city films at about 0.5 to 0.6 s a frame at 1280x536, so
a minute of film is about fifteen minutes. **Do not edit `src/` while it
runs**: Vite hot-reloads and the take dies. Film from a copy:

```
mkdir -p /tmp/studio/repo && tar --exclude=node_modules --exclude=.git -cf - . | tar -xf - -C /tmp/studio/repo
ln -s "$PWD/node_modules" /tmp/studio/repo/node_modules
(cd /tmp/studio/repo && npx vite --port 5190 --strictPort --host 127.0.0.1 &)
SF_PORT=5190 node scripts/studio/shoot.mjs ...
```

`FPS=12` gives a half-cost draft take. `--scenes a,b` shoots only those.

## 4. Cut it

```
python3 scripts/studio/cut.py /tmp/studio/<film>/film.json /tmp/studio/<film>/frames /tmp/studio/<film>/vo out.mp4
```

Title card, scenes (graded per scene, letterboxed for scope shows), cuts or
dissolves as the script says, end card with the credit, subtitles in the
bible's font and the speaker's colour (timed to the real voice file), the
music bed ducked under every voice, ambience and effects, loudness at -16
LUFS. It warns when a voice runs into the next line.

`PREVIEW=1` cuts with scout stills in place of missing frames, so the edit,
subtitles and mix can be checked before anything is filmed.

Music: `music: { src: "synth:home" }` uses the synthesised cues in
`scripts/film/vl_audio.py`; `music: { src: "theme.mp3", gain: 0.5 }` uses a
real track from the media dir (an ElevenLabs `eleven_music_v2_5` take, say).

Needs: ffmpeg, `pip install numpy scipy pillow`.
