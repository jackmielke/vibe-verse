/**
 * The Film Library (/films): every film the Vibe Cinema shows, sorted into
 * rows you can find things in, to watch on any screen.
 *
 * There is no second list of films. Everything comes from the cinema's
 * `FILMS` (src/city/cinema/films.ts), so a film added there for the Cinema
 * lands here too: on its row if its key matches one below, otherwise on
 * "More films" at the bottom. Reels (cut from the worlds' card loops) only
 * play in the Cinema and are left out.
 *
 * A **slot** is a film that is being made. Until a `FILMS` entry with its
 * key exists it shows as a "Coming soon" card; the day somebody adds that
 * entry (and its files in public/films/) the slot fills itself.
 */
import { FILMS, SAGA, SAGA_PARTS, VIBE_LIFE_SEASON, floorOf, type Film } from "@/city/cinema/films";

export interface Slot {
  key: string;
  title: string;
  blurb: string;
  soon: true;
}

export type Item = Film | Slot;
export const isSlot = (i: Item): i is Slot => (i as Slot).soon === true;

export interface Row {
  key: string;
  title: string;
  line: string;
  items: Item[];
}

const byKey = new Map(FILMS.map((f) => [f.key, f]));
const film = (key: string): Film | undefined => byKey.get(key);

/** A slot fills itself as soon as a film with its key exists. */
function slot(key: string, title: string, blurb: string): Item {
  return film(key) ?? { key, title, blurb, soon: true };
}

/** Films are matched by key prefix (or exact key), in the order given. */
function pick(...keys: string[]): Film[] {
  const out: Film[] = [];
  for (const k of keys) {
    if (k.endsWith("*")) out.push(...FILMS.filter((f) => f.key.startsWith(k.slice(0, -1))));
    else {
      const f = film(k);
      if (f) out.push(f);
    }
  }
  return out;
}

/** The new full-length cut of Season One, once it exists; until then, the seven episodes back to back. */
export const SEASON_ONE_MOVIE_KEY = "vibe-life-season-one-movie";
export const SEASON_ONE_TRAILER_KEY = "vibe-life-season-one-trailer";

const seasonOne: Item = film(SEASON_ONE_MOVIE_KEY) ?? VIBE_LIFE_SEASON;

export const ROWS: Row[] = [
  {
    key: "vibe-life",
    title: "Vibe Life",
    line: "Vibey and the crew build things. The Grand Inspector would rather they did not.",
    items: [
      seasonOne,
      slot(SEASON_ONE_TRAILER_KEY, "Vibe Life, Season One (trailer)", "The whole first season in a minute and a half. Being cut now."),
      ...pick("vibe-life-season-two-trailer"),
      ...pick("vibe-life-ep*"),
    ],
  },
  {
    key: "trailers",
    title: "Trailers",
    line: "Short, loud, and made to be sent to a friend.",
    items: pick("vibeverse-never-finished", "vibeverse-just-ask", "vibeverse-action-reel", "vibeverse-hype", "cannon-chase-hype", "cannon-chase-space", "story-big-chill-trailer"),
  },
  {
    key: "kai",
    title: "The Six-Flag War, by Kai Mielke",
    line: `Kai Mielke's island war, ${SAGA_PARTS.length} parts and counting, plus The Four-Flag War.`,
    items: [SAGA, ...SAGA_PARTS, ...pick("four-flag-war")],
  },
  {
    key: "cannon",
    title: "Cannon Chase",
    line: "A pickup, a cannon in the bed, and nobody pulling over.",
    items: pick("cannon-chase-short-film"),
  },
  {
    key: "big-chill",
    title: "The Big Chill",
    line: "The first story: the night the Glow over Vibe City went dark.",
    items: pick("story-ep*"),
  },
  {
    key: "origins",
    title: "Where it came from",
    line: "Before the worlds, there was a cardboard city.",
    items: pick("pull-up-a-box"),
  },
];

// Anything the rows above do not name still gets a shelf, so a new film is never lost.
{
  const shown = new Set(ROWS.flatMap((r) => r.items.map((i) => i.key)));
  const rest = FILMS.filter((f) => !f.reel && !shown.has(f.key));
  if (rest.length) ROWS.push({ key: "more", title: "More films", line: "Everything else on at the Vibe Cinema.", items: rest });
}
for (const r of ROWS) r.items = r.items.filter((i) => isSlot(i) || i.src || i.playlist?.length);
export const VISIBLE_ROWS = ROWS.filter((r) => r.items.length > 0);

/** Every watchable film in the library, for `?watch=` links. */
export const WATCHABLE: Film[] = VISIBLE_ROWS.flatMap((r) => r.items.filter((i): i is Film => !isSlot(i)));
export const findFilm = (key: string | null): Film | null => (key ? WATCHABLE.find((f) => f.key === key) ?? null : null);

/** The film that leads the page. */
export const HERO: Film = film("vibe-life-season-two-trailer") ?? (seasonOne as Film);

/** Where the same film plays in Vibe City. */
export const cinemaLink = (f: Film): string => `/city?spawn=${floorOf(f) === 1 ? "cinema" : "cinema2"}&film=${encodeURIComponent(f.key)}`;

export function runtimeLabel(seconds: number): string {
  const s = Math.round(seconds);
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  if (s >= 600) return `${Math.round(s / 60)} min`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The film before (`step` -1) or after (+1) `key` on its row: the
 * neighbouring episode or part of a numbered series, never a jump into a
 * different series. On a row with no series (trailers) it is simply the
 * neighbour. Marathons and "Coming soon" slots are skipped. Pure.
 */
export function neighborInRow(key: string, step: 1 | -1): Film | null {
  const row = VISIBLE_ROWS.find((r) => r.items.some((i) => i.key === key));
  if (!row) return null;
  const items = row.items.filter((i): i is Film => !isSlot(i) && !i.playlist);
  const at = items.findIndex((f) => f.key === key);
  if (at < 0) return null;
  const here = items[at];
  const there = items[at + step];
  if (!there) return null;
  const numbered = (k: string) => /-ep\d|-part\d|^six-flag-war$/.test(k);
  const series = (k: string) => k.replace(/-(ep\d+.*|part\d+)$/, "");
  if (numbered(here.key) || numbered(there.key)) {
    return numbered(here.key) && numbered(there.key) && series(here.key) === series(there.key) ? there : null;
  }
  return there;
}
export const nextInRow = (key: string) => neighborInRow(key, 1);
export const prevInRow = (key: string) => neighborInRow(key, -1);
