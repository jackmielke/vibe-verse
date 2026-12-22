/**
 * FLAG WAR online: one Supabase Realtime broadcast channel per room.
 *
 * Flag War is turn-based, so the wire is quiet: a heartbeat every few seconds,
 * a message when somebody draws an arrow or presses Ready, and one snapshot
 * of the world when the turn resolves. Six people cost a handful of Realtime
 * events a second, far under the project budget (see `src/lib/realtimeBudget.ts`).
 * No presence: its track limit has closed channels before, a heartbeat cannot.
 *
 *  - `online` is Supabase Realtime.
 *  - `local` is a BroadcastChannel between tabs of one browser. It is how this
 *    is tested in the sandbox, where Realtime is blocked, and it is a real way
 *    to play with two windows.
 *
 * The rules of the room (who hosts, seats, ready, resolving) are in `room.ts`.
 */
import type { Wire } from "./room";

export type NetMode = "online" | "local";

export interface Transport {
  send(msg: Wire): void;
  receive(fn: (msg: Wire) => void): void;
  close(): void;
}

const CONNECT_TIMEOUT_MS = 8000;
const EVENT = "fw";

const isWire = (m: unknown): m is Wire =>
  typeof m === "object" && m !== null && typeof (m as { t?: unknown }).t === "string";

export async function openTransport(mode: NetMode, room: string): Promise<Transport | null> {
  try {
    return mode === "local" ? openLocal(room) : await openOnline(room);
  } catch {
    return null;
  }
}

function openLocal(room: string): Transport | null {
  if (typeof BroadcastChannel === "undefined") return null;
  const ch = new BroadcastChannel(`flagwar-${room}`);
  let handler: ((msg: Wire) => void) | null = null;
  ch.onmessage = (ev: MessageEvent) => { if (handler && isWire(ev.data)) handler(ev.data); };
  return {
    send: (msg) => { try { ch.postMessage(msg); } catch { /* closed */ } },
    receive: (fn) => { handler = fn; },
    close: () => { handler = null; try { ch.close(); } catch { /* closed */ } },
  };
}

async function openOnline(room: string): Promise<Transport | null> {
  const { supabase } = await import("@/integrations/supabase/client");
  const channel = supabase.channel(`flagwar-${room}`, { config: { broadcast: { self: false, ack: false } } });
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

/** Four letters nobody will misread on a phone. */
export function roomCode(): string {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

/** This device's id in every room (a capability only in the sense of "my seat"). */
export function deviceId(): string {
  try {
    let id = localStorage.getItem("flagwar:id");
    if (!id) {
      id = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
      localStorage.setItem("flagwar:id", id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2, 12);
  }
}
