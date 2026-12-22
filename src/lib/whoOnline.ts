/**
 * Who's online, anywhere in the Vibe Verse (Jack, Dec 22 2026: "if there's
 * anyone online we should have a little indicator, and it should say who").
 *
 * One Supabase Realtime presence channel, `vv-online`, joined once per tab by
 * `OnlineHost` in App. Each tab says three things about itself: a name, the
 * character it plays as and which world it is in. Nothing else is sent: no
 * positions, no broadcasts, no table. Presence is ephemeral by construction,
 * so a closed tab drops off on its own.
 *
 * Two limits shape it (see the realtime-budget notes in CLAUDE.md and
 * `src/components/city/multiplayer.ts`):
 *  - Supabase allows 5 presence track/untrack per client per 30 s and closes
 *    the channel on the 6th, so every `track` here goes through `push()`,
 *    which coalesces to one call per 8 s at most. Never call `track` directly.
 *  - Every presence change is delivered to everybody on the channel, so it
 *    only changes when the tab changes world or name, never per frame.
 *
 * It fails quietly: offline, blocked or refused, the front page simply shows
 * nobody, which is the same thing it showed before this existed.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface OnlinePerson {
  /** Presence key, one per tab. */
  id: string;
  name: string;
  /** Character id, for the face. */
  c: string;
  /** Where they are, in player words ("Vibe City"), or "" for menus. */
  w: string;
  /** When this tab joined, ms. */
  t: number;
}

interface Me {
  name: string;
  c: string;
  w: string;
}

const MIN_TRACK_MS = 8_000;
/** A tab hidden this long stops counting as online until it is looked at again. */
const AWAY_MS = 5 * 60_000;

const clean = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

let others: OnlinePerson[] = [];
let injected: OnlinePerson[] | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export function onlineSnapshot(): OnlinePerson[] {
  return injected ?? others;
}

export function subscribeOnline(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Collapse a presence state into one entry per person, newest tab wins. */
export function reducePresence(
  state: Record<string, Array<Record<string, unknown>>>,
  selfKey: string,
): OnlinePerson[] {
  const byName = new Map<string, OnlinePerson>();
  for (const [key, metas] of Object.entries(state)) {
    if (key === selfKey) continue;
    const m = metas[metas.length - 1];
    if (!m) continue;
    const name = clean(m.name, 24);
    if (!name) continue;
    const p: OnlinePerson = { id: key, name, c: clean(m.c, 40), w: clean(m.w, 40), t: Number(m.t) || 0 };
    // Somebody with two tabs open is one person. Keep the tab that is in a world.
    const prev = byName.get(name.toLowerCase());
    if (!prev || (!prev.w && p.w) || (!!prev.w === !!p.w && p.t > prev.t)) byName.set(name.toLowerCase(), p);
  }
  return [...byName.values()].sort((a, b) => a.t - b.t);
}

let channel: RealtimeChannel | null = null;
let joined = false;
let me: Me | null = null;
let selfKey = "";
let lastTrack = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
let away = false;
let awayTimer: ReturnType<typeof setTimeout> | null = null;
let joinedAt = 0;

function push() {
  if (!channel || !joined || !me) return;
  if (pending) return;
  const wait = Math.max(0, lastTrack + MIN_TRACK_MS - Date.now());
  pending = setTimeout(() => {
    pending = null;
    if (!channel || !joined || !me) return;
    lastTrack = Date.now();
    if (away) void channel.untrack().catch(() => {});
    else void channel.track({ name: me.name, c: me.c, w: me.w, t: joinedAt }).catch(() => {});
  }, wait);
}

function onVisibility() {
  if (document.visibilityState === "hidden") {
    if (awayTimer) clearTimeout(awayTimer);
    awayTimer = setTimeout(() => {
      away = true;
      push();
    }, AWAY_MS);
  } else {
    if (awayTimer) clearTimeout(awayTimer);
    awayTimer = null;
    if (away) {
      away = false;
      push();
    }
  }
}

/** Join (once) and say who this tab is. Safe to call on every change. */
export function setOnlineSelf(next: Me) {
  const changed = !me || me.name !== next.name || me.c !== next.c || me.w !== next.w;
  me = { name: clean(next.name, 24), c: clean(next.c, 40), w: clean(next.w, 40) };
  if (!channel) join();
  else if (changed) push();
}

function join() {
  if (typeof window === "undefined") return;
  // Test browsers stay off the wire unless they ask (?online), so a smoke run
  // never shows up on Jack's front page as a stranger.
  try {
    if (navigator.webdriver && !new URLSearchParams(location.search).has("online")) return;
  } catch {
    /* ignore */
  }
  selfKey = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  joinedAt = Date.now();
  try {
    channel = supabase.channel("vv-online", { config: { presence: { key: selfKey } } });
    channel.on("presence", { event: "sync" }, () => {
      if (!channel) return;
      others = reducePresence(channel.presenceState() as Record<string, Array<Record<string, unknown>>>, selfKey);
      emit();
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        joined = true;
        push();
      } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        joined = false;
        if (others.length) {
          others = [];
          emit();
        }
      }
    });
    document.addEventListener("visibilitychange", onVisibility);
  } catch {
    channel = null;
  }
}

if (typeof window !== "undefined") {
  // For screenshots and scripts: the sandbox cannot reach Realtime.
  (window as unknown as { __vvOnline: unknown }).__vvOnline = {
    inject(list: Array<Partial<OnlinePerson>> | null) {
      injected = list
        ? list.map((p, i) => ({ id: `fake${i}`, name: clean(p.name, 24) || "Guest", c: p.c ?? "", w: p.w ?? "", t: i }))
        : null;
      emit();
    },
    get: () => onlineSnapshot(),
  };
}
