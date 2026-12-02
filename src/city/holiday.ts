/**
 * Which holiday Vibe Island is dressed for, and whether the parade is out.
 *
 * God mode has a Holiday section (Off, Thanksgiving, Christmas) and a Parade
 * switch that only means anything while one of them is on.
 *
 * **It is the same for everybody.** This used to be a per-device choice kept
 * in localStorage, so a player who had once picked "Off" walked a green city
 * while the stranger beside them walked a snowed-in one (Dec 2 2026). Now the
 * choice is a row in `world_settings` (key `holiday`) that every client reads
 * and subscribes to, exactly like the sky; with no row it is the calendar, in
 * UTC so two time zones never disagree about which day it is.
 *
 * URL parameters still win, for screenshots and demo links:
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

/** The holiday the calendar says it is, if any. UTC, so everybody agrees. */
export function seasonFor(d: Date): Holiday {
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  if (m === 10 && day >= 20) return "thanksgiving";
  if (m === 11) return "christmas";
  if (m === 0 && day <= 6) return "christmas"; // through Twelfth Night
  return "off";
}

const asHoliday = (v: unknown): Holiday | null =>
  v === "off" || v === "thanksgiving" || v === "christmas" ? v : null;

/** What the shared `world_settings` row holds. `auto` means the calendar. */
export type SharedHoliday = { holiday: Holiday | "auto"; parade: boolean };

export function parseSharedHoliday(value: unknown): SharedHoliday | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { holiday?: unknown; parade?: unknown };
  const holiday = v.holiday === "auto" ? "auto" : asHoliday(v.holiday);
  if (!holiday) return null;
  return { holiday, parade: v.parade === true };
}

function holidayFromUrl(search: string): Holiday | null {
  const q = new URLSearchParams(search);
  const fromUrl = asHoliday(q.get("holiday"));
  if (fromUrl) return fromUrl;
  const flag = (k: string) => q.has(k) && q.get(k) !== "off" && q.get(k) !== "0";
  if (flag("christmas")) return "christmas";
  if (flag("thanksgiving")) return "thanksgiving";
  if (q.has("thanksgiving") || q.has("christmas")) return "off";
  return null;
}

/** True when the URL pins the holiday or the parade, so the shared row is ignored. */
export function holidayPinned(search = typeof window !== "undefined" ? window.location.search : ""): boolean {
  const q = new URLSearchParams(search);
  return holidayFromUrl(search) !== null || q.has("parade");
}

/** URL first, then the world's shared choice, then the calendar. */
export function loadHoliday(
  search = typeof window !== "undefined" ? window.location.search : "",
  now = new Date(),
  shared: SharedHoliday | null = null,
): Holiday {
  const fromUrl = holidayFromUrl(search);
  if (fromUrl) return fromUrl;
  if (shared && shared.holiday !== "auto") return shared.holiday;
  return seasonFor(now);
}

export function loadParade(
  search = typeof window !== "undefined" ? window.location.search : "",
  shared: SharedHoliday | null = null,
): boolean {
  const q = new URLSearchParams(search);
  if (q.has("parade")) return q.get("parade") !== "off" && q.get("parade") !== "0";
  return shared?.parade ?? false;
}
