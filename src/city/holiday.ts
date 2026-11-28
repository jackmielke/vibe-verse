/**
 * Which holiday Vibe Island is dressed for, and whether the parade is out.
 *
 * One pill in the world controls (🎈 Holiday) opens a little menu: Off,
 * Thanksgiving or Christmas, and a Parade switch that only means anything
 * while one of them is on. Jack asked for both modes and the parade on
 * 2026-11-28 and does not like a crowded HUD, so it is one pill, not three.
 *
 * Everything here is pure and per device (localStorage), the way the
 * Thanksgiving switch always was. URL parameters win over both, for
 * screenshots and demo links:
 *
 * - `?holiday=christmas|thanksgiving|off`
 * - `?christmas`, `?thanksgiving` (and `=off`), the older spelling
 * - `?parade` / `?parade=off`
 */

export type Holiday = "off" | "thanksgiving" | "christmas";

export const HOLIDAYS: Record<Holiday, { label: string; emoji: string }> = {
  off: { label: "No holiday", emoji: "🎈" },
  thanksgiving: { label: "Thanksgiving", emoji: "🦃" },
  christmas: { label: "Christmas", emoji: "🎄" },
};

export const HOLIDAY_ORDER: Holiday[] = ["off", "thanksgiving", "christmas"];

const KEY = "city.holiday";
/** What the old Thanksgiving switch saved. Read so an old "off" still means off in November. */
const OLD_THANKS_KEY = "city.thanks";
const PARADE_KEY = "city.parade";

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null; // private window
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private window */
  }
};

/** The holiday the calendar says it is, if any. */
export function seasonFor(d: Date): Holiday {
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 10 && day >= 20) return "thanksgiving";
  if (m === 11) return "christmas";
  if (m === 0 && day <= 6) return "christmas"; // through Twelfth Night
  return "off";
}

const asHoliday = (v: string | null): Holiday | null =>
  v === "off" || v === "thanksgiving" || v === "christmas" ? v : null;

/** URL first, then this device's choice, then the calendar. */
export function loadHoliday(
  search = typeof window !== "undefined" ? window.location.search : "",
  now = new Date(),
  get: (k: string) => string | null = read,
): Holiday {
  const q = new URLSearchParams(search);
  const fromUrl = asHoliday(q.get("holiday"));
  if (fromUrl) return fromUrl;
  const flag = (k: string) => q.has(k) && q.get(k) !== "off" && q.get(k) !== "0";
  if (flag("christmas")) return "christmas";
  if (flag("thanksgiving")) return "thanksgiving";
  if (q.has("thanksgiving") || q.has("christmas")) return "off";
  const saved = asHoliday(get(KEY));
  if (saved) return saved;
  const season = seasonFor(now);
  // Somebody who switched Thanksgiving off before there was a menu meant it.
  if (season === "thanksgiving" && get(OLD_THANKS_KEY) === "off") return "off";
  return season;
}

export function saveHoliday(h: Holiday) {
  write(KEY, h);
}

export function loadParade(
  search = typeof window !== "undefined" ? window.location.search : "",
  get: (k: string) => string | null = read,
): boolean {
  const q = new URLSearchParams(search);
  if (q.has("parade")) return q.get("parade") !== "off" && q.get("parade") !== "0";
  return get(PARADE_KEY) === "on";
}

export function saveParade(on: boolean) {
  write(PARADE_KEY, on ? "on" : "off");
}
