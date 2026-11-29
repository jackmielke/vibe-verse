/**
 * The Penguin Shop and the Penguin War.
 *
 * A little stall on the north side of the Vibe Gallery's block (cell 7,8),
 * kept by a penguin, that hands out spawn eggs for the two armies in the
 * gallery's Penguin Legion paintings: the Red Legion (sword, tall red
 * shield) and the Brown Militia (spear, round shield). Eggs are free; you
 * can carry nine of each.
 *
 * Throw one anywhere in the city (J, or tap it on the egg bar; H switches
 * which) and it arcs out ahead of you, cracks, and three penguins hatch.
 * Each one finds the nearest penguin of the other army and goes for it. A
 * beaten penguin flops on its belly and sinks away; the last ones standing
 * hop and wave their weapons.
 *
 * This device only: the battle is a show for whoever threw the eggs, not a
 * shared world. Nothing here touches the player, so there is nothing to
 * sync. No real lights (the city's light count is part of every shader's
 * key), and the DOM (pill, shop panel, egg bar) belongs to this module.
 *
 * `window.__cityPenguins` (set by the page) has `settle(seconds)`, which runs
 * the fight without drawing; under SwiftShader that is the only way to see
 * one finish.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { createFlock, blankPose } from "../snow/penguins";
import { createArmy, type ArmyKind, type WarriorPose } from "./army";

export type { ArmyKind } from "./army";

/** The stall, on the north strip of the gallery's block. */
const SX = 122;
const SZ = 148.6;
const MAX_HELD = 9;
const PER_EGG = 3;
const MAX_WARRIORS = 60;
const SIGHT = 45;
const STORE_KEY = "penguinWar.eggs";

const STATS: Record<ArmyKind, { hp: number; speed: number; reach: number; cooldown: number; block: number }> = {
  legion: { hp: 4, speed: 2.5, reach: 1.15, cooldown: 0.75, block: 0.3 },
  militia: { hp: 3, speed: 2.9, reach: 1.75, cooldown: 0.95, block: 0.15 },
};

export const ARMIES: Record<ArmyKind, { name: string; short: string; emoji: string; css: string; blurb: string }> = {
  legion: { name: "Red Legion", short: "Legion", emoji: "🔴", css: "#e0283c", blurb: "Short swords, tall red shields. Tough and steady." },
  militia: { name: "Brown Militia", short: "Militia", emoji: "🟤", css: "#a8743e", blurb: "Long spears, round shields. Quick, and they hit first." },
};

interface Warrior {
  id: number;
  kind: ArmyKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  walk: number;
  phase: number;
  down: number;
  dead: boolean;
  deadT: number;
  atkT: number;
  hitDone: boolean;
  cd: number;
  flinch: number;
  cheer: number;
  cheerCd: number;
  homeX: number;
  homeZ: number;
  wanderT: number;
  wx: number;
  wz: number;
  target: Warrior | null;
  hatchT: number;
}

interface Egg {
  kind: ArmyKind;
  t: number;
  dur: number;
  fx: number; fy: number; fz: number;
  tx: number; ty: number; tz: number;
  mesh: THREE.Mesh;
}

interface Shard {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

export interface PenguinWar {
  group: THREE.Group;
  boxes: WorldBox[];
  /** In front of the counter, for "take me to the penguin shop". */
  entrance: THREE.Vector3;
  near(): boolean;
  eggs(): Record<ArmyKind, number>;
  take(kind: ArmyKind, n?: number): void;
  /** Throw an egg from `from` along `yaw` (the page's camera yaw). */
  throwEgg(kind: ArmyKind, from: THREE.Vector3, yaw: number): boolean;
  /** Hatch a squad straight away, for scripts. */
  hatch(kind: ArmyKind, x: number, y: number, z: number, n?: number): void;
  counts(): { legion: number; militia: number; fallen: number; eggs: number };
  clear(): void;
  openShop(): void;
  closeShop(): void;
  /** Run the battle for `seconds` without drawing. */
  settle(seconds: number): void;
  update(dt: number, player: THREE.Vector3, camYaw: number, muted: boolean): void;
  dispose(): void;
}

function loadEggs(): Record<ArmyKind, number> {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (v && typeof v === "object") {
      const c = (n: unknown) => Math.max(0, Math.min(MAX_HELD, Math.floor(Number(n) || 0)));
      return { legion: c(v.legion), militia: c(v.militia) };
    }
  } catch { /* private mode */ }
  return { legion: 0, militia: 0 };
}
function saveEggs(e: Record<ArmyKind, number>) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(e)); } catch { /* fine */ }
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function eggTex(base: string, spot: string): THREE.CanvasTexture {
  return canvasTex(128, 64, (x) => {
    x.fillStyle = base;
    x.fillRect(0, 0, 128, 64);
    let s = 7;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    x.fillStyle = spot;
    for (let i = 0; i < 26; i++) {
      x.beginPath();
      x.arc(r() * 128, r() * 64, 2 + r() * 5, 0, Math.PI * 2);
      x.fill();
    }
  });
}

export function buildPenguinWar(opts: {
  boxes: WorldBox[];
  groundAt: (x: number, z: number, y: number) => number;
  lowDetail?: boolean;
}): PenguinWar {
  const group = new THREE.Group();
  group.name = "penguin-war";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const tex = <X extends THREE.Texture>(t: X) => (texs.push(t), t);
  const low = !!opts.lowDetail;

  const solid = (m: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number, collide = true) => {
    const geo = new THREE.BoxGeometry(maxX - minX, top - base, maxZ - minZ);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set((minX + maxX) / 2, (base + top) / 2, (minZ + maxZ) / 2);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) boxes.push({ minX, maxX, minZ, maxZ, base, height: top });
    return mesh;
  };

  // ---- The stall -----------------------------------------------------------
  const ice = mat(new THREE.MeshStandardMaterial({ color: 0xdff2ff, roughness: 0.5, emissive: 0x1a2a3a }));
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 }));
  const darkM = mat(new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.6 }));
  const stripeTex = tex(canvasTex(256, 32, (x) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? "#f7f4ea" : i % 4 === 0 ? "#d0182c" : "#8a5a30";
      x.fillRect(i * 32, 0, 32, 32);
    }
  }));
  stripeTex.wrapS = THREE.RepeatWrapping;
  stripeTex.repeat.set(2, 1);
  const awningM = mat(new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.8, side: THREE.DoubleSide }));
  const X0 = SX - 5.5;
  const X1 = SX + 5.5;
  const BACK = 150.6;
  const FRONT = 147.4;
  solid(ice, X0, X1, BACK - 0.35, BACK, 0, 3.3);
  solid(ice, X0, X0 + 0.35, FRONT, BACK, 0, 3.3);
  solid(ice, X1 - 0.35, X1, FRONT, BACK, 0, 3.3);
  solid(wood, X0 + 0.35, X1 - 0.35, FRONT, FRONT + 0.7, 0, 1.05);
  solid(darkM, X0 + 0.3, X1 - 0.3, FRONT - 0.05, FRONT + 0.75, 1.05, 1.12, false);
  solid(ice, X0 - 0.1, X1 + 0.1, FRONT - 0.2, BACK + 0.05, 3.3, 3.5, false);
  {
    // A striped awning sloping out over the counter.
    const geo = new THREE.PlaneGeometry(X1 - X0 + 0.6, 1.6);
    geos.push(geo);
    const a = new THREE.Mesh(geo, awningM);
    a.position.set(SX, 3.05, FRONT - 0.85);
    a.rotation.x = -Math.PI / 2 + 0.45;
    group.add(a);
  }
  {
    const signTex = tex(canvasTex(1024, 200, (x) => {
      x.fillStyle = "#0d1018";
      x.fillRect(0, 0, 1024, 200);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = "900 118px system-ui, sans-serif";
      x.shadowColor = "#5ae0ff";
      for (const b of [60, 26, 8]) {
        x.shadowBlur = b;
        x.strokeStyle = "#5ae0ff";
        x.lineWidth = 9;
        x.strokeText("🐧 PENGUIN SHOP", 512, 108);
      }
      x.shadowBlur = 6;
      x.fillStyle = "#ffffff";
      x.fillText("🐧 PENGUIN SHOP", 512, 108);
    }));
    const geo = new THREE.PlaneGeometry(7, 1.37);
    geos.push(geo);
    const sign = new THREE.Mesh(geo, mat(new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false })));
    sign.position.set(SX, 4.3, FRONT + 0.2);
    sign.rotation.y = Math.PI;
    group.add(sign);
    solid(darkM, SX - 3.4, SX - 3.3, FRONT + 0.25, FRONT + 0.35, 3.5, 3.65, false);
    solid(darkM, SX + 3.3, SX + 3.4, FRONT + 0.25, FRONT + 0.35, 3.5, 3.65, false);
  }
  // Two big display eggs on the counter.
  const eggGeo = new THREE.SphereGeometry(1, 16, 12);
  eggGeo.scale(0.2, 0.27, 0.2);
  geos.push(eggGeo);
  const eggMats: Record<ArmyKind, THREE.MeshStandardMaterial> = {
    legion: mat(new THREE.MeshStandardMaterial({ map: tex(eggTex("#f4ead8", "#d0182c")), roughness: 0.5 })),
    militia: mat(new THREE.MeshStandardMaterial({ map: tex(eggTex("#efe2c8", "#7a4a26")), roughness: 0.5 })),
  };
  for (const [kind, x] of [["legion", SX - 2.4], ["militia", SX + 2.4]] as const) {
    const e = new THREE.Mesh(eggGeo, eggMats[kind]);
    e.position.set(x, 1.12 + 0.27, FRONT + 0.35);
    e.scale.setScalar(1.6);
    group.add(e);
  }

  // The shopkeeper (a snow penguin in a shop scarf) and two guards.
  const keeper = createFlock(1);
  group.add(keeper.group);
  const keeperPose = blankPose();
  Object.assign(keeperPose, { x: SX, y: 0.05, z: FRONT + 1.5, yaw: Math.PI, color: 0x5ae0ff, scale: 1.1 });

  // ---- Armies ---------------------------------------------------------------
  const armies = {
    legion: createArmy("legion", MAX_WARRIORS + 1, { shadows: !low }),
    militia: createArmy("militia", MAX_WARRIORS + 1, { shadows: !low }),
  };
  group.add(armies.legion.group, armies.militia.group);
  const guardPose = (kind: ArmyKind, x: number): WarriorPose => ({ x, y: 0.05, z: FRONT - 0.9, yaw: Math.PI, walk: 0, phase: 0, down: 0, attack: 0, flinch: 0, cheer: 0, scale: 1.05 });
  const guards: Record<ArmyKind, WarriorPose> = { legion: guardPose("legion", X0 - 0.8), militia: guardPose("militia", X1 + 0.8) };
  const poses: Record<ArmyKind, WarriorPose[]> = { legion: [], militia: [] };
  const blankW = (): WarriorPose => ({ x: 0, y: 0, z: 0, yaw: 0, walk: 0, phase: 0, down: 0, attack: 0, flinch: 0, cheer: 0, scale: 1 });
  for (let i = 0; i <= MAX_WARRIORS; i++) { poses.legion.push(blankW()); poses.militia.push(blankW()); }

  // Eggs in flight and shell shards.
  const flyEggs: Egg[] = [];
  const shards: Shard[] = [];
  const shardGeo = new THREE.SphereGeometry(0.12, 6, 4, 0, Math.PI, 0, Math.PI / 2);
  geos.push(shardGeo);

  // ---- Collision for walkers -------------------------------------------------
  // A coarse grid over the city's boxes, rebuilt when the live list grows.
  const CELL = 8;
  let grid = new Map<number, WorldBox[]>();
  let gridLen = -1;
  const key = (i: number, j: number) => (i + 500) * 1000 + (j + 500);
  const all = () => opts.boxes;
  const rebuild = () => {
    const list = all();
    grid = new Map();
    for (const b of list) {
      if (b.maxX - b.minX > 200 || b.maxZ - b.minZ > 200) continue;
      for (let i = Math.floor(b.minX / CELL); i <= Math.floor(b.maxX / CELL); i++) {
        for (let j = Math.floor(b.minZ / CELL); j <= Math.floor(b.maxZ / CELL); j++) {
          const k = key(i, j);
          let a = grid.get(k);
          if (!a) grid.set(k, (a = []));
          a.push(b);
        }
      }
    }
    gridLen = list.length;
  };
  const blocked = (x: number, z: number, y: number) => {
    if (all().length !== gridLen) rebuild();
    const a = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!a) return false;
    for (const b of a) {
      if (x > b.minX - 0.3 && x < b.maxX + 0.3 && z > b.minZ - 0.3 && z < b.maxZ + 0.3 && b.height > y + 0.45 && b.base < y + 1.2) return true;
    }
    return false;
  };

  // ---- Sound ---------------------------------------------------------------
  let ctx: AudioContext | null = null;
  let mutedNow = false;
  let listener = new THREE.Vector3();
  let noise: AudioBuffer | null = null;
  const audio = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { ctx = null; }
    return ctx;
  };
  let lastSound = 0;
  const sound = (kind: "clang" | "thud" | "pop" | "cheer", at: { x: number; z: number }) => {
    if (mutedNow || !ctx || !noise || ctx.state !== "running") return;
    const d = Math.hypot(at.x - listener.x, at.z - listener.z);
    const vol = Math.max(0, 1 - d / 55) * 0.35;
    if (vol < 0.02) return;
    const now = ctx.currentTime;
    if (kind !== "pop" && now - lastSound < 0.06) return;
    lastSound = now;
    const out = ctx.createGain();
    out.connect(ctx.destination);
    out.gain.setValueAtTime(vol, now);
    out.gain.exponentialRampToValueAtTime(0.001, now + (kind === "cheer" ? 0.35 : 0.18));
    const n = ctx.createBufferSource();
    n.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = kind === "clang" ? "highpass" : kind === "pop" ? "bandpass" : "lowpass";
    f.frequency.value = kind === "clang" ? 2400 : kind === "pop" ? 1800 : 500;
    n.connect(f).connect(out);
    n.start(now, Math.random() * 0.1, 0.2);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = kind === "cheer" ? "square" : "triangle";
    o.frequency.setValueAtTime(kind === "clang" ? 2600 + Math.random() * 800 : kind === "cheer" ? 700 : kind === "pop" ? 900 : 140, now);
    if (kind === "cheer") o.frequency.linearRampToValueAtTime(1100, now + 0.25);
    og.gain.setValueAtTime(kind === "thud" ? 0.8 : 0.25, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    o.connect(og).connect(out);
    o.start(now);
    o.stop(now + 0.4);
  };

  // ---- The battle -----------------------------------------------------------
  const warriors: Warrior[] = [];
  let nextId = 1;
  const hatch = (kind: ArmyKind, x: number, y: number, z: number, n = PER_EGG) => {
    for (let i = 0; i < n; i++) {
      while (warriors.length >= MAX_WARRIORS) {
        const idx = warriors.findIndex((w) => w.dead);
        warriors.splice(idx >= 0 ? idx : 0, 1);
      }
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const r = 0.6 + Math.random() * 0.4;
      const wx = x + Math.cos(a) * r;
      const wz = z + Math.sin(a) * r;
      warriors.push({
        id: nextId++, kind, x: wx, y, z: wz, yaw: Math.random() * Math.PI * 2, hp: STATS[kind].hp, walk: 0, phase: Math.random() * 6,
        down: 0, dead: false, deadT: 0, atkT: -1, hitDone: false, cd: 0.5 + Math.random() * 0.5, flinch: 0, cheer: 0, cheerCd: 0,
        homeX: x, homeZ: z, wanderT: 0, wx, wz, target: null, hatchT: 0.5,
      });
    }
  };

  const crack = (kind: ArmyKind, x: number, y: number, z: number) => {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(shardGeo, eggMats[kind]);
      m.position.set(x, y + 0.3, z);
      group.add(m);
      const a = Math.random() * Math.PI * 2;
      shards.push({ mesh: m, v: new THREE.Vector3(Math.cos(a) * 2.5, 3 + Math.random() * 2, Math.sin(a) * 2.5), spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9), life: 1.1 });
    }
    sound("pop", { x, z });
    hatch(kind, x, y, z);
  };

  let lastCheer = 0;
  let clock = 0;
  const step = (dt: number) => {
    clock += dt;
    // Eggs.
    for (let i = flyEggs.length - 1; i >= 0; i--) {
      const e = flyEggs[i];
      e.t += dt / e.dur;
      const t = Math.min(1, e.t);
      e.mesh.position.set(
        e.fx + (e.tx - e.fx) * t,
        e.fy + (e.ty - e.fy) * t + Math.sin(t * Math.PI) * 2.6 + 0.27,
        e.fz + (e.tz - e.fz) * t,
      );
      e.mesh.rotation.x += dt * 9;
      if (e.t >= 1) {
        group.remove(e.mesh);
        flyEggs.splice(i, 1);
        crack(e.kind, e.tx, e.ty, e.tz);
      }
    }
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.life -= dt;
      s.v.y -= 14 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      if (s.life <= 0) {
        group.remove(s.mesh);
        shards.splice(i, 1);
      }
    }
    // Warriors.
    const alive = { legion: 0, militia: 0 };
    for (const w of warriors) if (!w.dead) alive[w.kind]++;
    for (let i = warriors.length - 1; i >= 0; i--) {
      const w = warriors[i];
      w.flinch = Math.max(0, w.flinch - dt * 4);
      if (w.dead) {
        w.deadT += dt;
        w.down = Math.min(1, w.down + dt * 4);
        w.walk = 0;
        w.atkT = -1;
        if (w.deadT > 5) w.y -= dt * 0.5;
        if (w.deadT > 7) warriors.splice(i, 1);
        continue;
      }
      if (w.hatchT > 0) {
        w.hatchT -= dt;
        w.cheer = 1 - Math.max(0, w.hatchT) / 0.5;
        if (w.hatchT <= 0) w.cheer = 0;
        continue;
      }
      const st = STATS[w.kind];
      w.cd -= dt;
      // Who to fight: keep the same one while it stands and is near.
      if (!w.target || w.target.dead || Math.hypot(w.target.x - w.x, w.target.z - w.z) > SIGHT) {
        w.target = null;
        let best = SIGHT;
        for (const o of warriors) {
          if (o.dead || o.kind === w.kind || o.hatchT > 0.3) continue;
          const d = Math.hypot(o.x - w.x, o.z - w.z) + Math.abs(o.y - w.y) * 2;
          if (d < best) { best = d; w.target = o; }
        }
      }
      let mx = 0;
      let mz = 0;
      let speed = 0;
      if (w.target) {
        const t = w.target;
        const dx = t.x - w.x;
        const dz = t.z - w.z;
        const d = Math.hypot(dx, dz) || 1e-6;
        w.yaw = Math.atan2(dx, dz);
        if (d > st.reach) {
          mx = dx / d; mz = dz / d; speed = st.speed;
        } else if (w.cd <= 0 && w.atkT < 0) {
          w.atkT = 0;
          w.hitDone = false;
          w.cd = st.cooldown * (0.85 + Math.random() * 0.3);
        }
        w.cheer = 0;
      } else {
        // Nobody left to fight: celebrate a while if this side just won, then mill about.
        if (alive[w.kind === "legion" ? "militia" : "legion"] === 0 && warriors.some((o) => o.dead)) {
          w.cheerCd -= dt;
          if (w.cheerCd <= 0) {
            w.cheer = 0.001;
            w.cheerCd = 1.2 + Math.random() * 1.5;
            if (clock - lastCheer > 1.5) { lastCheer = clock; sound("cheer", w); }
          }
        }
        w.wanderT -= dt;
        if (w.wanderT <= 0) {
          w.wanderT = 2 + Math.random() * 3;
          const a = Math.random() * Math.PI * 2;
          w.wx = w.homeX + Math.cos(a) * 3;
          w.wz = w.homeZ + Math.sin(a) * 3;
        }
        const dx = w.wx - w.x;
        const dz = w.wz - w.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.4) { mx = dx / d; mz = dz / d; speed = 0.9; w.yaw = Math.atan2(dx, dz); }
      }
      if (w.cheer > 0) w.cheer = w.cheer + dt * 2.2 >= 1 ? 0 : w.cheer + dt * 2.2;
      // The swing: the blow lands halfway through.
      if (w.atkT >= 0) {
        w.atkT += dt / 0.45;
        if (!w.hitDone && w.atkT >= 0.5) {
          w.hitDone = true;
          const t = w.target;
          if (t && !t.dead && Math.hypot(t.x - w.x, t.z - w.z) < st.reach + 0.4) {
            if (Math.random() < STATS[t.kind].block) {
              sound("clang", t);
              t.flinch = 0.5;
            } else {
              t.hp -= 1;
              t.flinch = 1;
              sound(t.hp <= 0 ? "thud" : "clang", t);
              const d = Math.hypot(t.x - w.x, t.z - w.z) || 1;
              const nx = t.x + ((t.x - w.x) / d) * 0.5;
              const nz = t.z + ((t.z - w.z) / d) * 0.5;
              if (!blocked(nx, nz, t.y)) { t.x = nx; t.z = nz; }
              if (t.hp <= 0) { t.dead = true; t.target = null; }
            }
          }
        }
        if (w.atkT >= 1) w.atkT = -1;
      }
      // Keep a little room between penguins.
      for (const o of warriors) {
        if (o === w || o.dead) continue;
        const dx = w.x - o.x;
        const dz = w.z - o.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 0.5 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          mx += (dx / d) * (0.7 - d) * 2;
          mz += (dz / d) * (0.7 - d) * 2;
          speed = Math.max(speed, 0.8);
        }
      }
      if (speed > 0) {
        const len = Math.hypot(mx, mz) || 1;
        const sx = (mx / len) * speed * dt;
        const sz = (mz / len) * speed * dt;
        let moved = 0;
        if (!blocked(w.x + sx, w.z + sz, w.y)) { w.x += sx; w.z += sz; moved = Math.hypot(sx, sz); }
        else if (!blocked(w.x + sx, w.z, w.y)) { w.x += sx; moved = Math.abs(sx); }
        else if (!blocked(w.x, w.z + sz, w.y)) { w.z += sz; moved = Math.abs(sz); }
        w.phase += moved * 7;
        w.walk = Math.min(1, w.walk + dt * 5);
        const g = opts.groundAt(w.x, w.z, w.y);
        if (g < w.y + 0.6) w.y += (g - w.y) * Math.min(1, dt * 12);
      } else {
        w.walk = Math.max(0, w.walk - dt * 5);
      }
    }
  };

  const draw = () => {
    keeper.draw([keeperPose]);
    const n = { legion: 0, militia: 0 };
    for (const w of warriors) {
      const P = poses[w.kind][n[w.kind]++];
      P.x = w.x; P.y = w.y; P.z = w.z; P.yaw = w.yaw; P.walk = w.walk; P.phase = w.phase; P.down = w.down;
      P.attack = w.atkT >= 0 ? Math.min(1, w.atkT) : 0; P.flinch = w.flinch; P.cheer = w.cheer;
      P.scale = w.hatchT > 0 ? Math.max(0.2, 1 - w.hatchT * 1.6) : 1;
    }
    for (const kind of ["legion", "militia"] as const) {
      const g = guards[kind];
      const P = poses[kind][n[kind]++];
      Object.assign(P, g);
      armies[kind].draw(poses[kind], n[kind]);
    }
  };

  // ---- DOM: shop pill, shop panel, egg bar ---------------------------------
  let eggs = loadEggs();
  let selected: ArmyKind = eggs.legion > 0 || eggs.militia === 0 ? "legion" : "militia";
  const touch = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  const root = document.createElement("div");
  root.dataset.penguinWar = "";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;font-family:system-ui,sans-serif;color:#fff";
  document.body.appendChild(root);
  const pill = document.createElement("button");
  pill.type = "button";
  pill.dataset.penguinPill = "";
  pill.textContent = `🐧 Penguin Shop${touch ? "" : " (E)"}`;
  pill.style.cssText = "position:absolute;left:50%;bottom:24%;transform:translateX(-50%);pointer-events:auto;display:none;padding:10px 18px;border-radius:999px;border:2px solid rgba(90,224,255,0.75);color:#fff;font-size:14px;cursor:pointer;background:rgba(10,20,30,0.62);backdrop-filter:blur(10px);box-shadow:0 0 24px rgba(90,224,255,0.4)";
  root.appendChild(pill);

  const panel = document.createElement("div");
  panel.dataset.penguinShop = "";
  panel.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,520px);pointer-events:auto;display:none;padding:18px;border-radius:20px;background:rgba(10,16,26,0.92);border:1px solid rgba(90,224,255,0.45);box-shadow:0 10px 60px rgba(0,0,0,0.6)";
  root.appendChild(panel);
  const bar = document.createElement("div");
  bar.dataset.penguinEggs = "";
  bar.style.cssText = "position:absolute;left:12px;top:42%;display:none;flex-direction:column;gap:6px;pointer-events:auto";
  root.appendChild(bar);

  const btnCss = "border-radius:12px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.08);color:#fff;cursor:pointer;font:600 14px system-ui,sans-serif;padding:8px 12px";
  const renderPanel = () => {
    panel.innerHTML = "";
    const head = document.createElement("div");
    head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px";
    head.innerHTML = `<div style="font:800 20px system-ui">🐧 Penguin Shop</div>`;
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = "✕";
    x.style.cssText = btnCss + ";width:40px;height:40px;padding:0";
    x.onclick = (e) => { e.stopPropagation(); closeShop(); };
    head.appendChild(x);
    panel.appendChild(head);
    const p = document.createElement("div");
    p.style.cssText = "opacity:0.8;font-size:14px;margin:6px 0 14px";
    p.textContent = `Spawn eggs for the two armies from the gallery's Penguin Legion paintings. Throw one anywhere in the city and ${PER_EGG} penguins hatch, ready to fight the other side. Free, up to ${MAX_HELD} of each.`;
    panel.appendChild(p);
    const row = document.createElement("div");
    row.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:10px";
    for (const kind of ["legion", "militia"] as const) {
      const a = ARMIES[kind];
      const card = document.createElement("div");
      card.style.cssText = `border-radius:14px;padding:12px;background:rgba(255,255,255,0.05);border:2px solid ${a.css}`;
      card.innerHTML = `<div style="font:800 16px system-ui">${a.emoji} ${a.name}</div><div style="opacity:0.75;font-size:13px;margin:4px 0 10px">${a.blurb}</div><div style="font-size:13px;margin-bottom:8px">You have <b>${eggs[kind]}</b> / ${MAX_HELD}</div>`;
      const take = document.createElement("button");
      take.type = "button";
      take.dataset.take = kind;
      take.textContent = eggs[kind] >= MAX_HELD ? "Full" : "Take an egg";
      take.disabled = eggs[kind] >= MAX_HELD;
      take.style.cssText = btnCss + `;width:100%;background:${a.css};border-color:${a.css};opacity:${take.disabled ? 0.5 : 1}`;
      take.onclick = (e) => { e.stopPropagation(); takeEgg(kind); };
      card.appendChild(take);
      row.appendChild(card);
    }
    panel.appendChild(row);
    const foot = document.createElement("div");
    foot.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;font-size:12px;opacity:0.85";
    foot.innerHTML = `<span>${touch ? "Tap an egg on the left to throw it." : "J throws, H switches army."}</span>`;
    const clr = document.createElement("button");
    clr.type = "button";
    clr.textContent = "Clear the battlefield";
    clr.style.cssText = btnCss + ";font-size:12px;padding:6px 10px";
    clr.onclick = (e) => { e.stopPropagation(); clear(); };
    foot.appendChild(clr);
    panel.appendChild(foot);
  };
  let throwReq: ArmyKind | null = null;
  const renderBar = () => {
    const any = eggs.legion + eggs.militia > 0;
    bar.style.display = any ? "flex" : "none";
    bar.innerHTML = "";
    for (const kind of ["legion", "militia"] as const) {
      if (!eggs[kind]) continue;
      const a = ARMIES[kind];
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.throw = kind;
      b.textContent = `🥚 ${a.short} ×${eggs[kind]}`;
      const sel = kind === selected;
      b.style.cssText = btnCss + `;text-align:left;background:rgba(10,16,26,0.7);backdrop-filter:blur(8px);border:2px solid ${sel ? a.css : "rgba(255,255,255,0.2)"}`;
      b.onclick = (e) => { e.stopPropagation(); selected = kind; throwReq = kind; renderBar(); };
      for (const ev of ["pointerdown", "mousedown", "touchstart"] as const) b.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      bar.appendChild(b);
    }
    if (any && !touch) {
      const h = document.createElement("div");
      h.style.cssText = "font-size:11px;opacity:0.7;text-shadow:0 1px 3px #000";
      h.textContent = "J throw · H switch";
      bar.appendChild(h);
    }
  };
  const takeEgg = (kind: ArmyKind, n = 1) => {
    eggs = { ...eggs, [kind]: Math.min(MAX_HELD, eggs[kind] + n) };
    selected = kind;
    saveEggs(eggs);
    audio();
    if (ctx && ctx.state === "suspended") void ctx.resume();
    renderBar();
    if (shopOpen) renderPanel();
  };
  let shopOpen = false;
  const openShop = () => {
    shopOpen = true;
    renderPanel();
    panel.style.display = "block";
    pill.style.display = "none";
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const closeShop = () => {
    shopOpen = false;
    panel.style.display = "none";
  };
  pill.addEventListener("click", (e) => { e.stopPropagation(); openShop(); });
  for (const ev of ["pointerdown", "mousedown", "touchstart", "wheel"] as const) {
    panel.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    pill.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  const clear = () => {
    warriors.length = 0;
    for (const e of flyEggs) group.remove(e.mesh);
    flyEggs.length = 0;
  };

  let nearShop = false;
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (shopOpen && (e.code === "Escape" || (e.code === "KeyE" && !e.repeat))) {
      closeShop();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!shopOpen && nearShop && e.code === "KeyE" && !e.repeat) {
      openShop();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.repeat) return;
    if (e.code === "KeyJ" && eggs.legion + eggs.militia > 0) {
      if (!eggs[selected]) selected = selected === "legion" ? "militia" : "legion";
      throwReq = selected;
    } else if (e.code === "KeyH" && eggs.legion + eggs.militia > 0) {
      selected = selected === "legion" ? "militia" : "legion";
      renderBar();
    }
  };
  window.addEventListener("keydown", onKey, true);
  renderBar();

  const throwEgg = (kind: ArmyKind, from: THREE.Vector3, yaw: number) => {
    if (eggs[kind] <= 0) return false;
    eggs = { ...eggs, [kind]: eggs[kind] - 1 };
    saveEggs(eggs);
    renderBar();
    audio();
    if (ctx && ctx.state === "suspended") void ctx.resume();
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    let dist = 7;
    // Not through a wall: shorten the throw until it lands somewhere open.
    while (dist > 1.5 && blocked(from.x + fx * dist, from.z + fz * dist, from.y)) dist -= 0.75;
    const tx = from.x + fx * dist;
    const tz = from.z + fz * dist;
    const ty = Math.max(from.y - 3, Math.min(from.y + 1.5, opts.groundAt(tx, tz, from.y + 0.5)));
    const mesh = new THREE.Mesh(eggGeo, eggMats[kind]);
    group.add(mesh);
    flyEggs.push({ kind, t: 0, dur: 0.75, fx: from.x, fy: from.y + 1.2, fz: from.z, tx, ty, tz, mesh });
    return true;
  };

  let disposed = false;
  return {
    group,
    boxes,
    entrance: new THREE.Vector3(SX, 0, FRONT - 2.2),
    near: () => nearShop,
    eggs: () => ({ ...eggs }),
    take: (kind, n = 1) => takeEgg(kind, n),
    throwEgg,
    hatch,
    counts: () => ({
      legion: warriors.filter((w) => !w.dead && w.kind === "legion").length,
      militia: warriors.filter((w) => !w.dead && w.kind === "militia").length,
      fallen: warriors.filter((w) => w.dead).length,
      eggs: flyEggs.length,
    }),
    clear,
    openShop,
    closeShop,
    settle(seconds) {
      const n = Math.ceil(seconds * 30);
      for (let i = 0; i < n; i++) step(1 / 30);
      draw();
    },
    update(dt, player, camYaw, muted) {
      if (disposed) return;
      mutedNow = muted;
      listener = player;
      const d = Math.min(dt, 0.1);
      step(d);
      if (throwReq) {
        const k = throwReq;
        throwReq = null;
        throwEgg(k, player, camYaw);
      }
      const ns = Math.abs(player.x - SX) < 6 && player.z < FRONT + 0.2 && player.z > FRONT - 4.5 && player.y < 3;
      if (ns !== nearShop) {
        nearShop = ns;
        if (!ns && shopOpen) closeShop();
      }
      pill.style.display = nearShop && !shopOpen ? "block" : "none";
      keeperPose.phase += d * 2;
      keeperPose.walk = 0;
      keeperPose.yaw = Math.PI + Math.sin(clock * 0.7) * 0.4;
      keeperPose.throwT = nearShop ? (Math.sin(clock * 3) > 0.6 ? (Math.sin(clock * 3) - 0.6) / 0.4 : 0) : 0;
      draw();
    },
    dispose() {
      disposed = true;
      window.removeEventListener("keydown", onKey, true);
      root.remove();
      keeper.dispose();
      armies.legion.dispose();
      armies.militia.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      if (ctx) void ctx.close().catch(() => {});
      ctx = null;
    },
  };
}
