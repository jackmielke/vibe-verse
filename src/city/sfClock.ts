/**
 * Vibe City keeps San Francisco's hours.
 *
 * Jack, Dec 5 2026: "the Vibe City changes from day to sun to sunrise and
 * sunset based on the time of day in San Francisco." So the sky follows the
 * real sun over the real city: where it is in SF's sky right now, worked out
 * from the clock, with no network and no time zone database. Every visitor
 * computes the same answer from UTC, which is what keeps the whole lobby on
 * one sky without a shared row ticking over four times a day.
 *
 *  - day      the sun is more than 6 degrees up
 *  - sunrise  the sun is between 6 degrees below and 6 degrees above the
 *             horizon, before solar noon (the city's Sunset look, lit from
 *             the east)
 *  - sunset   the same band, after solar noon (lit from the west, over the sea)
 *  - night    civil dusk is over
 *  - aurora   a quarter of every night, at a time picked at random for that
 *             night (seeded by its dusk, so every device picks the same)
 *
 * In December that makes a golden hour of about 70 minutes either side of
 * the real sunrise and sunset, which is what it looks like outside.
 *
 * God mode's sky button still wins for a while: it writes an override with
 * an `until` and an `at` into the shared `time_mode` row. It lets go after
 * 30 minutes, or sooner at the next real change (sunrise, the end of golden
 * hour, dusk, the aurora coming or going), whichever comes first, so the day
 * always turns at San Francisco's times (`effectiveSky`).
 *
 * Pure: no three, no DOM. The loading screen's mood and the cover art use it
 * too, so they always agree with the sky you are about to arrive in.
 */

export const SF_LAT = 37.7749;
export const SF_LON = -122.4194;
export const SF_TZ = "America/Los_Angeles";

/** Golden hour runs from NIGHT_BELOW to DAY_ABOVE degrees of sun elevation. */
export const DAY_ABOVE = 6;
export const NIGHT_BELOW = -6;
/** How long a God mode pick holds the sky before the clock takes it back. */
export const OVERRIDE_MS = 30 * 60 * 1000;

export type SkyPick = "day" | "sunset" | "night" | "aurora";
export type ClockLook = SkyPick;
/** Share of each night the aurora is out. */
export const AURORA_SHARE = 0.25;

export interface SunNow {
  /** Degrees above the horizon (negative below). */
  elevation: number;
  /** True before solar noon, so a low sun is a sunrise. */
  morning: boolean;
}

const RAD = Math.PI / 180;

/** Where the sun is in the sky over (lat, lon) at a moment. Accurate to well under a degree. */
export function sunAt(ms: number, lat = SF_LAT, lon = SF_LON): SunNow {
  const d = ms / 86400000 + 2440587.5 - 2451545.0; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD; // mean anomaly
  const q = 280.459 + 0.98564736 * d; // mean longitude, degrees
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const e = (23.439 - 0.00000036 * d) * RAD; // obliquity
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = 18.697374558 + 24.06570982441908 * d; // hours
  let ha = (gmst * 15 + lon) * RAD - ra; // hour angle
  ha = Math.atan2(Math.sin(ha), Math.cos(ha)); // -PI..PI
  const la = lat * RAD;
  const s = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha);
  return { elevation: Math.asin(Math.max(-1, Math.min(1, s))) / RAD, morning: ha < 0 };
}

export interface ClockSky {
  look: ClockLook;
  /** A low sun in the morning: the Sunset look, lit from the east. */
  dawn: boolean;
  elevation: number;
}

/** The look San Francisco's sky has at a moment. */
export function clockSky(ms: number = Date.now()): ClockSky {
  const sun = sunAt(ms);
  let look: ClockLook = sun.elevation > DAY_ABOVE ? "day" : sun.elevation >= NIGHT_BELOW ? "sunset" : "night";
  if (look === "night") {
    const w = auroraWindow(ms);
    if (w && ms >= w.start && ms < w.end) look = "aurora";
  }
  return { look, dawn: look === "sunset" && sun.morning, elevation: sun.elevation };
}

/** A small deterministic random number in [0, 1) from an integer. */
function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

let windowCache: { dusk: number; dawn: number; start: number; end: number } | null = null;

/**
 * Tonight's aurora: a quarter of the night (dusk to dawn, civil), starting
 * at a random point seeded by the night's dusk, so every visitor gets the
 * same show without anybody writing it down. Null outside the night.
 */
export function auroraWindow(ms: number): { start: number; end: number } | null {
  if (windowCache && ms >= windowCache.dusk && ms < windowCache.dawn) return windowCache;
  if (sunAt(ms).elevation >= NIGHT_BELOW) return null;
  const dusk = crossing(ms, NIGHT_BELOW, false, -1);
  const dawn = crossing(ms, NIGHT_BELOW, true, 1);
  if (dusk === null || dawn === null) return null;
  const len = dawn - dusk;
  const show = len * AURORA_SHARE;
  // Seeded by the dusk's hour, which every device finds within seconds.
  const start = dusk + hash01(Math.round(dusk / 3600000)) * (len - show);
  windowCache = { dusk, dawn, start, end: start + show };
  return windowCache;
}

/** When `clockSky` will next show something different (look or dawn), within `horizon` ms. */
export function nextClockChange(from: number, horizon = OVERRIDE_MS): number | null {
  const a = clockSky(from);
  const step = 60 * 1000;
  for (let t = from + step; t <= from + horizon; t += step) {
    const b = clockSky(t);
    if (b.look !== a.look || b.dawn !== a.dawn) return t;
  }
  return null;
}

/** The cover art's four times of day, from the same sun. */
export function clockCover(ms: number = Date.now()): "sunrise" | "day" | "sunset" | "night" {
  const c = clockSky(ms);
  return c.look === "sunset" ? (c.dawn ? "sunrise" : "sunset") : c.look === "aurora" ? "night" : c.look;
}

/** The next moment after `from` the sun crosses `deg` going up (rising) or down. */
export function nextCrossing(from: number, deg: number, rising: boolean): number | null {
  return crossing(from, deg, rising, 1);
}

/**
 * The nearest crossing of `deg` going up or down, searching forward (dir 1)
 * or back (dir -1) from `from`, up to two days.
 */
function crossing(from: number, deg: number, rising: boolean, dir: 1 | -1): number | null {
  // Searching back for a rising crossing is searching forward in reverse time
  // for a falling one: flip the sense so the test below reads the same.
  const up = dir === 1 ? rising : !rising;
  const step = dir * 5 * 60 * 1000;
  let a = from;
  let ea = sunAt(a).elevation - deg;
  for (let i = 0; i < 12 * 24 * 2; i++) {
    const b = a + step;
    const eb = sunAt(b).elevation - deg;
    if (up ? ea < 0 && eb >= 0 : ea > 0 && eb <= 0) {
      let lo = a;
      let hi = b;
      for (let k = 0; k < 20; k++) {
        const m = (lo + hi) / 2;
        const em = sunAt(m).elevation - deg;
        if (up ? em < 0 : em > 0) lo = m;
        else hi = m;
      }
      return hi;
    }
    a = b;
    ea = eb;
  }
  return null;
}

/** "4:51 PM", in San Francisco's time. */
export function sfTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: SF_TZ, hour: "numeric", minute: "2-digit" }).format(ms);
  } catch {
    return new Date(ms).toISOString().slice(11, 16) + " UTC";
  }
}

/** The next sunrise and sunset in SF (the disk's top edge, with refraction). */
export function sunTimes(from: number = Date.now()): { sunrise: number | null; sunset: number | null } {
  return { sunrise: nextCrossing(from, -0.833, true), sunset: nextCrossing(from, -0.833, false) };
}

export interface EffectiveSky {
  look: SkyPick;
  dawn: boolean;
  /** "clock" follows SF; "override" is a God mode pick still holding. */
  source: "clock" | "override";
  /** When the override lets go (ms), 0 on the clock. */
  until: number;
}

const parsePick = (v: unknown): SkyPick | null =>
  v === "day" || v === "sunset" || v === "night" || v === "aurora" ? v : null;
const isDayPick = (l: SkyPick) => l === "day" || l === "sunset";

/**
 * What the sky shows, given the shared `time_mode` row. A row is an override
 * only while it carries an `until` in the future; older rows (written before
 * the clock, which had no `until`) and expired ones mean the clock.
 */
export function effectiveSky(row: unknown, ms: number = Date.now()): EffectiveSky {
  const v = (row ?? null) as { day?: boolean; look?: unknown; until?: unknown; at?: unknown } | null;
  let until = typeof v?.until === "number" ? v.until : 0;
  // The day still turns on time: a pick lets go at the first real change after it was made.
  if (until > ms && typeof v?.at === "number") until = holdUntil(v.at, until);
  if (v && until > ms) {
    const day = !!v.day;
    const wanted = parsePick(v.look);
    const look = wanted && isDayPick(wanted) === day ? wanted : day ? "day" : "night";
    return { look, dawn: false, source: "override", until };
  }
  const c = clockSky(ms);
  return { look: c.look, dawn: c.dawn, source: "clock", until: 0 };
}

/**
 * When a pick made at `at` should let go: `until` (at most 30 minutes on), or
 * the next real change of San Francisco's sky after `at`, whichever is first.
 */
export function holdUntil(at: number, until: number = at + OVERRIDE_MS): number {
  const change = nextClockChange(at, Math.max(0, until - at));
  return change !== null && change < until ? change : until;
}
