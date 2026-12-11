# The Daily

One short film a day about what changed, narrated by Vibey. It does not open
over the front page. A fresh unwatched episode lights the glow on New, and
the film sits at the top of What's New, with every older day still in the
list. Code: `src/whatsnew/daily.ts`.

## Making a day

1. **Script.** Read that day's What's New entries (and the admin Daily tab's
   build log). Five or six short, dry lines in Vibey's voice: "Daily log.
   December the third." then one beat per change, ending "See you tomorrow."
   Cool for its own sake, never an ad: no slogans, no "check it out".
2. **Voice.** ElevenLabs `eleven_v4`, voice `EQC5zQOuq9t6MrkD0MPT` ("British R2",
   Jack's pick for Vibey), one take, on flow `AOiUCVXhD85JBja4bZhh` (Vibe Verse Daily). The
   reply carries word timings; those are the caption times.
3. **Theme.** Reuse `daily-theme.mp3` every day; the recurring tune is the
   point. Audio lives in `/mnt/project-files/daily/audio/`.
4. **Getting the mp3s.** ElevenLabs' file host is 403 from the cloud. A Remote
   Control session on Jack's Mac curls them into `~/dev/clips/vibeverse-daily/audio/`,
   then `device_stage_files` brings them over.
5. **Footage.** Pieces of films we already have (Vibe Life masters, flight
   films, `scripts/world-film.mjs` takes) or stills with a slow push. Write
   `episodes/<date>.json` (see the two there) and run
   `python3 scripts/daily/cut.py scripts/daily/episodes/<date>.json`.
   It writes `public/daily/<date>.mp4` and `.jpg` (keep it around 3 MB).
6. **Write-up.** `src/whatsnew/daily/<date>.json`: title, seconds, narrator,
   and a few plain paragraphs for players. No em dashes.

`/?daily` on the front page forces the popup for a look. It never shows
inside a world.
