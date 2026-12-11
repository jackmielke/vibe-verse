import { useEffect, useState } from "react";

/**
 * The Daily: one short film per day about what changed in the Vibe Verse,
 * narrated by Vibey. Each episode is one JSON file in `./daily/` plus its
 * video and poster in `public/daily/`, so adding a day is two files and
 * nothing to register.
 *
 * Shown in two places, and never by itself:
 *   - a fresh unwatched episode lights the unread dot on New (`useUnwatchedDaily`);
 *     opening What's New plays it at the top of the list and clears the dot;
 *   - above that day's updates in What's New, so the changelog is a timeline
 *     of films you can scroll back through.
 * `/?daily` on the front page is the only way the film opens over the page.
 *
 * Making one: `scripts/daily/README.md`.
 */

export interface DailyEpisode {
  /** YYYY-MM-DD, the day it covers. Also the id. */
  date: string;
  title: string;
  /** "/daily/2026-12-03.mp4" */
  video: string;
  poster: string;
  /** Who is talking, shown under the title. */
  narrator?: string;
  /** Seconds, for the label. */
  seconds?: number;
  /** The write-up: a few short plain paragraphs. */
  writeup: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FILES = import.meta.glob<{ default: Partial<DailyEpisode> }>("./daily/*.json", { eager: true });

export function toEpisode(raw: Partial<DailyEpisode> | undefined): DailyEpisode | null {
  if (!raw || typeof raw.date !== "string" || !DATE.test(raw.date)) return null;
  if (typeof raw.title !== "string" || !raw.title.trim()) return null;
  if (typeof raw.video !== "string" || typeof raw.poster !== "string") return null;
  return {
    date: raw.date,
    title: raw.title.trim(),
    video: raw.video,
    poster: raw.poster,
    narrator: raw.narrator,
    seconds: typeof raw.seconds === "number" ? raw.seconds : undefined,
    writeup: Array.isArray(raw.writeup) ? raw.writeup.map(String).filter(Boolean) : [],
  };
}

/** Newest first. */
export const DAILY: DailyEpisode[] = Object.values(FILES)
  .map((m) => toEpisode((m as { default?: Partial<DailyEpisode> }).default ?? (m as Partial<DailyEpisode>)))
  .filter((e): e is DailyEpisode => e !== null)
  .sort((a, b) => (a.date < b.date ? 1 : -1));

export function episodeFor(date: string): DailyEpisode | undefined {
  return DAILY.find((e) => e.date === date);
}

/* --------------------------------------------------------- once a day */

const SHOWN = "vibe.daily.shown"; // local date the popup last appeared
const WATCHED = "vibe.daily.watched"; // newest episode date this device has seen

/** Today as YYYY-MM-DD in the visitor's own timezone. */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function daysBetween(a: string, b: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/**
 * Which episode is still news on this device, if any. Pure, so it is tested:
 * each episode at most once per device, and only while it is news (three
 * days). This lights the unread dot. It does not open a modal. There is no
 * once-per-day gate: a film that ships in the afternoon must still reach
 * somebody who already saw yesterday's that morning (Jack, Dec 4). `shownOn`
 * is kept for the signature only.
 */
export function pickDaily(
  list: DailyEpisode[],
  today: string,
  shownOn: string | null,
  watched: string | null,
): DailyEpisode | null {
  const ep = list[0];
  if (!ep) return null;
  void shownOn;
  if (watched && watched >= ep.date) return null;
  const age = daysBetween(ep.date, today);
  if (age < -1 || age > 3) return null;
  return ep;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode: they may see it again tomorrow, which is fine */
  }
}

export function dailyToShow(): DailyEpisode | null {
  return pickDaily(DAILY, localDay(), read(SHOWN), read(WATCHED));
}

const SEEN = "vibe:daily-seen";

export function markDailyShown(ep: DailyEpisode): void {
  write(SHOWN, localDay());
  const w = read(WATCHED);
  if (!w || w < ep.date) write(WATCHED, ep.date);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SEEN));
}

/**
 * The film opens over the page only when the URL asks (`?daily`).
 * Arriving at `/` never does.
 */
export function wantsDailyPopup(search: string): boolean {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).has("daily");
}

/** The fresh film this device has not watched yet, if it is still news. */
export function useUnwatchedDaily(): DailyEpisode | null {
  const [ep, setEp] = useState<DailyEpisode | null>(() => (typeof window === "undefined" ? null : dailyToShow()));
  useEffect(() => {
    const on = () => setEp(dailyToShow());
    window.addEventListener(SEEN, on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener(SEEN, on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return ep;
}

/** "Today", "Yesterday" or the weekday, for the film's heading. */
export function dayLabel(date: string, today = localDay()): string {
  const age = daysBetween(date, today);
  if (age <= 0) return "Today";
  if (age === 1) return "Yesterday";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long" });
}
