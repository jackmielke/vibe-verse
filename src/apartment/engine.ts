/**
 * The apartment engine: the loft, the furniture, you, and whoever came over.
 *
 * Two modes, one scene:
 *  - **Hang out**: you walk your character around (keys, a thumb stick, or
 *    tap the floor), switch things on, pet the cat, wave at your friends.
 *  - **Decorate**: the camera lifts into a dollhouse view, the near walls
 *    and the ceiling fade away, and you drag furniture around a grid.
 *
 * Every change is a whole new `Apartment` passed through `commit`, which
 * sanitises it, keeps an undo step, saves it (if it is yours) and sends it to
 * the room. The scene is then made to match the data by `sync`, which only
 * rebuilds an item whose kind or colour changed. So a friend's edit, an undo
 * and your own drag all take the same path to the screen.
 */
import * as THREE from "three";
import { createAvatar, type Avatar } from "@/oni/world/avatars";
import { kindOf } from "./catalog";
import { buildOutside, type Outside } from "./outside";
import { build, setMirrorQuality, type Built } from "./furniture";
import { buildRoom } from "./room";
import {
  DOOR, ENTRY, ROOM, angleOf, clashes, collide, extents, footprint, freeSpot, nextId, placeAt, riders, sanitize,
  type Apartment, type Item,
} from "./state";
import { openTransport, type NetMode, type Transport, type Wire, LINES } from "./net";
import { createAudio } from "./audio";

export type Mode = "walk" | "decorate";

export interface Person { id: string; name: string; owner: boolean; me: boolean }

export interface Hud {
  mode: Mode;
  canEdit: boolean;
  selected: { i: number; k: string; c: number; clash: boolean } | null;
  prompt: string | null;
  people: Person[];
  connected: boolean;
  ownerHome: boolean;
  canUndo: boolean;
}

export interface FeedLine { text: string; at: number; kind: "bell" | "leave" | "say" | "info" }

export interface EngineOptions {
  container: HTMLElement;
  apt: Apartment;
  aptId: string;
  owner: boolean;
  name: string;
  char: string;
  phone: boolean;
  net: NetMode;
  /** How high up the home is, in metres: the city outside the glass sits this far below. */
  altitude?: number;
  /** Vibe Heights: the real city outside (cube faces px nx py ny pz nz) and the time of day it was taken at. */
  outside?: { faces: HTMLCanvasElement[]; look: "day" | "sunset" | "night" };
  /** In Vibe Heights the front door leads back to the elevator: what the prompt says, and what it does. */
  door?: { label: string; go(): void };
  /**
   * Keep the keys to ourselves: listen on the document in the capture phase
   * and stop each key there, so a host page underneath (Vibe City) does not
   * also walk, jump or press E. Typing in a field is left alone.
   */
  swallowKeys?: boolean;
  /** Walk in through the front door (arriving from the elevator) rather than starting on the sofa. */
  atDoor?: boolean;
  /** Every accepted change, for the page to save and re-render menus. */
  onApt(a: Apartment): void;
  onHud(h: Hud): void;
  onFeed(f: FeedLine): void;
}

export interface Engine {
  setMode(m: Mode): void;
  add(kind: string): void;
  rotate(): void;
  setColor(c: number): void;
  remove(): void;
  duplicate(): void;
  deselect(): void;
  undo(): void;
  patch(p: Partial<Pick<Apartment, "name" | "wall" | "floor" | "view" | "coop">>): void;
  replace(a: Apartment): void;
  interact(): void;
  emote(e: string): void;
  say(line: number): void;
  setStick(x: number, y: number): void;
  setChar(id: string): void;
  setName(n: string): void;
  setMuted(m: boolean): void;
  resumeAudio(): void;
  apt(): Apartment;
  /** A JPEG of the current frame (WebGL screenshots are blank under SwiftShader; this is not). */
  snapshot(w?: number, h?: number): string;
  /** Tests and scripts: put the camera somewhere fixed. */
  view(yaw: number, pitch: number, dist: number): void;
  teleport(x: number, z: number, yaw?: number): void;
  /** Scripts: a photo from an exact eye and target with nobody in it (listing photos). `plan` cuts the walls away. */
  photo(eye: [number, number, number], look: [number, number, number], o?: { w?: number; h?: number; fov?: number; plan?: boolean }): string;
  dispose(): void;
}

const LIGHT_POOL = 6;
const PARTY_LIGHTS = 3;
const WALK_SPEED = 3.0;
const PRESENCE_MS = 160;

interface Live { item: Item; built: Built; wrap: THREE.Group; key: string }
interface Remote { id: string; name: string; char: string; owner: boolean; avatar: Avatar; x: number; z: number; yaw: number; tx: number; tz: number; tyaw: number; s: number; seen: number }

const clone = (a: Apartment): Apartment => JSON.parse(JSON.stringify(a));
/** The same apartment apart from what is switched on: a guest may always flick a switch. */
function onlySwitches(a: Apartment, b: Apartment): boolean {
  const strip = (x: Apartment) => JSON.stringify({ ...x, items: x.items.map(({ o: _o, ...rest }) => rest) });
  return strip(a) === strip(b);
}

export function createApartment(opts: EngineOptions): Engine {
  const { container, phone } = opts;
  let apt = sanitize(opts.apt);
  const owner = opts.owner;
  const myId = "u" + Math.random().toString(36).slice(2, 10);
  let myName = opts.name;
  let myChar = opts.char;

  /* ---------------- renderer ---------------- */
  const renderer = new THREE.WebGLRenderer({ antialias: !phone, powerPreference: "high-performance" });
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
  const camera = new THREE.PerspectiveCamera(55, container.clientWidth / Math.max(1, container.clientHeight), 0.05, 900);
  setMirrorQuality(phone ? 192 : 384);
  const room = buildRoom({ light: phone, altitude: opts.altitude });
  let outside: Outside | null = null;
  if (opts.outside && opts.outside.faces.length === 6) {
    outside = buildOutside(opts.outside.faces);
    scene.add(outside.group);
    room.setOutside(true);
  }
  scene.add(room.group);
  const audio = createAudio();

  // A fixed pool of room lights. The count never changes (it is part of every shader's key), only where they sit and how bright.
  const pool: THREE.PointLight[] = [];
  for (let i = 0; i < LIGHT_POOL + PARTY_LIGHTS; i++) {
    const l = new THREE.PointLight("#ffd29a", 0, 7, 2);
    l.position.set(0, -50, 0);
    pool.push(l);
    scene.add(l);
  }

  /* ---------------- furniture ---------------- */
  const furn = new THREE.Group();
  scene.add(furn);
  const live = new Map<number, Live>();

  const keyOf = (it: Item) => `${it.k}:${it.c}`;
  function place(l: Live) {
    const it = l.item;
    l.wrap.position.set(it.x, it.y, it.z);
    l.wrap.rotation.y = angleOf(it.r);
  }
  function sync() {
    const seen = new Set<number>();
    for (const it of apt.items) {
      seen.add(it.i);
      let l = live.get(it.i);
      if (l && l.key !== keyOf(it)) { furn.remove(l.wrap); l.built.dispose(); live.delete(it.i); l = undefined; }
      if (!l) {
        const built = build(it.k, it.c);
        const wrap = new THREE.Group();
        wrap.add(built.group);
        wrap.userData.aptId = it.i;
        furn.add(wrap);
        l = { item: it, built, wrap, key: keyOf(it) };
        live.set(it.i, l);
      }
      l.item = it;
      if (l.wrap !== dragging?.wrap) place(l);
      l.built.setOn?.(!!it.o);
    }
    for (const [i, l] of live) if (!seen.has(i)) { furn.remove(l.wrap); l.built.dispose(); live.delete(i); }
    room.setStyle(apt.wall, apt.floor, opts.outside?.look ?? apt.view);
    const party = apt.items.some((it) => it.k === "disco" && it.o);
    const tunes = apt.items.some((it) => it.k === "record_player" && it.o);
    audio.music(party ? 2 : tunes ? 1 : 0);
    if (selected !== null && !live.has(selected)) select(null);
  }

  /* ---------------- you ---------------- */
  // No name tag over your own head: it would sit in the middle of your view.
  const me = createAvatar({ id: myId, name: myName, char: myChar, noTag: true });
  scene.add(me.group);
  const inside = owner && !opts.atDoor;
  let px = inside ? 0.5 : ENTRY.x, pz = inside ? Math.min(2.6, ROOM.hz - 1) : opts.atDoor ? ENTRY.z - 1.8 : ENTRY.z, pyaw = inside ? Math.PI : ENTRY.yaw;
  [px, pz] = collide(apt, px, pz);
  let speed = 0;
  let moveTo: { x: number; z: number } | null = null;
  const keys = new Set<string>();
  let stick = { x: 0, y: 0 };

  /* ---------------- camera ---------------- */
  let mode: Mode = "walk";
  const cam = {
    walk: { yaw: pyaw + Math.PI, pitch: 0.32, dist: phone ? 3.6 : 3.2 },
    deco: { yaw: 0, pitch: 0.95, dist: (phone ? 15 : 12.5) * Math.max(0.8, ROOM.hx / 6) },
  };
  const camPos = new THREE.Vector3(0, 6, 12);
  const camLook = new THREE.Vector3();
  let camSnap = true;
  const occ = new THREE.Vector3();
  const occRay = new THREE.Raycaster();

  function updateCamera(dt: number) {
    const targetPos = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (mode === "walk") {
      const c = cam.walk;
      look.set(px, 1.35, pz);
      targetPos.set(
        px + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist,
        1.35 + Math.sin(c.pitch) * c.dist,
        pz + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist,
      );
      // Stay inside the loft.
      const m = 0.18;
      targetPos.x = Math.min(ROOM.hx - m, Math.max(-ROOM.hx + m, targetPos.x));
      targetPos.z = Math.min(ROOM.hz - m, Math.max(-ROOM.hz + m, targetPos.z));
      targetPos.y = Math.min(ROOM.h - 0.35, Math.max(0.4, targetPos.y));
      // Don't let the sofa or a bookshelf stand between you and the camera: pull in to just short of it.
      occ.set(targetPos.x - look.x, targetPos.y - look.y, targetPos.z - look.z);
      const full = occ.length();
      occRay.set(look, occ.normalize());
      occRay.far = full;
      const hit = occRay.intersectObjects(furn.children, true).find((h) => (h.object as THREE.Mesh).isMesh && h.distance > 0.35);
      if (hit) targetPos.copy(look).addScaledVector(occ, Math.max(1.0, hit.distance - 0.2));
    } else {
      const c = cam.deco;
      look.set(0, 0.2, 0);
      targetPos.set(Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, Math.sin(c.pitch) * c.dist, Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
    }
    const k = camSnap ? 1 : 1 - Math.exp(-dt * 8);
    camPos.lerp(targetPos, k);
    camLook.lerp(look, k);
    camSnap = false;
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    room.cutaway(mode === "decorate" ? camera.position : null);
  }

  /* ---------------- selection ---------------- */
  let selected: number | null = null;
  const selMat = new THREE.MeshBasicMaterial({ color: "#7cf3a0", transparent: true, opacity: 0.5, depthWrite: false });
  const selRing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), selMat);
  selRing.rotation.x = -Math.PI / 2;
  selRing.visible = false;
  selRing.renderOrder = 5;
  scene.add(selRing);
  const selEdgeMat = new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9 });
  const selEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), selEdgeMat);
  selEdge.visible = false;
  scene.add(selEdge);

  function select(i: number | null) {
    selected = i;
    if (i !== null) audio.pick();
    pushHud();
  }

  function drawSelection(t: number) {
    const l = selected !== null ? live.get(selected) : undefined;
    if (!l || mode !== "decorate") { selRing.visible = false; selEdge.visible = false; return; }
    const k = kindOf(l.item.k)!;
    const pos = l.wrap.position;
    const clash = clashes(apt, l.item);
    selMat.color.set(clash ? "#ff5a5a" : "#7cf3a0");
    selEdgeMat.color.set(clash ? "#ff8a8a" : "#ffffff");
    if (k.mount === "wall") {
      selRing.visible = false;
      selEdge.visible = true;
      selEdge.position.set(pos.x, pos.y, pos.z);
      selEdge.rotation.y = angleOf(l.item.r);
      selEdge.scale.set(k.w + 0.1, k.h + 0.1, Math.max(0.08, k.d + 0.06));
      return;
    }
    const [ex, ez] = extents(k, l.item.r);
    selRing.visible = true;
    selRing.position.set(pos.x, pos.y + 0.03, pos.z);
    selRing.scale.set(ex * 2 + 0.12, ez * 2 + 0.12, 1);
    selMat.opacity = 0.35 + Math.sin(t * 5) * 0.12;
    selEdge.visible = true;
    const baseY = k.mount === "ceiling" ? pos.y - k.h / 2 : pos.y;
    selEdge.position.set(pos.x, baseY + (k.mount === "ceiling" ? 0 : k.h / 2), pos.z);
    selEdge.rotation.y = angleOf(l.item.r);
    selEdge.scale.set(k.w + 0.06, k.h + 0.06, k.d + 0.06);
  }

  /* ---------------- committing changes ---------------- */
  const undoStack: string[] = [];
  let rev = 0;
  let ownerSeen = 0;
  const canEdit = () => owner || (!!apt.coop && ownerHome());
  const ownerHome = () => owner || performance.now() - ownerSeen < 5000;

  function commit(next: Apartment, opts2: { undo?: boolean; from?: "me" | "net" } = {}) {
    const before = JSON.stringify(apt);
    const clean = sanitize(next);
    if (JSON.stringify(clean) === before) return;
    if (opts2.undo !== false && opts2.from !== "net") {
      undoStack.push(before);
      if (undoStack.length > 50) undoStack.shift();
    }
    apt = clean;
    sync();
    opts.onApt(apt);
    if (opts2.from === "net") { pushHud(); return; }
    if (owner) { rev++; sendState(); }
    else if (net) net.send({ t: "ed", id: myId, st: apt });
    pushHud();
  }

  const mutate = (fn: (a: Apartment) => void, o?: { undo?: boolean }) => {
    if (!canEdit() && !owner) return;
    const a = clone(apt);
    fn(a);
    commit(a, o);
  };

  /* ---------------- networking ---------------- */
  let net: Transport | null = null;
  let connected = false;
  const remotes = new Map<string, Remote>();
  let stateTimer = 0;
  function sendState() {
    window.clearTimeout(stateTimer);
    stateTimer = window.setTimeout(() => net?.send({ t: "st", id: myId, st: apt, rev }), 120);
  }
  function remoteFor(id: string, name: string, char: string, own: boolean): Remote {
    let r = remotes.get(id);
    if (!r) {
      const avatar = createAvatar({ id, name, char });
      scene.add(avatar.group);
      r = { id, name, char, owner: own, avatar, x: ENTRY.x, z: ENTRY.z, yaw: ENTRY.yaw, tx: ENTRY.x, tz: ENTRY.z, tyaw: ENTRY.yaw, s: 0, seen: performance.now() };
      remotes.set(id, r);
      pushHud();
    }
    if (r.name !== name) { r.name = name; r.avatar.setName(name); pushHud(); }
    if (r.char !== char) { r.char = char; r.avatar.setChar(char); }
    r.owner = own;
    return r;
  }
  function dropRemote(id: string) {
    const r = remotes.get(id);
    if (!r) return;
    scene.remove(r.avatar.group);
    r.avatar.dispose();
    remotes.delete(id);
    opts.onFeed({ text: `${r.name} left`, at: Date.now(), kind: "leave" });
    pushHud();
  }
  function onWire(m: Wire) {
    if (m.id === myId) return;
    switch (m.t) {
      case "hi": {
        remoteFor(m.id, m.n, "", m.own === 1);
        opts.onFeed({ text: m.own ? `${m.n} is home` : `🔔 ${m.n} rang the bell`, at: Date.now(), kind: "bell" });
        audio.bell();
        if (owner) { rev++; net?.send({ t: "st", id: myId, st: apt, rev }); }
        break;
      }
      case "p": {
        const r = remoteFor(m.id, m.n, m.c, m.own === 1);
        r.tx = m.x; r.tz = m.z; r.tyaw = m.yaw; r.s = m.s; r.seen = performance.now();
        if (m.own) ownerSeen = performance.now();
        break;
      }
      case "st": {
        if (owner) break; // our copy is the truth
        ownerSeen = performance.now();
        if (m.rev >= 0) commit(m.st, { from: "net" });
        break;
      }
      case "ed": {
        if (!owner) break;
        const next = sanitize(m.st);
        if (apt.coop || onlySwitches(apt, next)) { commit(next, { from: "me" }); }
        else { rev++; net?.send({ t: "st", id: myId, st: apt, rev }); } // put them back
        break;
      }
      case "e": remotes.get(m.id)?.avatar.emote(m.e); break;
      case "say": {
        const r = remotes.get(m.id);
        const line = LINES[m.line];
        if (r && line) { r.avatar.emote(line.slice(-2).trim() || "💬"); opts.onFeed({ text: `${r.name}: ${line}`, at: Date.now(), kind: "say" }); }
        break;
      }
      case "bye": dropRemote(m.id); break;
    }
  }
  let disposed = false;
  void openTransport(opts.net, opts.aptId).then((t) => {
    if (disposed) { t?.close(); return; }
    net = t;
    connected = !!t;
    if (t) {
      t.receive(onWire);
      t.send({ t: "hi", id: myId, n: myName, own: owner ? 1 : 0 });
      if (owner) t.send({ t: "st", id: myId, st: apt, rev });
    }
    pushHud();
  });
  const presence = window.setInterval(() => {
    net?.send({ t: "p", id: myId, n: myName, c: myChar, x: +px.toFixed(2), z: +pz.toFixed(2), yaw: +pyaw.toFixed(2), s: +speed.toFixed(1), own: owner ? 1 : 0 });
    const now = performance.now();
    for (const r of remotes.values()) if (now - r.seen > 9000) dropRemote(r.id);
  }, PRESENCE_MS);
  const onUnload = () => net?.send({ t: "bye", id: myId });
  window.addEventListener("pagehide", onUnload);

  /* ---------------- HUD ---------------- */
  let lastHud = "";
  let prompt: { text: string; i: number } | null = null;
  function pushHud() {
    const sel = selected !== null ? apt.items.find((x) => x.i === selected) : undefined;
    const h: Hud = {
      mode,
      canEdit: canEdit(),
      selected: sel ? { i: sel.i, k: sel.k, c: sel.c, clash: clashes(apt, sel) } : null,
      prompt: mode === "walk" ? prompt?.text ?? null : null,
      people: [
        { id: myId, name: myName, owner, me: true },
        ...[...remotes.values()].map((r) => ({ id: r.id, name: r.name, owner: r.owner, me: false })),
      ],
      connected,
      ownerHome: ownerHome(),
      canUndo: undoStack.length > 0,
    };
    const s = JSON.stringify(h);
    if (s !== lastHud) { lastHud = s; opts.onHud(h); }
  }

  /* ---------------- interacting ---------------- */
  const ACT_LABEL: Record<string, (on: boolean, name: string) => string> = {
    light: (on, n) => (on ? `Turn off the ${n.toLowerCase()}` : `Turn on the ${n.toLowerCase()}`),
    tv: (on) => (on ? "Turn off the TV" : "Watch Vibe TV"),
    music: (on) => (on ? "Stop the record" : "Play a record"),
    party: (on) => (on ? "End the party" : "Start the party 🪩"),
    fire: (on) => (on ? "Put the fire out" : "Light the fire"),
    game: () => "Play Vibe-Man",
    pet: () => "Pet the cat",
    sleep: () => "Take a nap",
    piano: () => "Play the piano",
  };
  function findPrompt() {
    let best: { text: string; i: number; d: number } | null = null;
    for (const it of apt.items) {
      const k = kindOf(it.k);
      if (!k?.act) continue;
      const b = footprint(it, k);
      const dx = Math.max(b.x0 - px, 0, px - b.x1), dz = Math.max(b.z0 - pz, 0, pz - b.z1);
      // Things on the ceiling or high on walls: measure on the floor below them.
      const d = Math.hypot(dx, dz);
      if (d < 1.1 && (!best || d < best.d)) best = { text: ACT_LABEL[k.act](!!it.o, k.name), i: it.i, d };
    }
    if (opts.door) {
      const d = Math.hypot(px - DOOR.x, pz - (ROOM.hz - 0.3));
      if (d < 1.2 && (!best || d < best.d)) best = { text: opts.door.label, i: -1, d };
    }
    const next = best ? { text: best.text, i: best.i } : null;
    if (JSON.stringify(next) !== JSON.stringify(prompt)) { prompt = next; pushHud(); }
  }
  let pianoNote = 0;
  function interact() {
    if (mode !== "walk" || !prompt) return;
    if (prompt.i === -1) { opts.door?.go(); return; }
    const it = apt.items.find((x) => x.i === prompt!.i);
    const k = it && kindOf(it.k);
    if (!it || !k?.act) return;
    audio.resume();
    switch (k.act) {
      case "pet": audio.purr(); doEmote("❤️"); return;
      case "sleep": doEmote("😴"); return;
      case "piano": audio.note(pianoNote++); audio.note(pianoNote + 2); doEmote("🎵"); return;
      case "game": doEmote("🕹️"); audio.click(); return;
    }
    audio.click();
    // A switch: anybody may flick one (the owner's device checks it was only a switch).
    const a = clone(apt);
    const t = a.items.find((x) => x.i === it.i)!;
    if (t.o) delete t.o; else t.o = 1;
    commit(a, { undo: false });
  }
  function doEmote(e: string) {
    me.emote(e);
    net?.send({ t: "e", id: myId, e });
  }

  /* ---------------- input ---------------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const el = renderer.domElement;
  const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  let pinch0 = 0;
  let dragging: { l: Live; wrap: THREE.Group; plane: THREE.Plane; off: THREE.Vector3; ride: Array<{ l: Live; dx: number; dz: number }>; start: string; moved: boolean } | null = null;

  function setNdc(cx: number, cy: number) {
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function hitItem(): Live | null {
    const hits = ray.intersectObjects(furn.children, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.aptId === undefined) o = o.parent;
      if (o) { const l = live.get(o.userData.aptId as number); if (l) return l; }
    }
    return null;
  }
  function planeHit(plane: THREE.Plane): THREE.Vector3 | null {
    const v = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, v) ? v : null;
  }

  function onDown(e: PointerEvent) {
    audio.resume();
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
      dragging = null;
      return;
    }
    if (mode === "decorate" && canEdit()) {
      setNdc(e.clientX, e.clientY);
      const l = hitItem();
      if (l) {
        select(l.item.i);
        const k = kindOf(l.item.k)!;
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(k.mount === "floor" ? 0 : l.item.y));
        const p = planeHit(plane);
        if (p) {
          dragging = {
            l, wrap: l.wrap, plane,
            off: new THREE.Vector3(l.item.x - p.x, 0, l.item.z - p.z),
            ride: riders(apt, l.item).map((i) => live.get(i)!).filter(Boolean).map((r) => ({ l: r, dx: r.item.x - l.item.x, dz: r.item.z - l.item.z })),
            start: JSON.stringify(apt),
            moved: false,
          };
          if (k.mount === "wall") dragging.off.set(0, 0, 0);
        }
      }
    }
  }
  function onMove(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) zoom(pinch0 / d);
      pinch0 = d;
      return;
    }
    if (dragging) {
      setNdc(e.clientX, e.clientY);
      const hit = planeHit(dragging.plane);
      if (!hit) return;
      const it = dragging.l.item;
      const before = { x: it.x, z: it.z };
      placeAt(apt, it, hit.x + dragging.off.x, hit.z + dragging.off.z);
      if (it.x !== before.x || it.z !== before.z) {
        dragging.moved = true;
        place(dragging.l);
        for (const r of dragging.ride) { r.l.item.x = it.x + r.dx; r.l.item.z = it.z + r.dz; place(r.l); }
        pushHud();
      }
      return;
    }
    // Orbit the camera.
    const c = mode === "walk" ? cam.walk : cam.deco;
    c.yaw -= dx * 0.006;
    c.pitch = Math.min(mode === "walk" ? 1.2 : 1.45, Math.max(mode === "walk" ? -0.15 : 0.35, c.pitch + dy * 0.004));
  }
  function onUp(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch0 = 0;
    if (!p) return;
    const tap = Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 7 && performance.now() - p.t < 450;
    if (dragging) {
      const d = dragging;
      dragging = null;
      if (d.moved) {
        // The positions were changed in place on `apt`; commit a copy so undo and the room hear about it.
        const after = clone(apt);
        apt = JSON.parse(d.start);
        commit(after);
        audio.place();
      }
      return;
    }
    if (!tap) return;
    setNdc(e.clientX, e.clientY);
    if (mode === "decorate") {
      const l = hitItem();
      select(l ? l.item.i : null);
      return;
    }
    // Walk: tap something to use it if you are next to it, else walk to where you tapped.
    const l = hitItem();
    if (l && prompt && prompt.i === l.item.i) { interact(); return; }
    const fp = planeHit(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    if (fp && Math.abs(fp.x) < ROOM.hx && Math.abs(fp.z) < ROOM.hz) moveTo = { x: fp.x, z: fp.z };
  }
  function zoom(k: number) {
    const c = mode === "walk" ? cam.walk : cam.deco;
    c.dist = Math.min(mode === "walk" ? 6 : 22, Math.max(mode === "walk" ? 1.6 : 5, c.dist * k));
  }
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); };
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  };
  const onKey = (e: KeyboardEvent) => {
    if (typing(e)) return;
    const k = e.key.toLowerCase();
    if (e.type === "keydown") {
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); api.undo(); return; }
      if (k === "e" && mode === "walk") interact();
      if (k === "r" && mode === "decorate") api.rotate();
      if ((k === "delete" || k === "backspace") && mode === "decorate" && selected !== null) { e.preventDefault(); api.remove(); }
      if (k === "escape") select(null);
      keys.add(k);
    } else keys.delete(k);
  };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onUp);
  el.addEventListener("wheel", onWheel, { passive: false });
  const typingIn = (e: Event) => {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  };
  const onKeySwallow = (e: KeyboardEvent) => {
    if (typingIn(e)) return;
    onKey(e);
    e.stopPropagation();
  };
  if (opts.swallowKeys) {
    document.addEventListener("keydown", onKeySwallow, true);
    document.addEventListener("keyup", onKeySwallow, true);
  } else {
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
  }
  const onBlur = () => keys.clear();
  window.addEventListener("blur", onBlur);

  /* ---------------- frame ---------------- */
  const ro = new ResizeObserver(() => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // Keep about the same width on a portrait phone.
    camera.fov = w < h ? 70 : 55;
    camera.updateProjectionMatrix();
  });
  ro.observe(container);

  const clock = new THREE.Clock();
  let t = 0;
  let hudTick = 0;
  function frame() {
    const dt = Math.min(0.1, clock.getDelta());
    t += dt;
    step(dt);
    renderer.render(scene, camera);
  }
  function step(dt: number) {
    // Move.
    let mx = 0, mz = 0;
    if (mode === "walk") {
      const f = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0) + stick.y;
      const s = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0) + stick.x;
      if (f || s) {
        moveTo = null;
        const yaw = cam.walk.yaw;
        // Forward is away from the camera.
        mx = -Math.sin(yaw) * f + Math.cos(yaw) * s;
        mz = -Math.cos(yaw) * f - Math.sin(yaw) * s;
      } else if (moveTo) {
        const dx = moveTo.x - px, dz = moveTo.z - pz;
        const d = Math.hypot(dx, dz);
        if (d < 0.12) moveTo = null; else { mx = dx / d; mz = dz / d; }
      }
    }
    const len = Math.hypot(mx, mz);
    if (len > 0.01) {
      const k = Math.min(1, len);
      const nx = px + (mx / len) * WALK_SPEED * k * dt, nz = pz + (mz / len) * WALK_SPEED * k * dt;
      const [cx, cz] = collide(apt, nx, nz);
      const moved = Math.hypot(cx - px, cz - pz);
      if (moveTo && moved < WALK_SPEED * dt * 0.2) moveTo = null; // walked into something
      px = cx; pz = cz;
      speed = moved / Math.max(dt, 1e-3);
      const want = Math.atan2(mx, mz);
      let d = want - pyaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      pyaw += d * Math.min(1, dt * 12);
    } else speed = 0;
    me.group.position.set(px, 0, pz);
    me.group.rotation.y = pyaw;
    me.update(dt, speed, false);

    for (const r of remotes.values()) {
      const k = 1 - Math.exp(-dt * 10);
      r.x += (r.tx - r.x) * k;
      r.z += (r.tz - r.z) * k;
      let d = r.tyaw - r.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      r.yaw += d * k;
      r.avatar.group.position.set(r.x, 0, r.z);
      r.avatar.group.rotation.y = r.yaw;
      r.avatar.update(dt, r.s, false);
    }

    for (const l of live.values()) l.built.tick?.(t, dt);
    room.tick(t, dt);
    lights(t);
    updateCamera(dt);
    drawSelection(t);
    hudTick += dt;
    if (hudTick > 0.15) { hudTick = 0; if (mode === "walk") findPrompt(); pushHud(); }
  }

  const tmp = new THREE.Vector3();
  function lights(time: number) {
    const dark = room.darkness();
    const lit: Array<{ pos: THREE.Vector3; color: THREE.Color; power: number }> = [];
    let disco: THREE.Vector3 | null = null;
    for (const l of live.values()) {
      if (!l.item.o) continue;
      const g = l.built.glow;
      if (!g) continue;
      const pos = l.wrap.localToWorld(tmp.copy(g.at)).clone();
      if (l.item.k === "disco") disco = l.wrap.position.clone();
      lit.push({ pos, color: g.color, power: g.power });
    }
    lit.sort((a, b) => b.power - a.power);
    for (let i = 0; i < LIGHT_POOL; i++) {
      const L = pool[i];
      const s = lit[i];
      if (!s) { L.intensity = 0; L.position.y = -50; continue; }
      L.position.copy(s.pos);
      L.color.copy(s.color);
      L.intensity = s.power * (1.5 + dark * 6);
      L.distance = 4 + s.power * 4;
    }
    for (let j = 0; j < PARTY_LIGHTS; j++) {
      const L = pool[LIGHT_POOL + j];
      if (!disco) { L.intensity = 0; L.position.y = -50; continue; }
      const a = time * 1.4 + (j * Math.PI * 2) / PARTY_LIGHTS;
      L.position.set(disco.x + Math.cos(a) * 2.5, 1.2, disco.z + Math.sin(a) * 2.5);
      L.color.setHSL(((time * 0.15 + j / PARTY_LIGHTS) % 1), 1, 0.55);
      L.intensity = 3 + dark * 6;
      L.distance = 7;
    }
  }

  renderer.setAnimationLoop(frame);
  sync();
  pushHud();

  /* ---------------- API ---------------- */
  const api: Engine = {
    setMode(m) {
      if (m === mode) return;
      mode = m;
      if (m === "walk") { select(null); cam.walk.yaw = pyaw + Math.PI; }
      else moveTo = null;
      pushHud();
    },
    add(kindId) {
      const k = kindOf(kindId);
      if (!k || !canEdit()) return;
      if (apt.items.length >= 120) { opts.onFeed({ text: "Your loft is full! Take something out first.", at: Date.now(), kind: "info" }); return; }
      const a = clone(apt);
      const it: Item = { i: nextId(a), k: k.id, x: 0, z: 0, y: 0, r: 0, c: 0 };
      // Near where you are standing, else the middle.
      freeSpot(a, it, mode === "walk" ? px : 0, mode === "walk" ? pz : 0.5);
      if (k.act === "light") it.o = 1;
      a.items.push(it);
      commit(a);
      select(it.i);
      audio.place();
    },
    rotate() {
      if (selected === null) return;
      const id = selected;
      mutate((a) => {
        const it = a.items.find((x) => x.i === id);
        const k = it && kindOf(it.k);
        if (!it || !k || k.mount === "wall" || k.mount === "ceiling") return;
        const base = { x: it.x, z: it.z };
        const ride = riders(a, it);
        it.r = (it.r + (k.mount === "surface" ? 1 : 2)) % 8;
        placeAt(a, it, it.x, it.z);
        for (const ri of ride) { const r = a.items.find((x) => x.i === ri)!; r.x += it.x - base.x; r.z += it.z - base.z; }
      });
      audio.click();
    },
    setColor(c) {
      if (selected === null) return;
      const id = selected;
      mutate((a) => { const it = a.items.find((x) => x.i === id); if (it) it.c = c; });
    },
    remove() {
      if (selected === null) return;
      const id = selected;
      selected = null;
      mutate((a) => { a.items = a.items.filter((x) => x.i !== id); });
      audio.pick();
    },
    duplicate() {
      if (selected === null) return;
      const src = apt.items.find((x) => x.i === selected);
      if (!src) return;
      const a = clone(apt);
      const it: Item = { ...src, i: nextId(a) };
      freeSpot(a, it, src.x + 0.5, src.z + 0.5);
      a.items.push(it);
      commit(a);
      select(it.i);
    },
    deselect() { select(null); },
    undo() {
      const prev = undoStack.pop();
      if (!prev) return;
      commit(JSON.parse(prev), { undo: false });
    },
    patch(p) {
      if (!owner && !canEdit()) return;
      // Only the owner chooses whether friends can decorate.
      if (!owner) delete p.coop;
      mutate((a) => { Object.assign(a, p); if (!a.coop) delete a.coop; });
    },
    replace(a) { commit(a); },
    interact,
    emote: doEmote,
    say(line) {
      const s = LINES[line];
      if (!s) return;
      me.emote(s.slice(-2).trim() || "💬");
      net?.send({ t: "say", id: myId, line });
      opts.onFeed({ text: `You: ${s}`, at: Date.now(), kind: "say" });
    },
    setStick(x, y) { stick = { x, y }; },
    setChar(id) { myChar = id; me.setChar(id); },
    setName(n) { myName = n; me.setName(n); },
    setMuted(m) { audio.setMuted(m); },
    resumeAudio() { audio.resume(); },
    apt: () => apt,
    snapshot(w, h) {
      if (w && h) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL("image/jpeg", 0.9);
    },
    view(yaw, pitch, dist) {
      const c = mode === "walk" ? cam.walk : cam.deco;
      c.yaw = yaw; c.pitch = pitch; c.dist = dist;
      camSnap = true;
      updateCamera(0);
    },
    photo(eye, look, o = {}) {
      const w = o.w ?? 1200, h = o.h ?? 720, fov = camera.fov;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.fov = o.fov ?? fov; camera.updateProjectionMatrix();
      camera.position.set(...eye); camera.lookAt(...look);
      const seen = me.group.visible;
      me.group.visible = false;
      room.cutaway(o.plan ? camera.position : null);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL("image/jpeg", 0.9);
      me.group.visible = seen;
      camera.fov = fov; camera.updateProjectionMatrix();
      camSnap = true;
      return url;
    },
    teleport(x, z, yaw) {
      [px, pz] = collide(apt, x, z);
      if (yaw !== undefined) pyaw = yaw;
      me.group.position.set(px, 0, pz);
      me.group.rotation.y = pyaw;
      camSnap = true;
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      onUnload();
      net?.close();
      window.clearInterval(presence);
      window.clearTimeout(stateTimer);
      window.removeEventListener("pagehide", onUnload);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      document.removeEventListener("keydown", onKeySwallow, true);
      document.removeEventListener("keyup", onKeySwallow, true);
      window.removeEventListener("blur", onBlur);
      ro.disconnect();
      for (const l of live.values()) l.built.dispose();
      live.clear();
      me.dispose();
      for (const r of remotes.values()) r.avatar.dispose();
      remotes.clear();
      room.dispose();
      audio.dispose();
      selMat.dispose(); selRing.geometry.dispose(); selEdgeMat.dispose(); selEdge.geometry.dispose();
      outside?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
  return api;
}
