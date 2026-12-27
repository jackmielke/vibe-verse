/**
 * The Vibe FM running order.
 *
 * Between songs there is a "break": sometimes the jingle, then a few of
 * Vibey's lines over the start of the next song (the music ducks under him).
 * `planBreak` decides which lines, and is pure so the whole show can be
 * tested in node without a speaker in sight.
 *
 * The rhythm, counting breaks since the listener tuned in:
 *   0      hello: who we are, what time of day it is
 *   1,4,7  the Daily Vibe: today's numbers from the anonymous counters
 *   2,5,8  what's new: freshly shipped things Vibey has a line for
 *   3,6,9  a station ident and a promo for somewhere in the city
 * plus, whenever it applies, a hello for somebody who just walked into the
 * studio or got into a car, and a word about the next song.
 */
import { hasLine, LINES, type LineId } from "./lines";
import { newsLines, type Today } from "./today";

export interface BreakContext {
  /** Breaks since tuning in, from 0. */
  n: number;
  /** The listener's local hour, 0 to 23. */
  hour: number;
  today: Today | null;
  /** File name of the song that is about to play, if it is a song. */
  nextFile?: string | null;
  /** The previous item was a song (so a back-sell makes sense). */
  afterSong?: boolean;
  /** Ids of recent What's New entries, newest first. */
  recent?: string[];
  /** Lines already heard this session, to skip where there is a choice. */
  heard?: Set<string>;
  /** Just walked into the studio. */
  studio?: boolean;
  /** Just got into a car with the radio on. */
  car?: boolean;
}

export interface Break {
  jingle: boolean;
  lines: LineId[];
}

/** The What's New id for the station itself. */
export const RADIO_ENTRY = "vibe-fm-radio-station";

const IDENTS: LineId[] = ["id-robot", "id-where", "id-creative", "id-beep", "id-find"];
const PROMOS: LineId[] = ["promo-cinema", "promo-arcade", "promo-ashram", "promo-build", "promo-wizard"];
const INTROS: LineId[] = ["song-1", "song-2", "song-3"];
const BACKS: LineId[] = ["back-1", "back-2"];
/** The Daily Vibe's own furniture: the intro, the sign-off, the busiest place. Not news. */
const NEWS_FRAME = new Set<string>(["news-in", "news-in2", "news-out", "news-out2"]);

/** Song files that have their own intro. */
const SONG_INTROS: Record<string, LineId> = {
  "fleetwood-mac-dreams.mp3": "song-dreams",
  "declan-mckenna-brazil.mp3": "song-brazil",
};

export function partOfDay(hour: number): "morning" | "afternoon" | "evening" | "night" {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 23) return "evening";
  return "night";
}

/** The first of `list` not yet heard, rotating by `n` so a long session still varies. */
function rotate(list: LineId[], n: number, heard?: Set<string>): LineId {
  for (let i = 0; i < list.length; i++) {
    const id = list[(n + i) % list.length];
    if (!heard?.has(id)) return id;
  }
  return list[n % list.length];
}

export function planBreak(ctx: BreakContext): Break {
  const { n, heard } = ctx;
  const lines: LineId[] = [];
  if (ctx.afterSong && n > 0 && n % 2 === 1) lines.push(rotate(BACKS, n, heard));

  if (n === 0) {
    lines.push("id-tuned", `time-${partOfDay(ctx.hour)}` as LineId);
  }
  if (ctx.studio) lines.push("studio-hello", rotate(["studio-board", "studio-request"], n, heard));
  if (ctx.car) lines.push("car-in");

  if (n > 0 && !ctx.studio) {
    const slot = n % 3;
    if (slot === 1) {
      // The Daily Vibe once, then again only when there is a story nobody has
      // heard yet (Jack, Dec 27 2026: the same potholes three times in ten minutes).
      const news = ctx.today?.live ? newsLines(ctx.today, { variant: Math.floor(n / 3) }) : [];
      const fresh = news.some((id) => !NEWS_FRAME.has(id) && !heard?.has(id));
      if (fresh) lines.push(...news);
      else lines.push(rotate(IDENTS, n, heard), rotate(PROMOS, n + 2, heard));
    } else if (slot === 2) {
      // The station's own launch counts as news only while its entry is recent.
      const recent = ctx.recent ?? [];
      const own = recent.includes(RADIO_ENTRY) ? ["new-radio"] : [];
      const fresh = ([...own, ...recent.map((id) => `wn-${id}`)] as string[])
        .filter((id): id is LineId => hasLine(id) && !heard?.has(id))
        .slice(0, 2);
      if (fresh.length) lines.push("new-in", ...fresh, "new-board");
      else lines.push(rotate(IDENTS, n, heard), rotate(PROMOS, n, heard));
    } else {
      lines.push(rotate(IDENTS, n, heard), rotate(PROMOS, Math.floor(n / 3), heard));
    }
  }

  const intro = ctx.nextFile ? SONG_INTROS[ctx.nextFile] : undefined;
  if (intro) lines.push(intro);
  else if (ctx.nextFile && n % 2 === 0) lines.push(rotate(INTROS, n, heard));

  // Never the same line twice in one break.
  const seen = new Set<string>();
  const out = lines.filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
  return { jingle: n === 0 || n % 2 === 0, lines: out };
}

export const caption = (id: LineId) => LINES[id].text;
