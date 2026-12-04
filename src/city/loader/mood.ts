/**
 * What Vibe City looks like right now, known before the city has loaded.
 *
 * The loading screen sits behind a blurred picture of the city that sharpens
 * as it loads, and that picture should be the sky you are about to arrive in:
 * a snowy sunset if the lobby is having a snowy sunset. The sky and the
 * weather are shared `world_settings` rows (`time_mode`, `weather`), so one
 * tiny query answers it long before the 15,000-line city chunk has arrived.
 *
 * This file must stay light: it is imported by the app shell's route fallback,
 * so no three.js, nothing from City.tsx. `sky.ts` imports three, which is why
 * the look parsing is repeated here rather than imported.
 */
import { supabase } from "@/integrations/supabase/client";
import { weatherFromRow } from "@/city/sharedWeather";
import day from "@/assets/city-loader/day.jpg";
import daySnow from "@/assets/city-loader/day-snow.jpg";
import sunset from "@/assets/city-loader/sunset.jpg";
import sunsetSnow from "@/assets/city-loader/sunset-snow.jpg";
import night from "@/assets/city-loader/night.jpg";
import nightSnow from "@/assets/city-loader/night-snow.jpg";
import aurora from "@/assets/city-loader/aurora.jpg";
import auroraSnow from "@/assets/city-loader/aurora-snow.jpg";
import { TINY } from "./tiny";

export type LoaderLook = "day" | "sunset" | "night" | "aurora";
export type LoaderWeather = "clear" | "rain" | "snow" | "storm";
export interface CityMood {
  look: LoaderLook;
  weather: LoaderWeather;
}

const MOOD_KEY = "city.mood";
const FRAME_KEY = "city.lastFrame";
/** A remembered frame older than this is a different evening; use a still. */
const FRAME_MAX_AGE_MS = 6 * 60 * 60 * 1000;

const STILLS: Record<LoaderLook, { clear: string; snow: string }> = {
  day: { clear: day, snow: daySnow },
  sunset: { clear: sunset, snow: sunsetSnow },
  night: { clear: night, snow: nightSnow },
  aurora: { clear: aurora, snow: auroraSnow },
};

const isDay = (l: LoaderLook) => l === "day" || l === "sunset";

export function parseLoaderLook(v: unknown): LoaderLook | null {
  return v === "day" || v === "sunset" || v === "night" || v === "aurora" ? v : null;
}

/** The same reading City.tsx makes of the `time_mode` row. */
export function lookFromRow(value: unknown): LoaderLook {
  const v = (value ?? null) as { day?: boolean; look?: unknown } | null;
  const day = !!v?.day;
  const wanted = parseLoaderLook(v?.look);
  if (wanted && isDay(wanted) === day) return wanted;
  return day ? "day" : "night";
}

export function moodFromRows(rows: Array<{ key: string; value: unknown }>, now = Date.now()): CityMood {
  let look: LoaderLook = "night";
  let weather: LoaderWeather = "clear";
  for (const r of rows) {
    if (r.key === "time_mode") look = lookFromRow(r.value);
    if (r.key === "weather") weather = weatherFromRow(r.value, now);
  }
  return { look, weather };
}

/** `?sky=` pins the city's look for a demo, so it pins the loader's too. */
function pinnedLook(): LoaderLook | null {
  if (typeof window === "undefined") return null;
  return parseLoaderLook(new URLSearchParams(window.location.search).get("sky"));
}

export function cachedMood(): CityMood | null {
  const pin = pinnedLook();
  try {
    const v = JSON.parse(localStorage.getItem(MOOD_KEY) ?? "null") as CityMood | null;
    if (!v || !parseLoaderLook(v.look)) return pin ? { look: pin, weather: "clear" } : null;
    return pin ? { ...v, look: pin } : v;
  } catch {
    return pin ? { look: pin, weather: "clear" } : null;
  }
}

/** Ask the world what it looks like. Null if it does not answer in time. */
export async function fetchMood(timeoutMs = 1500): Promise<CityMood | null> {
  const query = supabase
    .from("world_settings")
    .select("key, value")
    .in("key", ["time_mode", "weather"])
    .then(({ data, error }) => (error || !data ? null : moodFromRows(data)));
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), timeoutMs));
  let mood: CityMood | null = null;
  try {
    mood = await Promise.race([query, timeout]);
  } catch {
    mood = null;
  }
  if (mood) {
    try {
      localStorage.setItem(MOOD_KEY, JSON.stringify(mood));
    } catch {
      /* private mode */
    }
  }
  const pin = pinnedLook();
  if (pin) return { ...(mood ?? { weather: "clear" }), look: pin };
  return mood;
}

/** Snow has its own stills; rain and storms reuse the clear sky under a rain veil. */
export function stillFor(mood: CityMood): string {
  const s = STILLS[mood.look] ?? STILLS.night;
  return mood.weather === "snow" ? s.snow : s.clear;
}

/**
 * The last frame this device saw of the city, if it was taken under the same
 * sky and the same kind of weather. Coming back then opens on where you left.
 */
export function lastFrameFor(mood: CityMood, now = Date.now()): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(FRAME_KEY) ?? "null") as
      | { url: string; look: LoaderLook; snow: boolean; at: number }
      | null;
    if (!v || typeof v.url !== "string" || !v.url.startsWith("data:image/")) return null;
    if (now - v.at > FRAME_MAX_AGE_MS) return null;
    if (v.look !== mood.look || v.snow !== (mood.weather === "snow")) return null;
    return v.url;
  } catch {
    return null;
  }
}

export function saveLastFrame(url: string, look: string, weather: string): void {
  const l = parseLoaderLook(look);
  if (!l) return;
  try {
    localStorage.setItem(FRAME_KEY, JSON.stringify({ url, look: l, snow: weather === "snow", at: Date.now() }));
  } catch {
    /* quota or private mode: the stills still work */
  }
}

/** The picture to sit behind: your own last frame, else the matching still. */
export function pictureFor(mood: CityMood): string {
  return lastFrameFor(mood) ?? stillFor(mood);
}

/** The inlined 40 px version of the matching still: there on the first paint. */
export function tinyFor(mood: CityMood): string {
  const look = STILLS[mood.look] ? mood.look : "night";
  return TINY[mood.weather === "snow" ? `${look}-snow` : look] ?? TINY.night;
}
