/**
 * Today in the Vibe Verse, for Vibe FM's news and the studio board.
 *
 * Reads the same anonymous tallies the admin Daily tab does
 * (`vibe_daily_counts`, one row per day, world and event: sums only, no
 * players). Nothing here can say who did anything, because the table cannot.
 */
import { fetchDailyCounts, type DailyCount } from "@/lib/activity";
import { hasLine, type LineId } from "./lines";

export type Bucket = "none" | "few" | "dozens" | "hundreds" | "thousands";

export function bucket(n: number): Bucket {
  if (!(n > 0)) return "none";
  if (n < 10) return "few";
  if (n < 100) return "dozens";
  if (n < 1000) return "hundreds";
  return "thousands";
}

export interface Today {
  day: string;
  visits: number;
  guests: number;
  crashes: number;
  explosions: number;
  jetCrashes: number;
  landings: number;
  races: number;
  wishes: number;
  /** World key with the most visits today, if any. */
  busiest: string | null;
  /** Visits per world, most first. */
  worlds: Array<{ key: string; n: number }>;
  /** False when the numbers could not be fetched (offline, blocked). */
  live: boolean;
}

export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

export function summarise(rows: DailyCount[], day: string, live = true): Today {
  const sum = (event: string, world?: string) =>
    rows.filter((r) => r.day === day && r.event === event && (!world || r.world_key === world)).reduce((a, r) => a + Number(r.n || 0), 0);
  const per = new Map<string, number>();
  for (const r of rows) if (r.day === day && r.event === "visit") per.set(r.world_key, (per.get(r.world_key) ?? 0) + Number(r.n || 0));
  const worlds = [...per].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n);
  return {
    day,
    visits: sum("visit"),
    guests: sum("new_guest"),
    crashes: sum("car_crash"),
    explosions: sum("car_explode"),
    jetCrashes: sum("jet_crash") + sum("jet_splash"),
    landings: sum("jet_landing"),
    races: sum("kart_race"),
    wishes: sum("wish"),
    busiest: worlds[0]?.key ?? null,
    worlds,
    live,
  };
}

/** Pick the bucket line for one tally, falling back to the nearest bucket that was recorded. */
function pick(prefix: string, n: number): LineId | null {
  const order: Bucket[] = ["thousands", "hundreds", "dozens", "few"];
  const b = bucket(n);
  if (b === "none") return null;
  for (const k of order.slice(order.indexOf(b))) {
    const id = `${prefix}-${k}`;
    if (hasLine(id)) return id;
  }
  return null;
}

/**
 * The Daily Vibe: an intro, up to `max` stories (the biggest numbers first,
 * crashes always welcome), and a sign-off. Pure, so it can be tested.
 */
export function newsLines(t: Today, opts: { max?: number; variant?: number } = {}): LineId[] {
  const max = opts.max ?? 4;
  const v = opts.variant ?? 0;
  const intro: LineId = v % 2 ? "news-in2" : "news-in";
  const outro: LineId = v % 2 ? "news-out2" : "news-out";
  const stories: Array<{ id: LineId; weight: number }> = [];
  const add = (prefix: string, n: number, bias = 1) => {
    const id = pick(prefix, n);
    if (id) stories.push({ id, weight: Math.log10(n + 1) * bias });
  };
  add("visit", t.visits, 1.2);
  add("guest", t.guests, 1.1);
  add("crash", t.crashes, 1.4);
  add("boom", t.explosions, 1.3);
  add("jet", t.jetCrashes, 1.2);
  add("land", t.landings, 1);
  add("kart", t.races, 1.1);
  add("wish", t.wishes, 1.1);
  if (!stories.length) return [intro, "news-quiet"];
  stories.sort((a, b) => b.weight - a.weight);
  const out: LineId[] = [intro, ...stories.slice(0, max).map((s) => s.id)];
  const busy = t.busiest ? `busy-${t.busiest}` : "";
  if (busy && hasLine(busy) && t.worlds.length > 1) out.push(busy);
  // A crash-free news ends on the anonymous sign-off; the joke needs crashes.
  out.push(t.crashes > 0 || t.explosions > 0 ? outro : "news-out2");
  return out;
}

let cache: { at: number; today: Today } | null = null;
let inflight: Promise<Today> | null = null;

/** Today's numbers, at most once a minute across the whole app. */
export function fetchToday(force = false): Promise<Today> {
  const now = Date.now();
  if (!force && cache && now - cache.at < 60_000 && cache.today.day === utcDay()) return Promise.resolve(cache.today);
  if (inflight) return inflight;
  const day = utcDay();
  inflight = fetchDailyCounts(day, day)
    .then((rows) => summarise(rows, day, true))
    .catch(() => cache?.today ?? summarise([], day, false))
    .then((today) => {
      cache = { at: Date.now(), today };
      inflight = null;
      return today;
    });
  return inflight;
}

/** Last fetched numbers without waiting, for a frame loop. */
export const lastToday = () => cache?.today ?? null;
