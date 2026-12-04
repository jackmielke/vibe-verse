/**
 * Toasts for Vibe City, one at a time, and none in the first moments.
 *
 * Arriving used to be loud: a Snow War banner, a ride prompt and a toast or
 * two all landed in the same second (Jack, Dec 4, on a phone). This wraps
 * sonner's `toast` with the same call shapes so City and its HUDs can swap
 * the import and nothing else:
 *
 * - `hushToasts(ms)` holds everything for a stretch after arrival. What
 *   piles up meanwhile is trimmed to the newest few and anything that went
 *   stale is dropped, so a quiet start does not end in a burst.
 * - After that only one toast is on screen at a time; the next waits until
 *   the current one closes, then a short breath.
 * - A toast that updates one already showing (same `id`), `loading` and
 *   `promise` go straight through, because they answer something the
 *   player just did and are already on screen.
 */
import { toast as sonner, type ExternalToast } from "sonner";

type Id = string | number;
type Kind = "default" | "success" | "error" | "info" | "warning" | "message";
type Title = Parameters<typeof sonner>[0];

interface Pending {
  kind: Kind;
  title: Title;
  opts: ExternalToast & { id: Id };
  at: number;
}

/** Keep at most this many waiting; older ones are dropped. */
const MAX_WAITING = 3;
/** A toast that waited longer than this is old news. */
const STALE_MS = 25_000;
/** Pause between one toast closing and the next appearing. */
const GAP_MS = 700;

let hushUntil = 0;
let current: Id | null = null;
let currentGuard: ReturnType<typeof setTimeout> | null = null;
let queue: Pending[] = [];
let pump: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function schedule(ms: number) {
  if (pump) clearTimeout(pump);
  pump = null;
  // Held until somebody calls hushToasts again with a real length.
  if (!Number.isFinite(ms)) return;
  pump = setTimeout(() => {
    pump = null;
    next();
  }, Math.max(0, ms));
}

function next() {
  if (current !== null) return;
  const t = now();
  if (t < hushUntil) return schedule(hushUntil - t);
  queue = queue.filter((p) => t - p.at < STALE_MS);
  const p = queue.shift();
  if (p) show(p);
}

function closed(id: Id) {
  if (current !== id) return;
  current = null;
  if (currentGuard) clearTimeout(currentGuard);
  currentGuard = null;
  schedule(GAP_MS);
}

function show(p: Pending) {
  const { onAutoClose, onDismiss } = p.opts;
  current = p.opts.id;
  const opts: ExternalToast = {
    ...p.opts,
    onAutoClose: (t) => {
      closed(p.opts.id);
      onAutoClose?.(t);
    },
    onDismiss: (t) => {
      closed(p.opts.id);
      onDismiss?.(t);
    },
  };
  const fn = p.kind === "default" ? sonner : sonner[p.kind];
  fn(p.title as never, opts);
  // A toast that never reports closing (an infinite one, or one replaced
  // under the same id) must not hold the line forever.
  const d = p.opts.duration;
  if (currentGuard) clearTimeout(currentGuard);
  currentGuard = setTimeout(() => closed(p.opts.id), (d && Number.isFinite(d) ? d : 4000) + 8000);
}

function post(kind: Kind, title: Title, opts?: ExternalToast): Id {
  const id = opts?.id ?? `city-${++seq}`;
  // Updating the toast on screen: do it in place.
  if (current !== null && id === current) {
    const fn = kind === "default" ? sonner : sonner[kind];
    return fn(title as never, { ...opts, id });
  }
  // Same id already waiting: the newer words replace it.
  queue = queue.filter((p) => p.opts.id !== id);
  queue.push({ kind, title, opts: { ...opts, id }, at: now() });
  if (queue.length > MAX_WAITING) queue = queue.slice(-MAX_WAITING);
  next();
  return id;
}

/**
 * Hold every toast until `ms` from now (the quiet first moments in the
 * city). `Infinity` holds until the next call; a later call replaces the
 * hold rather than adding to it.
 */
export function hushToasts(ms: number) {
  hushUntil = now() + ms;
  if (queue.length) schedule(hushUntil - now());
}

/** Forget everything waiting, for leaving the city. */
export function resetToasts() {
  queue = [];
  hushUntil = 0;
  current = null;
  if (pump) clearTimeout(pump);
  if (currentGuard) clearTimeout(currentGuard);
  pump = currentGuard = null;
}

const base = (title: Title, opts?: ExternalToast) => post("default", title, opts);

export const toast = Object.assign(base, {
  success: (title: Title, opts?: ExternalToast) => post("success", title, opts),
  error: (title: Title, opts?: ExternalToast) => post("error", title, opts),
  info: (title: Title, opts?: ExternalToast) => post("info", title, opts),
  warning: (title: Title, opts?: ExternalToast) => post("warning", title, opts),
  message: (title: Title, opts?: ExternalToast) => post("message", title, opts),
  loading: sonner.loading,
  promise: sonner.promise,
  custom: sonner.custom,
  dismiss: (id?: Id) => {
    if (id === undefined) {
      queue = [];
    } else {
      queue = queue.filter((p) => p.opts.id !== id);
      if (id === current) closed(id);
    }
    return sonner.dismiss(id);
  },
  getHistory: sonner.getHistory,
  getToasts: sonner.getToasts,
});
