/**
 * The Colosseum: a Roman amphitheatre on The Wilds' savanna, and a chariot
 * race in its arena.
 *
 *  - Four storeys of arches on the north side, the south fallen to two, so
 *    from the trail you look in over the ruin at the inner arcade, the rows
 *    of seats and the crowd. A gate cut through the seats at each end.
 *  - The arena is a race track round a spina (the long central island) with
 *    an obelisk, gilded turning posts at both ends and the lap counter: four
 *    bronze dolphins that dip as the laps go by.
 *  - The Emperor's box on the north side, under a purple awning; sails
 *    (the velarium) over the north seats.
 *  - E at the gold chariot on the start line: four laps against Red, Blue
 *    and Green. A/D (or the stick, or the buttons) steer, W or Space cracks
 *    the whip (a burst of speed that costs stamina), S reins in. Scraping the
 *    spina or the wall scrubs speed; cornering too hard skids.
 *
 * Pure numbers and the physics are in colosseumLayout.ts (tested).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { Kit } from "@/city/cableCar/kit";

/** Merge mixed parts: non-indexed, and every one carries exactly position, normal and uv. */
function mergeSafe(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const ready = parts.map((p0) => {
    const p = p0.index ? p0.toNonIndexed() : p0;
    if (!p.getAttribute("normal")) p.computeVertexNormals();
    if (!p.getAttribute("uv")) p.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(p.getAttribute("position").count * 2), 2));
    for (const k of Object.keys(p.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") p.deleteAttribute(k);
    p.morphAttributes = {};
    return p;
  });
  return mergeGeometries(ready) ?? new THREE.BufferGeometry();
}
import {
  ARENA,
  BAYS,
  COL,
  FLOOR_Y,
  GATE_HW,
  LAP_LEN,
  OUTER,
  PODIUM,
  RACE_PAY,
  SEATS,
  SPINA,
  STOREY,
  TERRACE_S0,
  TERRACE_Y,
  TRACK,
  WALL_S0,
  places,
  ringPoint,
  rivalInput,
  separate,
  standing,
  startGrid,
  stepChariot,
  trackAt,
  type Chariot,
} from "./colosseumLayout";
import { buildArena, type ArenaUi } from "./arena";
import type { Weapon } from "./arenaRules";

export interface ColosseumCtx {
  group: THREE.Group;
  low: boolean;
  mat: <T extends THREE.Material>(m: T) => T;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  addKit: (k: Kit, m: THREE.Material, name: string, shadow?: boolean) => THREE.Mesh | null;
  vcMat: THREE.Material;
  glowMat: THREE.Material;
  solid: (minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number) => WorldBox;
  sound(kind: "chime" | "fanfare" | "coin" | "rumble" | "whoosh"): void;
  toast(title: string, description?: string): void;
  /** Pays race coins inside the Wilds' daily cap. */
  pay(n: number, why: string): void;
}

export interface RaceUi {
  phase: "countdown" | "race" | "done";
  /** Countdown seconds left, or race seconds so far. */
  t: number;
  lap: number;
  laps: number;
  place: number;
  stamina: number;
  whip: boolean;
  scrape: boolean;
  /** Final places by team when done. */
  result: null | { place: number; time: number };
}

export interface Colosseum {
  update(dt: number, player: THREE.Vector3, night: boolean): THREE.Vector3 | null;
  spot(p: THREE.Vector3): { key: string; emoji: string; verb: string; name: string; run: () => { title: string; text: string } | null } | null;
  race(): RaceUi | null;
  /** The chariot's heading while you drive it (for your body), else null. */
  yaw(): number | null;
  cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null;
  /** The games: watching, or a gladiator bout you are in. */
  arena(): ArenaUi | null;
  gladiator: {
    move(fwd: number, side: number): void;
    attack(): void;
    block(on: boolean): void;
    fight(w: Weapon): void;
    watch(p: THREE.Vector3): void;
    leave(): void;
    sim(seconds: number, auto?: boolean): ArenaUi | null;
    debug(): Record<string, unknown>;
  };
  /** Touch controls and scripts. */
  steer(s: number): void;
  whip(): void;
  brake(on: boolean): void;
  /** Scripts: start a race at once, run the simulation without frames, leave. */
  start(): void;
  sim(seconds: number, auto?: boolean): RaceUi | null;
  quit(): void;
  debug(): Record<string, unknown>;
}

const TEAMS = [
  { name: "Gold", color: 0xe2b23a, trim: 0x8a5a12 },
  { name: "Red", color: 0xc0392b, trim: 0x5e1a12 },
  { name: "Blue", color: 0x2e6fbf, trim: 0x173a66 },
  { name: "Green", color: 0x2f9a55, trim: 0x174d2b },
] as const;
const PLAYER = 0;
const SKILL = [0, 0.75, 0.55, 0.9];
const PACE = [1, 0.975, 0.955, 0.99];
const LANES = [0, -1.6, 1.4, 0.2];
const HORSE_COLORS = [0x6b4a2f, 0x3b2a1e, 0xe8e2d6, 0x8a6a48, 0x2a211b, 0xb08a60, 0x5a3d26, 0xd8d0c0];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One bay of the arcade: a wall slab with an arched opening, `w` wide, `h` tall, `d` deep. */
function bayGeometry(w: number, h: number, d: number, open: number, archTop: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  const r = open / 2;
  const hole = new THREE.Path();
  hole.moveTo(-r, 0.0001);
  hole.lineTo(r, 0.0001);
  hole.lineTo(r, archTop - r);
  hole.absarc(0, archTop - r, r, 0, Math.PI, false);
  hole.lineTo(-r, 0.0001);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  return g;
}

/** A small rectangular window bay (the attic storey). */
function atticGeometry(w: number, h: number, d: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.lineTo(-w / 2, h);
  s.lineTo(-w / 2, 0);
  const hole = new THREE.Path();
  hole.moveTo(-0.45, h * 0.42);
  hole.lineTo(0.45, h * 0.42);
  hole.lineTo(0.45, h * 0.72);
  hole.lineTo(-0.45, h * 0.72);
  hole.lineTo(-0.45, h * 0.42);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

function sandTexture(low: boolean) {
  const S = low ? 512 : 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d9bf8c";
  g.fillRect(0, 0, S, S);
  const r = rng(11);
  for (let i = 0; i < S * 6; i++) {
    const v = r();
    g.fillStyle = v < 0.5 ? "rgba(150,115,70,0.12)" : "rgba(255,240,210,0.14)";
    g.fillRect(r() * S, r() * S, 2, 2);
  }
  // The track: the sand churned darker in a band round the spina, raked lines along it.
  const toPx = (x: number, z: number): [number, number] => [((x + ARENA.a) / (2 * ARENA.a)) * S, ((z + ARENA.b) / (2 * ARENA.b)) * S];
  g.lineCap = "round";
  for (let k = -3; k <= 3; k++) {
    g.strokeStyle = k === -3 || k === 3 ? "rgba(120,90,55,0.35)" : "rgba(150,112,70,0.16)";
    g.lineWidth = k === -3 || k === 3 ? 3 : 2;
    g.beginPath();
    for (let i = 0; i <= 200; i++) {
      const p = trackAt((i / 200) * LAP_LEN);
      const nx = -Math.cos(p.h);
      const nz = Math.sin(p.h);
      const sgn = nx * p.x + nz * p.z > 0 ? 1 : -1;
      const off = k * (TRACK.w / 3);
      const [px, pz] = toPx(p.x + nx * sgn * off, p.z + nz * sgn * off);
      if (i === 0) g.moveTo(px, pz);
      else g.lineTo(px, pz);
    }
    g.stroke();
  }
  // The start and finish line, chalked across the north straight.
  const a = toPx(-TRACK.half, -TRACK.r - TRACK.w);
  const b = toPx(-TRACK.half, -TRACK.r + TRACK.w);
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(a[0], a[1]);
  g.lineTo(b[0], b[1]);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The inner arcade's face (seen over the ruined south wall): rows of dark arches on travertine. */
function arcadeTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#cdb995";
  g.fillRect(0, 0, 128, 256);
  for (let row = 0; row < 2; row++) {
    const y0 = row * 128;
    g.fillStyle = "#3a2f24";
    g.beginPath();
    g.moveTo(34, y0 + 120);
    g.lineTo(34, y0 + 60);
    g.arc(64, y0 + 60, 30, Math.PI, 0);
    g.lineTo(94, y0 + 120);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(255,245,220,0.35)";
    g.fillRect(0, y0 + 122, 128, 6);
  }
  g.fillStyle = "rgba(90,70,45,0.25)";
  for (let i = 0; i < 60; i++) g.fillRect(Math.random() * 128, Math.random() * 256, 3, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function sailTexture() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? "#efe3c6" : "#b8432f";
    g.fillRect(i * 8, 0, 8, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ring band (a strip of the seating) between offsets s0 and s1 at height y, angles t0..t1. */
function bandGeometry(s0: number, s1: number, y: number, t0: number, t1: number, seg: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = t0 + ((t1 - t0) * i) / seg;
    const [ax, az] = ringPoint(s0, t);
    const [bx, bz] = ringPoint(s1, t);
    pos.push(ax - COL.x, y, az - COL.z, bx - COL.x, y, bz - COL.z);
    if (i < seg) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure it faces up.
  const n = g.getAttribute("normal");
  if (n.count && n.getY(0) < 0) {
    g.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]]));
    g.computeVertexNormals();
  }
  return g;
}

/** A vertical ring wall at offset s from y0 to y1 over angles t0..t1, facing inward (toward the arena) or out. */
function riserGeometry(s: number, y0: number, y1: number, t0: number, t1: number, seg: number, inward: boolean, uvScale = 0) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let len = 0;
  let px = 0;
  let pz = 0;
  for (let i = 0; i <= seg; i++) {
    const t = t0 + ((t1 - t0) * i) / seg;
    const [x, z] = ringPoint(s, t);
    if (i > 0) len += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
    pos.push(x - COL.x, y0, z - COL.z, x - COL.x, y1, z - COL.z);
    uv.push(uvScale ? len / uvScale : 0, uvScale ? 0 : 0, uvScale ? len / uvScale : 0, uvScale ? (y1 - y0) / (uvScale * 2) : 1);
    if (i < seg) {
      const k = i * 2;
      // Going round with t (counter-clockwise on a map with z south), the outward side is on the left.
      if (inward) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A horse, standing, facing +z, hooves at y 0 (body only: the legs are separate so they can gallop). */
function horseBody(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.SphereGeometry(0.42, 10, 8);
  body.scale(0.9, 0.95, 2.0);
  body.translate(0, 1.35, 0);
  parts.push(body);
  const neck = new THREE.CylinderGeometry(0.17, 0.27, 0.95, 8);
  neck.rotateX(-0.75);
  neck.translate(0, 1.78, 0.78);
  parts.push(neck);
  const head = new THREE.BoxGeometry(0.24, 0.26, 0.62);
  head.rotateX(0.45);
  head.translate(0, 2.08, 1.22);
  parts.push(head);
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.05, 0.16, 4);
    ear.translate(s * 0.08, 2.32, 1.02);
    parts.push(ear);
  }
  const mane = new THREE.BoxGeometry(0.06, 0.5, 0.7);
  mane.rotateX(-0.75);
  mane.translate(0, 1.98, 0.68);
  parts.push(mane);
  const tail = new THREE.CylinderGeometry(0.03, 0.09, 0.8, 5);
  tail.rotateX(0.5);
  tail.translate(0, 1.15, -0.95);
  parts.push(tail);
  const g = mergeSafe(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

export function buildColosseum(ctx: ColosseumCtx): Colosseum {
  const { group, low, mat, geo, addKit, vcMat } = ctx;
  const root = new THREE.Group();
  root.name = "colosseum";
  root.position.set(COL.x, 0, COL.z);
  /** Kits here are built in the Colosseum's own coordinates, so their meshes hang off root. */
  const kitHere = (k: Kit, name: string, shadow = true) => {
    const m = addKit(k, vcMat, name, shadow);
    if (m) root.add(m);
  };
  group.add(root);
  const travertine = mat(new THREE.MeshStandardMaterial({ color: 0xd7c49c, roughness: 0.92 }));
  const marble = mat(new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.6 }));
  const seatStone = mat(new THREE.MeshStandardMaterial({ color: 0xcbb68e, roughness: 0.95 }));
  const r = rng(29);

  // ---- The outer wall ---------------------------------------------------------
  {
    const bays: THREE.BufferGeometry[][] = [[], [], [], []];
    const cornice: THREE.BufferGeometry[] = [];
    const columns: THREE.BufferGeometry[] = [];
    const sMid = (WALL_S0 + OUTER) / 2;
    const depth = OUTER - WALL_S0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    for (let i = 0; i < BAYS; i++) {
      // Bays are centred on the long axis, so a gate is an arch, not a pier.
      const t0 = ((i - 0.5) / BAYS) * Math.PI * 2;
      const t1 = ((i + 0.5) / BAYS) * Math.PI * 2;
      const tm = (t0 + t1) / 2;
      // The gate bays at the ends of the long axis stay open full height.
      const [ax, az] = ringPoint(sMid, t0);
      const [bx, bz] = ringPoint(sMid, t1);
      const [cx, cz] = ringPoint(sMid, tm);
      const w = Math.hypot(bx - ax, bz - az) + 0.06;
      const gate = Math.abs(cz - COL.z) < GATE_HW + 0.4;
      // Outward normal of the ellipse at tm.
      const nx = Math.cos(tm) / (ARENA.a + sMid);
      const nz = Math.sin(tm) / (ARENA.b + sMid);
      const yaw = Math.atan2(nx, nz);
      const st = standing(tm);
      const storeys = st > 0.8 ? 4 : st > 0.45 ? 3 : st > 0.12 ? 2 : 1;
      let y = COL.y;
      for (let k = 0; k < 4; k++) {
        const h = STOREY[k];
        if (k >= storeys) {
          // The broken top of the last storey standing: a jagged stub.
          if (k === storeys && k < 4 && !gate) {
            const stub = new THREE.BoxGeometry(w * (0.3 + r() * 0.5), 0.6 + r() * 1.8, depth * 0.9);
            stub.rotateY(yaw);
            stub.translate(cx - COL.x, y + 0.4, cz - COL.z);
            cornice.push(stub);
          }
          break;
        }
        const open = k === 3 ? 0 : Math.min(w * 0.62, 2.6);
        const archTop = k === 0 ? h * 0.78 : h * 0.72;
        const g = gate && k === 0 ? bayGeometry(w, h, depth, w - 0.4, h * 0.9) : k === 3 ? atticGeometry(w, h, depth) : bayGeometry(w, h, depth, open, archTop);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        m.compose(pos.set(cx - COL.x, y, cz - COL.z), q, sc.set(1, 1, 1));
        // bayGeometry is built in its own x (along the wall) and z (through it): turn x onto the tangent.
        g.applyMatrix4(m);
        bays[k].push(g.index ? g.toNonIndexed() : g);
        // A cornice band at the top of the storey, and an engaged column on each pier.
        const band = new THREE.BoxGeometry(w + 0.08, 0.38, 0.5);
        band.rotateY(yaw);
        const ox = Math.sin(yaw) * (depth / 2 + 0.12);
        const oz = Math.cos(yaw) * (depth / 2 + 0.12);
        band.translate(cx - COL.x + ox, y + h - 0.19, cz - COL.z + oz);
        cornice.push(band);
        if (k < 3 && !(gate && k === 0)) {
          const col = new THREE.CylinderGeometry(0.24, 0.27, h - 0.5, 8, 1, false, 0, Math.PI);
          col.rotateY(yaw - Math.PI / 2);
          const [px, pz] = ringPoint(OUTER, t0);
          col.translate(px - COL.x, y + (h - 0.5) / 2, pz - COL.z);
          columns.push(col);
        }
        y += h;
      }
    }
    for (let k = 0; k < 4; k++) {
      if (!bays[k].length) continue;
      const mesh = new THREE.Mesh(geo(mergeSafe(bays[k])), travertine);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      bays[k].forEach((g) => g.dispose());
    }
    const corn = new THREE.Mesh(geo(mergeSafe(cornice)), travertine);
    corn.castShadow = true;
    root.add(corn);
    cornice.forEach((g) => g.dispose());
    const cols = new THREE.Mesh(geo(mergeSafe(columns)), marble);
    root.add(cols);
    columns.forEach((g) => g.dispose());
  }

  // ---- The inner arcade, the seats, the terrace -------------------------------------
  const seg = low ? 48 : 96;
  const halves: Array<[number, number]> = [];
  {
    // The two sides between the gate cuts, at the arena's edge (the cut widens outward a touch).
    const tg = (s: number) => Math.asin(Math.min(1, GATE_HW / (ARENA.b + s)));
    halves.push([tg(0), Math.PI - tg(0)], [Math.PI + tg(0), 2 * Math.PI - tg(0)]);
    const tops: THREE.BufferGeometry[] = [];
    const risers: THREE.BufferGeometry[] = [];
    const podium: THREE.BufferGeometry[] = [];
    for (const [a, b] of halves) {
      podium.push(riserGeometry(0, FLOOR_Y - 0.2, FLOOR_Y + PODIUM.h, a, b, seg, true));
      tops.push(bandGeometry(0, PODIUM.s, FLOOR_Y + PODIUM.h, a, b, seg));
      for (let i = 0; i < SEATS.rows; i++) {
        const s0 = PODIUM.s + i * SEATS.depth;
        const y0 = FLOOR_Y + PODIUM.h + i * SEATS.rise;
        const ta = Math.asin(Math.min(1, GATE_HW / (ARENA.b + s0)));
        const t0 = a < Math.PI ? ta : Math.PI + ta;
        const t1 = a < Math.PI ? Math.PI - ta : 2 * Math.PI - ta;
        risers.push(riserGeometry(s0, y0, y0 + SEATS.rise, t0, t1, seg, true));
        tops.push(bandGeometry(s0, s0 + SEATS.depth, y0 + SEATS.rise, t0, t1, seg));
      }
      const ta = Math.asin(Math.min(1, GATE_HW / (ARENA.b + TERRACE_S0)));
      const t0 = a < Math.PI ? ta : Math.PI + ta;
      const t1 = a < Math.PI ? Math.PI - ta : 2 * Math.PI - ta;
      tops.push(bandGeometry(TERRACE_S0, WALL_S0, TERRACE_Y, t0, t1, seg));
    }
    const seatMesh = new THREE.Mesh(geo(mergeSafe([...tops, ...risers])), seatStone);
    seatMesh.receiveShadow = true;
    root.add(seatMesh);
    const pod = new THREE.Mesh(geo(mergeSafe(podium)), marble);
    root.add(pod);
    [...tops, ...risers, ...podium].forEach((g) => g.dispose());
    // The inner arcade: the back of the seats, a wall of arches, seen over the ruin.
    const arcTex = arcadeTexture();
    const arcMat = mat(new THREE.MeshStandardMaterial({ map: arcTex, roughness: 0.95 }));
    const backs: THREE.BufferGeometry[] = [];
    for (const [a, b] of halves) {
      const ta = Math.asin(Math.min(1, GATE_HW / (ARENA.b + WALL_S0)));
      const t0 = a < Math.PI ? ta : Math.PI + ta;
      const t1 = a < Math.PI ? Math.PI - ta : 2 * Math.PI - ta;
      backs.push(riserGeometry(WALL_S0 - 0.05, COL.y, TERRACE_Y, t0, t1, seg, false, 3.2));
    }
    const back = new THREE.Mesh(geo(mergeSafe(backs)), arcMat);
    root.add(back);
    backs.forEach((g) => g.dispose());
    // The gate cuts' side walls.
    const k = new Kit();
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x0 = sx * (ARENA.a - 1);
        const x1 = sx * (ARENA.a + OUTER);
        k.box(Math.min(x0, x1), FLOOR_Y - 0.2, sz * GATE_HW - 0.25, Math.max(x0, x1), TERRACE_Y, sz * GATE_HW + 0.25, 0xc9b48c);
      }
    // A vaulted arch over each gate at the arena's edge.
    for (const sx of [-1, 1]) {
      const arch = bayGeometry(GATE_HW * 2 + 1.4, 7.2, 1.2, GATE_HW * 2 - 0.2, 6.2);
      arch.rotateY(Math.PI / 2);
      arch.translate(sx * (ARENA.a + 0.2), FLOOR_Y, 0);
      k.add(arch, 0xd7c49c);
    }
    kitHere(k, "colosseum-gates", true);
  }

  // ---- The arena: sand, spina, turning posts, the dolphins ---------------------------------------
  const dolphins: THREE.Object3D[] = [];
  {
    const sand = mat(new THREE.MeshStandardMaterial({ map: sandTexture(low), roughness: 1 }));
    const eg = new THREE.CircleGeometry(1, low ? 48 : 96);
    eg.scale(ARENA.a + 0.3, ARENA.b + 0.3, 1);
    eg.rotateX(-Math.PI / 2);
    // CircleGeometry's uv maps the disc to 0..1 square, which matches sandTexture's layout once z flips.
    const uv = eg.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const floor = new THREE.Mesh(geo(eg), sand);
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    root.add(floor);
    // The spina: a long marble island with an obelisk, statues and basins.
    const k = new Kit();
    k.box(-SPINA.hx, FLOOR_Y, -SPINA.hz, SPINA.hx, FLOOR_Y + SPINA.h, SPINA.hz, 0xe8e0cf);
    k.box(-SPINA.hx - 0.15, FLOOR_Y + SPINA.h, -SPINA.hz - 0.15, SPINA.hx + 0.15, FLOOR_Y + SPINA.h + 0.18, SPINA.hz + 0.15, 0xd2c7b0);
    // Obelisk in the middle.
    k.box(-0.9, FLOOR_Y + SPINA.h, -0.9, 0.9, FLOOR_Y + SPINA.h + 1.2, 0.9, 0xd8cdb6);
    const ob = new THREE.CylinderGeometry(0.32, 0.62, 11, 4);
    ob.rotateY(Math.PI / 4);
    ob.translate(0, FLOOR_Y + SPINA.h + 1.2 + 5.5, 0);
    k.add(ob, 0xc9a26b);
    const tip = new THREE.ConeGeometry(0.45, 0.9, 4);
    tip.rotateY(Math.PI / 4);
    tip.translate(0, FLOOR_Y + SPINA.h + 1.2 + 11 + 0.45, 0);
    k.add(tip, 0xf2c14e);
    // Statues on columns along it.
    for (const x of [-9, -4.5, 4.5, 9]) {
      k.post(x, 0, FLOOR_Y + SPINA.h, FLOOR_Y + SPINA.h + 2.4, 0.22, 0xeee8dc, 8);
      const fig = new THREE.CapsuleGeometry(0.28, 0.9, 3, 8);
      fig.translate(x, FLOOR_Y + SPINA.h + 2.4 + 0.75, 0);
      k.add(fig, 0xc9a26b);
    }
    // The turning posts (metae): three gilded cones on a half-round base at each end.
    for (const sx of [-1, 1]) {
      const base = new THREE.CylinderGeometry(2.1, 2.3, 1.2, 16, 1, false, sx > 0 ? 0 : Math.PI, Math.PI);
      base.translate(sx * SPINA.hx, FLOOR_Y + 0.6, 0);
      k.add(base, 0xe8e0cf);
      for (const z of [-1.1, 0, 1.1]) {
        const cone = new THREE.ConeGeometry(0.42, 3.6, 10);
        cone.translate(sx * (SPINA.hx + 0.9), FLOOR_Y + 1.2 + 1.8, z);
        k.add(cone, 0xe0b84a);
      }
    }
    // The dolphins' rack.
    k.box(4.8, FLOOR_Y + SPINA.h + 0.18, -0.18, 8.2, FLOOR_Y + SPINA.h + 2.0, 0.18, 0x9a7b4a);
    kitHere(k, "colosseum-spina", true);
    const bronze = mat(new THREE.MeshStandardMaterial({ color: 0xb07a3c, metalness: 0.7, roughness: 0.35 }));
    const dg = geo(new THREE.CapsuleGeometry(0.16, 0.6, 3, 8));
    dg.rotateZ(Math.PI / 2);
    for (let i = 0; i < TRACK.laps; i++) {
      const d = new THREE.Group();
      d.position.set(5.2 + i * 0.85, FLOOR_Y + SPINA.h + 2.0, 0);
      const body = new THREE.Mesh(dg, bronze);
      body.position.set(0.35, 0, 0);
      d.add(body);
      root.add(d);
      dolphins.push(d);
    }
    // Solid: the spina (its turning-post bases too).
    ctx.solid(COL.x - SPINA.hx - 2.2, COL.x + SPINA.hx + 2.2, COL.z - SPINA.hz, COL.z + SPINA.hz, FLOOR_Y, FLOOR_Y + SPINA.h);
  }

  // ---- The Emperor's box and the sails ---------------------------------------------------------------
  {
    const k = new Kit();
    const t = -Math.PI / 2;
    const [bx, bz] = ringPoint(0.2, t);
    const lx = bx - COL.x;
    const lz = bz - COL.z;
    k.box(lx - 4, FLOOR_Y + PODIUM.h, lz - 3.4, lx + 4, FLOOR_Y + PODIUM.h + 0.5, lz + 0.2, 0xeee8dc);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) k.post(lx + x, lz - 0.1, FLOOR_Y + PODIUM.h + 0.5, FLOOR_Y + PODIUM.h + 5, 0.18, 0xeee8dc, 10);
    k.box(lx - 4.3, FLOOR_Y + PODIUM.h + 5, lz - 3.6, lx + 4.3, FLOOR_Y + PODIUM.h + 5.4, lz + 0.4, 0x6a2a7a);
    // Throne.
    k.box(lx - 0.7, FLOOR_Y + PODIUM.h + 0.5, lz - 2.6, lx + 0.7, FLOOR_Y + PODIUM.h + 1.1, lz - 1.6, 0xe0b84a);
    k.box(lx - 0.7, FLOOR_Y + PODIUM.h + 1.1, lz - 2.7, lx + 0.7, FLOOR_Y + PODIUM.h + 2.6, lz - 2.5, 0xe0b84a);
    k.box(lx - 0.55, FLOOR_Y + PODIUM.h + 1.1, lz - 2.45, lx + 0.55, FLOOR_Y + PODIUM.h + 1.25, lz - 1.7, 0x6a2a7a);
    // Purple drapes down the podium in front of it.
    k.box(lx - 3.5, FLOOR_Y + 0.3, lz + 0.05, lx + 3.5, FLOOR_Y + PODIUM.h + 0.4, lz + 0.12, 0x6a2a7a);
    kitHere(k, "colosseum-pulvinar", true);
    // Velarium: masts on the north wall's top, striped sails reaching in over the seats.
    const sailMat = mat(new THREE.MeshStandardMaterial({ map: sailTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
    const sails: THREE.BufferGeometry[] = [];
    const masts = new Kit();
    const n = low ? 8 : 14;
    for (let i = 0; i < n; i++) {
      const tt = Math.PI + 0.35 + (i / (n - 1)) * (Math.PI - 0.7);
      if (standing(tt) < 0.85) continue;
      const [ox, oz] = ringPoint(OUTER - 0.4, tt);
      const top = COL.y + STOREY[0] + STOREY[1] + STOREY[2] + STOREY[3];
      masts.post(ox - COL.x, oz - COL.z, top - 1, top + 5, 0.12, 0x7a5a3a, 6);
      const tn = tt + Math.PI / (n - 1) / 1.6;
      const [ax, az] = ringPoint(OUTER - 0.4, tt);
      const [bx2, bz2] = ringPoint(OUTER - 0.4, tn);
      const [ix, iz] = ringPoint(TERRACE_S0 - 6, (tt + tn) / 2);
      const g = new THREE.BufferGeometry();
      const p = [ax - COL.x, top + 4.6, az - COL.z, bx2 - COL.x, top + 4.2, bz2 - COL.z, ix - COL.x, top + 1.2, iz - COL.z];
      g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      g.computeVertexNormals();
      sails.push(g);
    }
    if (sails.length) {
      const sm = new THREE.Mesh(geo(mergeSafe(sails)), sailMat);
      root.add(sm);
      sails.forEach((g) => g.dispose());
    }
    kitHere(masts, "colosseum-masts");
  }

  // ---- The crowd: two instanced meshes (bodies and heads) on the north seats and some south -----------
  const crowdN = low ? 220 : 560;
  const bodyG = geo(new THREE.BoxGeometry(0.42, 0.7, 0.3));
  bodyG.translate(0, 0.35, 0);
  const headG = geo(new THREE.SphereGeometry(0.15, 6, 5));
  const crowdMat = mat(new THREE.MeshStandardMaterial({ roughness: 0.9 }));
  const bodies = new THREE.InstancedMesh(bodyG, crowdMat, crowdN);
  const heads = new THREE.InstancedMesh(headG, crowdMat, crowdN);
  const crowd: Array<{ x: number; y: number; z: number; yaw: number; ph: number }> = [];
  {
    const cols = [0xf2ede2, 0xe9e1cf, 0xb8432f, 0x2e6fbf, 0x2f9a55, 0xe2b23a, 0x8c6bb0, 0xd9d1bf, 0xc77d4a];
    const skins = [0xf0c8a0, 0xd8a47a, 0xa8744c, 0x7a4e30, 0xe0b48c];
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let i = 0;
    let guard = 0;
    while (i < crowdN && guard++ < crowdN * 20) {
      const north = r() < 0.72;
      const t = north ? Math.PI + 0.25 + r() * (Math.PI - 0.5) : 0.25 + r() * (Math.PI - 0.5);
      const row = Math.floor(r() * SEATS.rows);
      const s = PODIUM.s + row * SEATS.depth + SEATS.depth * 0.45;
      const [x, z] = ringPoint(s, t);
      if (Math.abs(z - COL.z) < GATE_HW + 1) continue;
      const lx = x - COL.x;
      const lz = z - COL.z;
      // Not in the Emperor's box.
      if (lz < 0 && Math.abs(lx) < 5 && row < 3) continue;
      const y = FLOOR_Y + PODIUM.h + (row + 1) * SEATS.rise;
      const yaw = Math.atan2(-Math.cos(t) / (ARENA.a + s), -Math.sin(t) / (ARENA.b + s));
      crowd.push({ x: lx, y, z: lz, yaw, ph: r() * Math.PI * 2 });
      m.makeRotationY(yaw).setPosition(lx, y, lz);
      bodies.setMatrixAt(i, m);
      m.makeTranslation(lx, y + 0.86, lz);
      heads.setMatrixAt(i, m);
      bodies.setColorAt(i, c.setHex(cols[Math.floor(r() * cols.length)]));
      heads.setColorAt(i, c.setHex(skins[Math.floor(r() * skins.length)]));
      i++;
    }
    bodies.count = heads.count = i;
  }
  bodies.computeBoundingSphere();
  heads.computeBoundingSphere();
  root.add(bodies, heads);

  // ---- The chariots ---------------------------------------------------------------------------------
  const N = 4;
  const horseG = geo(horseBody());
  const legG = geo(new THREE.CylinderGeometry(0.06, 0.05, 1.05, 5));
  legG.translate(0, -0.525, 0);
  const cartG = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const shell = new THREE.CylinderGeometry(0.75, 0.75, 1.0, 12, 1, true, -Math.PI / 2, Math.PI);
    shell.translate(0, 1.05, 0.05);
    parts.push(shell);
    const floor = new THREE.BoxGeometry(1.5, 0.08, 0.9);
    floor.translate(0, 0.56, -0.1);
    parts.push(floor);
    const pole = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5);
    pole.rotateX(Math.PI / 2 - 0.12);
    pole.translate(0, 0.8, 1.6);
    parts.push(pole);
    const yoke = new THREE.CylinderGeometry(0.04, 0.04, 1.8, 5);
    yoke.rotateZ(Math.PI / 2);
    yoke.translate(0, 0.98, 2.8);
    parts.push(yoke);
    const g = mergeSafe(parts);
    parts.forEach((p) => p.dispose());
    return geo(g);
  })();
  const wheelG = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const rim = new THREE.TorusGeometry(0.55, 0.05, 4, 14);
    parts.push(rim);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.BoxGeometry(0.04, 1.06, 0.04);
      sp.rotateZ((i / 6) * Math.PI);
      parts.push(sp);
    }
    const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8);
    hub.rotateX(Math.PI / 2);
    parts.push(hub);
    const g = mergeSafe(parts);
    parts.forEach((p) => p.dispose());
    g.rotateY(Math.PI / 2);
    return geo(g);
  })();
  const driverG = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const b = new THREE.CapsuleGeometry(0.22, 0.75, 3, 8);
    b.translate(0, 1.15, 0);
    parts.push(b);
    const h = new THREE.SphereGeometry(0.17, 8, 6);
    h.translate(0, 1.82, 0);
    parts.push(h);
    const g = mergeSafe(parts);
    parts.forEach((p) => p.dispose());
    return geo(g);
  })();
  const chariotMat = mat(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.25 }));
  const horseMat = mat(new THREE.MeshStandardMaterial({ roughness: 0.75 }));
  const woodMat = mat(new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 }));
  const horses = new THREE.InstancedMesh(horseG, horseMat, N * 2);
  const legs = new THREE.InstancedMesh(legG, horseMat, N * 8);
  const carts = new THREE.InstancedMesh(cartG, chariotMat, N);
  const wheels = new THREE.InstancedMesh(wheelG, woodMat, N * 2);
  const drivers = new THREE.InstancedMesh(driverG, chariotMat, N);
  for (const im of [horses, legs, carts, wheels, drivers]) {
    im.frustumCulled = false;
    im.castShadow = true;
    root.add(im);
  }
  {
    const c = new THREE.Color();
    for (let i = 0; i < N * 2; i++) horses.setColorAt(i, c.setHex(HORSE_COLORS[i]));
    for (let i = 0; i < N * 8; i++) legs.setColorAt(i, c.setHex(HORSE_COLORS[Math.floor(i / 4)]).multiplyScalar(0.8));
    for (let i = 0; i < N; i++) carts.setColorAt(i, c.setHex(TEAMS[i].color));
    for (let i = 0; i < N; i++) drivers.setColorAt(i, c.setHex(TEAMS[i].color).lerp(new THREE.Color(0xffffff), 0.25));
  }

  // ---- State -----------------------------------------------------------------------------------------
  let cs: Chariot[] = startGrid();
  let phase: "idle" | "countdown" | "race" | "done" = "idle";
  let t = 0;
  let doneT = 0;
  let result: RaceUi["result"] = null;
  let gallop = 0;
  const input = { steer: 0, whip: false, brake: false };
  const touch = { steer: 0, whip: false, brake: false };
  const keys = { l: false, r: false, w: false, b: false };
  let lastLap = 0;
  const carry = new THREE.Vector3();
  const camEye = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;
  let cheer = 0;
  /** An exhibition: all four chariots are the computer's, for watching. */
  let exh = false;

  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (phase !== "race" && phase !== "countdown") return;
    const c = e.code;
    if (c === "KeyA" || c === "ArrowLeft") keys.l = down;
    else if (c === "KeyD" || c === "ArrowRight") keys.r = down;
    else if (c === "KeyW" || c === "ArrowUp" || c === "Space") keys.w = down;
    else if (c === "KeyS" || c === "ArrowDown") keys.b = down;
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const kd = onKey(true);
  const ku = onKey(false);
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", kd, true);
    document.addEventListener("keyup", ku, true);
  }

  const startRace = (exhibition = false) => {
    exh = exhibition;
    cs = startGrid();
    phase = "countdown";
    t = 3.2;
    result = null;
    lastLap = 0;
    camInit = false;
    keys.l = keys.r = keys.w = keys.b = false;
    touch.steer = 0;
    touch.whip = touch.brake = false;
    for (const d of dolphins) d.rotation.z = 0;
    ctx.sound("chime");
  };

  const finish = () => {
    if (exh) {
      const pl = places(cs);
      const won = pl.indexOf(1);
      phase = "done";
      doneT = 0;
      ctx.sound("fanfare");
      ctx.toast(`🐎 ${TEAMS[won]?.name ?? "Gold"} wins the race!`, "The gladiators are next.");
      return;
    }
    const pl = places(cs)[PLAYER];
    const time = cs[PLAYER].finished ?? t;
    result = { place: pl, time };
    phase = "done";
    doneT = 0;
    const n = RACE_PAY[pl - 1] ?? 0;
    const name = ["1st", "2nd", "3rd", "4th"][pl - 1];
    if (pl === 1) {
      ctx.sound("fanfare");
      ctx.toast("🏆 Victor of the Circus!", `The crowd is on its feet. ${time.toFixed(1)} s for four laps.`);
    } else ctx.toast(`🐎 ${name} place`, `${time.toFixed(1)} s. ${pl === 4 ? "The horses forgive you." : "Whip on the straights, not in the turns."}`);
    ctx.pay(n, pl === 1 ? "Won the chariot race" : "Chariot race");
  };

  // Lay the chariots and horses where the state says.
  const mm = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const ss = new THREE.Vector3(1, 1, 1);
  const pp = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (dtAnim: number) => {
    gallop += dtAnim;
    for (let i = 0; i < N; i++) {
      const c = cs[i];
      const hx = Math.sin(c.heading);
      const hz = Math.cos(c.heading);
      const px = -hz;
      const pz = hx;
      const run = Math.min(1, c.speed / 8);
      const phaseG = gallop * (6 + c.speed * 0.6) + i * 1.3;
      // Cart (and its driver) at the axle.
      qq.setFromAxisAngle(up, c.heading);
      mm.compose(pp.set(c.x, FLOOR_Y, c.z), qq, ss);
      carts.setMatrixAt(i, mm);
      if (i === PLAYER && !exh) mm.makeScale(0, 0, 0);
      else {
        const lean = Math.sin(phaseG * 0.5) * 0.04;
        mm.compose(pp.set(c.x, FLOOR_Y + 0.55, c.z), qq.setFromEuler(new THREE.Euler(0.15 + lean, c.heading, 0, "YXZ")), ss);
      }
      drivers.setMatrixAt(i, mm);
      for (const sd of [-1, 1]) {
        const wq = new THREE.Quaternion().setFromAxisAngle(up, c.heading).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), gallop * c.speed * 1.8));
        mm.compose(pp.set(c.x + px * sd * 0.82, FLOOR_Y + 0.55, c.z + pz * sd * 0.82), wq, ss);
        wheels.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), mm);
      }
      // Two horses ahead, side by side.
      for (let h = 0; h < 2; h++) {
        const sd = h === 0 ? -1 : 1;
        const bob = Math.abs(Math.sin(phaseG)) * 0.12 * run;
        const hxp = c.x + hx * 3.4 + px * sd * 0.55;
        const hzp = c.z + hz * 3.4 + pz * sd * 0.55;
        qq.setFromEuler(new THREE.Euler(Math.sin(phaseG) * 0.05 * run, c.heading, 0, "YXZ"));
        mm.compose(pp.set(hxp, FLOOR_Y + bob, hzp), qq, ss);
        horses.setMatrixAt(i * 2 + h, mm);
        for (let l = 0; l < 4; l++) {
          const front = l < 2 ? 1 : -1;
          const side = l % 2 ? 1 : -1;
          const swing = Math.sin(phaseG + (front > 0 ? 0 : Math.PI * 0.6) + (side > 0 ? 0.5 : 0)) * 0.7 * run;
          const lx = hxp + hx * front * 0.62 + px * side * 0.2;
          const lz = hzp + hz * front * 0.62 + pz * side * 0.2;
          qq.setFromAxisAngle(up, c.heading).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), swing));
          mm.compose(pp.set(lx, FLOOR_Y + 1.12 + bob, lz), qq, ss);
          legs.setMatrixAt((i * 2 + h) * 4 + l, mm);
        }
      }
    }
    for (const im of [horses, legs, carts, wheels, drivers]) im.instanceMatrix.needsUpdate = true;
  };
  place(0);

  const auto = (c: Chariot): { steer: number; whip: boolean; brake: boolean } => rivalInput(c, 0, 0.9, t);

  const stepAll = (dt: number, autoPlayer: boolean) => {
    if (phase === "countdown") {
      t -= dt;
      if (t <= 0) {
        phase = "race";
        t = 0;
        ctx.sound("whoosh");
      }
      return;
    }
    if (phase !== "race") return;
    t += dt;
    const steer = Math.max(-1, Math.min(1, (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + touch.steer));
    input.steer = steer;
    input.whip = keys.w || touch.whip;
    input.brake = keys.b || touch.brake;
    touch.whip = false;
    for (let i = 0; i < N; i++) {
      const c = cs[i];
      if (c.finished !== null) {
        // Past the line: ease off and keep going round.
        stepChariot(c, dt, rivalInput(c, LANES[i], 0.5, t), 0.55);
        continue;
      }
      const inp = i === PLAYER ? (autoPlayer || exh ? auto(c) : input) : rivalInput(c, LANES[i], SKILL[i], t);
      stepChariot(c, dt, inp, i === PLAYER ? 1 : PACE[i]);
      if (c.dist >= TRACK.laps * LAP_LEN) c.finished = t;
    }
    separate(cs);
    const lap = Math.min(TRACK.laps, Math.floor(Math.max(0, cs[PLAYER].dist) / LAP_LEN));
    if (lap > lastLap) {
      lastLap = lap;
      ctx.sound("chime");
    }
    if (exh ? cs.some((c) => c.finished !== null) : cs[PLAYER].finished !== null) finish();
  };

  const arena = buildArena({
    root,
    mat,
    geo,
    toast: ctx.toast,
    sound: ctx.sound,
    pay: ctx.pay,
    chariots: {
      idle: () => phase === "idle",
      exhibition: () => startRace(true),
      stop: () => {
        if (!exh) return;
        phase = "idle";
        exh = false;
        cs = startGrid();
        place(0);
      },
      leader: () => {
        if (phase === "idle") return null;
        const c = cs.reduce((p, q) => (q.dist > p.dist ? q : p));
        return { x: c.x, z: c.z };
      },
      done: () => exh && phase === "done" && doneT > 4,
    },
  });

  const api: Colosseum = {
    update(dt, player, night) {
      void night;
      const d = Math.min(dt, 0.1);
      // Fixed small steps, so a slow frame does not let a chariot through the spina.
      let left = d;
      while (left > 1e-4) {
        const h = Math.min(left, 1 / 60);
        left -= h;
        stepAll(h, false);
      }
      // The lap counter: a dolphin dips for every lap the leader finishes.
      const lead = Math.max(...cs.map((c) => c.dist));
      for (let i = 0; i < dolphins.length; i++) {
        const want = phase !== "idle" && lead >= (i + 1) * LAP_LEN ? -1.2 : 0;
        dolphins[i].rotation.z += (want - dolphins[i].rotation.z) * Math.min(1, d * 4);
      }
      if (phase === "done") {
        doneT += d;
        if (doneT > 7) {
          phase = "idle";
          exh = false;
          cs = startGrid();
        }
      }
      // The crowd: on their feet while a race runs and when someone wins.
      const near = Math.hypot(player.x - COL.x, player.z - COL.z) < 140;
      cheer += ((phase === "race" || (phase === "done" && doneT < 5) || arena.excited() ? 1 : 0.15) - cheer) * Math.min(1, d * 2);
      if (near) {
        const m = new THREE.Matrix4();
        const now = performance.now() / 1000;
        for (let i = 0; i < bodies.count; i++) {
          const p = crowd[i];
          const jump = Math.max(0, Math.sin(now * 7 + p.ph)) * 0.28 * cheer;
          m.makeRotationY(p.yaw).setPosition(p.x, p.y + jump, p.z);
          bodies.setMatrixAt(i, m);
          m.makeTranslation(p.x, p.y + 0.86 + jump, p.z);
          heads.setMatrixAt(i, m);
        }
        bodies.instanceMatrix.needsUpdate = true;
        heads.instanceMatrix.needsUpdate = true;
        place(d);
      }
      const held = arena.update(d, player);
      if (held) return held;
      if (!exh && (phase === "countdown" || phase === "race" || (phase === "done" && doneT < 7))) {
        const c = cs[PLAYER];
        return carry.set(COL.x + c.x, FLOOR_Y + 0.6, COL.z + c.z);
      }
      return null;
    },
    spot(p) {
      const as = arena.spot(p, phase === "idle");
      if (as) return as;
      if (phase !== "idle" || arena.active()) return null;
      const c = cs[PLAYER];
      if (Math.hypot(p.x - (COL.x + c.x), p.z - (COL.z + c.z)) > 4.2 || Math.abs(p.y - FLOOR_Y) > 3) return null;
      return {
        key: "chariot",
        emoji: "🐎",
        verb: "Race",
        name: "the chariots",
        run: () => {
          startRace();
          return null;
        },
      };
    },
    race() {
      if (phase === "idle" || exh) return null;
      const c = cs[PLAYER];
      return {
        phase: phase === "countdown" ? "countdown" : phase === "race" ? "race" : "done",
        t,
        lap: Math.min(TRACK.laps, Math.floor(Math.max(0, c.dist) / LAP_LEN) + 1),
        laps: TRACK.laps,
        place: places(cs)[PLAYER],
        stamina: c.stamina,
        whip: c.whip > 0,
        scrape: c.scrape > 0,
        result,
      };
    },
    yaw() {
      if (arena.active()) return arena.yaw();
      return phase === "idle" || exh ? null : cs[PLAYER].heading;
    },
    cameraShot(aspect) {
      const as = arena.cameraShot(aspect);
      if (as) return as;
      if (phase === "idle" || exh) return null;
      const c = cs[PLAYER];
      const hx = Math.sin(c.heading);
      const hz = Math.cos(c.heading);
      const back = aspect < 0.9 ? 7 : 5.5;
      const want = new THREE.Vector3(COL.x + c.x - hx * back, FLOOR_Y + 4.4, COL.z + c.z - hz * back);
      if (!camInit) {
        camEye.copy(want);
        camInit = true;
      } else camEye.lerp(want, 0.15);
      camLook.set(COL.x + c.x + hx * 8, FLOOR_Y + 1.2, COL.z + c.z + hz * 8);
      return { eye: camEye, look: camLook, fov: aspect < 0.9 ? 74 : 64 };
    },
    steer(s) {
      touch.steer = Math.max(-1, Math.min(1, s));
    },
    whip() {
      touch.whip = true;
    },
    brake(on) {
      touch.brake = on;
    },
    start() {
      startRace();
    },
    sim(seconds, autoPlayer = true) {
      const n = Math.ceil(seconds * 60);
      for (let i = 0; i < n; i++) {
        stepAll(1 / 60, autoPlayer);
        if (phase === "done" || phase === "idle") break;
      }
      camInit = false;
      place(0);
      return api.race();
    },
    quit() {
      phase = "idle";
      exh = false;
      cs = startGrid();
      place(0);
    },
    arena: () => arena.ui(),
    gladiator: {
      move: (f, sd) => arena.move(f, sd),
      attack: () => arena.attack(),
      block: (on) => arena.block(on),
      fight: (w) => { if (phase !== "idle") api.quit(); arena.fight(w); },
      watch: (p) => arena.watch(p),
      leave: () => arena.leave(),
      sim: (sec, auto) => arena.sim(sec, auto),
      debug: () => arena.debug(),
    },
    debug() {
      return { phase, exh, t, cs: cs.map((c) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), v: +c.speed.toFixed(1), d: +c.dist.toFixed(0), fin: c.finished })) };
    },
  };
  void TERRACE_S0;
  return api;
}
