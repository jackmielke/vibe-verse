import { sanitizeStickers, type Sticker } from "./stickers";
import { applyStickers } from "./stickerMesh";
/**
 * multiplayer — shared Vibe City through Supabase Realtime.
 *
 * One channel ("vibe-city") carries everything:
 *  - presence: who's in the lobby (name + character), with automatic
 *    join/leave bookkeeping
 *  - broadcast "pos": each player's position/yaw/airborne state at
 *    ~8Hz; remote players render as real character models ("ghosts")
 *    that interpolate between updates and swap Walk/Idle clips
 *  - broadcast "chat": the community terminal, reborn
 *
 * Degrades gracefully: if the socket can't connect (offline, blocked
 * network), the world keeps working solo and the chat shows offline.
 */
import * as THREE from "three";
import { buildPegasus, type PegasusWorld } from "./pegasus";
import { MOUNT_SEAT, type MountKind } from "./mountFlight";
import { createRiderPose } from "./riderPose";
import { buildRemotePilot, remoteName } from "./remoteIdentity";
import { initialTagger, canSkyTag, acceptSkyTag, type SkyTag, type SkyRider } from "./aerialTag";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import {
  applyDancePose,
  bindGltfDanceSkeleton,
  createDancePose,
  evalDanceGrooved,
  findDance,
  isHeldPose,
  makeGroove,
  type DanceGroove,
  releaseDanceSkeleton,
  stepDanceWeight,
  type DanceDef,
  type DanceSkeleton,
} from "@/components/city/dances";

import { fanoutHz, heartbeatSec } from "@/lib/realtimeBudget";
import { isBlocked, blockedList, setSafetyPeers, noteSafetyContent, subscribeSafety } from "@/safety/safety";

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  air: boolean;
  char: string;
  mount?: MountKind | null;
  flap?: boolean;
  skyTag?: boolean;
  stickers?: Sticker[];
  skyEvent?: SkyTag | null;
  /** Player body scale multiplier (1 = normal). Defaults to 1 if omitted. */
  scale?: number;
  /**
   * Which dance this player is doing, or null/absent for none.
   *
   * Only the id travels — never a phase or a start time. Dances run off the
   * wall clock (see `dances.ts`), so a peer who hears "floss" ten seconds late
   * still lands on the same beat as everybody else, and a dance costs one
   * short string on a broadcast that was already being sent.
   */
  dance?: string | null;
  /**
   * Something this player is riding that every client draws in the same place
   * from the clock, as `<what>:<where on it>` (the Party Bus sends
   * `bus:x,z`, its spot on the deck). Peers resolve it through `rideAt` and
   * draw the ghost there exactly, instead of chasing a moving point.
   */
  ride?: string | null;
  /** Set while flying an Angel jet: kind, livery, orientation quaternion, burner 0..1. */
  jet?: { k: string; p: number; q: [number, number, number, number]; b: number } | null;
  /** Set while riding a Flipper sea animal: which animal and its orientation quaternion. */
  sea?: { k: string; q: [number, number, number, number] } | null;
}

export interface ChatMessage {
  id: string;
  name: string;
  text: string;
  ts: number;
  self?: boolean;
  /** True when this message came from a world_agents resident (vibe-world). */
  agent?: boolean;
  /** Sender's auth user id when known — what Report/Block keys on. */
  fromId?: string;
  /** "near" = only people within NEARBY_CHAT_RADIUS heard it. */
  scope?: "near" | "all";
}

/** How far a nearby message carries, in metres. */
export const NEARBY_CHAT_RADIUS = 25;

export type EmoteName = "wave" | "dance" | "sit" | "point" | "heart" | "laugh";

export const EMOTE_EMOJI: Record<EmoteName, string> = {
  wave: "👋",
  dance: "💃",
  sit: "🪑",
  point: "👉",
  heart: "💜",
  laugh: "😂",
};

export interface NearbyPerson {
  kind: "player" | "agent";
  /** Stable ref used as DM thread participant key. For players: their auth user_id; for agents: world_agents.id. */
  ref: string;
  name: string;
  /** Distance squared from the query point. */
  distSq: number;
}

/** Rebel Defense co-op sync.
 *  - "sync": a wave just spawned on some peer — {seed, wave} lets anyone
 *    near the Vibe Star adopt the same deterministic fight.
 *  - "kill": a peer's bolt downed trooper `killId` — mirror it locally. */
export interface RebelEvent {
  t: "sync" | "kill";
  seed?: number;
  wave?: number;
  killId?: number;
}

/** A game message for snow play. `k` picks the kind; the rest is per kind. */
export interface PlayEvent {
  k: string;
  [key: string]: unknown;
}

export interface Multiplayer {
  update(dt: number, me: PlayerState): void;
  peerStates(): Array<{ name: string; char: string; design: string | null; mount: MountKind | null; x: number; y: number; z: number; }>;
  skyState(): { it: string | null; self: boolean; players: number; name: string | null; online: boolean; };
  sendChat(text: string, scope?: "near" | "all"): void;
  setName(name: string): void;
  setUserId(userId: string | null): void;
  sendTimeMode(day: boolean): void;
  sendEmote(emote: EmoteName): void;
  sendRebel(ev: RebelEvent): void;
  /** Snowball fights and Penguin Factions: a small game message to the room. */
  sendPlay(ev: PlayEvent): void;
  /** This client's id on the wire (what `onPlay` reports as `from`). */
  readonly selfId: string;
  /** Visit every spawned ghost with its session id and label. */
  forEachPeer(cb: (id: string, label: string, x: number, y: number, z: number) => void): void;
  /**
   * Everybody for the live map: where each peer's ghost is drawn right now
   * (interpolated and dead-reckoned, so it moves smoothly between packets).
   * Reads what the position broadcast already carries; costs no traffic.
   */
  /** Peers currently flying a jet, at their smoothed position. */
  jetPeers(): Array<{ id: string; x: number; y: number; z: number; k: string; p: number; q: [number, number, number, number]; b: number }>;
  /** Peers riding a Flipper sea animal, at their smoothed position (the seat). */
  seaPeers(): Array<{ id: string; x: number; y: number; z: number; k: string; q: [number, number, number, number] }>;
  mapPeers(): Array<{ id: string; name: string; userId: string | null; x: number; y: number; z: number; mount: MountKind | null; char: string }>;
  /** What every peer is riding (their `ride` tags), for rides that draw friends' vehicles. */
  peerRides(): string[];
  /** Visit every remote ghost position. Used for soft player–player collision. */
  forEachOccupant(cb: (x: number, y: number, z: number) => void): void;
  /** Locally shove remote ghosts so bumping other players feels playful. */
  pushFrom(x: number, y: number, z: number, dirX: number, dirZ: number, speed: number, dt: number): void;
  /** Nearest other player within `radius` meters (xz), or null. Players without a known userId are skipped. */
  getNearestPlayer(x: number, y: number, z: number, radius: number): NearbyPerson | null;
  /** World position of the remote player with this auth user id, or null. */
  getPlayerPosition(userId: string): { x: number; y: number; z: number } | null;
  /** Trigger a local wave emote sprite above a remote ghost (e.g. when someone bumps them). */
  showEmoteOnGhost(sessionId: string, emote: EmoteName): void;
  /**
   * How many remote players are dancing within `radius` metres (xz).
   *
   * Drives the music's layers, so it counts *reported* dances rather than
   * faded-in ones: somebody who has just pressed the key is dancing, and
   * waiting a quarter-second for their blend to finish would put the drop a
   * beat behind the person who caused it.
   */
  countDancersNear(x: number, z: number, radius: number): number;
  /** How many peers are riding something whose `ride` starts with `prefix`. */
  countRiding(prefix: string): number;
  dispose(): void;
}

/** Choose where a newcomer should land: beside an active player when
 *  anyone is around (drop into the action), otherwise the town square.
 *  `occupants` are the current remote-player world positions. Pure so it
 *  can be unit-tested without a live presence channel. */
export function pickHubSpawn(
  occupants: { x: number; y: number; z: number }[],
  plaza: { x: number; y: number; z: number },
): { x: number; y: number; z: number; nearPeer: boolean } {
  if (occupants.length === 0) {
    return { x: plaza.x, y: plaza.y, z: plaza.z, nearPeer: false };
  }
  // Land beside whoever's most in the thick of it — the occupant nearest
  // the group's centroid — so you arrive in the middle of the action
  // rather than next to a straggler off at the edge of the world.
  let cx = 0;
  let cz = 0;
  for (const o of occupants) {
    cx += o.x;
    cz += o.z;
  }
  cx /= occupants.length;
  cz /= occupants.length;
  let best = occupants[0];
  let bestD = Infinity;
  for (const o of occupants) {
    const d = (o.x - cx) ** 2 + (o.z - cz) ** 2;
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  // A couple of metres to the side so we don't spawn inside them.
  return { x: best.x + 2.2, y: best.y, z: best.z + 2.2, nearPeer: true };
}

interface Ghost {
  stickers?: Sticker[];
  /** Sticker set last heard (serialised once, on arrival, not every frame). */
  stickerWant?: string;
  stickerKey?: string;
  /** Velocity the peer reported (m/s), for dead reckoning between packets. */
  vel: { x: number; y: number; z: number };
  /** When the peer last reported moving; counts them as a full-rate sender. */
  movingAt: number;
  /** Animation time saved up while a distant ghost skips frames. */
  animAcc: number;
  /** How much of this ghost is drawn, by distance: 0 full, 1 thinned, 2 label only, 3 hidden. */
  lod: number;
  nameSprite: THREE.Sprite | null;
  air: boolean;
  mount: PegasusWorld | null;
  mountKind: MountKind | null;
  flap: boolean;
  jet: PlayerState["jet"];
  sea: PlayerState["sea"];
  skyTag: boolean;
  heardAt: number;
  group: THREE.Group;
  /** The inner character instance — scale lives here so the label sprite isn't blown up too. */
  inst: THREE.Object3D | null;
  baseFit: number;
  appliedScale: number;
  mixer: THREE.AnimationMixer | null;
  walk: THREE.AnimationAction | null;
  idle: THREE.AnimationAction | null;
  active: "walk" | "idle" | null;
  /** Set instead of mixer/walk/idle when the peer plays a model-less
   *  character — driven from the ghost's interpolated velocity. */
  proc: ProceduralPilot | null;
  /** Previous frame's position, for deriving that velocity. */
  prevPos: THREE.Vector3;
  prevYaw: number;
  target: { x: number; y: number; z: number; yaw: number; scale: number };
  bumpVel: THREE.Vector3;
  char: string;
  label: string;
  /** Auth user id, if the peer is signed in. Required for DM threads. */
  userId: string | null;
  emote?: { sprite: THREE.Sprite; t: number; life: number; bob: number };
  chat?: { sprite: THREE.Sprite; t: number; life: number };
  /** Dance the peer last reported, and how far it has faded in locally. */
  dance: string | null;
  danceWeight: number;
  /** Resolved definition, held through the fade-out after `dance` clears. */
  danceDef: DanceDef | null;
  /** This peer's personal feel for the beat, stable for as long as they exist. */
  groove: DanceGroove;
  /**
   * Bound the moment the model loads, NOT lazily on the first dance: the bind
   * has to capture the skeleton's rest pose, and by the time a peer starts
   * dancing the mixer has been writing walk and idle onto those same bones for
   * minutes. Binding late would take a mid-stride frame as "rest" and every
   * pose would be measured from it.
   */
  danceSk: DanceSkeleton | null;
  /** Whether the root transform has been handed back after a dance ended. */
  danceReleased: boolean;
  /** What the peer says they are riding (see `PlayerState.ride`). */
  ride?: string | null;
}

/** Stable small integer from a session id, for seeding a peer's groove. */
const hashKey = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 9973;
};

/* Positions are budgeted (`realtimeBudget.ts`): the send interval is worked
   out every frame from how many people are in the room and how many of them
   are moving, so a crowd slows everybody down together instead of tripping
   the project's events-per-second ceiling and disconnecting the lot. */
const MIN_SEND_INTERVAL_MS = 125;
/** Nobody within this many metres means nobody can see your steps in detail. */
const NEAR_AUDIENCE_M = 150;
/** Between packets a ghost keeps going at its last velocity for at most this long. */
const MAX_LEAD_S = 0.9;
/* Distance LOD for ghosts. Past THIN the skeleton animates every third
   frame, past LABEL only the name pill is drawn, past HIDE nothing is. */
const LOD_THIN_M = 60;
const LOD_LABEL_M = 170;
const LOD_HIDE_M = 520;
const STICKER_RESEND_MS = 10000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const EMOTE_LIFE = 2.6;
const CHAT_BUBBLE_LIFE = 6.0;

function makeEmoteSprite(emoji: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "140px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 14;
  ctx.fillText(emoji, 96, 104);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }),
  );
  sprite.scale.set(1.2, 1.2, 1);
  sprite.renderOrder = 999;
  return sprite;
}

/**
 * Club-Penguin style speech bubble parented to a character. White rounded
 * background, dark text, tiny tail at the bottom. Auto-wraps to multiple
 * lines and grows the canvas to fit.
 */
export function makeChatBubbleSprite(text: string): THREE.Sprite {
  const clean = text.slice(0, 140);
  const pad = 28;
  const lineH = 44;
  const fontPx = 34;
  const maxTextWidth = 520;

  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = `600 ${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (measure.measureText(test).width > maxTextWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
    if (lines.length >= 4) break;
  }
  if (cur && lines.length < 4) lines.push(cur);
  if (lines.length === 4 && cur && lines[3] !== cur) {
    let last = lines[3];
    while (measure.measureText(last + "…").width > maxTextWidth && last.length > 0) {
      last = last.slice(0, -1);
    }
    lines[3] = last + "…";
  }

  const textW = Math.min(
    maxTextWidth,
    Math.max(...lines.map((l) => measure.measureText(l).width)),
  );
  const w = Math.ceil(textW + pad * 2);
  const tail = 22;
  const h = Math.ceil(lines.length * lineH + pad * 2 + tail);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(64, w);
  canvas.height = Math.max(64, h);
  const ctx = canvas.getContext("2d")!;

  const r = 26;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "rgba(255,255,255,0.97)";
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.quadraticCurveTo(w, 0, w, r);
  ctx.lineTo(w, h - tail - r);
  ctx.quadraticCurveTo(w, h - tail, w - r, h - tail);
  ctx.lineTo(w / 2 + 16, h - tail);
  ctx.lineTo(w / 2, h - 2);
  ctx.lineTo(w / 2 - 16, h - tail);
  ctx.lineTo(r, h - tail);
  ctx.quadraticCurveTo(0, h - tail, 0, h - tail - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = "#0f172a";
  ctx.font = `600 ${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], w / 2, pad + lineH / 2 + i * lineH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }),
  );
  const baseW = 3.4;
  sprite.scale.set(baseW, (baseW * h) / w, 1);
  sprite.renderOrder = 1000;
  return sprite;
}

export const CHAT_BUBBLE_DURATION = CHAT_BUBBLE_LIFE;


/** Draw a centered name label on a rounded, tinted "pill" background so
 *  robot vs human residents read at a glance. Shared by the AI-resident
 *  and human-ghost labels (same shape, different palette). */
export function drawNamePill(
  ctx: CanvasRenderingContext2D,
  text: string,
  palette: { fill: string; border: string; text: string },
): void {
  const canvas = ctx.canvas;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "bold 52px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tw = Math.min(canvas.width - 24, ctx.measureText(text).width);
  const pillW = tw + 52;
  const pillH = 78;
  const x = cx - pillW / 2;
  const y = cy - pillH / 2;
  const r = pillH / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + pillW, y, x + pillW, y + pillH, r);
  ctx.arcTo(x + pillW, y + pillH, x, y + pillH, r);
  ctx.arcTo(x, y + pillH, x, y, r);
  ctx.arcTo(x, y, x + pillW, y, r);
  ctx.closePath();
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = palette.border;
  ctx.stroke();
  ctx.shadowColor = "rgba(0,0,0,0.85)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = palette.text;
  ctx.fillText(text, cx, cy + 2, canvas.width - 40);
  ctx.shadowBlur = 0;
}

function makeLabelSprite(name: string): THREE.Sprite {
  // Real people wear a 👤 on a teal pill so they read at a glance as human,
  // distinct from the 🤖 purple pill the AI residents carry.
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  drawNamePill(ctx, `👤 ${name.slice(0, 32)}`, {
    fill: "rgba(16, 185, 132, 0.30)",
    border: "rgba(110, 255, 220, 0.85)",
    text: "#e3fff5",
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(3.6, 0.79, 1);
  sprite.position.y = 2.35;
  return sprite;
}

export function createMultiplayer(opts: {
  scene: THREE.Scene;
  characterUrl: (name: string) => string | undefined;
  name: string;
  onChat: (msg: ChatMessage) => void;
  onPeers: (count: number, online: boolean) => void;
  onTimeMode?: (day: boolean, fromPeer: boolean) => void;
  onEmote?: (emote: EmoteName, fromPeer: boolean) => void;
  onBump?: (x: number, y: number, z: number, dirX: number, dirZ: number, speed: number) => void;
  onRebel?: (ev: RebelEvent) => void;
  onPlay?: (ev: PlayEvent, from: string) => void;
  /** Resolve a peer's `ride` to where their ghost stands right now. */
  rideAt?: (ride: string) => { x: number; y: number; z: number } | null;
}): Multiplayer {
  const { scene, characterUrl, onChat, onPeers, onTimeMode, onEmote, onBump, onRebel, onPlay } = opts;
  let myName = opts.name;
  let myUserId: string | null = null;
  const sessionId = `p-${Math.random().toString(36).slice(2, 10)}`;
  const ghosts = new Map<string, Ghost>();
  /** Scratch pose, refilled per dancing ghost — dances are pure functions of
   *  the clock, so one buffer is enough for the whole crowd. */
  const ghostPose = createDancePose();
  const riderPose = createRiderPose();
  const loader = new GLTFLoader();
  const baseCache = new Map<string, Promise<{ scene: THREE.Group; clips: THREE.AnimationClip[]; fit: number; lift: number }>>();
  let online = false;
  let lastSend = 0;
  let lastBumpSend = 0;
  let lastSent: PlayerState | null = null;
  let disposed = false;
  let myDay: boolean | null = null; // our current known day/night, tracked in presence
  let appliedInitial = false;
  /** Last-known name + user id per presence key, so a block (which is by
   *  name or user id) can be checked against a session key. */
  const peerMeta = new Map<string, { name: string; userId: string | null }>();
  const keyBlocked = (key: string): boolean => {
    const m = peerMeta.get(key);
    return !!m && isBlocked(m.name, m.userId ?? undefined);
  };
  /** Hand the Safety sheet the players on screen (blocked ones excluded). */
  const publishSafetyPeers = () => {
    const list: { name: string; id?: string }[] = [];
    for (const [key, m] of peerMeta) {
      if (key === sessionId || isBlocked(m.name, m.userId ?? undefined)) continue;
      list.push({ name: m.name, id: m.userId ?? undefined });
    }
    setSafetyPeers("city", list);
  };

  const loadBase = (char: string) => {
    let entry = baseCache.get(char);
    if (!entry) {
      const url = characterUrl(char);
      entry = new Promise((resolve, reject) => {
        if (!url) return reject(new Error(`unknown character ${char}`));
        loader.load(url, (gltf) => {
          const base = gltf.scene;
          base.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(base);
          const size = new THREE.Vector3();
          box.getSize(size);
          const fit = 1.85 / Math.max(size.x, size.y, size.z, 0.0001);
          base.scale.setScalar(fit);
          base.updateMatrixWorld(true);
          const scaled = new THREE.Box3().setFromObject(base);
          base.scale.setScalar(1); // clones re-apply fit themselves
          resolve({ scene: base, clips: gltf.animations, fit, lift: -scaled.min.y });
        }, undefined, reject);
      });
      baseCache.set(char, entry);
    }
    return entry;
  };

  const spawnGhost = async (key: string, char: string, label: string, userId: string | null = null, initialScale = 1) => {
    if (ghosts.has(key) || disposed) return;
    const placeholder: Ghost = {
      nameSprite: null, air: false,
      mount: null, mountKind: null, jet: null, sea: null, flap: false, skyTag: false, heardAt: performance.now(),
      group: new THREE.Group(),
      inst: null,
      baseFit: 1,
      appliedScale: initialScale,
      mixer: null,
      walk: null,
      idle: null,
      active: null,
      proc: null,
      prevPos: new THREE.Vector3(0, -500, 0),
      prevYaw: 0,
      target: { x: 0, y: -500, z: 0, yaw: 0, scale: initialScale },
      bumpVel: new THREE.Vector3(),
      vel: { x: 0, y: 0, z: 0 },
      movingAt: 0,
      animAcc: 0,
      lod: 0,
      char,
      label,
      userId,
      dance: null,
      danceWeight: 0,
      danceDef: null,
      groove: makeGroove(hashKey(key)),
      danceSk: null,
      danceReleased: true,
    };
    ghosts.set(key, placeholder);
    // A character with no model file is built here rather than fetched,
    // so peers playing one are visible to everyone else instead of
    // silently becoming an invisible placeholder.
    if (!characterUrl(char)) {
      const p = buildRemotePilot(char, buildProceduralPilot);
      p.group.userData.characterId = char;
      placeholder.proc = p;
      placeholder.inst = p.group;
      placeholder.baseFit = 1;
      p.group.scale.setScalar(placeholder.appliedScale);
      placeholder.group.add(p.group);
      setGhostName(placeholder, label);
      scene.add(placeholder.group);
      return;
    }
    try {
      const base = await loadBase(char);
      if (disposed || ghosts.get(key) !== placeholder) return;
      const inst = cloneSkinned(base.scene);
      inst.scale.setScalar(base.fit * placeholder.appliedScale);
      inst.position.y = base.lift;
      inst.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const std = mesh.material as THREE.MeshStandardMaterial;
        if (std && "metalness" in std) {
          std.metalness = Math.min(std.metalness, 0.3);
          std.roughness = Math.max(std.roughness, 0.45);
        }
      });
      placeholder.inst = inst;
      placeholder.baseFit = base.fit;
      // Before any clip plays — see the note on Ghost.danceSk.
      placeholder.danceSk = bindGltfDanceSkeleton(inst);
      placeholder.group.add(inst);
      setGhostName(placeholder, label);
      const walkClip = base.clips.find((c) => /walk/i.test(c.name) && !/carry/i.test(c.name));
      const idleClip = base.clips.find((c) => /idle/i.test(c.name));
      if (walkClip || idleClip) {
        placeholder.mixer = new THREE.AnimationMixer(inst);
        placeholder.walk = walkClip ? placeholder.mixer.clipAction(walkClip) : null;
        placeholder.idle = idleClip ? placeholder.mixer.clipAction(idleClip) : null;
        placeholder.idle?.play();
        placeholder.active = "idle";
      }
      scene.add(placeholder.group);
    } catch {
      // Unknown model — leave the (invisible) placeholder.
    }
  };

  function setGhostName(g: Ghost, name: string) {
    if (g.nameSprite && g.label === name) return;
    if (g.nameSprite) {
      g.nameSprite.removeFromParent(); g.nameSprite.material.map?.dispose(); g.nameSprite.material.dispose();
    }
    g.label = name;
    g.nameSprite = makeLabelSprite(name);
    g.group.add(g.nameSprite);
  }
  const removeGhost = (key: string) => {
    const g = ghosts.get(key);
    if (!g) return;
    ghosts.delete(key);
    scene.remove(g.group);
    // Cloned GLB ghosts share cached geometry with the base, so they
    // must NOT be disposed here — but a procedural ghost owns its own,
    // and leaking one per peer per session adds up.
    g.mount?.dispose();
    g.nameSprite?.material.map?.dispose(); g.nameSprite?.material.dispose();
    g.proc?.dispose();
    g.proc = null;
  };

  const playEmoteOn = (g: Ghost, emote: EmoteName) => {
    if (g.emote) g.group.remove(g.emote.sprite);
    const sprite = makeEmoteSprite(EMOTE_EMOJI[emote] ?? "✨");
    sprite.position.set(0, 3.0, 0);
    g.group.add(sprite);
    g.emote = { sprite, t: 0, life: EMOTE_LIFE, bob: Math.random() * Math.PI * 2 };
  };

  const showChatOn = (g: Ghost, text: string) => {
    if (g.chat) {
      g.group.remove(g.chat.sprite);
      g.chat.sprite.material.dispose();
      (g.chat.sprite.material.map as THREE.Texture | null)?.dispose();
    }
    const sprite = makeChatBubbleSprite(text);
    // Sit above the name label (which is at y=2.35).
    sprite.position.set(0, 3.2 + sprite.scale.y / 2, 0);
    g.group.add(sprite);
    g.chat = { sprite, t: 0, life: CHAT_BUBBLE_LIFE };
  };





  let skyEvent: SkyTag | null = null;
  let ownState: PlayerState | null = null;
  /* Sender bookkeeping for the budget. */
  const myVel = { x: 0, y: 0, z: 0 };
  let prevMe: { x: number; y: number; z: number } | null = null;
  let stickersSentKey = "";
  let stickersSentAt = -Infinity;
  /** Rolling counters for `window.__cityNet` (what a load test reads). */
  const stats = { sent: 0, heard: 0, since: performance.now(), sendHz: 8, room: 1, movers: 1, updateMs: 0 };
  let frameNo = 0;
  const roomSize = () => Math.max(presentKeys.size, ghosts.size + 1);
  const localMode = new URLSearchParams(location.search).get("net") === "local";
  const room = new URLSearchParams(location.search).get("room") ?? "vibe-city";
  const local = localMode ? new BroadcastChannel(`city:${room}`) : null;
  function receivePosition(payload: unknown) {
        const p = payload as PlayerState & { id: string; name?: string; userId?: string | null };
        if (!p || p.id === sessionId) return;
        stats.heard++;
        if (isBlocked(p.name, p.userId ?? undefined) || keyBlocked(p.id)) return;
        let g = ghosts.get(p.id);
        const name = remoteName(p.name, g?.label);
        const scale = typeof p.scale === "number" && Number.isFinite(p.scale) ? p.scale : 1;
        if (g && g.char !== p.char) { removeGhost(p.id); g = undefined; }
        if (!g) {
          void spawnGhost(p.id, p.char, name, p.userId ?? null, scale);
          g = ghosts.get(p.id);
        }
        if (g) {
          setGhostName(g, name);
          const heardNow = performance.now();
          g.target = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, scale };
          // Velocity rides the packet so the ghost can keep walking between
          // packets; a crowd sends rarely, and a ghost that reaches its last
          // reported spot and waits there reads as lag.
          const v = (p as { v?: unknown }).v;
          if (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n))) {
            const sp = Math.hypot(v[0], v[1], v[2]);
            const k = sp > 60 ? 60 / sp : 1;
            g.vel = { x: v[0] * k, y: v[1] * k, z: v[2] * k };
          } else {
            g.vel = { x: 0, y: 0, z: 0 };
          }
          if (Math.hypot(g.vel.x, g.vel.z) > 0.3) g.movingAt = heardNow;
          g.heardAt = heardNow; g.air = !!p.air;
          g.mountKind = p.mount === "dragon" || p.mount === "pegasus" || p.mount === "turkey" || p.mount === "helicopter" ? p.mount : null;
          g.flap = !!p.flap; g.skyTag = !!p.skyTag && !!g.mountKind;
          g.dance = typeof p.dance === "string" ? p.dance : null;
          {
            const j = p.jet;
            g.jet = j && typeof j.k === "string" && Array.isArray(j.q) && j.q.length === 4 && j.q.every((n) => typeof n === "number" && Number.isFinite(n))
              ? { k: j.k, p: typeof j.p === "number" ? j.p : 0, q: j.q, b: typeof j.b === "number" ? j.b : 0 }
              : null;
          }
          {
            const sq = p.sea;
            g.sea = sq && typeof sq.k === "string" && sq.k.length < 16 && Array.isArray(sq.q) && sq.q.length === 4 && sq.q.every((n) => typeof n === "number" && Number.isFinite(n))
              ? { k: sq.k, q: sq.q }
              : null;
          }
          g.ride = typeof p.ride === "string" && p.ride.length < 40 ? p.ride : null;
          // Stickers ride only some packets now (on change, and every 10 s).
          if (p.stickers !== undefined) {
            g.stickers = sanitizeStickers(p.stickers);
            g.stickerWant = JSON.stringify(g.stickers);
          }
          if (p.userId && g.userId !== p.userId) g.userId = p.userId;
          if (p.skyEvent) receiveTag(p.skyEvent);
        }
  }
  const riders = (): SkyRider[] => [
    ...(ownState ? [{id:sessionId,name:myName,x:ownState.x,y:ownState.y,z:ownState.z,playing:!!ownState.skyTag && !!ownState.mount}] : []),
    ...[...ghosts.entries()].map(([id,g]) => ({id,name:g.label,...g.target,playing:g.skyTag && !!g.mountKind})),
  ];
  const tagger = () => {
    const list = riders();
    if (list.filter(r => r.playing).length < 2) return null;
    return skyEvent && list.some(r => r.id === skyEvent?.to && r.playing) ? skyEvent.to : initialTagger(list);
  };
  function receiveTag(payload: unknown) {
    const e = payload as SkyTag;
    if (!e || !riders().some(r => r.id === e.from && r.playing) || !riders().some(r => r.id === e.to && r.playing)) return;
    skyEvent = acceptSkyTag(skyEvent, e);
  }
  if (local) {
    online = true;
    local.onmessage = ({data}) => {
      if (data.event === "pos") receivePosition(data.payload);
      if (data.event === "sky-tag") receiveTag(data.payload);
      if (data.event === "leave") removeGhost(data.id);
      if (data.event === "play" && data.payload?.id && data.payload.id !== sessionId) onPlay?.(data.payload.ev, data.payload.id);
      onPeers(ghosts.size + 1, true);
    };
  }

  let channel: RealtimeChannel | null = null;
  /* Presence is budgeted, and the budget is tiny. Supabase allows a client
     FIVE presence updates (track or untrack) per 30 seconds, and on the sixth
     it does not drop the update, it CLOSES THE CHANNEL: presence, broadcasts,
     chat, everything, until the client reconnects. Entering the city used to
     spend four or five of them in the first second (join, signed-in user id,
     the saved name from the database, the character, the name again), so a
     signed-in player who then changed character or the sky was cut off. They
     went on walking around a city that looked online, invisible to everyone
     and seeing no one, while the people next to them saw an empty street.
     (Dec 2 2026: Jack and another player stood in the same spot like that.)

     So every presence write goes through here: coalesced, at most one per
     seven seconds, and skipped when nothing in it changed. Positions, the
     character and the name also ride every `pos` broadcast, so a newcomer is
     drawn correctly long before presence catches up. */
  const PRESENCE_GAP_MS = 7000;
  let lastTrackAt = -Infinity;
  let trackTimer: ReturnType<typeof setTimeout> | null = null;
  let trackedKey = "";
  const presenceMeta = () => ({
    name: myName,
    char: lastSent?.char ?? ownState?.char ?? "",
    day: myDay ?? undefined,
    userId: myUserId,
  });
  const pushPresence = () => {
    if (disposed || !channel || !online) return;
    const meta = presenceMeta();
    const key = JSON.stringify(meta);
    if (key === trackedKey) return;
    const wait = lastTrackAt + PRESENCE_GAP_MS - Date.now(); // the server's window is wall-clock
    if (wait > 0) {
      if (!trackTimer) trackTimer = setTimeout(() => { trackTimer = null; pushPresence(); }, wait);
      return;
    }
    lastTrackAt = Date.now();
    trackedKey = key;
    void channel.track(meta).catch(() => { trackedKey = ""; });
  };
  /** Keys in the last presence sync: a ghost outside it is only kept while
   *  its positions are still arriving. */
  let presentKeys = new Set<string>();
  /* A closed channel used to stay closed: `online` went false and nothing
     ever rejoined, so one dropped socket (a phone waking up, a wifi blip, the
     presence limit above) made a player a ghost for the rest of the visit. */
  let rejoinTimer: ReturnType<typeof setTimeout> | null = null;
  let rejoinDelay = 2000;
  const scheduleRejoin = () => {
    if (disposed || rejoinTimer || localMode) return;
    rejoinTimer = setTimeout(() => {
      rejoinTimer = null;
      if (disposed) return;
      const old = channel;
      channel = null; // so the old channel's CLOSED callback is ignored
      if (old) void supabase.removeChannel(old);
      join();
    }, rejoinDelay);
    rejoinDelay = Math.min(rejoinDelay * 2, 30000);
  };
  const join = () => {
    const ch = supabase.channel(room, {
      config: {
        presence: { key: sessionId },
        broadcast: { self: false, ack: false },
      },
    });
    channel = ch;
    ch
      .on("presence", { event: "sync" }, () => {
        const state = ch.presenceState<{ name: string; char: string; day?: boolean; userId?: string | null }>();
        const keys = new Set(Object.keys(state));
        presentKeys = keys;
        for (const key of [...peerMeta.keys()]) if (!keys.has(key)) peerMeta.delete(key);
        // Spawn newcomers, drop leavers.
        for (const key of keys) {
          if (key === sessionId) continue;
          const meta = state[key][0];
          if (meta) peerMeta.set(key, { name: meta.name, userId: meta.userId ?? null });
          // Blocked players never get a ghost (and lose one they had).
          if (keyBlocked(key)) {
            removeGhost(key);
            continue;
          }
          if (!ghosts.has(key) && meta) {
            void spawnGhost(key, meta.char, meta.name, meta.userId ?? null);
          } else if (meta) {
            const g = ghosts.get(key);
            if (g) setGhostName(g, remoteName(meta.name,g.label));
            if (g && meta.userId && g.userId !== meta.userId) g.userId = meta.userId;
          }
        }
        for (const [key, g] of [...ghosts]) {
          // Positions still arriving means they are here, whatever presence
          // says: their presence may simply not have caught up yet.
          if (!keys.has(key) && performance.now() - g.heardAt > 4000) removeGhost(key);
        }
        // On first sync, adopt any peer's day/night so latecomers see the
        // same world the existing crew is in.
        if (!appliedInitial) {
          for (const key of keys) {
            if (key === sessionId) continue;
            const meta = state[key][0];
            if (meta && typeof meta.day === "boolean") {
              appliedInitial = true;
              myDay = meta.day;
              onTimeMode?.(meta.day, true);
              break;
            }
          }
        }
        publishSafetyPeers();
        onPeers(keys.size, online);
      })
      .on("broadcast", { event: "pos" }, ({ payload }) => {
        receivePosition(payload);
      })
      .on("broadcast", { event: "sky-tag" }, ({payload}) => receiveTag(payload))
      .on("broadcast", { event: "chat" }, ({ payload }) => {
        const m = payload as { id: string; name: string; text: string; near?: { x: number; z: number } };
        if (!m?.text) return;
        if (m.near) {
          const here = prevMe ?? ownState;
          if (!here || Math.hypot(m.near.x - here.x, m.near.z - here.z) > NEARBY_CHAT_RADIUS) return;
        }
        const g = ghosts.get(m.id);
        const fromId = g?.userId ?? peerMeta.get(m.id)?.userId ?? undefined;
        if (isBlocked(m.name, fromId) || keyBlocked(m.id)) return;
        if (g) showChatOn(g, m.text);
        noteSafetyContent("city", { name: m.name, id: fromId, text: m.text });
        onChat({ id: `${m.id}-${Date.now()}`, name: m.name, text: m.text, ts: Date.now(), fromId, scope: m.near ? "near" : "all" });
      })
      .on("broadcast", { event: "time-mode" }, ({ payload }) => {
        const p = payload as { day: boolean; id: string };
        if (!p || p.id === sessionId) return;
        myDay = !!p.day;
        appliedInitial = true;
        onTimeMode?.(myDay, true);
      })
      .on("broadcast", { event: "emote" }, ({ payload }) => {
        const p = payload as { id: string; emote: EmoteName };
        if (!p || p.id === sessionId || keyBlocked(p.id)) return;
        const g = ghosts.get(p.id);
        if (g) playEmoteOn(g, p.emote);
        onEmote?.(p.emote, true);
      })
      .on("broadcast", { event: "bump" }, ({ payload }) => {
        const p = payload as { id: string; x: number; y: number; z: number; dirX: number; dirZ: number; speed: number };
        if (!p || p.id === sessionId || keyBlocked(p.id)) return;
        onBump?.(p.x, p.y, p.z, p.dirX, p.dirZ, p.speed);
      })
      .on("broadcast", { event: "play" }, ({ payload }) => {
        const p = payload as { id: string; ev: PlayEvent };
        if (!p || !p.ev || p.id === sessionId || keyBlocked(p.id)) return;
        onPlay?.(p.ev, p.id);
      })
      .on("broadcast", { event: "rebel" }, ({ payload }) => {
        const p = payload as RebelEvent & { id: string };
        if (!p || p.id === sessionId) return;
        onRebel?.(p);
      })
      .subscribe((status) => {
        if (ch !== channel) return; // a channel we already replaced
        online = status === "SUBSCRIBED";
        if (online) {
          rejoinDelay = 2000;
          trackedKey = ""; // a fresh channel knows nothing about us yet
          pushPresence();
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          scheduleRejoin();
        }
        onPeers(Object.keys(ch.presenceState()).length, online);
      });
  };
  try {
    if (!localMode) join();
  } catch {
    online = false;
    onPeers(0, false);
  }

  // A block (or unblock) lands instantly: drop the ghost now, or respawn an
  // unblocked one from presence. Only reacts to the block list itself —
  // setSafetyPeers fires the same event, and reacting to that would loop.
  let seenBlocked = blockedList();
  const unsubSafety = subscribeSafety(() => {
    if (blockedList() === seenBlocked) return;
    seenBlocked = blockedList();
    for (const key of [...ghosts.keys()]) if (keyBlocked(key)) removeGhost(key);
    if (channel) {
      const state = channel.presenceState<{ name: string; char: string; userId?: string | null }>();
      for (const key of Object.keys(state)) {
        const meta = state[key][0];
        if (key === sessionId || !meta || ghosts.has(key) || keyBlocked(key)) continue;
        void spawnGhost(key, meta.char, meta.name, meta.userId ?? null);
      }
    }
    publishSafetyPeers();
  });

  /* What a load test reads (scripts/city-crowd.mjs): the room as this client
     sees it, the rate it chose, and what it actually sent and heard. */
  const netHook = {
    stats() {
      const secs = Math.max(0.001, (performance.now() - stats.since) / 1000);
      let drawn = 0, thinned = 0, labels = 0;
      for (const g of ghosts.values()) { if (g.lod === 0) drawn++; else if (g.lod === 1) thinned++; else if (g.lod === 2) labels++; }
      return {
        room: stats.room, movers: stats.movers, sendHz: +stats.sendHz.toFixed(2),
        sentPerSec: +(stats.sent / secs).toFixed(2), heardPerSec: +(stats.heard / secs).toFixed(2),
        ghosts: ghosts.size, drawn, thinned, labels, updateMs: +stats.updateMs.toFixed(3), online,
      };
    },
    reset() { stats.sent = 0; stats.heard = 0; stats.since = performance.now(); },
  };
  (window as unknown as Record<string, unknown>).__cityNet = netHook;

  return {
    peerStates() {
      return [...ghosts.values()].map(g=>({name:g.label,char:g.char,design:g.proc?.group.userData.characterId ?? null,mount:g.mountKind,...g.target}));
    },
    skyState() {
      const it=tagger();
      return {it,self:it===sessionId,players:riders().filter(r=>r.playing).length,name:riders().find(r=>r.id===it)?.name ?? null,online};
    },
    update(dt, me) {
      ownState = me;
      frameNo++;

      const t0 = performance.now();
      // Our own velocity, smoothed, sent so peers can dead-reckon us.
      if (prevMe && dt > 0) {
        const a = 1 - Math.exp(-dt * 10);
        const jump = Math.hypot(me.x - prevMe.x, me.z - prevMe.z) > 40; // a teleport is not a speed
        myVel.x += ((jump ? 0 : (me.x - prevMe.x) / dt) - myVel.x) * a;
        myVel.y += ((jump ? 0 : (me.y - prevMe.y) / dt) - myVel.y) * a;
        myVel.z += ((jump ? 0 : (me.z - prevMe.z) / dt) - myVel.z) * a;
      }
      prevMe = { x: me.x, y: me.y, z: me.z };

      // Budgeted position broadcast — only when something changed, and only
      // as often as the room can afford (see realtimeBudget.ts).
      const now = performance.now();
      const room = roomSize();
      const meMoving = Math.hypot(myVel.x, myVel.z) > 0.3 || Math.abs(myVel.y) > 0.5;
      let movers = meMoving ? 1 : 0;
      let nearest = Infinity;
      for (const g of ghosts.values()) {
        if (now - g.movingAt < 2500) movers++;
        const d = Math.hypot(g.target.x - me.x, g.target.z - me.z);
        if (d < nearest) nearest = d;
      }
      let hz = fanoutHz(room, { movers: Math.max(1, movers) });
      // Nobody near enough to see your feet: a slower stream is plenty.
      if (nearest > NEAR_AUDIENCE_M) hz = Math.min(hz, 2);
      const sendGap = Math.max(MIN_SEND_INTERVAL_MS, 1000 / hz);
      stats.sendHz = 1000 / sendGap; stats.room = room; stats.movers = Math.max(1, movers);
      if (!document.hidden && online && (channel || local) && now - lastSend > sendGap) {
        const moved =
          !lastSent ||
          Math.abs(lastSent.x - me.x) > 0.03 ||
          Math.abs(lastSent.y - me.y) > 0.03 ||
          Math.abs(lastSent.z - me.z) > 0.03 ||
          Math.abs(lastSent.yaw - me.yaw) > 0.02 ||
          lastSent.char !== me.char ||
          lastSent.mount !== me.mount || lastSent.flap !== me.flap || lastSent.skyTag !== me.skyTag || lastSent.air !== me.air || !!lastSent.jet !== !!me.jet || (lastSent.sea?.k ?? null) !== (me.sea?.k ?? null) || (!!me.jet && JSON.stringify(lastSent.jet) !== JSON.stringify(me.jet)) ||
          // A dance is a state, not an event, so it rides the position
          // broadcast — but starting one usually means standing perfectly
          // still, which is exactly the case this check would otherwise skip.
          (lastSent.dance ?? null) !== (me.dance ?? null) ||
          Math.abs((lastSent.scale ?? 1) - (me.scale ?? 1)) > 0.01 ||
          now - lastSend > heartbeatSec(room) * 1000; // heartbeat, rarer in a crowd
        if (moved) {
          lastSend = now;
          const charChanged = lastSent?.char !== me.char;
          lastSent = { ...me };
          if (charChanged) pushPresence();
          // Stickers only when they change, and now and then for newcomers.
          const stickerKey = JSON.stringify(me.stickers ?? []);
          const withStickers = stickerKey !== stickersSentKey || now - stickersSentAt > STICKER_RESEND_MS;
          if (withStickers) { stickersSentKey = stickerKey; stickersSentAt = now; }
          const { stickers, ...rest } = me;
          const payload = {
            id: sessionId, name: myName, userId: myUserId, ...rest,
            x: r2(me.x), y: r2(me.y), z: r2(me.z), yaw: r2(me.yaw),
            v: meMoving ? [r2(myVel.x), r2(myVel.y), r2(myVel.z)] : undefined,
            ...(withStickers ? { stickers: stickers ?? [] } : {}),
            skyEvent,
          };
          const packet = { type: "broadcast" as const, event: "pos", payload };
          stats.sent++;
          if (local) local.postMessage(packet);
          else if (channel) void channel.send(packet);
        }
      }

      const list = riders();
      const self = list.find(r=>r.id===sessionId);
      if (self && tagger() === sessionId) {
        const other = list.find(r=>canSkyTag(self,r,Date.now(),skyEvent?.at ?? 0));
        if (other) {
          const ev={from:sessionId,to:other.id,at:Date.now()}; skyEvent=ev;
          if(local) local.postMessage({event:"sky-tag",payload:ev});
          else if(channel) void channel.send({type:"broadcast",event:"sky-tag",payload:ev});
        }
      }
      // Interpolate ghosts toward their latest reported state.
      for (const [id, g] of ghosts) {
        if (local && now - g.heardAt > 60000) { removeGhost(id); continue; }
        if (!local && !presentKeys.has(id) && now - g.heardAt > 8000) { removeGhost(id); continue; }
        const p = g.group.position;
        // Riding something drawn from the clock: stand exactly on it.
        const rp = g.ride ? opts.rideAt?.(g.ride) : null;
        if (rp) {
          g.target.x = rp.x;
          g.target.y = rp.y;
          g.target.z = rp.z;
          p.set(rp.x, rp.y, rp.z);
        }
        const k = 1 - Math.pow(0.002, dt);
        const wasAt = p.x;
        // Dead reckoning: where they will be by now if they kept going.
        const lead = Math.min(MAX_LEAD_S, Math.max(0, (now - g.heardAt) / 1000));
        // (Not on a ride: the ride's own clock already says where they are.)
        const drift = rp ? 0 : lead;
        const tx = g.target.x + g.vel.x * drift;
        const ty = g.target.y + g.vel.y * drift;
        const tz = g.target.z + g.vel.z * drift;
        if ((p.x - tx) ** 2 + (p.y - ty) ** 2 + (p.z - tz) ** 2 > 1600) p.set(tx, ty, tz);
        p.x += (tx - p.x) * k;
        p.y += (ty - p.y) * k;
        p.z += (tz - p.z) * k;

        // ---- Distance LOD ------------------------------------------------
        const dMe = Math.hypot(p.x - me.x, p.z - me.z);
        const lod = dMe > LOD_HIDE_M ? 3 : dMe > LOD_LABEL_M ? 2 : dMe > LOD_THIN_M ? 1 : 0;
        if (lod !== g.lod) {
          g.lod = lod;
          g.group.visible = lod < 3;
          if (g.inst) g.inst.visible = lod < 2;
          if (g.nameSprite) g.nameSprite.scale.set(lod >= 2 ? 7.2 : 3.6, lod >= 2 ? 1.58 : 0.79, 1);
          if (g.mount) g.mount.group.visible = lod < 2;
        }
        // In a jet the pilot is in the cockpit: the jet is drawn instead.
        g.group.visible = lod < 3 && !g.jet;
        if (g.bumpVel.lengthSq() > 0.0001) {
          p.x += g.bumpVel.x * dt;
          p.z += g.bumpVel.z * dt;
          g.bumpVel.multiplyScalar(Math.pow(0.025, dt));
        } else {
          g.bumpVel.set(0, 0, 0);
        }
        let d = g.target.yaw - g.group.rotation.y;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        g.group.rotation.y += d * Math.min(1, dt * 8);
        if (g.inst && g.stickerWant !== undefined) {
          const key = g.stickerWant + g.inst.uuid;
          if (key !== g.stickerKey) { g.stickerKey = key; applyStickers(g.inst, g.stickers ?? []); }
        }

        // Smoothly ease body scale toward the peer's target so size
        // changes don't pop — and don't blow up the label sprite.
        if (g.inst) {
          const sk = 1 - Math.pow(0.01, dt);
          g.appliedScale += (g.target.scale - g.appliedScale) * sk;
          g.inst.scale.setScalar(g.baseFit * g.appliedScale);
        }

        if (g.mount?.group.name !== g.mountKind) {
          g.mount?.dispose(); g.mount = g.mountKind ? buildPegasus(new THREE.Vector3(),g.mountKind) : null;
          if (g.mount) { scene.add(g.mount.group); g.mount.group.visible = g.lod < 2; }
        }
        if (g.mount) {
          g.mount.pose={x:p.x,y:p.y-MOUNT_SEAT,z:p.z,yaw:g.group.rotation.y,bank:0,flap:g.flap};
          g.mount.update(dt,now);
        }
        // A ghost too far away to be drawn has no skeleton worth posing.
        const posing = g.lod < 2;
        if (!posing && g.proc) { g.prevPos.copy(p); g.prevYaw = g.group.rotation.y; }
        // Walk vs idle from how far the ghost still has to travel.
        const moving =
          Math.hypot(tx - p.x, tz - p.z) > 0.25 || Math.abs(wasAt - p.x) > 0.02 || Math.hypot(g.vel.x, g.vel.z) > 0.5;
        const want: "walk" | "idle" = !g.mountKind && moving && g.walk ? "walk" : "idle";
        if (want !== g.active && g.mixer && posing) {
          const from = g.active === "walk" ? g.walk : g.idle;
          const to = want === "walk" ? g.walk : g.idle;
          if (to) {
            to.reset().fadeIn(0.2).play();
            from?.fadeOut(0.2);
            g.active = want;
          }
        }
        // ---- Dance ------------------------------------------------------
        // A peer sends the dance id; the beat comes from the shared clock, so
        // everyone doing the same dance is in step without any phase sync.
        const wantDance = findDance(g.dance);
        if (wantDance) g.danceDef = wantDance;
        g.danceWeight = stepDanceWeight(g.danceWeight, !!wantDance, dt);
        // Keep evaluating through the fade-OUT too. `ghostPose` is one buffer
        // shared by the whole crowd, so a ghost that stopped dancing and left
        // it stale would spend its quarter-second fade wearing whichever pose
        // the next ghost in the loop happened to write.
        // Each peer performs it in their own body: a fixed timing offset and
        // amplitude hashed off their session id, so a room of people doing the
        // same move is a room of people rather than a mirror array.
        if (g.danceWeight > 0 && g.danceDef) evalDanceGrooved(g.danceDef, ghostPose, g.groove);
        else g.danceDef = null;

        // Thinned ghosts pose every third frame with the time saved up.
        g.animAcc += dt;
        const animDt = g.animAcc;
        const animate = posing && (g.lod === 0 || (frameNo + hashKey(id)) % 3 === 0);
        if (animate) { g.animAcc = 0; g.mixer?.update(animDt); }
        // Model-less peers get the same rig the local pilot uses, fed
        // from the motion we just interpolated. It reads as a real gait
        // because the speed is real — it's how far they actually moved.
        if (g.proc && animate) {
          const step = Math.hypot(p.x - g.prevPos.x, p.z - g.prevPos.z);
          let dy = g.group.rotation.y - g.prevYaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          g.proc.update(animDt, {
            speed: step / Math.max(animDt, 1e-4),
            // Peers report position, not contact — treat a clear rise as
            // airborne so jumps and jetpack climbs still read.
            grounded: !g.air && !g.mountKind,
            verticalVel: (p.y - g.prevPos.y) / Math.max(animDt, 1e-4),
            yawRate: dy / Math.max(animDt, 1e-4),
            thrusting: false,
            dance:
              g.mountKind ? {pose:riderPose,weight:1} : g.danceWeight > 0
                ? { pose: ghostPose, weight: g.danceWeight, lag: g.danceDef?.lag }
                : null,
          });
          g.prevPos.copy(p);
          g.prevYaw = g.group.rotation.y;
        } else if (g.danceSk && animate) {
          // GLB peers: the mixer has just written the walk/idle pose onto every
          // bone, so the dance slerps on top of a live frame and blends away
          // cleanly when the peer stops.
          if (g.mountKind) {
            applyDancePose(g.danceSk,riderPose,1,animDt); g.danceReleased=false;
          } else if (g.danceWeight > 0) {
            applyDancePose(g.danceSk, ghostPose, g.danceWeight, animDt, g.danceDef?.lag);
          }
          else if (g.danceReleased === false) {
            releaseDanceSkeleton(g.danceSk);
            g.danceReleased = true;
          }
          if (g.danceWeight > 0) g.danceReleased = false;
        }

        // Emote bubble lifecycle: bob, fade, then detach.
        if (g.emote) {
          g.emote.t += dt;
          const u = g.emote.t / g.emote.life;
          if (u >= 1) {
            g.group.remove(g.emote.sprite);
            g.emote.sprite.material.dispose();
            (g.emote.sprite.material.map as THREE.Texture | null)?.dispose();
            g.emote = undefined;
          } else {
            g.emote.sprite.position.y = 3.0 + Math.sin(g.emote.bob + g.emote.t * 4) * 0.15 + u * 0.4;
            const fade = u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15;
            g.emote.sprite.material.opacity = fade;
          }
        }

        // Chat bubble lifecycle: hold, then fade out near the end.
        if (g.chat) {
          g.chat.t += dt;
          const u = g.chat.t / g.chat.life;
          if (u >= 1) {
            g.group.remove(g.chat.sprite);
            g.chat.sprite.material.dispose();
            (g.chat.sprite.material.map as THREE.Texture | null)?.dispose();
            g.chat = undefined;
          } else {
            const fade = u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15;
            g.chat.sprite.material.opacity = fade;
          }
        }
      }
      const spent = performance.now() - t0;
      stats.updateMs += (spent - stats.updateMs) * 0.1;
    },
    sendChat(text, scope = "all") {
      const here = prevMe ?? ownState;
      const near = scope === "near" && here ? { x: Math.round(here.x * 10) / 10, z: Math.round(here.z * 10) / 10 } : undefined;
      const msg = { id: sessionId, name: myName, text: text.slice(0, 280), ...(near ? { near } : {}) };
      onChat({ id: `${sessionId}-${Date.now()}`, name: myName, text: msg.text, ts: Date.now(), self: true, scope: near ? "near" : "all" });
      if (online && channel) {
        void channel.send({ type: "broadcast", event: "chat", payload: msg });
      }
    },
    setName(name) {
      myName = remoteName(name,myName);
      lastSend = 0; lastSent = null; // the next frame broadcasts the new name
      pushPresence();
    },
    setUserId(userId) {
      myUserId = userId;
      pushPresence();
    },
    getNearestPlayer(x, _y, z, radius) {
      let best: NearbyPerson | null = null;
      const r2 = radius * radius;
      for (const g of ghosts.values()) {
        if (!g.userId) continue;
        const p = g.group.position;
        if (p.y < -100) continue;
        const dx = p.x - x;
        const dz = p.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        if (!best || d2 < best.distSq) {
          best = { kind: "player", ref: g.userId, name: g.label, distSq: d2 };
        }
      }
      return best;
    },
    getPlayerPosition(userId) {
      for (const g of ghosts.values()) {
        if (g.userId === userId) {
          const p = g.group.position;
          return { x: p.x, y: p.y, z: p.z };
        }
      }
      return null;
    },
    showEmoteOnGhost(sid, emote) {
      const g = ghosts.get(sid);
      if (g) playEmoteOn(g, emote);
    },
    countRiding(prefix) {
      let n = 0;
      for (const g of ghosts.values()) if (g.ride && g.ride.startsWith(prefix)) n++;
      return n;
    },
    countDancersNear(x, z, radius) {
      const r2 = radius * radius;
      let n = 0;
      for (const g of ghosts.values()) {
        // Somebody holding a yoga pose at the ashram is not dancing.
        if (!g.dance || isHeldPose(g.dance)) continue;
        const p = g.group.position;
        if (p.y < -100) continue; // not spawned yet
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < r2) n++;
      }
      return n;
    },
    sendTimeMode(day) {
      myDay = !!day;
      appliedInitial = true;
      if (online && channel) {
        void channel.send({
          type: "broadcast",
          event: "time-mode",
          payload: { id: sessionId, day: myDay },
        });
        pushPresence();
      }
    },
    sendEmote(emote) {
      onEmote?.(emote, false);
      if (online && channel) {
        void channel.send({
          type: "broadcast",
          event: "emote",
          payload: { id: sessionId, emote },
        });
      }
    },
    sendRebel(ev) {
      if (online && channel) {
        void channel.send({
          type: "broadcast",
          event: "rebel",
          payload: { ...ev, id: sessionId },
        });
      }
    },
    sendPlay(ev) {
      const payload = { id: sessionId, ev };
      if (local) local.postMessage({ event: "play", payload });
      else if (online && channel) void channel.send({ type: "broadcast", event: "play", payload });
    },
    selfId: sessionId,
    jetPeers() {
      const out: Array<{ id: string; x: number; y: number; z: number; k: string; p: number; q: [number, number, number, number]; b: number }> = [];
      for (const [id, g] of ghosts) {
        if (!g.jet || g.lod >= 2) continue;
        const p = g.group.position;
        out.push({ id, x: p.x, y: p.y, z: p.z, ...g.jet });
      }
      return out;
    },
    seaPeers() {
      const out: Array<{ id: string; x: number; y: number; z: number; k: string; q: [number, number, number, number] }> = [];
      for (const [id, g] of ghosts) {
        if (!g.sea || g.lod >= 3 || !g.group.visible || keyBlocked(id)) continue;
        const p = g.group.position;
        out.push({ id, x: p.x, y: p.y, z: p.z, k: g.sea.k, q: g.sea.q });
      }
      return out;
    },
    mapPeers() {
      const out: Array<{ id: string; name: string; userId: string | null; x: number; y: number; z: number; mount: MountKind | null; char: string }> = [];
      for (const [id, g] of ghosts) {
        const p = g.group.position;
        // A ghost that has not heard a position yet still sits at the -500 placeholder.
        if (p.y < -450 && g.target.y < -450) continue;
        if (keyBlocked(id)) continue;
        out.push({ id, name: g.label, userId: g.userId, x: p.x, y: p.y, z: p.z, mount: g.mountKind, char: g.proc?.group.userData.characterId ?? g.char });
      }
      return out;
    },
    peerRides() {
      const out: string[] = [];
      for (const [id, g] of ghosts) if (g.ride && !keyBlocked(id)) out.push(g.ride);
      return out;
    },
    forEachPeer(cb) {
      for (const [id, g] of ghosts) {
        const p = g.group.position;
        if (p.y < -100) continue;
        cb(id, g.label, p.x, p.y, p.z);
      }
    },
    forEachOccupant(cb) {
      for (const g of ghosts.values()) {
        const p = g.group.position;
        if (p.y < -100) continue; // not spawned yet
        cb(p.x, p.y, p.z);
      }
    },
    pushFrom(x, y, z, dirX, dirZ, speed, dt) {
      const len = Math.hypot(dirX, dirZ);
      if (len < 0.001 || speed < 0.5) return;
      const nx = dirX / len;
      const nz = dirZ / len;
      const radius = 1.75;
      let hit = false;
      for (const g of ghosts.values()) {
        const p = g.group.position;
        if (p.y < -100 || Math.abs(p.y - y) > 2.6) continue;
        const dx = p.x - x;
        const dz = p.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        const d = Math.sqrt(d2);
        const overlap = (radius - d) / radius;
        const shove = Math.min(10, 2.8 + speed * 0.32) * overlap;
        g.bumpVel.x += nx * shove * dt * 14;
        g.bumpVel.z += nz * shove * dt * 14;
        hit = true;
      }
      const now = performance.now();
      if (hit && online && channel && now - lastBumpSend > Math.max(90, 1000 / fanoutHz(roomSize(), { max: 11 }))) {
        lastBumpSend = now;
        void channel.send({
          type: "broadcast",
          event: "bump",
          payload: { id: sessionId, x, y, z, dirX: nx, dirZ: nz, speed },
        });
      }
    },
    dispose() {
      disposed = true;
      const w = window as unknown as Record<string, unknown>;
      if (w.__cityNet === netHook) delete w.__cityNet;
      unsubSafety();
      for (const key of [...ghosts.keys()]) removeGhost(key);
      if(local) { local.postMessage({event:"leave",id:sessionId}); local.close(); }
      if (trackTimer) clearTimeout(trackTimer);
      if (rejoinTimer) clearTimeout(rejoinTimer);
      const ch = channel;
      channel = null;
      if (ch) void supabase.removeChannel(ch);
    },
  };
}
