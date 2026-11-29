/**
 * Vibe Royale: a battle royale in Vibe City.
 *
 * Press Battle Royale and a lobby opens for twenty seconds (eight on your
 * own); anybody else in the city is invited. Then everybody jumps out over
 * the city on a chute, lands with nothing, and loots crates on the streets
 * for the Vibe Arms guns, pineapple bombs and med kits. A zone closes in, and
 * the last one standing wins. Bots fill the field when few people are on.
 *
 * - **The match is a number**, its start time in ms. The zone, the crates
 *   and the bots' names all come from it (`rules.ts`), so nothing about the
 *   world needs to be sent.
 * - **No server.** The lowest id in the match (`hostOf`) simulates the bots
 *   and says where they are five times a second; everybody else draws them.
 *   Somebody hit decides for themselves: a round that finds you is sent to
 *   you, and you say when you are out.
 * - **Guns are Mayhem's** (`mayhem.setArena`): while you are in a match the
 *   police stand down, health does not grow back, and what is in your hands
 *   is what you found. Everything you bought is back when it ends.
 *
 * Messages ride the city's `sendPlay` as `{ k: "royale", t, ... }`, so the
 * `?net=local` BroadcastChannel transport tests the whole thing in one
 * browser. `window.__cityRoyale` drives it from a script.
 */
import * as THREE from "three";
import type { GunKind, Mayhem, MayhemArena } from "@/city/mayhem";
import type { Multiplayer, PlayEvent } from "@/components/city/multiplayer";
import { createAvatar, type Avatar } from "@/oni/world/avatars";
import { CHARACTERS } from "@/lib/characters";
import {
  botName, botsFor, CHUTE_FALL, circles, CRATE_COUNT, crates, dropSpot, DROP_Y, GRACE_S, hostOf,
  LOBBY_S, LOOT_INFO, MATCH_S, MEDKIT_HP, outside, PINEAPPLES_PER_CRATE, SOLO_LOBBY_S, zoneAt,
  type Crate, type LootKind, type Zone,
} from "./rules";

export type RoyalePhase = "off" | "lobby" | "drop" | "fight" | "out" | "done";

export interface RoyaleHud {
  phase: RoyalePhase;
  /** Seconds until the drop, in the lobby. */
  startsIn: number;
  humans: number;
  bots: number;
  alive: number;
  total: number;
  kills: number;
  zone: Zone | null;
  me: { x: number; z: number };
  outside: boolean;
  feed: Array<{ at: number; text: string }>;
  place: number | null;
  winner: string | null;
  won: boolean;
  /** Somebody else's lobby you could still get into. */
  invite: { by: string; startsIn: number } | null;
}

export interface Royale {
  /** Join the open lobby, or open one. */
  join(): void;
  /** Leave the lobby, or give up the match. */
  leave(): void;
  update(dt: number, ctx: { me: THREE.Vector3; grounded: boolean; driving: boolean }): void;
  onPlay(ev: PlayEvent, from: string): void;
  /** Your health ran out. True when it was the match's to take. */
  down(): boolean;
  /** Falling on the chute: the city caps your fall speed. */
  chute(): boolean;
  /** In a match and still standing. */
  fighting(): boolean;
  hud(): RoyaleHud;
  dispose(): void;
  debug(): unknown;
  /** For a harness: move the match clock on by `s` seconds on this device. */
  seek(s: number): void;
  /** For a harness: hurt bot `i` as if you shot it. */
  hurtBot(i: number, dmg: number): void;
  /** For a harness: open the crate `i` wherever you are. */
  take(i: number): void;
}

export interface RoyaleOpts {
  scene: THREE.Scene;
  mayhem: Mayhem;
  mp: () => Multiplayer | null;
  blocked: () => ((x: number, z: number, y: number) => boolean) | null;
  pitch: number;
  half: number;
  lowDetail: boolean;
  name: () => string;
  /** Put the player in the sky at (x, y, z), out of any car. */
  drop(x: number, y: number, z: number): void;
  sound(kind: "go" | "loot" | "kill" | "down" | "win" | "tick"): void;
  /** Something worth a toast: a find, a kill, the zone moving. */
  say(text: string, detail?: string): void;
  /** Somebody else opened a lobby. */
  onInvite(by: string, startsIn: number): void;
}

interface Member {
  name: string;
  alive: boolean;
  kills: number;
  /** performance.now() of the last word from them. */
  heard: number;
}

interface Bot {
  i: number;
  id: string;
  name: string;
  avatar: Avatar;
  canopy: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  /** Where the host last said it was, for the others to ease toward. */
  wx: number;
  wz: number;
  yaw: number;
  wyaw: number;
  hp: number;
  alive: boolean;
  fallen: number;
  speed: number;
  gun: GunKind;
  cool: number;
  goal: { x: number; z: number } | null;
  target: string | null;
  think: number;
  shots: number;
  tx: number;
  tz: number;
  /** Who hit it last, for the kill. */
  by: string;
}

interface Match {
  id: number;
  seed: number;
  roster: Map<string, Member>;
  started: boolean;
  nBots: number;
  bots: Bot[];
  crates: Crate[];
  taken: Set<number>;
  cs: ReturnType<typeof circles>;
  alive: boolean;
  kills: number;
  place: number | null;
  winner: string | null;
  doneAt: number;
  feed: Array<{ at: number; text: string }>;
  lastBy: { id: string; name: string };
  landed: boolean;
  dropAt: number;
}

const BOT_SPEED = 4.3;
const SIGHT = 34;
const GONE_MS = 12000;
const BOT_GUNS: GunKind[] = ["glock", "glock", "rifle", "paint", "blaster"];

export function createRoyale(o: RoyaleOpts): Royale {
  const group = new THREE.Group();
  group.name = "royale";
  o.scene.add(group);
  const now = () => Date.now() + skew;
  let skew = 0;
  const selfId = () => o.mp()?.selfId ?? "solo";
  let match: Match | null = null;
  /** Lobbies other people opened: match id -> who and their roster. */
  const heard = new Map<number, { by: string; roster: Array<[string, string]>; at: number }>();
  const invited = new Set<number>();

  // ---- The zone: a wall of light and the next circle on the ground ----
  const wallMat = new THREE.MeshBasicMaterial({
    color: 0x8b5cff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 140, 96, 1, true), wallMat);
  wall.position.y = 60;
  wall.renderOrder = 3;
  wall.userData.alwaysDraw = true;
  wall.visible = false;
  group.add(wall);
  const nextMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, fog: false });
  const next = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 128).rotateX(-Math.PI / 2), nextMat);
  next.position.y = 0.2;
  next.userData.alwaysDraw = true;
  next.visible = false;
  group.add(next);

  // ---- Crates --------------------------------------------------------------
  const crateGeo = new THREE.BoxGeometry(0.95, 0.75, 0.95);
  const lidGeo = new THREE.BoxGeometry(1.05, 0.14, 1.05);
  const crateMats = new Map<LootKind, THREE.MeshBasicMaterial>();
  const spriteMats = new Map<LootKind, THREE.SpriteMaterial>();
  const lidMat = new THREE.MeshBasicMaterial({ color: 0x2a1f3d });
  const crateMat = (k: LootKind) => {
    let m = crateMats.get(k);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: LOOT_INFO[k].color });
      crateMats.set(k, m);
    }
    return m;
  };
  const spriteMat = (k: LootKind) => {
    let m = spriteMats.get(k);
    if (!m) {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const g = c.getContext("2d")!;
      g.fillStyle = "rgba(20,14,36,0.72)";
      g.beginPath();
      g.arc(64, 64, 58, 0, Math.PI * 2);
      g.fill();
      g.font = "72px system-ui, 'Apple Color Emoji', 'Noto Color Emoji', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(LOOT_INFO[k].emoji, 64, 70);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      spriteMats.set(k, m);
    }
    return m;
  };
  const crateMeshes: Array<{ g: THREE.Group; sprite: THREE.Sprite }> = [];
  const clearCrates = () => {
    for (const c of crateMeshes) group.remove(c.g);
    crateMeshes.length = 0;
  };
  const buildCrates = (m: Match) => {
    clearCrates();
    const blocked = o.blocked();
    for (const c of m.crates) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(crateGeo, crateMat(c.item));
      box.position.y = 0.38;
      const lid = new THREE.Mesh(lidGeo, lidMat);
      lid.position.y = 0.8;
      const sprite = new THREE.Sprite(spriteMat(c.item));
      sprite.scale.setScalar(1.1);
      sprite.position.y = 1.7;
      g.add(box, lid, sprite);
      g.position.set(c.x, 0, c.z);
      g.rotation.y = c.i * 0.7;
      // A crate inside a wall on this device is simply not there.
      g.visible = !(blocked && blocked(c.x, c.z, 0.6));
      if (!g.visible) m.taken.add(c.i);
      group.add(g);
      crateMeshes.push({ g, sprite });
    }
  };

  // ---- Chutes and tracers -------------------------------------------------
  const canopyGeo = new THREE.SphereGeometry(2.1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.4);
  const canopyMats = [0xff4fd8, 0x4ade80, 0xffc23d, 0x60a5fa, 0xff6b4a].map(
    (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }),
  );
  const myCanopy = new THREE.Mesh(canopyGeo, canopyMats[0]);
  myCanopy.visible = false;
  group.add(myCanopy);

  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe29a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
  tracerGeo.translate(0, 0, 0.5);
  const tracers = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(tracerGeo, tracerMat);
    m.visible = false;
    group.add(m);
    return { m, t: 0 };
  });
  let tracerNext = 0;
  const tracer = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
    const tr = tracers[tracerNext];
    tracerNext = (tracerNext + 1) % tracers.length;
    tr.t = 0.09;
    tr.m.visible = true;
    tr.m.position.set(x, y, z);
    tr.m.scale.set(1, 1, Math.max(0.5, Math.hypot(tx - x, ty - y, tz - z)));
    tr.m.lookAt(tx, ty, tz);
  };
  let bangBudget = 0;

  // ---- Wire ---------------------------------------------------------------
  const send = (ev: Record<string, unknown>) => {
    o.mp()?.sendPlay({ k: "royale", ...ev } as PlayEvent);
  };
  /** Damage waiting to go out, batched so a held trigger is not a packet a round. */
  const pending = new Map<string, { to: string; dmg: number; by: string; byName: string }>();
  let flushT = 0;
  const queue = (to: string, dmg: number, by: string, byName: string) => {
    const key = `${to}|${by}`;
    const p = pending.get(key);
    if (p) p.dmg += dmg;
    else pending.set(key, { to, dmg, by, byName });
  };
  const flush = () => {
    if (!match) return;
    for (const p of pending.values()) send({ t: "hit", id: match.id, to: p.to, dmg: Math.round(p.dmg * 10) / 10, by: p.by, byName: p.byName });
    pending.clear();
  };

  const say = (m: Match, text: string) => {
    m.feed.push({ at: Date.now(), text });
    if (m.feed.length > 6) m.feed.shift();
  };
  const nameOf = (m: Match, id: string): string => {
    if (id === selfId()) return o.name();
    if (id.startsWith("b")) return m.bots[Number(id.slice(1))]?.name ?? "a bot";
    if (id === "zone") return "the zone";
    return m.roster.get(id)?.name ?? "somebody";
  };
  const isHost = (m: Match) => {
    const ids: string[] = [];
    const t = performance.now();
    for (const [id, mem] of m.roster) if (id === selfId() || t - mem.heard < GONE_MS) ids.push(id);
    return hostOf(ids) === selfId();
  };

  // ---- Making a match -------------------------------------------------------
  const newMatch = (id: number, roster: Array<[string, string]>): Match => {
    const m: Match = {
      id, seed: id % 2147483647, roster: new Map(), started: false, nBots: 0, bots: [],
      crates: crates(id % 2147483647, CRATE_COUNT, o.pitch, o.half), taken: new Set(),
      cs: circles(id % 2147483647), alive: true, kills: 0, place: null, winner: null, doneAt: 0,
      feed: [], lastBy: { id: "zone", name: "the zone" }, landed: false, dropAt: 0,
    };
    const t = performance.now();
    for (const [pid, name] of roster) m.roster.set(pid, { name, alive: true, kills: 0, heard: t });
    m.roster.set(selfId(), { name: o.name(), alive: true, kills: 0, heard: t });
    return m;
  };

  const makeBots = (m: Match, n: number) => {
    for (const b of m.bots) disposeBot(b);
    m.bots = [];
    m.nBots = n;
    const humans = [...m.roster.keys()].sort();
    const total = humans.length + n;
    const pool = CHARACTERS;
    for (let i = 0; i < n; i++) {
      const s = dropSpot(m.seed, humans.length + i, total);
      const char = pool[(Math.floor(m.seed / 7) + i * 5) % pool.length].id;
      const name = botName(m.seed, i);
      const avatar = createAvatar({ id: `royale-bot-${i}`, name: `🤖 ${name}`, char });
      avatar.group.position.set(s.x, DROP_Y, s.z);
      group.add(avatar.group);
      const canopy = new THREE.Mesh(canopyGeo, canopyMats[(i + 1) % canopyMats.length]);
      canopy.position.y = 3.4;
      avatar.group.add(canopy);
      m.bots.push({
        i, id: `b${i}`, name, avatar, canopy, x: s.x, z: s.z, y: DROP_Y, wx: s.x, wz: s.z, yaw: 0, wyaw: 0,
        hp: 100, alive: true, fallen: 0, speed: 0, gun: BOT_GUNS[i % BOT_GUNS.length], cool: 1 + i * 0.3,
        goal: null, target: null, think: 0, shots: 0, tx: 0, tz: 0, by: "zone",
      });
    }
  };
  const disposeBot = (b: Bot) => {
    group.remove(b.avatar.group);
    b.avatar.dispose();
  };

  const arena: MayhemArena = {
    targets(out) {
      const m = match;
      if (!m || !m.alive) return;
      for (const b of m.bots) if (b.alive && b.y < 3) out.push({ id: b.id, x: b.x, y: b.y, z: b.z });
      o.mp()?.forEachPeer((id, _l, x, y, z) => {
        const mem = m.roster.get(id);
        if (mem?.alive) out.push({ id, x, y, z });
      });
    },
    hit(id, dmg) {
      hitTarget(id, dmg);
    },
    blast(x, z, r) {
      const m = match;
      if (!m) return;
      for (const b of m.bots) {
        const d = Math.hypot(b.x - x, b.z - z);
        if (b.alive && d < r) hitTarget(b.id, 55 * (1 - d / r) + 12);
      }
      o.mp()?.forEachPeer((id, _l, px, _py, pz) => {
        const d = Math.hypot(px - x, pz - z);
        if (m.roster.get(id)?.alive && d < r) hitTarget(id, 55 * (1 - d / r) + 12);
      });
    },
  };

  const hitTarget = (id: string, dmg: number) => {
    const m = match;
    if (!m) return;
    if (id.startsWith("b") && isHost(m)) hurtBot(m, Number(id.slice(1)), dmg, selfId());
    else queue(id, dmg, selfId(), o.name());
  };

  const hurtBot = (m: Match, i: number, dmg: number, by: string) => {
    const b = m.bots[i];
    if (!b || !b.alive) return;
    b.hp -= dmg;
    b.by = by;
    // Shot at, a bot turns round to deal with it.
    if (by !== "zone") b.target = by;
    if (b.hp <= 0) {
      b.hp = 0;
      send({ t: "out", id: m.id, who: b.id, by, byName: nameOf(m, by) });
      eliminated(m, b.id, by);
    }
  };

  /** Somebody (or a bot) is out. Everybody runs this, the host included. */
  const eliminated = (m: Match, who: string, by: string) => {
    let name: string;
    if (who.startsWith("b")) {
      const b = m.bots[Number(who.slice(1))];
      if (!b || !b.alive) return;
      b.alive = false;
      b.hp = 0;
      name = b.name;
      b.canopy.visible = false;
    } else {
      const mem = m.roster.get(who);
      if (!mem || !mem.alive) return;
      mem.alive = false;
      name = mem.name;
    }
    if (by === selfId() && who !== selfId()) {
      m.kills++;
      o.sound("kill");
    }
    const k = m.roster.get(by);
    if (k && by !== who) k.kills++;
    const killer = nameOf(m, by);
    say(m, by === "zone" ? `🌀 ${name} got caught by the zone` : by === who ? `💨 ${name} left` : `💥 ${killer} took out ${name}`);
  };

  const aliveCount = (m: Match) => {
    let n = 0;
    for (const mem of m.roster.values()) if (mem.alive) n++;
    for (const b of m.bots) if (b.alive) n++;
    return n;
  };

  const start = (m: Match) => {
    m.started = true;
    makeBots(m, botsFor(m.roster.size, o.lowDetail));
    buildCrates(m);
    const humans = [...m.roster.keys()].sort();
    const total = humans.length + m.nBots;
    const s = dropSpot(m.seed, humans.indexOf(selfId()), total);
    o.drop(s.x, DROP_Y, s.z);
    m.dropAt = performance.now();
    m.landed = false;
    o.mayhem.setArena(arena);
    o.sound("go");
    o.say("🪂 Jump! Vibe Royale is on", `${total} in the sky. Land, grab a crate, stay inside the zone. Last one standing wins.`);
  };

  const finish = (m: Match) => {
    if (m.doneAt) return;
    m.doneAt = performance.now();
    let winner: string | null = null;
    for (const [id, mem] of m.roster) if (mem.alive) winner = id === selfId() ? o.name() : mem.name;
    for (const b of m.bots) if (b.alive) winner = b.name;
    m.winner = winner;
    if (m.alive) {
      m.place = 1;
      o.sound("win");
      o.say("👑 Last one standing!", `You won Vibe Royale with ${m.kills} ${m.kills === 1 ? "takedown" : "takedowns"}.`);
      m.alive = false;
      o.mayhem.setArena(null);
    }
  };

  const end = () => {
    const m = match;
    if (!m) return;
    if (m.alive && m.started) o.mayhem.setArena(null);
    for (const b of m.bots) disposeBot(b);
    clearCrates();
    wall.visible = false;
    next.visible = false;
    myCanopy.visible = false;
    match = null;
  };

  // ---- Per frame ---------------------------------------------------------
  let hbT = 0;
  let openT = 0;
  let botsT = 0;
  let zoneAcc = 0;
  let zoneT = 0;
  let lastPhase = -1;
  let chuting = false;
  let tickWas = -1;
  const me = new THREE.Vector3();

  const botAi = (m: Match, b: Bot, dt: number, z: Zone, sinceDrop: number, blocked: (x: number, z: number, y: number) => boolean) => {
    // Out of the zone, the zone takes its toll.
    if (outside(z, b.x, b.z)) {
      b.hp -= z.dps * dt;
      if (b.hp <= 0) {
        b.hp = 0;
        send({ t: "out", id: m.id, who: b.id, by: b.by !== "zone" && b.by ? b.by : "zone", byName: "the zone" });
        eliminated(m, b.id, "zone");
        return;
      }
    }
    b.cool -= dt;
    b.think -= dt;
    const fighting = sinceDrop > DROP_Y / CHUTE_FALL + GRACE_S;
    // Who to fight: the nearest thing in sight.
    if (b.think <= 0) {
      b.think = 0.5 + Math.random() * 0.3;
      let best: string | null = null;
      let bestD = SIGHT;
      const consider = (id: string, x: number, y: number, zz: number) => {
        if (id === b.id || Math.abs(y - b.y) > 4) return;
        const d = Math.hypot(x - b.x, zz - b.z);
        if (d >= bestD) return;
        for (let s = 1.5; s < d - 1; s += 1.6) {
          const k = s / d;
          if (blocked(b.x + (x - b.x) * k, b.z + (zz - b.z) * k, 1.3)) return;
        }
        bestD = d;
        best = id;
      };
      if (m.alive) consider(selfId(), me.x, me.y, me.z);
      o.mp()?.forEachPeer((id, _l, x, y, zz) => {
        if (m.roster.get(id)?.alive) consider(id, x, y, zz);
      });
      for (const ob of m.bots) if (ob.alive && ob.y < 1) consider(ob.id, ob.x, ob.y, ob.z);
      b.target = best;
    }
    const tp = b.target ? posOf(m, b.target) : null;
    if (b.target && !tp) b.target = null;
    let mx = 0;
    let mz = 0;
    // Near the zone's edge, or outside where it is going, getting in comes first.
    const toward = Math.hypot(b.x - z.x, b.z - z.z) > z.r - 5 || (z.shrinking && outside({ ...z, x: z.nx, z: z.nz, r: z.nr }, b.x, b.z));
    if (toward) {
      const dx = z.nx - b.x;
      const dz = z.nz - b.z;
      const d = Math.hypot(dx, dz) || 1;
      mx = dx / d;
      mz = dz / d;
    }
    if (tp) {
      const dx = tp.x - b.x;
      const dz = tp.z - b.z;
      const d = Math.hypot(dx, dz) || 1;
      b.wyaw = Math.atan2(dx, dz);
      if (toward) {
        /* keep running for the zone, shooting as it goes */
      } else if (d > 16) {
        mx = dx / d;
        mz = dz / d;
      } else if (d < 7) {
        mx = -dz / d * 0.7;
        mz = dx / d * 0.7;
      }
      if (fighting && b.cool <= 0 && d < SIGHT) {
        b.cool = 0.75 + Math.random() * 0.7;
        const chance = Math.max(0.15, Math.min(0.6, 0.62 - d / 70));
        const hit = Math.random() < chance;
        const dmg = 6 + Math.random() * 4;
        b.shots++;
        b.tx = hit ? tp.x : tp.x + (Math.random() - 0.5) * 3;
        b.tz = hit ? tp.z : tp.z + (Math.random() - 0.5) * 3;
        drawShot(b);
        if (hit) {
          if (b.target === selfId()) {
            m.lastBy = { id: b.id, name: b.name };
            o.mayhem.hurtPlayer(dmg);
          } else if (b.target!.startsWith("b")) hurtBot(m, Number(b.target!.slice(1)), dmg, b.id);
          else queue(b.target!, dmg, b.id, b.name);
        }
      }
    } else if (!toward) {
      // Nobody about: head somewhere inside the next circle, by way of a crate.
      if (!b.goal || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 2 || outside({ ...z, x: z.nx, z: z.nz, r: Math.max(z.nr, 6) }, b.goal.x, b.goal.z)) {
        const inside = m.crates.filter((c) => Math.hypot(c.x - z.nx, c.z - z.nz) < Math.max(8, z.nr * 0.9));
        const c = inside.length ? inside[Math.floor(Math.random() * inside.length)] : null;
        b.goal = c ? { x: c.x, z: c.z } : { x: z.nx + (Math.random() - 0.5) * 6, z: z.nz + (Math.random() - 0.5) * 6 };
      }
      const dx = b.goal.x - b.x;
      const dz = b.goal.z - b.z;
      const d = Math.hypot(dx, dz) || 1;
      mx = dx / d;
      mz = dz / d;
      b.wyaw = Math.atan2(dx, dz);
    }
    // Step, steering round whatever is in the way.
    b.speed = 0;
    if (mx || mz) {
      const base = Math.atan2(mx, mz);
      for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
        const a = base + off;
        const nx = b.x + Math.sin(a) * BOT_SPEED * dt;
        const nz = b.z + Math.cos(a) * BOT_SPEED * dt;
        if (!blocked(nx, nz, 0.9) && Math.abs(nx) < o.half - 4 && Math.abs(nz) < o.half - 4) {
          b.x = nx;
          b.z = nz;
          b.speed = BOT_SPEED;
          if (!tp) b.wyaw = a;
          break;
        }
        if (off === -1.9) b.goal = null;
      }
    }
    b.wx = b.x;
    b.wz = b.z;
  };

  const posOf = (m: Match, id: string): { x: number; y: number; z: number } | null => {
    if (id === selfId()) return m.alive ? { x: me.x, y: me.y, z: me.z } : null;
    if (id.startsWith("b")) {
      const b = m.bots[Number(id.slice(1))];
      return b && b.alive ? { x: b.x, y: b.y, z: b.z } : null;
    }
    if (!m.roster.get(id)?.alive) return null;
    let p: { x: number; y: number; z: number } | null = null;
    o.mp()?.forEachPeer((pid, _l, x, y, z) => {
      if (pid === id) p = { x, y, z };
    });
    return p;
  };

  const drawShot = (b: Bot) => {
    tracer(b.x, b.y + 1.2, b.z, b.tx, b.y + 1.1, b.tz);
    const d = Math.hypot(b.x - me.x, b.z - me.z);
    if (d < 45 && bangBudget > 0) {
      bangBudget--;
      o.mayhem.sfx(b.gun);
    }
  };

  const api: Royale = {
    join() {
      if (match && !match.doneAt && (match.started ? match.alive : true)) return;
      if (match) end();
      const t = now();
      // Somebody's lobby still open? Get in it.
      let best: number | null = null;
      for (const [id] of heard) if (id - t > 2500 && (best === null || id < best)) best = id;
      if (best !== null) {
        const h = heard.get(best)!;
        match = newMatch(best, h.roster);
        send({ t: "join", id: best, name: o.name() });
        o.say("🪂 You're in", `Vibe Royale drops in ${Math.ceil((best - t) / 1000)} s.`);
        return;
      }
      let peers = 0;
      o.mp()?.forEachPeer(() => peers++);
      // `?royaleLobby=40` holds the lobby open longer, for a harness under SwiftShader.
      const forced = Number(new URLSearchParams(location.search).get("royaleLobby"));
      const id = t + (forced > 0 ? forced : peers > 0 ? LOBBY_S : SOLO_LOBBY_S) * 1000;
      match = newMatch(id, []);
      send({ t: "open", id, roster: [[selfId(), o.name()]], by: o.name() });
      o.say("🪂 Vibe Royale lobby open", peers > 0 ? `Everybody in the city is invited. Drop in ${LOBBY_S} s.` : `Bots will fill the field. Drop in ${SOLO_LOBBY_S} s.`);
    },
    leave() {
      const m = match;
      if (!m) return;
      if (!m.started) send({ t: "leave", id: m.id });
      else if (m.alive && !m.doneAt) {
        send({ t: "out", id: m.id, who: selfId(), by: selfId(), byName: o.name() });
        m.alive = false;
      }
      end();
    },
    chute: () => chuting,
    fighting: () => !!match && match.started && match.alive && !match.doneAt,
    down() {
      const m = match;
      if (!m || !m.started || !m.alive || m.doneAt) return false;
      m.alive = false;
      const mem = m.roster.get(selfId());
      if (mem) mem.alive = false;
      const by = m.lastBy;
      send({ t: "out", id: m.id, who: selfId(), by: by.id, byName: by.name });
      if (by.id !== "zone") {
        const k = m.roster.get(by.id);
        if (k) k.kills++;
      }
      m.place = aliveCount(m) + 1;
      say(m, by.id === "zone" ? `🌀 ${o.name()} got caught by the zone` : `💥 ${by.name} took out ${o.name()}`);
      o.mayhem.setArena(null);
      myCanopy.visible = false;
      chuting = false;
      o.sound("down");
      o.say(`Out! You placed #${m.place}`, `${by.id === "zone" ? "The zone got you" : `${by.name} got you`}. ${m.kills} ${m.kills === 1 ? "takedown" : "takedowns"}.`);
      return true;
    },
    onPlay(ev, from) {
      const e = ev as unknown as { t: string; id: number; [k: string]: unknown };
      if (typeof e.id !== "number") return;
      const m = match && match.id === e.id ? match : null;
      const t = performance.now();
      if (m) {
        const mem = m.roster.get(from);
        if (mem) mem.heard = t;
      }
      switch (e.t) {
        case "open": {
          const roster = (Array.isArray(e.roster) ? e.roster : []) as Array<[string, string]>;
          heard.set(e.id, { by: String(e.by ?? roster[0]?.[1] ?? "Somebody"), roster, at: t });
          if (m) {
            for (const [pid, name] of roster) {
              if (!m.roster.has(pid) && !m.started) m.roster.set(pid, { name, alive: true, kills: 0, heard: t });
            }
            if (m.started && typeof e.nb === "number" && e.nb !== m.nBots && !isHost(m)) makeBots(m, e.nb);
          } else if (match && !match.started && e.id < match.id && e.id - now() > 2500 && match.roster.size === 1) {
            // Two lobbies at once: the one that drops first wins.
            match = newMatch(e.id, roster);
            send({ t: "join", id: e.id, name: o.name() });
          } else if (!match && e.id - now() > 3000 && !invited.has(e.id)) {
            invited.add(e.id);
            o.onInvite(String(e.by ?? "Somebody"), Math.ceil((e.id - now()) / 1000));
          }
          break;
        }
        case "join":
          if (m && !m.started) m.roster.set(from, { name: String(e.name ?? "player"), alive: true, kills: 0, heard: t });
          else {
            const h = heard.get(e.id);
            if (h && !h.roster.some(([p]) => p === from)) h.roster.push([from, String(e.name ?? "player")]);
          }
          break;
        case "leave":
          if (m && !m.started) m.roster.delete(from);
          break;
        case "hb":
          if (m && !m.roster.has(from) && !m.started) m.roster.set(from, { name: String(e.name ?? "player"), alive: true, kills: 0, heard: t });
          break;
        case "bots": {
          if (!m || isHost(m)) break;
          const rows = e.b as number[][];
          if (!Array.isArray(rows)) break;
          rows.forEach((r, i) => {
            const b = m.bots[i];
            if (!b) return;
            b.wx = r[0];
            b.wz = r[1];
            b.wyaw = r[2];
            b.hp = r[3];
            if (r[4] > b.shots) {
              b.shots = r[4];
              b.tx = r[5];
              b.tz = r[6];
              drawShot(b);
            }
          });
          break;
        }
        case "hit": {
          if (!m) break;
          const to = String(e.to);
          const dmg = Number(e.dmg) || 0;
          if (to === selfId()) {
            if (m.alive && m.started && !m.doneAt) {
              m.lastBy = { id: String(e.by), name: String(e.byName ?? "somebody") };
              o.mayhem.hurtPlayer(dmg);
            }
          } else if (to.startsWith("b") && isHost(m)) hurtBot(m, Number(to.slice(1)), dmg, String(e.by));
          break;
        }
        case "out":
          if (m) eliminated(m, String(e.who), String(e.by));
          break;
        case "loot":
          if (m) {
            const i = Number(e.i);
            m.taken.add(i);
            if (crateMeshes[i]) crateMeshes[i].g.visible = false;
          }
          break;
      }
    },
    update(dtIn, ctx) {
      const dt = Math.min(0.1, dtIn);
      me.copy(ctx.me);
      for (const tr of tracers) {
        if (tr.t > 0) {
          tr.t -= dtIn;
          if (tr.t <= 0) tr.m.visible = false;
        }
      }
      bangBudget = Math.min(4, bangBudget + dtIn * 4);
      // Forget lobbies that have dropped.
      const t = now();
      for (const [id, h] of heard) if (t - id > MATCH_S * 1000 || performance.now() - h.at > 8000) heard.delete(id);
      const m = match;
      if (!m) return;
      const host = isHost(m);

      // Heartbeat, and the host's roll call.
      hbT -= dtIn;
      if (hbT <= 0) {
        hbT = 1;
        send({ t: "hb", id: m.id, alive: m.alive, name: o.name() });
        const mem = m.roster.get(selfId());
        if (mem) mem.heard = performance.now();
      }
      openT -= dtIn;
      if (host && openT <= 0 && !m.doneAt) {
        openT = 1;
        send({ t: "open", id: m.id, by: o.name(), roster: [...m.roster].map(([id, mem]) => [id, mem.name]), nb: m.started ? m.nBots : undefined });
      }
      flushT -= dtIn;
      if (flushT <= 0) {
        flushT = 0.15;
        flush();
      }

      if (!m.started) {
        const left = Math.ceil((m.id - t) / 1000);
        if (left !== tickWas && left <= 5 && left > 0) o.sound("tick");
        tickWas = left;
        if (t >= m.id) start(m);
        return;
      }

      const since = (t - m.id) / 1000;
      const z = zoneAt(m.seed, since, m.cs);
      // Drop-out of anybody who has gone quiet.
      const pn = performance.now();
      for (const [id, mem] of m.roster) {
        if (id !== selfId() && mem.alive && pn - mem.heard > GONE_MS) eliminated(m, id, id);
      }

      // You: the chute, the crates, the zone.
      if (m.alive && !m.doneAt) {
        const fallen = (pn - m.dropAt) / 1000;
        chuting = !m.landed && !ctx.driving;
        if (!m.landed && fallen > 1 && (ctx.grounded || ctx.me.y < 1.5)) m.landed = true;
        if (fallen > 40) m.landed = true;
        myCanopy.visible = chuting;
        if (chuting) myCanopy.position.set(ctx.me.x, ctx.me.y + 3.6, ctx.me.z);
        if (!ctx.driving && ctx.me.y < 4) {
          for (const c of m.crates) {
            if (m.taken.has(c.i)) continue;
            if (Math.abs(c.x - ctx.me.x) < 1.7 && Math.abs(c.z - ctx.me.z) < 1.7) {
              open(m, c);
              break;
            }
          }
        }
        if (outside(z, ctx.me.x, ctx.me.z)) {
          zoneAcc += z.dps * dt;
          zoneT -= dt;
          if (zoneT <= 0) {
            zoneT = 0.5;
            m.lastBy = { id: "zone", name: "the zone" };
            const d = zoneAcc;
            zoneAcc = 0;
            o.mayhem.hurtPlayer(d);
          }
        } else zoneAcc = 0;
      } else {
        chuting = false;
        myCanopy.visible = false;
      }
      if (z.phase !== lastPhase && lastPhase >= 0 && m.alive) {
        o.say(z.phase >= 6 ? "🌀 The zone is closing for good" : "🌀 The zone is moving", "Get inside the white ring before it reaches you.");
      }
      lastPhase = z.phase;

      // The zone's look.
      wall.visible = true;
      wall.position.set(z.x, 60, z.z);
      wall.scale.set(Math.max(0.5, z.r), 1, Math.max(0.5, z.r));
      wallMat.opacity = 0.16 + Math.sin(pn / 400) * 0.04;
      next.visible = z.nr > 0.5 && z.nr < z.r - 0.5;
      next.position.set(z.nx, 0.2, z.nz);
      next.scale.set(z.nr, 1, z.nr);

      // Crates bob.
      for (let i = 0; i < crateMeshes.length; i++) {
        const c = crateMeshes[i];
        if (!c.g.visible) continue;
        c.sprite.position.y = 1.7 + Math.sin(pn / 500 + i) * 0.12;
      }

      // Bots.
      const blocked = o.blocked();
      const landY = Math.max(0, DROP_Y - since * CHUTE_FALL);
      for (const b of m.bots) {
        b.y = landY;
        b.canopy.visible = b.alive && landY > 0.5;
        if (b.alive && host && landY <= 0 && blocked) botAi(m, b, dt, z, since, blocked);
        if (!host) {
          b.x += (b.wx - b.x) * Math.min(1, dt * 6);
          b.z += (b.wz - b.z) * Math.min(1, dt * 6);
          if (b.alive && b.hp <= 0) b.alive = false;
        }
        let d = b.wyaw - b.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        b.yaw += d * Math.min(1, dt * 8);
        const g = b.avatar.group;
        if (!b.alive) {
          b.fallen = Math.min(1, b.fallen + dt * 2.5);
          g.rotation.x = -b.fallen * Math.PI * 0.5;
          if (b.fallen >= 1) {
            b.fallen += dt * 0.2;
            g.visible = b.fallen < 1.6;
          }
        }
        g.position.set(b.x, b.y, b.z);
        g.rotation.y = b.yaw;
        const far = Math.hypot(b.x - me.x, b.z - me.z) > 120;
        if (!far && g.visible) b.avatar.update(dt, b.alive && landY <= 0 ? b.speed || Math.hypot(b.wx - b.x, b.wz - b.z) * 4 : 0, landY > 0);
      }
      if (host) {
        botsT -= dtIn;
        if (botsT <= 0 && m.bots.length) {
          botsT = 0.2;
          const r1 = (v: number) => Math.round(v * 10) / 10;
          send({ t: "bots", id: m.id, b: m.bots.map((b) => [r1(b.x), r1(b.z), Math.round(b.wyaw * 100) / 100, Math.round(b.hp), b.shots, r1(b.tx), r1(b.tz)]) });
        }
      }

      // Last one standing.
      if (!m.doneAt && aliveCount(m) <= 1 && since > 2) finish(m);
      if (m.doneAt && pn - m.doneAt > 15000) end();
      if (!m.alive && !m.doneAt && since > MATCH_S + 30) end();
    },
    hud() {
      const m = match;
      const t = now();
      let invite: RoyaleHud["invite"] = null;
      if (!m) {
        for (const [id, h] of heard) {
          const left = (id - t) / 1000;
          if (left > 2.5 && (!invite || left < invite.startsIn)) invite = { by: h.by, startsIn: Math.ceil(left) };
        }
      }
      if (!m) {
        return { phase: "off", startsIn: 0, humans: 0, bots: 0, alive: 0, total: 0, kills: 0, zone: null, me: { x: me.x, z: me.z }, outside: false, feed: [], place: null, winner: null, won: false, invite };
      }
      const since = (t - m.id) / 1000;
      const z = m.started ? zoneAt(m.seed, since, m.cs) : null;
      const phase: RoyalePhase = !m.started ? "lobby" : m.doneAt ? "done" : !m.alive ? "out" : chuting ? "drop" : "fight";
      const nb = m.started ? m.nBots : botsFor(m.roster.size, o.lowDetail);
      return {
        phase,
        startsIn: Math.max(0, Math.ceil((m.id - t) / 1000)),
        humans: m.roster.size,
        bots: nb,
        alive: m.started ? aliveCount(m) : m.roster.size + nb,
        total: m.roster.size + nb,
        kills: m.kills,
        zone: z,
        me: { x: me.x, z: me.z },
        outside: !!z && m.alive && outside(z, me.x, me.z),
        feed: m.feed.slice(-4),
        place: m.place,
        winner: m.winner,
        won: m.place === 1,
        invite: null,
      };
    },
    dispose() {
      end();
      o.scene.remove(group);
      wall.geometry.dispose();
      wallMat.dispose();
      next.geometry.dispose();
      nextMat.dispose();
      crateGeo.dispose();
      lidGeo.dispose();
      lidMat.dispose();
      for (const mm of crateMats.values()) mm.dispose();
      for (const mm of spriteMats.values()) {
        mm.map?.dispose();
        mm.dispose();
      }
      canopyGeo.dispose();
      for (const mm of canopyMats) mm.dispose();
      tracerGeo.dispose();
      tracerMat.dispose();
    },
    debug() {
      const m = match;
      if (!m) return { match: null, heard: [...heard.keys()] };
      return {
        id: m.id, started: m.started, host: isHost(m), alive: m.alive, kills: m.kills, place: m.place, winner: m.winner,
        roster: [...m.roster].map(([id, mem]) => ({ id, ...mem })),
        bots: m.bots.map((b) => ({ name: b.name, x: Math.round(b.x), z: Math.round(b.z), y: Math.round(b.y), hp: Math.round(b.hp), alive: b.alive, target: b.target, shots: b.shots })),
        crates: m.crates.length, taken: m.taken.size, zone: m.started ? zoneAt(m.seed, (now() - m.id) / 1000, m.cs) : null,
        chuting, landed: m.landed, feed: m.feed, hp: o.mayhem.hp(), since: (now() - m.id) / 1000,
      };
    },
    seek(s) {
      skew += s * 1000;
    },
    hurtBot(i, dmg) {
      const m = match;
      if (m) hitTarget(`b${i}`, dmg);
    },
    take(i) {
      const m = match;
      const c = m?.crates[i];
      if (m && c && !m.taken.has(i)) open(m, c);
    },
  };

  const open = (m: Match, c: Crate) => {
    m.taken.add(c.i);
    if (crateMeshes[c.i]) crateMeshes[c.i].g.visible = false;
    send({ t: "loot", id: m.id, i: c.i });
    const info = LOOT_INFO[c.item];
    if (c.item === "medkit") o.mayhem.heal(MEDKIT_HP);
    else if (c.item === "pineapple") o.mayhem.loot(null, PINEAPPLES_PER_CRATE);
    else o.mayhem.loot(c.item);
    o.sound("loot");
    o.say(`${info.emoji} ${info.label}`, c.item === "medkit" ? `+${MEDKIT_HP} health` : c.item === "pineapple" ? `+${PINEAPPLES_PER_CRATE} pineapples, X to throw` : "Hold R to fire");
  };

  return api;
}
