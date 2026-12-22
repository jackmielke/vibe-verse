/**
 * God mode's weather, shared by everybody in Vibe City.
 *
 * It used to be this device only, so one player could summon a blizzard and
 * be the only person standing in it. Now it is a `world_settings` row (key
 * `weather`) like the sky and the holiday, read on arrival and subscribed to.
 *
 * Weather wears off: a storm somebody summoned at midnight should not still be
 * raining on the lobby next week, so the row carries `until` and anything past
 * it reads as clear.
 */
import type { WeatherKind } from "@/components/city/weather";

/**
 * How long summoned weather lasts for the whole world. An hour (it was 20
 * minutes): long enough that it still feels like your pick when friends
 * arrive, short enough that a storm does not rain on tomorrow's visitors.
 */
export const WEATHER_HOLD_MS = 60 * 60 * 1000;

const KINDS: WeatherKind[] = ["clear", "rain", "snow", "storm", "fog", "snacks"];

export type SharedWeather = { kind: WeatherKind; until: number };

export function sharedWeatherRow(kind: WeatherKind, now = Date.now()): SharedWeather {
  return { kind, until: kind === "clear" ? 0 : now + WEATHER_HOLD_MS };
}

/** What a row means right now. Anything unknown or expired is clear. */
export function weatherFromRow(value: unknown, now = Date.now()): WeatherKind {
  if (!value || typeof value !== "object") return "clear";
  const v = value as { kind?: unknown; until?: unknown };
  const kind = KINDS.find((k) => k === v.kind);
  if (!kind || kind === "clear") return "clear";
  return typeof v.until === "number" && v.until > now ? kind : "clear";
}

/** Milliseconds until a row's weather wears off, or null if it never will. */
export function weatherExpiresIn(value: unknown, now = Date.now()): number | null {
  if (weatherFromRow(value, now) === "clear") return null;
  return (value as { until: number }).until - now;
}
