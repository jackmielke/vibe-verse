/**
 * The Daily tab's activity log, fed from inside the worlds.
 *
 * Anonymous the same way `worldStats.ts` is: `countActivity("city",
 * "car_crash")` adds one to a tally in memory, the tally is sent as "+3 car
 * crashes in city today" about every 30 seconds, and nothing is remembered
 * about who. Every call is a plain fetch with the anon key, so a signed-in
 * player's token never rides along.
 *
 * Guest numbers: the first time a device shows up it asks for the next number
 * and keeps it in its own localStorage. It is never sent back with anything.
 */
import { trackingEnabled } from "./worldStats";

const URL_BASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const ANON = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Mirrors the allowlist in `vibe_count`; anything else is dropped there too. */
export type ActivityEvent = "visit" | "car_crash" | "car_explode" | "jet_crash" | "jet_splash" | "jet_landing" | "kart_race" | "wish";

const GUEST_KEY = "vv.guest";
const pending = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | null = null;

function rpc(fn: string, body: Record<string, unknown>, keepalive = false): Promise<Response> | null {
  if (!URL_BASE || !ANON) return null;
  return fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: ANON, authorization: `Bearer ${ANON}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive,
  });
}

export function flushActivity(keepalive = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  for (const [k, n] of pending) {
    const [world, event] = k.split("|");
    rpc("vibe_count", { p_world: world, p_event: event, p_n: n }, keepalive)?.catch(() => {});
  }
  pending.clear();
}

export function countActivity(world: string, event: ActivityEvent, n = 1) {
  if (!trackingEnabled() || n <= 0) return;
  const k = `${world}|${event}`;
  pending.set(k, (pending.get(k) ?? 0) + n);
  if (!timer) timer = setTimeout(() => flushActivity(), 30_000);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flushActivity(true));
}

/** This device's guest number, if it has one yet. */
export function guestNumber(): number | null {
  try {
    const v = Number(localStorage.getItem(GUEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

let claiming = false;
/** Ask for a guest number once per device. Safe to call on every page load. */
export async function claimGuestNumber(): Promise<number | null> {
  const have = guestNumber();
  if (have || claiming || !trackingEnabled()) return have;
  try {
    if (localStorage.getItem(GUEST_KEY) === "pending") return null;
    localStorage.setItem(GUEST_KEY, "pending");
  } catch {
    return null; // no storage: we would hand this device a new number every visit
  }
  claiming = true;
  try {
    const r = await rpc("vibe_new_guest", {});
    if (!r || !r.ok) throw new Error(String(r?.status));
    const g = Number(await r.json());
    if (!(g > 0)) throw new Error("bad guest number");
    localStorage.setItem(GUEST_KEY, String(g));
    return g;
  } catch {
    try {
      localStorage.removeItem(GUEST_KEY);
    } catch {
      /* ignore */
    }
    return null;
  } finally {
    claiming = false;
  }
}

export interface DailyCount {
  day: string;
  world_key: string;
  event: string;
  n: number;
}

export async function fetchDailyCounts(fromDay: string, toDay: string): Promise<DailyCount[]> {
  if (!URL_BASE || !ANON) return [];
  const res = await fetch(
    `${URL_BASE}/rest/v1/vibe_daily_counts?select=*&day=gte.${fromDay}&day=lte.${toDay}`,
    { headers: { apikey: ANON, authorization: `Bearer ${ANON}` } },
  );
  if (!res.ok) throw new Error(`vibe_daily_counts ${res.status}`);
  return (await res.json()) as DailyCount[];
}

export async function fetchDailyReport(day: string): Promise<{ summary: string; model: string | null } | null> {
  if (!URL_BASE || !ANON) return null;
  const res = await fetch(`${URL_BASE}/rest/v1/vibe_daily_reports?select=summary,model&day=eq.${day}`, {
    headers: { apikey: ANON, authorization: `Bearer ${ANON}` },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as { summary: string; model: string | null }[];
  return rows[0] ?? null;
}
