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
 *
 * In December that makes a golden hour of about 70 minutes either side of
 * the real sunrise and sunset, which is what it looks like outside.
 *
 * God mode's sky button still wins: it writes an override with an `until`
 * into the shared `time_mode` row, and when that runs out the city eases
 * back onto the clock (`effectiveSky`).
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

export type ClockLook = "day" | "sunset" | "night";
export type SkyPick = "day" | "sunset" | "night" | "aurora";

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
  const look: ClockLook = sun.elevation > DAY_ABOVE ? "day" : sun.elevation >= NIGHT_BELOW ? "sunset" : "night";
  return { look, dawn: look === "sunset" && sun.morning, elevation: sun.elevation };
}

/** The cover art's four times of day, from the same sun. */
export function clockCover(ms: number = Date.now()): "sunrise" | "day" | "sunset" | "night" {
  const c = clockSky(ms);
  return c.look === "sunset" ? (c.dawn ? "sunrise" : "sunset") : c.look;
}

/** The next moment after `from` the sun crosses `deg` going up (rising) or down. */
export function nextCrossing(from: number, deg: number, rising: boolean): number | null {
  const step = 5 * 60 * 1000;
  let a = from;
  let ea = sunAt(a).elevation - deg;
  for (let i = 0; i < 12 * 24 * 2; i++) {
    const b = a + step;
    const eb = sunAt(b).elevation - deg;
    if (rising ? ea < 0 && eb >= 0 : ea > 0 && eb <= 0) {
      let lo = a;
      let hi = b;
      for (let k = 0; k < 20; k++) {
        const m = (lo + hi) / 2;
        const em = sunAt(m).elevation - deg;
        if (rising ? em < 0 : em > 0) lo = m;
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
  const v = (row ?? null) as { day?: boolean; look?: unknown; until?: unknown } | null;
  const until = typeof v?.until === "number" ? v.until : 0;
  if (v && until > ms) {
    const day = !!v.day;
    const wanted = parsePick(v.look);
    const look = wanted && isDayPick(wanted) === day ? wanted : day ? "day" : "night";
    return { look, dawn: false, source: "override", until };
  }
  const c = clockSky(ms);
  return { look: c.look, dawn: c.dawn, source: "clock", until: 0 };
}
