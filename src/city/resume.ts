/**
 * Coming back after a surprise reload.
 *
 * Phones reload a heavy tab on their own: iOS kills it for memory (switching
 * apps, a long session), and a stale chunk after a deploy used to reload the
 * page too. Either way the player lands on the loading screen and then the
 * character picker, as if they had just arrived, and has to walk back from the
 * plaza. Jack (Dec 18 2026): "it just refreshes and takes us out to the Vibe
 * City loading screen".
 *
 * So while you are in the city this tab keeps a note in sessionStorage (it
 * lives exactly as long as the tab, and survives a reload of it): a heartbeat,
 * and the last ordinary spot you stood on (on the ground, outdoors, not in a
 * ride). If the page comes back within a few minutes of the last heartbeat it
 * skips the picker, keeps your character and puts you back on that spot.
 *
 * Leaving the city on purpose (another route in the app) clears the note, and
 * closing the tab throws sessionStorage away, so a fresh visit still gets the
 * picker.
 *
 * A copy also goes to localStorage, read only within a much shorter window:
 * the iOS app's web view (and Safari, sometimes) restarts a killed page
 * without its sessionStorage, and that restart is exactly the case to catch.
 */

const KEY = "city.resume.v1";

/** How long after the last heartbeat a reload still counts as a bounce. */
export const RESUME_WINDOW_MS = 10 * 60_000;
/** The same, for the localStorage copy (it outlives the tab, so keep it short). */
export const RESUME_LOCAL_WINDOW_MS = 3 * 60_000;

export interface ResumeNote {
  /** Last heartbeat, ms since the epoch. */
  t: number;
  /** The last ordinary spot, if there was one. */
  x?: number;
  y?: number;
  z?: number;
}

/** Query params that already say where to be or what to show; they win. */
const EXPLICIT = ["spawn", "fresh", "pick", "entry", "near", "returning", "loader", "world"];

/**
 * The note to resume from, or null when this load should start as usual.
 * `?resume=0` turns it off, `?resume` turns it on under a test browser (where
 * it is otherwise off, so scripts open on the picker as they always have).
 */
export function readResume(search: string, now: number = Date.now(), webdriver = false): ResumeNote | null {
  const q = new URLSearchParams(search);
  if (q.get("resume") === "0") return null;
  if (webdriver && !q.has("resume")) return null;
  if (EXPLICIT.some((k) => q.has(k))) return null;
  const fresh = (n: ResumeNote | null, windowMs: number): n is ResumeNote =>
    !!n && typeof n.t === "number" && Number.isFinite(n.t) && now - n.t <= windowMs && now >= n.t - 60_000;
  let note: ResumeNote | null = null;
  try {
    const s = parse(sessionStorage.getItem(KEY));
    const l = parse(localStorage.getItem(KEY));
    note = fresh(s, RESUME_WINDOW_MS) ? s : fresh(l, RESUME_LOCAL_WINDOW_MS) ? l : null;
  } catch {
    return null;
  }
  if (!note) return null;
  const spot = [note.x, note.y, note.z].every((v) => typeof v === "number" && Number.isFinite(v));
  return spot ? { t: note.t, x: note.x, y: note.y, z: note.z } : { t: note.t };
}

/** Heartbeat; pass a spot when the player is standing somewhere ordinary. */
export function markResume(spot?: { x: number; y: number; z: number }, now: number = Date.now()): void {
  try {
    const prev = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as ResumeNote | null;
    const next: ResumeNote = spot
      ? { t: now, x: round(spot.x), y: round(spot.y), z: round(spot.z) }
      : { ...(prev ?? {}), t: now };
    const raw = JSON.stringify(next);
    sessionStorage.setItem(KEY, raw);
    localStorage.setItem(KEY, raw);
  } catch {
    /* private mode: a reload simply starts over */
  }
}

/** Leaving on purpose. */
export function clearResume(): void {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

const round = (v: number) => Math.round(v * 100) / 100;

function parse(raw: string | null): ResumeNote | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ResumeNote;
  } catch {
    return null;
  }
}
