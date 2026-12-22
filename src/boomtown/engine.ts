/**
 * Boomtown: the engine.
 *
 * One renderer, the town, you over your own shoulder, everybody else, and
 * the paint in the air. What is decided where:
 *
 *  - `rules.ts` is the game and the town, pure.
 *  - `bots.ts` is the practice crowd, pure; only the round's host steps it.
 *  - here: input, movement, every ball in flight, and the match clock.
 *
 * Every device flies every ball (yours, theirs, the bots') from the same
 * origin and direction, so paint lands in the same place everywhere. Whether
 * a ball hit *you* is decided by your own device against where you really
 * are, which is the fair way round for whoever is being shot at; a bot's
 * hits are decided by the host that runs it. A splat is then a message with
 * an id, and the score is the set of them.
 */
import * as THREE from "three";
import { CHARACTERS } from "@/lib/characters";
import { IOS_APP } from "@/lib/iosApp";
import { isBlocked, setSafetyPeers, subscribeSafety } from "@/safety/safety";
import { createAvatar, type Avatar } from "@/oni/world/avatars";
import { botBody, hitBot, makeBot, stepBot, type Bot, type BotShot } from "./bots";
import { joinBoomRoom, readNetMode, readRoom, type BoomRoom, type BoomWire, type WireBot, type WireShot } from "./net";
import {
  BALLOON, BOT_FILL, EYE_HEIGHT, HALF_X, HALF_Z, GRAVITY, JUMP_SPEED, MARKER, MAX_HP, REGEN_MS, RESPAWN_MS, RUN_SPEED, SIREN_MS, SPAWN_SHIELD_MS,
  addSplat, hash, isRound, laterRound, launch, makeRound, phaseOf, pickSpawn, referee, roundEndsAt, shotHz, shouldAnnounce, solidAt, solve,
  splashDamage, splatId, standHeight, standings, stepBall, touchesBody,
  type Ball, type BallKind, type Body, type Phase, type Round, type Splat,
} from "./rules";
import { createSfx } from "./sfx";
import { buildTown } from "./town";

export interface HudRow { id: string; name: string; splats: number; splatted: number; me: boolean; bot: boolean }

export interface Hud {
  phase: Phase;
  /** ms until the countdown ends, or until the round ends. */
  left: number;
  /** ms until the next round, during the results. */
  next: number | null;
  hp: number;
  alive: boolean;
  respawnIn: number;
  ammo: number;
  reloading: boolean;
  balloon: number;
  rows: HudRow[];
  myRank: number;
  siren: boolean;
  connected: boolean;
  humans: number;
  bots: number;
  room: string;
  locked: boolean;
  /** Bumped each time you land a hit, so the page can flash the crosshair. */
  hits: number;
  /** Bumped each time you are hit. */
  hurt: number;
  /** 0..1 white-out for the Big Flash. */
  flash: number;
  winner: string | null;
}

export interface FeedLine { text: string; kind: "splat" | "you" | "join" | "leave" | "round"; at: number }

export interface BoomtownOptions {
  container: HTMLElement;
  name: string;
  char: string;
  phone: boolean;
  /** How many bots to fill a round to; 0 for none. */
  fill?: number;
  /** Practice alone, nothing on the network. */
  offline?: boolean;
  onHud(h: Hud): void;
  onFeed(l: FeedLine): void;
}

export interface BoomtownEngine {
  setStick(x: number, y: number): void;
  setFiring(on: boolean): void;
  balloon(): void;
  reload(): void;
  jump(): void;
  setChar(id: string): void;
  setMuted(m: boolean): void;
  resumeAudio(): void;
  dispose(): void;
}

interface Remote {
  id: string;
  avatar: Avatar;
  gun: THREE.Object3D;
  name: string;
  char: string;
  x: number; y: number; z: number; yaw: number;
  tx: number; ty: number; tz: number; tyaw: number; vx: number; vz: number;
  hp: number; alive: boolean;
  bot: boolean;
  heard: number;
  speed: number;
}

interface Flying { ball: Ball; color: THREE.Color }

const PAINT = ["#ff3d7f", "#2ec4ff", "#ffd400", "#7bff4a", "#b46bff", "#ff7a1a", "#00e0b0", "#ff4fd8"];
const FLASH_PINK = "#ff6fb5";

function paintFor(id: string): string {
  return PAINT[hash(id) % PAINT.length];
}

/** A marker in the hand: a body, a barrel and a hopper on top. */
function makeGun(color: string): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: "#2b2f36", roughness: 0.5, metalness: 0.4 });
  const tint = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.1 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.36), dark); g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 10), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, 0.36); g.add(barrel);
  const hopper = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), tint); hopper.scale.set(1, 0.8, 1.2); hopper.position.set(0, 0.16, 0.02); g.add(hopper);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.08), dark); grip.position.set(0, -0.12, -0.06); grip.rotation.x = 0.3; g.add(grip);
  g.position.set(-0.24, 1.08, 0.32);
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

function disposeGun(g: THREE.Object3D) {
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
}

export function createBoomtown(opts: BoomtownOptions): BoomtownEngine {
  const { container, phone } = opts;
  const fill = Math.max(0, Math.min(11, opts.fill ?? BOT_FILL));
  const myId = Math.random().toString(36).slice(2, 10);
  const myPaint = paintFor(myId);
  // The clock. `skew` only moves when a script fast-forwards the game (`settle`).
  let skew = 0;
  const nowMs = () => Date.now() + skew;

  // ---- renderer --------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: "high-performance", preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.domElement.style.touchAction = "none";
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#efd9b4", 70, 330);
  const camera = new THREE.PerspectiveCamera(66, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 900);
  const town = buildTown({ light: phone });
  scene.add(town.group);
  const sfx = createSfx();

  // ---- balls in the air: one instanced mesh ---------------------------------------
  const MAX_BALLS = 260;
  const ballMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.05, emissiveIntensity: 0.2 }), MAX_BALLS);
  ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ballMesh.frustumCulled = false;
  ballMesh.count = 0;
  ballMesh.setColorAt(0, new THREE.Color("#ffffff"));
  scene.add(ballMesh);
  const flying: Flying[] = [];

  // Paint that sticks to people for a few seconds after a hit.
  const blobTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff"; g.beginPath();
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2; const r = 20 + Math.sin(i * 2.9) * 6; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
    g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const blobs: Array<{ sprite: THREE.Sprite; t: number; parent: THREE.Object3D }> = [];
  function stickPaint(parent: THREE.Object3D, local: THREE.Vector3, color: string) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTex, color, transparent: true, depthWrite: false }));
    s.position.copy(local);
    s.scale.setScalar(0.42);
    parent.add(s);
    blobs.push({ sprite: s, t: 0, parent });
  }

  // ---- me -------------------------------------------------------------------------
  const chars = CHARACTERS.map((c) => c.id);
  const me = {
    name: opts.name, char: opts.char,
    x: -27, y: 0, z: -3, vy: 0, vx: 0, vz: 0,
    hp: MAX_HP, alive: true, respawnAt: 0, shieldUntil: 0, lastHitAt: 0,
    ammo: MARKER.hopper, reloadUntil: 0, balloonAt: 0, fireWait: 0,
    grounded: true,
    yawBody: 0,
  };
  const myAvatar = createAvatar({ id: myId, name: me.name, char: me.char, noTag: true });
  const myGun = makeGun(myPaint);
  myAvatar.group.add(myGun);
  scene.add(myAvatar.group);

  // ---- everybody else ---------------------------------------------------------------
  const remotes = new Map<string, Remote>();
  const names = new Map<string, string>([[myId, me.name]]);
  const hiddenName = (n: string) => isBlocked(n);
  function remote(id: string, name: string, char: string, bot: boolean): Remote {
    let r = remotes.get(id);
    const shown = !bot && hiddenName(name) ? "" : name;
    if (!r) {
      const avatar = createAvatar({ id, name: shown, char: char || chars[hash(id) % chars.length] });
      const gun = makeGun(paintFor(id));
      avatar.group.add(gun);
      scene.add(avatar.group);
      r = { id, avatar, gun, name, char, x: 0, y: 0, z: 0, yaw: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, vx: 0, vz: 0, hp: MAX_HP, alive: true, bot, heard: performance.now(), speed: 0 };
      remotes.set(id, r);
    }
    if (r.name !== name) { r.name = name; r.avatar.setName(shown); }
    if (char && r.char !== char) { r.char = char; r.avatar.setChar(char); }
    names.set(id, shown || "Player");
    return r;
  }
  function dropRemote(id: string) {
    const r = remotes.get(id);
    if (!r) return;
    scene.remove(r.avatar.group);
    r.avatar.dispose();
    disposeGun(r.gun);
    remotes.delete(id);
  }

  // ---- the match -----------------------------------------------------------------------
  let round: Round | null = null;
  const splats = new Map<string, Splat>();
  let endedAt: number | null = null;
  let readySince: number | null = null;
  let bots: Bot[] = [];
  let lastPhase: Phase = "lobby";
  let flashT = -1;
  let sirenOn = false;
  let hits = 0, hurt = 0;
  let winner: string | null = null;
  let room: BoomRoom | null = null;
  let connected = false;
  const roomName = readRoom();

  const feed = (text: string, kind: FeedLine["kind"]) => opts.onFeed({ text, kind, at: nowMs() });
  const humans = () => [myId, ...(room?.peers().map((p) => p.id) ?? [])];
  const isHost = () => !!round && round.host === myId;

  function setRound(r: Round) {
    const next = laterRound(round, r);
    if (next === round) return;
    round = next;
    splats.clear();
    endedAt = null;
    winner = null;
    flashT = -1;
    town.flash(0);
    town.clearPaint();
    // Bots belong to the host's device; anybody else's are drawn from its packets.
    for (const b of bots) dropRemote(b.id);
    bots = [];
    for (const id of [...remotes.keys()]) if (id.startsWith("~")) dropRemote(id);
    if (next.host === myId) {
      const now = nowMs();
      for (let i = 0; i < next.bots; i++) {
        const b = makeBot(`~${i}${next.id.slice(-4)}`, i + (hash(next.id) % 7), chars, now);
        bots.push(b);
        remote(b.id, b.name, b.char, true);
      }
    }
    respawn(true);
    feed(next.bots ? `New round: ${next.bots} bot${next.bots === 1 ? "" : "s"} in town` : "New round", "round");
  }

  function addOne(s: Splat): boolean {
    if (!round || !addSplat(splats, s, round)) return false;
    const killer = s.by === myId ? "You" : names.get(s.by) ?? "Somebody";
    const victim = s.victim === myId ? "you" : names.get(s.victim) ?? "somebody";
    feed(`${killer} splatted ${victim}`, s.by === myId || s.victim === myId ? "you" : "splat");
    // A puddle of the shooter's paint where they went down.
    const at = s.victim === myId ? me : remotes.get(s.victim);
    if (at) town.splat(at.x, 0.02, at.z, 0, 1, 0, paintFor(s.by), 2.2);
    return true;
  }

  function announce() {
    const r = makeRound(nowMs(), myId, humans().length, fill);
    setRound(r);
    room?.send({ t: "round", id: myId, round: r });
  }

  function respawn(fresh = false) {
    const now = nowMs();
    const enemies: Array<{ x: number; z: number }> = [];
    for (const r of remotes.values()) if (r.alive) enemies.push({ x: r.x, z: r.z });
    const sp = pickSpawn(enemies, hash(myId) ^ Math.floor(now / 997));
    me.x = sp.x; me.z = sp.z; me.y = 0; me.vy = 0; me.vx = me.vz = 0;
    camYaw = sp.yaw;
    me.hp = MAX_HP; me.alive = true; me.shieldUntil = now + SPAWN_SHIELD_MS;
    if (fresh) { me.ammo = MARKER.hopper; me.reloadUntil = 0; me.balloonAt = 0; }
  }

  function damageMe(dmg: number, by: string, now: number) {
    if (!me.alive || now < me.shieldUntil || !round || phaseOf(now, round, splats) !== "play") return;
    me.hp -= dmg;
    me.lastHitAt = now;
    hurt++;
    sfx.thud();
    if (me.hp > 0) return;
    me.hp = 0;
    me.alive = false;
    me.respawnAt = now + RESPAWN_MS;
    sfx.whistle();
    const s: Splat = { id: splatId(myId, now), victim: myId, by, at: now };
    addOne(s);
    room?.send({ t: "k", id: myId, r: round.id, s });
  }

  function damageBot(b: Bot, dmg: number, by: string, now: number) {
    if (!round || phaseOf(now, round, splats) !== "play") return;
    if (!hitBot(b, dmg, now)) return;
    const s: Splat = { id: splatId(b.id, now), victim: b.id, by, at: now };
    addOne(s);
    room?.send({ t: "k", id: myId, r: round.id, s });
    if (by === myId) sfx.ding();
  }

  // ---- the wire -------------------------------------------------------------------------
  const pendingShots: WireShot[] = [];
  const pendingFrom: string[] = [];
  let lastShotSend = 0;
  let lastBotSend = 0;

  function fire(from: string, kind: BallKind, x: number, y: number, z: number, dx: number, dy: number, dz: number, ageMs = 0, net = true) {
    const ball = launch(from, kind, x, y, z, dx, dy, dz);
    // A ball heard late is flown forward to where it would be now.
    if (ageMs > 0) stepBall(ball, Math.min(0.5, ageMs / 1000), []);
    flying.push({ ball, color: new THREE.Color(paintFor(from)) });
    if (flying.length > MAX_BALLS) flying.splice(0, flying.length - MAX_BALLS);
    const far = Math.min(1, Math.hypot(x - me.x, z - me.z) / 35);
    if (kind === "m") sfx.pop(from === myId ? 0 : far); else sfx.throwIt();
    if (net) {
      pendingShots.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +dx.toFixed(3), +dy.toFixed(3), +dz.toFixed(3), kind, performance.now()]);
      pendingFrom.push(from);
    }
  }

  function flushShots(force = false) {
    if (!pendingShots.length || !room?.connected) { pendingShots.length = 0; pendingFrom.length = 0; return; }
    const now = performance.now();
    if (!force && now - lastShotSend < 1000 / shotHz(humans().length)) return;
    lastShotSend = now;
    const l: WireShot[] = pendingShots.map((s) => [s[0], s[1], s[2], s[3], s[4], s[5], s[6], Math.round(now - s[7])]);
    const anyBot = pendingFrom.some((f) => f !== myId);
    room.send(anyBot ? { t: "s", id: myId, l, from: [...pendingFrom] } : { t: "s", id: myId, l });
    pendingShots.length = 0; pendingFrom.length = 0;
  }

  function handle(msg: BoomWire) {
    switch (msg.t) {
      case "p": {
        const r = remote(msg.id, String(msg.n).slice(0, 16), String(msg.c), false);
        r.tx = +msg.x || 0; r.ty = +msg.y || 0; r.tz = +msg.z || 0; r.tyaw = +msg.yaw || 0;
        r.vx = +msg.vx || 0; r.vz = +msg.vz || 0; r.hp = +msg.hp || 0;
        const wasAlive = r.alive;
        r.alive = msg.a === 1;
        if (r.alive && !wasAlive) { r.x = r.tx; r.z = r.tz; r.y = r.ty; }
        r.heard = performance.now();
        // Somebody in a round we never heard of: ask.
        if (msg.r && (!round || msg.r !== round.id) && performance.now() - lastHi > 2500) { lastHi = performance.now(); room?.send({ t: "hi", id: myId }); }
        break;
      }
      case "s": {
        const l = Array.isArray(msg.l) ? msg.l.slice(0, 40) : [];
        l.forEach((s, i) => {
          if (!Array.isArray(s) || s.length < 8) return;
          const from = msg.from?.[i] ?? msg.id;
          const kind: BallKind = s[6] === "b" ? "b" : "m";
          fire(String(from), kind, +s[0], +s[1], +s[2], +s[3], +s[4], +s[5], Math.max(0, +s[7] || 0), false);
        });
        break;
      }
      case "k":
        if (round && msg.r === round.id && msg.s && typeof msg.s.victim === "string") {
          const s = { id: String(msg.s.id), victim: msg.s.victim, by: String(msg.s.by), at: +msg.s.at || nowMs() };
          addOne(s);
          if (s.by === myId) sfx.ding();
          const r = remotes.get(s.victim);
          if (r) r.alive = false;
        }
        break;
      case "b": {
        if (!round || msg.r !== round.id || isHost()) break;
        for (const w of (Array.isArray(msg.l) ? msg.l : []).slice(0, 12) as WireBot[]) {
          if (typeof w.i !== "string" || !w.i.startsWith("~")) continue;
          const r = remote(w.i, String(w.n), String(w.c), true);
          r.tx = +w.x || 0; r.ty = +w.y || 0; r.tz = +w.z || 0; r.tyaw = +w.yaw || 0; r.vx = +w.vx || 0; r.vz = +w.vz || 0;
          r.hp = +w.hp || 0;
          const was = r.alive;
          r.alive = w.a === 1;
          if (r.alive && !was) { r.x = r.tx; r.z = r.tz; }
          r.heard = performance.now();
        }
        break;
      }
      case "round":
        if (isRound(msg.round)) setRound(msg.round);
        break;
      case "hi":
        if (referee(humans()) === myId) room?.send({ t: "sync", id: myId, round, splats: [...splats.values()] });
        break;
      case "sync":
        if (msg.round && isRound(msg.round)) {
          setRound(msg.round);
          if (round && round.id === msg.round.id && Array.isArray(msg.splats)) for (const s of msg.splats.slice(0, 500)) if (s && typeof s.victim === "string") addOne(s);
        }
        break;
      case "bye":
        dropRemote(msg.id);
        break;
    }
  }
  let lastHi = 0;

  let disposed = false;
  if (!opts.offline) {
    void joinBoomRoom({
      mode: readNetMode(),
      room: roomName,
      id: myId,
      onMessage: handle,
      onJoin: (p) => { if (!hiddenName(p.name)) feed(`${p.name} joined`, "join"); },
      onLeave: (p) => { feed(`${names.get(p.id) || p.name} left`, "leave"); dropRemote(p.id); },
    }).then((r) => {
      if (disposed) { r.close(); return; }
      room = r;
      connected = r.connected;
    });
  }
  const unsubSafety = subscribeSafety(() => {
    for (const r of remotes.values()) if (!r.bot) { const shown = hiddenName(r.name) ? "" : r.name; r.avatar.setName(shown); names.set(r.id, shown || "Player"); }
  });

  // ---- input ---------------------------------------------------------------------------
  let camYaw = Math.PI / 2;
  let camPitch = 0.08;
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 };
  let firing = false;
  let jumpQueued = false;
  let balloonQueued = false;
  const el = renderer.domElement;
  const locked = () => document.pointerLockElement === el;

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
    const k = e.key.toLowerCase();
    if (e.type === "keydown") {
      keys.add(k);
      if (k === " ") { jumpQueued = true; e.preventDefault(); }
      if (k === "q" || k === "e" || k === "g") balloonQueued = true;
      if (k === "r") engine.reload();
      if (k === "f" && !e.repeat) firing = true;
    } else {
      keys.delete(k);
      if (k === "f") firing = false;
    }
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);

  // Desktop: the first click locks the mouse; after that the left button fires
  // and the right throws a balloon. Without a lock (some browsers, headless
  // tests), dragging turns the camera and a click fires.
  // Phone: a drag anywhere on the view turns the camera; the page's buttons fire.
  const drag = { id: -1, x: 0, y: 0 };
  const onDown = (e: PointerEvent) => {
    sfx.resume();
    if (!phone && !locked()) {
      try { const p = el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => undefined); } catch { /* not allowed */ }
    }
    if (!phone && locked()) {
      if (e.button === 2) balloonQueued = true; else firing = true;
      return;
    }
    if (drag.id !== -1) return;
    drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY;
    if (!phone && e.button === 0) firing = true;
    try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
  };
  const onMove = (e: PointerEvent) => {
    if (!phone && locked()) {
      camYaw -= e.movementX * 0.0024;
      camPitch = Math.max(-0.75, Math.min(0.9, camPitch - e.movementY * 0.0022));
      return;
    }
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    const k = phone ? 0.0065 : 0.005;
    camYaw -= dx * k;
    camPitch = Math.max(-0.75, Math.min(0.9, camPitch - dy * k * 0.8));
  };
  const onUp = (e: PointerEvent) => {
    if (!phone && locked()) { if (e.button !== 2) firing = false; return; }
    if (e.pointerId !== drag.id) return;
    drag.id = -1;
    if (!phone) firing = false;
  };
  const onContext = (e: Event) => e.preventDefault();
  el.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("contextmenu", onContext);

  const onResize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.fov = camera.aspect < 1 ? Math.min(88, 2 * Math.atan(Math.tan((78 * Math.PI) / 360) / camera.aspect) * (180 / Math.PI)) : 66;
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", onResize);
  onResize();
  respawn(true);

  // ---- aiming --------------------------------------------------------------------------
  const camFwd = new THREE.Vector3();
  const aimPoint = new THREE.Vector3();
  function bodies(): Body[] {
    const out: Body[] = [];
    if (me.alive) out.push({ id: myId, x: me.x, y: me.y, z: me.z, alive: true });
    for (const r of remotes.values()) out.push({ id: r.id, x: r.x, y: r.y, z: r.z, alive: r.alive });
    if (isHost()) for (const b of bots) { const r = remotes.get(b.id); if (r) { r.x = b.x; r.y = b.y; r.z = b.z; r.alive = b.alive; } }
    return out;
  }

  /** Where the middle of the screen points: the first solid thing or body along the camera's ray. */
  function aim(list: Body[]): THREE.Vector3 {
    camera.getWorldDirection(camFwd);
    const o = camera.position;
    // Start past the player, so we never aim at our own back.
    for (let t = 2.5; t < 90; t += 0.3) {
      const x = o.x + camFwd.x * t, y = o.y + camFwd.y * t, z = o.z + camFwd.z * t;
      for (const b of list) if (b.id !== myId && touchesBody(b, x, y, z)) return aimPoint.set(x, y, z);
      if (solidAt(x, y, z)) return aimPoint.set(x, y, z);
    }
    return aimPoint.set(o.x + camFwd.x * 90, o.y + camFwd.y * 90, o.z + camFwd.z * 90);
  }

  /** On a phone, a target close to the crosshair pulls the shot onto them. */
  function assist(list: Body[], p: THREE.Vector3): THREE.Vector3 {
    if (!phone) return p;
    camera.getWorldDirection(camFwd);
    let best: Body | null = null, bestA = 0.13;
    for (const b of list) {
      if (b.id === myId || !b.alive) continue;
      const dx = b.x - camera.position.x, dy = b.y + 1.1 - camera.position.y, dz = b.z - camera.position.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 40) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, (dx * camFwd.x + dy * camFwd.y + dz * camFwd.z) / d)));
      if (a < bestA) { bestA = a; best = b; }
    }
    if (best) p.set(best.x, best.y + 1.1, best.z);
    return p;
  }

  function muzzle(): THREE.Vector3 {
    const s = Math.sin(me.yawBody), c = Math.cos(me.yawBody);
    // In the right hand: a body facing +z has its right side at -x.
    return new THREE.Vector3(me.x + s * 0.7 - c * 0.24, me.y + 1.15, me.z + c * 0.7 + s * 0.24);
  }

  // ---- the frame ---------------------------------------------------------------------------
  const tmpM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  let time = 0;
  let hudAt = 0;

  function phaseNow(now: number): Phase { return phaseOf(now, round, splats); }

  function updateMatch(now: number) {
    const ids = humans();
    if (readySince === null) readySince = now;
    const phase = phaseNow(now);
    if (round && endedAt === null && phase === "over") {
      endedAt = roundEndsAt(round, splats);
      const table = standings(splats, [...ids, ...[...remotes.values()].filter((r) => r.bot).map((r) => r.id)], endedAt);
      winner = table[0] && table[0].splats > 0 ? table[0].id : null;
    }
    if (referee(ids) === myId && shouldAnnounce(now, round, endedAt, readySince, ids.length)) announce();

    // Phase changes: the count-in, the siren, the Big Flash.
    if (phase !== lastPhase) {
      if (phase === "play") { sfx.beep(true); feed("Paint up!", "round"); }
      if (phase === "over") {
        flashT = 0;
        sfx.sirenOff(); sirenOn = false;
        sfx.flash();
        firing = false;
      }
      lastPhase = phase;
    }
    if (phase === "countdown" && round) {
      const s = Math.ceil((round.start - now) / 1000);
      if (s !== lastCount && s >= 1 && s <= 3) sfx.beep(false);
      lastCount = s;
    }
    const wantSiren = phase === "play" && !!round && Math.min(round.end, roundEndsAt(round, splats)) - now < SIREN_MS;
    if (wantSiren && !sirenOn) { sirenOn = true; sfx.sirenOn(); feed("The siren! The Big Flash is coming", "round"); }
    if (!wantSiren && sirenOn && phase !== "play") { sirenOn = false; sfx.sirenOff(); }
  }
  let lastCount = 0;

  function step(dt: number) {
    const now = nowMs();
    time += dt;
    updateMatch(now);
    const phase = phaseNow(now);
    const list = bodies();

    // ---- me ----
    if (!me.alive && now >= me.respawnAt) respawn();
    if (me.alive && me.hp < MAX_HP && now - me.lastHitAt > REGEN_MS) me.hp = MAX_HP;
    let mx = stick.x, mz = stick.y;
    if (keys.has("w") || keys.has("arrowup")) mz += 1;
    if (keys.has("s") || keys.has("arrowdown")) mz -= 1;
    if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("arrowright")) mx += 1;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    // Forward is where the camera looks.
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx;
    const speed = me.alive ? RUN_SPEED * (firing ? 0.85 : 1) : 0;
    const wx = (fx * mz + rx * mx) * speed, wz = (fz * mz + rz * mx) * speed;
    me.vx += (wx - me.vx) * Math.min(1, dt * 12);
    me.vz += (wz - me.vz) * Math.min(1, dt * 12);
    if (me.alive) {
      const p = solve(me.x + me.vx * dt, me.z + me.vz * dt, me.y);
      me.x = p.x; me.z = p.z;
      if (jumpQueued && me.grounded) { me.vy = JUMP_SPEED; me.grounded = false; sfx.jump(); }
      me.vy -= GRAVITY * dt;
      me.y += me.vy * dt;
      const floor = standHeight(me.x, me.z, me.y);
      if (me.y <= floor) { me.y = floor; me.vy = 0; me.grounded = true; } else me.grounded = false;
      me.yawBody = camYaw;
    }
    jumpQueued = false;

    // ---- firing ----
    me.fireWait -= dt;
    if (me.reloadUntil && now >= me.reloadUntil) { me.reloadUntil = 0; me.ammo = MARKER.hopper; }
    const canShoot = me.alive && phase === "play";
    if (canShoot && firing && me.fireWait <= 0 && !me.reloadUntil) {
      if (me.ammo > 0) {
        const target = assist(list, aim(list).clone());
        const m = muzzle();
        const d = tmpV.copy(target).sub(m).normalize();
        d.x += (Math.random() - 0.5) * MARKER.spread * 2; d.y += (Math.random() - 0.5) * MARKER.spread * 2; d.z += (Math.random() - 0.5) * MARKER.spread * 2;
        // Allow for the drop over the distance.
        const dist = target.distanceTo(m);
        d.y += (MARKER.gravity * (dist / MARKER.speed) ** 2) / 2 / Math.max(1, dist);
        fire(myId, "m", m.x, m.y, m.z, d.x, d.y, d.z);
        me.ammo--;
        me.fireWait = MARKER.every;
        if (me.ammo === 0) engine.reload();
      } else { sfx.empty(); me.fireWait = 0.3; }
    }
    if (balloonQueued) {
      balloonQueued = false;
      if (canShoot && now >= me.balloonAt) {
        const target = aim(list);
        const m = muzzle();
        const flat = Math.max(4, Math.min(22, Math.hypot(target.x - m.x, target.z - m.z)));
        // A lob that lands about where you were looking.
        const ang = 0.62;
        const v = Math.min(BALLOON.speed, Math.sqrt((BALLOON.gravity * flat) / Math.sin(2 * ang)));
        const hx = (target.x - m.x) / (Math.hypot(target.x - m.x, target.z - m.z) || 1), hz = (target.z - m.z) / (Math.hypot(target.x - m.x, target.z - m.z) || 1);
        const s = v / BALLOON.speed;
        fire(myId, "b", m.x, m.y + 0.3, m.z, hx * Math.cos(ang) * s, Math.sin(ang) * s, hz * Math.cos(ang) * s);
        me.balloonAt = now + BALLOON.cooldown * 1000;
      }
    }

    // ---- bots (host only) ----
    if (isHost() && round) {
      const playing = phase === "play";
      const world = { now, bodies: list, playing, rand: Math.random };
      for (const b of bots) {
        const shots: BotShot[] = stepBot(b, dt, world);
        for (const s of shots) fire(s.from, s.kind, s.x, s.y, s.z, s.dx, s.dy, s.dz);
        const r = remotes.get(b.id);
        if (r) { r.tx = b.x; r.ty = b.y; r.tz = b.z; r.tyaw = b.yaw; r.vx = b.vx; r.vz = b.vz; r.hp = b.hp; r.alive = b.alive; r.heard = performance.now(); }
      }
      if (room?.connected && performance.now() - lastBotSend > 160) {
        lastBotSend = performance.now();
        room.send({ t: "b", id: myId, r: round.id, l: bots.map((b) => ({ i: b.id, n: b.name, c: b.char, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), yaw: +b.yaw.toFixed(2), vx: +b.vx.toFixed(2), vz: +b.vz.toFixed(2), hp: b.hp, a: b.alive ? 1 : 0 })) });
      }
    }

    // ---- balls ----
    const live = bodies();
    for (const f of flying) {
      const hit = stepBall(f.ball, dt, live);
      if (!hit) continue;
      const from = f.ball.from;
      const color = paintFor(from);
      const far = Math.min(1, Math.hypot(hit.x - me.x, hit.z - me.z) / 30);
      if (f.ball.kind === "b") {
        // A balloon bursts on anything and soaks everybody near.
        sfx.burst(far);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          town.splat(hit.x + Math.cos(a) * 1.1, 0.02, hit.z + Math.sin(a) * 1.1, 0, 1, 0, color, 1.1);
        }
        if (hit.kind === "world") town.splat(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, color, 2.2);
        for (const d of splashDamage(hit.x, hit.y, hit.z, live, hit.kind === "body" ? hit.id : null)) {
          if (d.id === from) continue;
          applyHit(d.id, d.damage, from, now, hit.x, hit.y, hit.z);
        }
      } else if (hit.kind === "world") {
        town.splat(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, color, 0.75);
        if (far < 0.6) sfx.splat(far);
      } else {
        applyHit(hit.id, MARKER.damage, from, now, hit.x, hit.y, hit.z);
      }
    }
    for (let i = flying.length - 1; i >= 0; i--) if (flying[i].ball.dead) flying.splice(i, 1);

    flushShots();
    room?.setPresence({ n: me.name, c: me.char, x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yawBody.toFixed(2), vx: +me.vx.toFixed(2), vz: +me.vz.toFixed(2), hp: me.hp, a: me.alive ? 1 : 0, r: round?.id ?? "" });

    // Remotes ease toward where their last packet says they are now.
    const nowP = performance.now();
    for (const r of [...remotes.values()]) {
      if (r.bot && !isHost() && nowP - r.heard > 4000) { dropRemote(r.id); continue; }
      const age = Math.min(0.4, (nowP - r.heard) / 1000);
      const px = r.tx + r.vx * age, pz = r.tz + r.vz * age;
      const k = Math.min(1, dt * 12);
      const ox = r.x, oz = r.z;
      if (Math.hypot(px - r.x, pz - r.z) > 6) { r.x = px; r.z = pz; } else { r.x += (px - r.x) * k; r.z += (pz - r.z) * k; }
      r.y += (r.ty - r.y) * k;
      let dy = r.tyaw - r.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      r.yaw += dy * k;
      r.speed = Math.hypot(r.x - ox, r.z - oz) / Math.max(1e-3, dt);
    }

    // The Big Flash: white-out, drench, fade.
    if (flashT >= 0) {
      const before = flashT;
      flashT += dt;
      if (before < 0.35 && flashT >= 0.35) town.drench(FLASH_PINK, phone ? 140 : 260);
      const k = flashT < 0.25 ? flashT / 0.25 : flashT < 0.7 ? 1 : Math.max(0, 1 - (flashT - 0.7) / 2.6);
      town.flash(k);
      if (k <= 0 && flashT > 1) flashT = -1;
    }
  }

  function applyHit(id: string, dmg: number, from: string, now: number, x: number, y: number, z: number) {
    const color = paintFor(from);
    if (id === myId) { damageMe(dmg, from, now); stickPaint(myAvatar.group, new THREE.Vector3(x - me.x, y - me.y, z - me.z), color); return; }
    const r = remotes.get(id);
    if (r) stickPaint(r.avatar.group, new THREE.Vector3(x - r.x, y - r.y, z - r.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -r.yaw), color);
    if (from === myId) { hits++; sfx.tick(); }
    if (isHost()) { const b = bots.find((q) => q.id === id); if (b) damageBot(b, dmg, from, now); }
  }

  // ---- camera ----------------------------------------------------------------------------
  function placeCamera() {
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const head = new THREE.Vector3(me.x, me.y + EYE_HEIGHT + 0.15, me.z);
    // Over the right shoulder.
    const shoulder = head.clone().add(new THREE.Vector3(rx * 0.75, 0, rz * 0.75));
    let dist = phone ? 4.2 : 3.6;
    const want = shoulder.clone().add(new THREE.Vector3(-fx * cp * dist, -sp * dist + 0.35, -fz * cp * dist));
    // Pull in if a wall is in the way.
    for (let t = 0.2; t <= 1; t += 0.1) {
      const p = shoulder.clone().lerp(want, t);
      if (solidAt(p.x, p.y, p.z)) { dist *= Math.max(0.15, t - 0.15); break; }
    }
    camera.position.copy(shoulder).add(new THREE.Vector3(-fx * cp * dist, -sp * dist + 0.35, -fz * cp * dist));
    if (camera.position.y < 0.4) camera.position.y = 0.4;
    // Never behind the chain-link: looking through it from outside is a grey blur.
    camera.position.x = Math.max(-HALF_X + 0.4, Math.min(HALF_X - 0.4, camera.position.x));
    camera.position.z = Math.max(-HALF_Z + 0.4, Math.min(HALF_Z - 0.4, camera.position.z));
    camera.lookAt(shoulder.x + fx * cp * 20, shoulder.y + sp * 20, shoulder.z + fz * cp * 20);
  }

  function draw(dt: number) {
    // Avatars.
    myAvatar.group.visible = me.alive;
    myAvatar.group.position.set(me.x, me.y, me.z);
    myAvatar.group.rotation.y = me.yawBody;
    myAvatar.update(dt, Math.hypot(me.vx, me.vz), !me.grounded);
    // Blink while the spawn shield is up.
    const shield = me.alive && nowMs() < me.shieldUntil;
    myAvatar.setBodyVisible(!shield || Math.floor(time * 10) % 2 === 0);
    for (const r of remotes.values()) {
      r.avatar.group.visible = r.alive;
      r.avatar.group.position.set(r.x, r.y, r.z);
      r.avatar.group.rotation.y = r.yaw;
      r.avatar.update(dt, r.speed, r.y > 0.05 && r.y < 1.3 ? false : r.y > 1.6);
    }
    // Paint on people fades.
    for (let i = blobs.length - 1; i >= 0; i--) {
      const b = blobs[i];
      b.t += dt;
      (b.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - Math.max(0, b.t - 3) / 1.5);
      if (b.t > 4.5) { b.parent.remove(b.sprite); (b.sprite.material as THREE.Material).dispose(); blobs.splice(i, 1); }
    }
    // Balls.
    let n = 0;
    for (const f of flying) {
      if (n >= MAX_BALLS) break;
      const s = f.ball.kind === "b" ? 0.22 : 0.065;
      tmpM.compose(tmpV.set(f.ball.x, f.ball.y, f.ball.z), tmpQ.identity(), new THREE.Vector3(s, s * (f.ball.kind === "b" ? 0.9 : 1), s));
      ballMesh.setMatrixAt(n, tmpM);
      ballMesh.setColorAt(n, f.color);
      n++;
    }
    ballMesh.count = n;
    ballMesh.instanceMatrix.needsUpdate = true;
    if (ballMesh.instanceColor) ballMesh.instanceColor.needsUpdate = true;
    town.update(dt, time);
    placeCamera();
  }

  function emitHud(now: number) {
    const phase = phaseNow(now);
    const ids = humans();
    const botIds = [...remotes.values()].filter((r) => r.bot).map((r) => r.id);
    const table = standings(splats, [...ids, ...botIds], endedAt ?? Infinity);
    const rows: HudRow[] = table.map((s) => ({ id: s.id, name: s.id === myId ? me.name : names.get(s.id) ?? "Player", splats: s.splats, splatted: s.splatted, me: s.id === myId, bot: s.id.startsWith("~") }));
    let left = 0;
    if (round) {
      if (phase === "countdown") left = round.start - now;
      else if (phase === "play") left = Math.min(round.end, roundEndsAt(round, splats)) - now;
    }
    const k = flashT < 0 ? 0 : flashT < 0.25 ? flashT / 0.25 : flashT < 0.7 ? 1 : Math.max(0, 1 - (flashT - 0.7) / 1.6);
    if (IOS_APP) setSafetyPeers("boomtown", [...remotes.values()].filter((r) => !r.bot && !hiddenName(r.name)).map((r) => ({ name: r.name })));
    opts.onHud({
      phase, left, next: phase === "over" && endedAt !== null ? Math.max(0, endedAt + 12_000 - now) : null,
      hp: me.hp, alive: me.alive, respawnIn: me.alive ? 0 : Math.max(0, me.respawnAt - now),
      ammo: me.ammo, reloading: !!me.reloadUntil, balloon: Math.max(0, me.balloonAt - now) / (BALLOON.cooldown * 1000),
      rows, myRank: rows.findIndex((r) => r.me) + 1, siren: sirenOn, connected, humans: ids.length, bots: botIds.length, room: roomName,
      locked: locked(), hits, hurt, flash: k, winner: winner ? (winner === myId ? me.name : names.get(winner) ?? "Player") : null,
    });
  }

  // ---- loop ---------------------------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let paused = false;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (paused) return;
    const t = performance.now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    step(dt);
    draw(dt);
    renderer.render(scene, camera);
    if (t - hudAt > 110) { hudAt = t; emitHud(nowMs()); }
  };
  raf = requestAnimationFrame(loop);

  // ---- a hook for scripts: the sandbox draws under a frame a second -------------------------
  const debug = {
    state: () => ({
      me: { id: myId, x: me.x, y: me.y, z: me.z, hp: me.hp, alive: me.alive, ammo: me.ammo, yaw: camYaw, pitch: camPitch },
      round, phase: phaseNow(nowMs()), splats: [...splats.values()], flying: flying.length, bots: bots.map((b) => ({ id: b.id, name: b.name, x: b.x, z: b.z, hp: b.hp, alive: b.alive, target: b.target })),
      remotes: [...remotes.values()].map((r) => ({ id: r.id, name: r.name, x: r.x, z: r.z, alive: r.alive, bot: r.bot })), connected, host: isHost(),
    }),
    /** Step the game `s` seconds without drawing. `fire` holds the trigger. */
    settle(s: number, fireToo = false) {
      const was = firing; firing = fireToo;
      const n = Math.ceil(s * 30);
      for (let i = 0; i < n; i++) { skew += 1000 / 30; step(1 / 30); }
      firing = was;
      draw(1 / 30);
      emitHud(nowMs());
    },
    look(yaw: number, pitch = 0.05) { camYaw = yaw; camPitch = pitch; },
    /** Face a point. */
    face(x: number, z: number, pitch = 0.02) { camYaw = Math.atan2(x - me.x, z - me.z); camPitch = pitch; },
    teleport(x: number, z: number) { const p = solve(x, z, 0); me.x = p.x; me.z = p.z; me.y = 0; },
    fire(on = true) { firing = on; },
    balloon() { balloonQueued = true; },
    /** Shift the round clock by ms (positive skips ahead). */
    seek(ms: number) { if (round) { round = { ...round, start: round.start - ms, end: round.end - ms }; } },
    /** Run the Big Flash now. */
    flash() { flashT = 0; sfx.flash(); },
    paint(n = 80) { town.drench(myPaint, n); },
    pause(p = true) { paused = p; last = performance.now(); },
    snapshot(type = "image/jpeg", q = 0.85) { draw(0); renderer.render(scene, camera); return renderer.domElement.toDataURL(type, q); },
    view(x: number, y: number, z: number, lx: number, ly: number, lz: number) { camera.position.set(x, y, z); camera.lookAt(lx, ly, lz); renderer.render(scene, camera); return renderer.domElement.toDataURL("image/jpeg", 0.85); },
    hud: () => { emitHud(nowMs()); },
  };
  (window as unknown as { __boomtown?: typeof debug }).__boomtown = debug;

  const engine: BoomtownEngine = {
    setStick(x, y) { stick.x = x; stick.y = y; },
    setFiring(on) { firing = on; sfx.resume(); },
    balloon() { balloonQueued = true; sfx.resume(); },
    reload() {
      if (me.reloadUntil || me.ammo === MARKER.hopper || !me.alive) return;
      me.reloadUntil = nowMs() + MARKER.reload * 1000;
      sfx.reload();
    },
    jump() { jumpQueued = true; },
    setChar(id) { me.char = id; myAvatar.setChar(id); },
    setMuted(m) { sfx.setMuted(m); },
    resumeAudio() { sfx.resume(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      flushShots(true);
      room?.close();
      unsubSafety();
      if (IOS_APP) setSafetyPeers("boomtown", []);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("contextmenu", onContext);
      window.removeEventListener("resize", onResize);
      if (locked()) document.exitPointerLock();
      for (const id of [...remotes.keys()]) dropRemote(id);
      myAvatar.dispose(); disposeGun(myGun);
      for (const b of blobs) (b.sprite.material as THREE.Material).dispose();
      blobTex.dispose();
      ballMesh.geometry.dispose(); (ballMesh.material as THREE.Material).dispose(); ballMesh.dispose();
      town.dispose();
      sfx.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      const w = window as unknown as { __boomtown?: typeof debug };
      if (w.__boomtown === debug) delete w.__boomtown;
    },
  };
  return engine;
}
