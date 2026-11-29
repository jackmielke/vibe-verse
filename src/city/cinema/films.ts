/**
 * What is on at the Vibe Cinema.
 *
 * Adding a film is one entry here plus its files in `public/films/`:
 *
 *  - `src`: an H.264/AAC `.mp4`, remuxed with `-movflags +faststart` so it
 *    starts before it has finished downloading
 *    (`ffmpeg -i in.mp4 -c copy -movflags +faststart public/films/<key>.mp4`).
 *  - `poster`: a still for the lobby frames and the screen between films
 *    (`ffmpeg -ss 2 -i public/films/<key>.mp4 -frames:v 1 -vf scale=960:-1 public/films/<key>.jpg`).
 *  - `runtime`: seconds, from `ffprobe`. The programme is a schedule on the
 *    wall clock, so everybody in the room is at the same moment of the same
 *    film; it needs every runtime before any video has loaded.
 *
 * The films play in this order, back to back, each followed by a short
 * intermission card, and then the programme loops.
 */
export interface Film {
  key: string;
  title: string;
  /** One line for the lobby and the HUD. */
  blurb: string;
  src: string;
  poster: string;
  /** Seconds. */
  runtime: number;
}

export const FILMS: Film[] = [
  {
    key: "four-flag-war",
    title: "The Four-Flag War",
    blurb: "A completely made-up history: four nations, one map, a very soggy treaty.",
    src: "/films/four-flag-war.mp4",
    poster: "/films/four-flag-war.jpg",
    runtime: 145.3,
  },
  {
    key: "six-flag-war",
    title: "The Six-Flag War",
    blurb: "Another completely made-up history: two lumpy continents, six nations, one very long staring contest.",
    src: "/films/six-flag-war.mp4",
    poster: "/films/six-flag-war.jpg",
    runtime: 181.1,
  },
];

/** Seconds of "next up" card between films. */
export const INTERMISSION = 20;

export interface Showing {
  film: Film;
  index: number;
  /** Seconds into the film, or into the intermission after it. */
  at: number;
  intermission: boolean;
  /** The film after this one (itself when there is only one). */
  next: Film;
  /** Seconds until the next film starts, while in intermission. */
  nextIn: number;
}

/** Where the programme is at a wall-clock time (seconds). Pure. */
export function showingAt(seconds: number, films: Film[] = FILMS): Showing {
  const cycle = films.reduce((s, f) => s + f.runtime + INTERMISSION, 0);
  let t = ((seconds % cycle) + cycle) % cycle;
  for (let i = 0; i < films.length; i++) {
    const f = films[i];
    const slot = f.runtime + INTERMISSION;
    if (t < slot) {
      const intermission = t >= f.runtime;
      return {
        film: f,
        index: i,
        at: intermission ? t - f.runtime : t,
        intermission,
        next: films[(i + 1) % films.length],
        nextIn: intermission ? slot - t : 0,
      };
    }
    t -= slot;
  }
  const f = films[0];
  return { film: f, index: 0, at: 0, intermission: false, next: films[1 % films.length], nextIn: 0 };
}
