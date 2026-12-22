/**
 * Boomtown's wire. The same two transports as Zombie Tag (`src/oni/net.ts`):
 * a Supabase Realtime broadcast channel per room, or a BroadcastChannel for
 * tabs of one browser (the sandbox, and two people on one laptop). Joining
 * is allowed to fail; you are then alone in town with the bots.
 *
 * Messages:
 *  - `p`  where I am, how painted I am, whether I am up
 *  - `s`  paintballs I fired since the last bundle, each with its age
 *  - `k`  I was splatted, by whom (the victim's device decides; for a bot,
 *         the host's)
 *  - `b`  the host's bots: where they are, plus their shots
 *  - `round`, `hi`, `sync`, `bye` as in Zombie Tag
 */
import { PEER_TIMEOUT_MS, presenceHz, type Round, type Splat } from "./rules";

export type NetMode = "off" | "local" | "online";

/** One fired ball: origin, direction, kind ("m" marker, "b" balloon), and how long ago in ms. */
export type WireShot = [number, number, number, number, number, number, string, number];

export interface WireBot { i: string; n: string; c: string; x: number; y: number; z: number; yaw: number; vx: number; vz: number; hp: number; a: 0 | 1 }

export type BoomWire =
  | { t: "p"; id: string; n: string; c: string; x: number; y: number; z: number; yaw: number; vx: number; vz: number; hp: number; a: 0 | 1; r: string }
  | { t: "s"; id: string; l: WireShot[]; from?: string[] }
  | { t: "k"; id: string; r: string; s: Splat }
  | { t: "b"; id: string; r: string; l: WireBot[] }
  | { t: "round"; id: string; round: Round }
  | { t: "hi"; id: string }
  | { t: "sync"; id: string; round: Round | null; splats: Splat[] }
  | { t: "e"; id: string; e: string }
  | { t: "bye"; id: string };

const KINDS = ["p", "s", "k", "b", "round", "hi", "sync", "e", "bye"];

export function isBoomWire(v: unknown): v is BoomWire {
  if (!v || typeof v !== "object") return false;
  const w = v as { t?: unknown; id?: unknown };
  return typeof w.t === "string" && typeof w.id === "string" && KINDS.includes(w.t);
}

interface Transport {
  send(msg: BoomWire): void;
  receive(fn: (msg: BoomWire) => void): void;
  close(): void;
}

const CONNECT_TIMEOUT_MS = 8000;
const EVENT = "bt";

async function openTransport(mode: NetMode, room: string): Promise<Transport | null> {
  if (mode === "off") return null;
  try {
    return mode === "local" ? openLocal(room) : await openOnline(room);
  } catch {
    return null;
  }
}

function openLocal(room: string): Transport | null {
  if (typeof BroadcastChannel === "undefined") return null;
  const ch = new BroadcastChannel(`boomtown-${room}`);
  let handler: ((msg: BoomWire) => void) | null = null;
  ch.onmessage = (ev: MessageEvent) => { if (handler && isBoomWire(ev.data)) handler(ev.data); };
  return {
    send: (msg) => { try { ch.postMessage(msg); } catch { /* closed */ } },
    receive: (fn) => { handler = fn; },
    close: () => { handler = null; try { ch.close(); } catch { /* closed */ } },
  };
}

async function openOnline(room: string): Promise<Transport | null> {
  const { supabase } = await import("@/integrations/supabase/client");
  const channel = supabase.channel(`boomtown-${room}`, { config: { broadcast: { self: false, ack: false } } });
  let handler: ((msg: BoomWire) => void) | null = null;
  channel.on("broadcast", { event: EVENT }, ({ payload }: { payload: unknown }) => { if (handler && isBoomWire(payload)) handler(payload); });
  const ok = await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (v: boolean) => { if (!settled) { settled = true; resolve(v); } };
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

export function readNetMode(): NetMode {
  try {
    const q = new URLSearchParams(window.location.search).get("net");
    if (q === "off" || q === "local" || q === "online") return q;
  } catch { /* no window */ }
  return "online";
}

export const DEFAULT_ROOM = "main-street";

export function cleanRoom(q: string | null | undefined): string {
  if (q && /^[a-z0-9-]{1,40}$/i.test(q)) return q.toLowerCase();
  return DEFAULT_ROOM;
}

export function readRoom(): string {
  try { return cleanRoom(new URLSearchParams(window.location.search).get("room")); } catch { return DEFAULT_ROOM; }
}

// ---------------------------------------------------------------------------
// The room: a peer table on a transport
// ---------------------------------------------------------------------------

export interface Peer {
  id: string;
  name: string;
  char: string;
  x: number; y: number; z: number;
  yaw: number;
  vx: number; vz: number;
  hp: number;
  alive: boolean;
  round: string;
  /** performance.now() when last heard. */
  at: number;
}

export type Presence = Omit<Extract<BoomWire, { t: "p" }>, "t" | "id">;

export interface BoomRoom {
  id: string;
  connected: boolean;
  send(msg: BoomWire): void;
  setPresence(p: Presence | null): void;
  flush(): void;
  peers(): Peer[];
  close(): void;
}

export interface RoomOptions {
  mode: NetMode;
  room: string;
  id: string;
  onMessage(msg: BoomWire): void;
  onJoin?(peer: Peer): void;
  onLeave?(peer: Peer): void;
}

export async function joinBoomRoom(opts: RoomOptions): Promise<BoomRoom> {
  const id = opts.id;
  const peers = new Map<string, Peer>();
  let transport: Transport | null = null;
  let closed = false;
  let latest: Presence | null = null;
  let lastSent = 0;
  let timer: number | null = null;

  const sendPresence = () => {
    if (!transport || !latest) return;
    transport.send({ t: "p", id, ...latest });
    lastSent = performance.now();
  };

  const room: BoomRoom = {
    id,
    connected: false,
    send(msg) { transport?.send(msg); },
    setPresence(p) { latest = p; },
    flush: sendPresence,
    peers: () => [...peers.values()],
    close() {
      closed = true;
      if (timer !== null) { clearInterval(timer); timer = null; }
      transport?.send({ t: "bye", id });
      transport?.close();
      transport = null;
    },
  };

  transport = await openTransport(opts.mode, opts.room);
  if (!transport || closed) { transport?.close(); transport = null; return room; }
  room.connected = true;
  transport.receive((msg) => {
    if (msg.id === id) return;
    if (msg.t === "p") {
      const known = peers.get(msg.id);
      const peer: Peer = {
        id: msg.id, name: String(msg.n).slice(0, 16), char: String(msg.c),
        x: +msg.x || 0, y: +msg.y || 0, z: +msg.z || 0, yaw: +msg.yaw || 0, vx: +msg.vx || 0, vz: +msg.vz || 0,
        hp: +msg.hp || 0, alive: msg.a === 1, round: String(msg.r ?? ""), at: performance.now(),
      };
      peers.set(msg.id, peer);
      if (!known) opts.onJoin?.(peer);
    } else if (msg.t === "bye") {
      const p = peers.get(msg.id);
      if (p) { peers.delete(msg.id); opts.onLeave?.(p); }
    }
    opts.onMessage(msg);
  });
  transport.send({ t: "hi", id });
  timer = window.setInterval(() => {
    const now = performance.now();
    if (latest && now - lastSent >= 1000 / presenceHz(peers.size + 1)) sendPresence();
    for (const [pid, peer] of peers) if (now - peer.at > PEER_TIMEOUT_MS) { peers.delete(pid); opts.onLeave?.(peer); }
  }, 40);
  return room;
}
