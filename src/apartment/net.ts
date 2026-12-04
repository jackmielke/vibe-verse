/**
 * Visiting: one broadcast channel per apartment, named by its id.
 *
 * There is no server in the loop and nothing to own except the decor, so the
 * rules are short:
 *
 *  - The **owner's** copy of the apartment is the truth while they are home.
 *    They send it whole (`st`) to every newcomer who rings (`hi`) and after
 *    every change. It is small (a furnished loft is a couple of kilobytes),
 *    so whole-state beats diffs: nothing to get out of order.
 *  - A **guest** only sends edits (`ed`) when the owner has switched on
 *    "friends can decorate", and only the owner's device applies them, then
 *    sends the result back out as an `st`. So two friends dragging the same
 *    sofa end up agreeing, because only one device ever decides.
 *  - Presence (`p`) is a few packets a second with a velocity; receivers
 *    ease towards where that says you are now.
 *
 * `online` is Supabase Realtime, `local` a BroadcastChannel between tabs of
 * one browser (how it is tested here, where Realtime is blocked, and how two
 * people on one laptop visit each other). Joining is allowed to fail: you are
 * then home alone, which is a perfectly good apartment.
 */
import type { Apartment } from "./state";

export type NetMode = "off" | "local" | "online";

export type Wire =
  | { t: "p"; id: string; n: string; c: string; x: number; z: number; yaw: number; s: number; own: 0 | 1 }
  | { t: "hi"; id: string; n: string; own: 0 | 1 }
  | { t: "st"; id: string; st: Apartment; rev: number }
  | { t: "ed"; id: string; st: Apartment }
  | { t: "e"; id: string; e: string }
  | { t: "say"; id: string; line: number }
  | { t: "bye"; id: string };

const KINDS = ["p", "hi", "st", "ed", "e", "say", "bye"];
export function isWire(v: unknown): v is Wire {
  if (!v || typeof v !== "object") return false;
  const w = v as { t?: unknown; id?: unknown };
  return typeof w.t === "string" && typeof w.id === "string" && w.id.length < 40 && KINDS.includes(w.t);
}

export interface Transport {
  send(msg: Wire): void;
  receive(fn: (msg: Wire) => void): void;
  close(): void;
}

const CONNECT_TIMEOUT_MS = 8000;
const EVENT = "a";

export function readNetMode(): NetMode {
  try {
    const q = new URLSearchParams(window.location.search).get("net");
    if (q === "local" || q === "off" || q === "online") return q;
  } catch { /* no window */ }
  return "online";
}

export async function openTransport(mode: NetMode, aptId: string): Promise<Transport | null> {
  if (mode === "off") return null;
  try {
    return mode === "local" ? openLocal(aptId) : await openOnline(aptId);
  } catch {
    return null;
  }
}

function openLocal(aptId: string): Transport | null {
  if (typeof BroadcastChannel === "undefined") return null;
  const ch = new BroadcastChannel(`apt-${aptId}`);
  let handler: ((msg: Wire) => void) | null = null;
  ch.onmessage = (ev: MessageEvent) => { if (handler && isWire(ev.data)) handler(ev.data); };
  return {
    send: (msg) => { try { ch.postMessage(msg); } catch { /* closed */ } },
    receive: (fn) => { handler = fn; },
    close: () => { handler = null; try { ch.close(); } catch { /* closed */ } },
  };
}

async function openOnline(aptId: string): Promise<Transport | null> {
  const { supabase } = await import("@/integrations/supabase/client");
  const channel = supabase.channel(`apt-${aptId}`, { config: { broadcast: { self: false, ack: false } } });
  let handler: ((msg: Wire) => void) | null = null;
  channel.on("broadcast", { event: EVENT }, ({ payload }: { payload: unknown }) => { if (handler && isWire(payload)) handler(payload); });
  const ok = await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (v: boolean): void => { if (!settled) { settled = true; resolve(v); } };
    const timer = window.setTimeout(() => finish(false), CONNECT_TIMEOUT_MS);
    channel.subscribe((status: string) => {
      if (status === "SUBSCRIBED") { window.clearTimeout(timer); finish(true); }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { window.clearTimeout(timer); finish(false); }
    });
  });
  if (!ok) { try { await supabase.removeChannel(channel); } catch { /* nothing */ } return null; }
  return {
    send: (msg) => { void channel.send({ type: "broadcast", event: EVENT, payload: msg }); },
    receive: (fn) => { handler = fn; },
    close: () => { handler = null; void supabase.removeChannel(channel); },
  };
}

/** Things a guest can say, picked from a list, so a room of strangers needs no moderation. */
export const LINES = [
  "Knock knock! 👋",
  "This place is amazing 😍",
  "Love the plants 🪴",
  "Party time! 🪩",
  "Nice view 🌆",
  "Come sit down 🛋️",
  "Brb 🏃",
  "Goodnight 🌙",
];

export const EMOTES = ["👋", "😂", "😍", "🎉", "🕺", "❤️", "😴", "🔥"];
