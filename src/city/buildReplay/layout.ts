/**
 * The Build Replay's numbers, pure (Jack, Dec 25 2026: "a cool animation of
 * everything in the city getting built all at once ... somewhere on the map
 * where we could see how everything was built ... just pop into existence").
 *
 * The city vanishes down to its streets and the sea, then every place comes
 * back in the order it was really built: the downtown towers rise out of the
 * ground, then each landmark pops in, one chapter at a time, with its name
 * and the day it first went in. The dates are the day each place's code was
 * first committed (`git log --diff-filter=A`), so the replay is the real
 * history, not a guess.
 *
 * Everything here is a function of the replay's own clock, so a script can
 * `seek` to any moment and see exactly what a player sees then.
 */

export interface Chapter {
  /** Matches the key City.tsx hands its objects in under. */
  key: string;
  /** What the caption says. */
  name: string;
  /** The day it first went in, YYYY-MM-DD. */
  date: string;
}

/** Oldest first. A key City.tsx does not supply is simply skipped. */
export const CHAPTERS: Chapter[] = [
  { key: "island", name: "Vibe Island", date: "2026-06-11" },
  { key: "sky", name: "Sky islands, Powder Peak and the Moon", date: "2026-07-04" },
  { key: "downtown", name: "Downtown", date: "2026-08-06" },
  { key: "landmarks", name: "Space Needle, Empire State, Eiffel Tower", date: "2026-11-26" },
  { key: "hideouts", name: "Police station and the warehouse", date: "2026-11-26" },
  { key: "bay", name: "Vibe Gate Bridge and The Rock", date: "2026-11-27" },
  { key: "arcade", name: "Vibe Arcade", date: "2026-11-27" },
  { key: "golf", name: "Vibe Links", date: "2026-11-27" },
  { key: "concert", name: "The Vibe Bowl", date: "2026-11-28" },
  { key: "launch", name: "Cape Vibe", date: "2026-11-28" },
  { key: "cinema", name: "Vibe Cinema", date: "2026-11-29" },
  { key: "opera", name: "Vibe Opera House", date: "2026-11-29" },
  { key: "gallery", name: "Vibe Gallery", date: "2026-11-29" },
  { key: "physics", name: "Vibe Science Center", date: "2026-11-29" },
  { key: "carrier", name: "VVS Daybreak", date: "2026-11-29" },
  { key: "ashram", name: "Vibe Ashram", date: "2026-12-01" },
  { key: "placida", name: "Placida", date: "2026-12-02" },
  { key: "radio", name: "VIBE FM", date: "2026-12-04" },
  { key: "airport", name: "Vibe Airport", date: "2026-12-04" },
  { key: "zoo", name: "Vibe Safari", date: "2026-12-04" },
  { key: "circus", name: "Vibe Circus", date: "2026-12-04" },
  { key: "heights", name: "Vibe Heights", date: "2026-12-04" },
  { key: "chinatown", name: "Chinatown", date: "2026-12-05" },
  { key: "market", name: "Night Market", date: "2026-12-05" },
  { key: "roadster", name: "Volt Skyport", date: "2026-12-06" },
  { key: "dude", name: "Dude Heaven", date: "2026-12-06" },
  { key: "pier", name: "Vibe Pier", date: "2026-12-08" },
  { key: "biz", name: "Vibe Biz Row", date: "2026-12-08" },
  { key: "hill", name: "Vibe Hill", date: "2026-12-08" },
  { key: "ballpark", name: "Vibe Ballpark", date: "2026-12-08" },
  { key: "wilds", name: "The Wilds", date: "2026-12-09" },
  { key: "park", name: "Vibe Park", date: "2026-12-15" },
  { key: "burj", name: "Burj Vibe", date: "2026-12-16" },
  { key: "spaceport", name: "Vibe Spaceport", date: "2026-12-20" },
  { key: "fair", name: "Vibe '64 World's Fair", date: "2026-12-22" },
  { key: "cruise", name: "The World", date: "2026-12-22" },
  { key: "jungle", name: "The Glass Jungle", date: "2026-12-22" },
  { key: "blueprint", name: "Planet Blueprint", date: "2026-12-22" },
  { key: "lifestar", name: "The Life Star", date: "2026-12-22" },
  { key: "gravity", name: "Gravity Gate", date: "2026-12-22" },
];

/** Streets and sea only, before anything comes back. */
export const INTRO = 2.6;
/** Downtown: every tower rising out of the ground. */
export const DOWNTOWN_FOR = 7;
/** Every other chapter. They overlap a little, so it never stalls. */
export const CHAPTER_FOR = 1.35;
/** How long one piece takes to pop in once its moment comes. */
export const POP_FOR = 0.75;
/** A piece that drops in from the sky (its pivot is nowhere near it). */
export const DROP_FOR = 0.95;
/** The share of a chapter its pieces are spread over (the rest is the last pops landing). */
export const SPREAD = 0.62;
/** After the last chapter: the whole city, still. */
export const FINALE = 6;
/** No chapter ever lays out more pieces than this. */
export const MAX_PIECES = 160;

export interface Slot {
  key: string;
  name: string;
  date: string;
  start: number;
  dur: number;
}

/** When each chapter that exists starts, and how long the whole thing is. */
export function timeline(present: (key: string) => boolean): { slots: Slot[]; total: number } {
  const slots: Slot[] = [];
  let t = INTRO;
  for (const c of CHAPTERS) {
    if (!present(c.key)) continue;
    const dur = c.key === "downtown" ? DOWNTOWN_FOR : CHAPTER_FOR;
    slots.push({ ...c, start: t, dur });
    t += dur;
  }
  return { slots, total: t + POP_FOR + FINALE };
}

/** The chapter whose turn it is at `t` (the last one stays up through the finale). */
export function slotAt(slots: Slot[], t: number): number {
  let i = -1;
  for (let k = 0; k < slots.length; k++) if (t >= slots[k].start) i = k;
  return i;
}

/**
 * When piece `rank` of `n` in a chapter starts: inside out, spread over the
 * first `SPREAD` of the chapter, with a little jitter from `seed` so a row of
 * identical things does not tick in like a metronome.
 */
export function pieceStart(slot: Slot, rank: number, n: number, seed: number): number {
  const u = n <= 1 ? 0 : rank / (n - 1);
  const jitter = (hash(seed) - 0.5) * 0.12 * slot.dur;
  return slot.start + Math.max(0, Math.min(slot.dur * SPREAD, u * slot.dur * SPREAD + jitter));
}

/** Scale for a popping piece: nothing, past full size, then settles. k in 0..1. */
export function popScale(k: number): number {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  // easeOutBack with a generous overshoot: "pop", not "grow".
  const c1 = 2.2;
  const c3 = c1 + 1;
  const x = k - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

/** Height above its place for a piece dropping in, with one small bounce. k in 0..1. */
export function dropLift(k: number, h: number): number {
  if (k <= 0) return h;
  if (k >= 1) return 0;
  const fall = 0.72;
  if (k < fall) {
    const u = k / fall;
    return h * (1 - u * u);
  }
  const u = (k - fall) / (1 - fall);
  return h * 0.06 * Math.sin(Math.PI * u);
}

/** How far a dropping piece starts above its place. */
export function dropHeight(size: number): number {
  return Math.min(140, 30 + size * 0.6);
}

/** Sink for a downtown tower: below ground, a touch above (the pop), then home. k in 0..1. */
export function riseSink(k: number, height: number): number {
  return (height + 2) * (1 - popScale(k));
}

/** "2026-12-05" -> "Dec 5". */
export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}`;
}

/** Deterministic 0..1 from an integer. */
export function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Where the whole city is, for the opening and closing shots. */
export const CITY_CENTER: [number, number, number] = [120, 0, -20];
export const CITY_RADIUS = 620;

/**
 * The camera: a slow orbit that leans toward whatever is being built. Given
 * the point to look at and how big it is, where the eye goes at time `t`.
 * Pure, so the shot never depends on the frame rate.
 */
export function orbitEye(t: number, look: [number, number, number], radius: number): [number, number, number] {
  const a = 0.6 + t * 0.045;
  const d = radius * 1.35 + 60;
  const h = radius * 0.7 + 45;
  return [look[0] + Math.sin(a) * d, look[1] + h, look[2] + Math.cos(a) * d];
}

/** The kiosk in Vibe Plaza where you watch it from. */
// The plaza's west edge, beside the arrival view rather than in it.
export const KIOSK: [number, number, number] = [-12.6, 0, 4.4];
/** How near the kiosk counts as at it. */
export const KIOSK_REACH = 4.2;
