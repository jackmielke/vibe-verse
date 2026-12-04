/**
 * VIBE FM 88.8, the radio station: a rock off Vibe City's south-west beach
 * with a studio on it, a red-and-white mast you can see from downtown, and
 * DJ Vibey behind the desk.
 *
 * The station is the visible half of the global VIBE FM engine
 * (`src/components/VibeRadio.tsx`, mounted once in App). It does not play
 * anything itself. It reads what the engine is doing (`window.__vibefm` and
 * the "vibefm:state" event) and shows it: the ON AIR box over the door lights
 * up, the LED ticker over the window scrolls Vibey's line or the song, the
 * turntables spin and Vibey bobs. Walking into the studio sends
 * "vibefm:studio", which has Vibey say hello on air, and the desk is a radio
 * anchor, so the page's "Tune VIBE FM" button appears beside it.
 *
 * The board on the back wall is today's anonymous counts (vibe_daily_counts,
 * through `fetchToday`), the same numbers Vibey reads between songs.
 *
 * Footprint: island centred on (-240, 240), radius 24, plus a boardwalk on
 * the diagonal from the beach at the city's south-west corner (-181, 181).
 * Nothing else lives in x -300..-175, z 170..285.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Bench } from "../seats";
import { softDot } from "../softDot";
import { makeVibeyParts } from "@/fnaf/vibey";
import { beachHeightAt } from "../ocean";
import { fetchToday, type Today } from "@/radio/today";
import { canvasTexture, drawBoard, drawNeon, drawOnAir, drawTicker } from "./board";

/** Where the island's centre sits in the world. */
export const RADIO_AT: [number, number] = [-240, 240];
const CX = RADIO_AT[0];
const CZ = RADIO_AT[1];
/** Deck level and the island's radius. */
const GY = 2.2;
const R = 24;
/** The boardwalk: from the beach (local coords) along the diagonal. */
const WALK_S = { x: -181 - CX, z: 181 - CZ };
const WALK_D = { x: -Math.SQRT1_2, z: Math.SQRT1_2 };
const WALK_HALF = 1.6;
const WALK_LEN = Math.hypot(WALK_S.x, WALK_S.z) - (R - 1.5);
const WALK_RAMP = 7;
/** The studio, axis aligned, its glass front facing east (+x). */
const ST = { x0: -8, x1: 4, z0: -6, z1: 6, h: 5 };
const WALL = 0.3;
const DOOR = 1.4;
const DESK = { x0: -4.4, x1: -2.9, z0: -2.4, z1: 2.4, h: 1.0 };
const MAST = { x: -15, z: 9, h: 46, base: 2.4, top: 0.35 };

export interface RadioStation {
  group: THREE.Group;
  boxes: WorldBox[];
  benches: Bench[];
  /** The beach end of the boardwalk, for "take me to the radio station". */
  entrance: THREE.Vector3;
  /** On the deck facing the studio door, for /city?spawn=radio. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** In front of the DJ desk: the "Tune VIBE FM" anchor. */
  desk: THREE.Vector3;
  /** Inside the studio, for the camera. */
  contains(p: THREE.Vector3): boolean;
  update(dt: number, player: THREE.Vector3): void;
  /** For scripts: the board's data and what the signs are showing. */
  debug(): { today: Today | null; ticker: string; onAir: number; inStudio: boolean };
  /** For scripts: draw the board from given numbers (the sandbox cannot fetch them). */
  showToday(t: Today): void;
  dispose(): void;
}

interface FmState {
  playing: boolean;
  talking: boolean;
  caption: string | null;
  track: { title: string; artist: string } | null;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildRadioStation(opts: { lowDetail?: boolean } = {}): RadioStation {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-fm-station";
  group.position.set(CX, 0, CZ);
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const rand = rng(888);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: CX + x0, maxX: CX + x1, minZ: CZ + z0, maxZ: CZ + z1, base, height: top });
  };

  // Static geometry is poured into one bucket per material and merged at the end.
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv" && k !== "color") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    let list = buckets.get(m);
    if (!list) buckets.set(m, (list = []));
    list.push(ng);
    return ng;
  };
  const paint = (g: THREE.BufferGeometry, c: number | THREE.Color) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    const col = c instanceof THREE.Color ? c : new THREE.Color(c);
    const n = ng.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return ng;
  };
  const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hit = true, color?: number) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    put(m, color === undefined ? g : paint(g, color));
    if (hit) collide(x0, x1, z0, z1, y0, y1);
  };
  /** A cylinder from a to b, for struts, rails and pilings. */
  const UP = new THREE.Vector3(0, 1, 0);
  const strut = (m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6, color?: number) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    if (len < 1e-4) return;
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    put(m, color === undefined ? g : paint(g, color));
  };

  // ---- Materials --------------------------------------------------------------------
  const plankTex = (() => {
    const { tex: t, ctx } = canvasTexture(256, 256);
    if (ctx) {
      ctx.fillStyle = "#a8774a";
      ctx.fillRect(0, 0, 256, 256);
      const r = rng(5);
      for (let i = 0; i < 8; i++) {
        const l = r() * 0.3;
        ctx.fillStyle = `rgba(${80 + l * 140},${50 + l * 90},${28 + l * 40},0.4)`;
        ctx.fillRect(0, i * 32, 256, 30);
        ctx.fillStyle = "rgba(40,24,12,0.65)";
        ctx.fillRect(0, i * 32 + 30, 256, 2);
      }
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return tex(t);
  })();
  const walkTex = plankTex.clone();
  walkTex.repeat.set(1, WALK_LEN / 2.4);
  walkTex.needsUpdate = true;
  tex(walkTex);
  const deckTex = plankTex.clone();
  deckTex.repeat.set(6, 6);
  deckTex.needsUpdate = true;
  tex(deckTex);
  const foamTex = (() => {
    const { tex: t, ctx } = canvasTexture(128, 128);
    if (ctx) {
      ctx.fillStyle = "#2a2340";
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const g = ctx.createLinearGradient(x * 32, y * 32, x * 32 + 32, y * 32 + 32);
          const flip = (x + y) % 2 === 0;
          g.addColorStop(0, flip ? "#3d3360" : "#1b1630");
          g.addColorStop(1, flip ? "#1b1630" : "#3d3360");
          ctx.fillStyle = g;
          ctx.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
        }
      }
    }
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 2);
    return tex(t);
  })();

  const rock = mat(new THREE.MeshStandardMaterial({ color: 0x8a8278, roughness: 0.95, flatShading: true }));
  const rockDark = mat(new THREE.MeshStandardMaterial({ color: 0x5f5850, roughness: 1, flatShading: true }));
  const deckMat = mat(new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.85 }));
  const walkMat = mat(new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.85 }));
  const timber = mat(new THREE.MeshStandardMaterial({ color: 0x6e4c30, roughness: 0.9 }));
  const grass = mat(new THREE.MeshStandardMaterial({ color: 0x7fb35a, roughness: 1 }));
  markLawn(grass);
  const concrete = mat(new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.8 }));
  const charcoal = mat(new THREE.MeshStandardMaterial({ color: 0x23222b, roughness: 0.6, metalness: 0.2 }));
  const steel = mat(new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.35, metalness: 0.8 }));
  const painted = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }));
  const glass = mat(new THREE.MeshStandardMaterial({
    color: 0x9fd8ff, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
  }));
  const foam = mat(new THREE.MeshStandardMaterial({ map: foamTex, roughness: 1 }));
  const floorMat = mat(new THREE.MeshStandardMaterial({ color: 0x2b2030, roughness: 0.7 }));
  const neonPink = mat(new THREE.MeshStandardMaterial({ color: 0xff4fd8, emissive: 0xff4fd8, emissiveIntensity: 1.4 }));
  const neonCyan = mat(new THREE.MeshStandardMaterial({ color: 0x5af0ff, emissive: 0x5af0ff, emissiveIntensity: 1.3 }));
  const lampGlow = mat(new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffd58a, emissiveIntensity: 1.2 }));
  const sofaMat = mat(new THREE.MeshStandardMaterial({ color: 0xd94f6c, roughness: 0.9 }));
  const vinyl = mat(new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.3, metalness: 0.1 }));
  const labelMat = mat(new THREE.MeshStandardMaterial({ color: 0xffd36b, roughness: 0.6 }));
  const records = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const leaf = mat(new THREE.MeshStandardMaterial({ color: 0x4f9a46, roughness: 0.85, flatShading: true, side: THREE.DoubleSide }));
  const bark = mat(new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.95 }));

  // ---- The island -------------------------------------------------------------------
  {
    // Rocky sides: a jagged frustum, its rim jittered so it never reads as a can.
    const seg = low ? 20 : 32;
    const g = new THREE.CylinderGeometry(R + 0.3, R + 3.5, GY + 5, seg, 3, true);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const jit = rng(31);
    const kick = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
      let k = kick.get(key);
      if (k === undefined) kick.set(key, (k = 1 + (jit() - 0.5) * (y > (GY + 5) / 2 - 0.1 ? 0.025 : 0.09)));
      pos.setXYZ(i, x * k, y, z * k);
    }
    g.computeVertexNormals();
    g.translate(0, (GY - 5) / 2, 0);
    put(rock, g);
    // Grass ring, a timber deck in the middle.
    put(grass, new THREE.CircleGeometry(R + 0.2, seg).rotateX(-Math.PI / 2).translate(0, GY, 0));
    const deck = new THREE.CircleGeometry(R - 5, seg).rotateX(-Math.PI / 2).translate(0, GY + 0.04, 0);
    put(deckMat, deck);
    for (let z = -R; z < R; z += 2) {
      const mid = z < 0 && z + 2 > 0 ? 0 : Math.min(Math.abs(z), Math.abs(z + 2));
      const hw = Math.sqrt(Math.max(0, R * R - mid * mid));
      if (hw > 0.5) collide(-hw, hw, z, z + 2, -3, GY);
    }
    // Boulders in the surf round the foot.
    const nb = low ? 14 : 26;
    for (let i = 0; i < nb; i++) {
      const a = rand() * Math.PI * 2;
      // Keep the boardwalk's approach clear.
      if (Math.abs(((a - (-Math.PI / 4)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < 0.25) continue;
      const rr = R + 2 + rand() * 5;
      const s = 0.9 + rand() * 2.2;
      const b = new THREE.IcosahedronGeometry(s, 0).scale(1, 0.6 + rand() * 0.5, 1 + rand() * 0.4).rotateY(rand() * 3);
      put(rand() < 0.5 ? rock : rockDark, b.translate(Math.cos(a) * rr, -0.3 + rand() * 0.5, Math.sin(a) * rr));
    }
    // Rail round the deck's edge, posts every few metres.
    const n = low ? 28 : 44;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      // A gap where the boardwalk lands.
      const mid = (a0 + a1) / 2;
      const gap = Math.abs(((mid - (-Math.PI / 4)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < 0.12;
      const rr = R - 0.35;
      const p0 = new THREE.Vector3(Math.cos(a0) * rr, GY, Math.sin(a0) * rr);
      const p1 = new THREE.Vector3(Math.cos(a1) * rr, GY, Math.sin(a1) * rr);
      if (!gap) {
        strut(timber, p0.clone(), p0.clone().setY(GY + 1.05), 0.07, 5);
        strut(timber, p0.clone().setY(GY + 1.05), p1.clone().setY(GY + 1.05), 0.06, 5);
        strut(timber, p0.clone().setY(GY + 0.55), p1.clone().setY(GY + 0.55), 0.04, 4);
        const cx = (p0.x + p1.x) / 2;
        const cz = (p0.z + p1.z) / 2;
        collide(cx - 0.9, cx + 0.9, cz - 0.9, cz + 0.9, GY, GY + 1.1);
      }
    }
  }

  // ---- The boardwalk ----------------------------------------------------------------
  const walkAt = (t: number) => new THREE.Vector3(WALK_S.x + WALK_D.x * t, 0, WALK_S.z + WALK_D.z * t);
  const beachY = beachHeightAt(CX + WALK_S.x, CZ + WALK_S.z) ?? 0.6;
  const walkY = (t: number) => (t >= WALK_RAMP ? GY : beachY + (GY - beachY) * Math.max(0, t / WALK_RAMP));
  {
    const yaw = Math.atan2(WALK_D.x, WALK_D.z);
    const perp = new THREE.Vector3(WALK_D.z, 0, -WALK_D.x);
    // Deck: the ramp in short steps, then one long run.
    const step = 0.7;
    for (let t = 0; t < WALK_RAMP; t += step) {
      const c = walkAt(t + step / 2);
      const y = walkY(t + step);
      put(walkMat, new THREE.BoxGeometry(WALK_HALF * 2, 0.2, step + 0.02).rotateY(yaw).translate(c.x, y - 0.1, c.z));
    }
    {
      const len = WALK_LEN - WALK_RAMP;
      const c = walkAt(WALK_RAMP + len / 2);
      put(walkMat, new THREE.BoxGeometry(WALK_HALF * 2, 0.25, len).rotateY(yaw).translate(c.x, GY - 0.125, c.z));
    }
    // Collision: squares down the diagonal. Their union is a band about as
    // wide as the planks, which is all the player needs.
    const h = WALK_HALF / Math.SQRT2 + 0.15;
    for (let t = 0; t <= WALK_LEN; t += 0.8) {
      const c = walkAt(t);
      collide(c.x - h, c.x + h, c.z - h, c.z + h, -3, walkY(t + 0.4));
    }
    // Pilings, rails, lamps.
    for (let t = 2; t < WALK_LEN; t += 4) {
      for (const s of [-1, 1]) {
        const c = walkAt(t).addScaledVector(perp, s * (WALK_HALF + 0.05));
        strut(timber, c.clone().setY(-4), c.clone().setY(walkY(t) - 0.1), 0.16, 6);
      }
    }
    for (let t = 0.4; t < WALK_LEN - 0.4; t += 2) {
      const t1 = Math.min(WALK_LEN - 0.4, t + 2);
      for (const s of [-1, 1]) {
        const a = walkAt(t).addScaledVector(perp, s * (WALK_HALF - 0.08));
        const b = walkAt(t1).addScaledVector(perp, s * (WALK_HALF - 0.08));
        a.y = walkY(t);
        b.y = walkY(t1);
        strut(timber, a, a.clone().setY(a.y + 1.0), 0.05, 5);
        strut(steel, a.clone().setY(a.y + 1.0), b.clone().setY(b.y + 1.0), 0.035, 5);
      }
    }
    for (let t = 6; t < WALK_LEN - 2; t += 12) {
      const s = (Math.round(t / 12) % 2) * 2 - 1;
      const c = walkAt(t).addScaledVector(perp, s * (WALK_HALF + 0.2));
      const y = walkY(t);
      strut(charcoal, c.clone().setY(y), c.clone().setY(y + 3.4), 0.06, 6);
      const head = new THREE.SphereGeometry(0.22, 10, 8).translate(c.x, y + 3.55, c.z);
      put(lampGlow, head);
    }
  }

  // ---- The beach arch: how you find the boardwalk from the city ----------------------
  const neonArch = canvasTexture(1024, 400);
  tex(neonArch.tex);
  if (neonArch.ctx) drawNeon(neonArch.ctx, "88.8 · STUDIO ➜");
  {
    const c0 = walkAt(0.6);
    const perp = new THREE.Vector3(WALK_D.z, 0, -WALK_D.x);
    const y0 = beachY - 0.2;
    for (const s of [-1, 1]) {
      const p = c0.clone().addScaledVector(perp, s * (WALK_HALF + 0.35));
      strut(charcoal, p.clone().setY(y0), p.clone().setY(y0 + 5.2), 0.14, 8);
      put(neonPink, new THREE.SphereGeometry(0.2, 10, 8).translate(p.x, y0 + 5.3, p.z));
    }
    const signMat = mat(new THREE.MeshStandardMaterial({
      map: neonArch.tex, emissive: 0xffffff, emissiveMap: neonArch.tex, emissiveIntensity: 1.1, transparent: true, side: THREE.DoubleSide, roughness: 0.4,
    }));
    const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(4.6, 1.8)), signMat);
    sign.position.set(c0.x, y0 + 4.1, c0.z);
    // Facing back up the beach, toward the city.
    sign.rotation.y = Math.atan2(-WALK_D.x, -WALK_D.z);
    group.add(sign);
  }

  // ---- The studio -------------------------------------------------------------------
  const { x0, x1, z0, z1, h: SH } = ST;
  const top = GY + SH;
  // Floor, walls, roof.
  box(floorMat, x0, x1, GY, GY + 0.06, z0, z1, false);
  box(concrete, x0, x0 + WALL, GY, top, z0, z1); // back
  box(concrete, x0, x1, GY, top, z0, z0 + WALL); // north
  box(concrete, x0, x1, GY, top, z1 - WALL, z1); // south
  box(concrete, x0 - 0.35, x1 + 0.35, top, top + 0.35, z0 - 0.35, z1 + 0.35);
  box(charcoal, x0 - 0.35, x1 + 0.35, top + 0.35, top + 0.75, z0 - 0.35, z0 + 0.05, false);
  box(charcoal, x0 - 0.35, x1 + 0.35, top + 0.35, top + 0.75, z1 - 0.05, z1 + 0.35, false);
  box(charcoal, x0 - 0.35, x0 + 0.05, top + 0.35, top + 0.75, z0, z1, false);
  box(charcoal, x1 - 0.05, x1 + 0.35, top + 0.35, top + 0.75, z0, z1, false);
  // A pink stripe round the building at lintel height.
  box(neonPink, x0 - 0.02, x1 + 0.02, top - 0.32, top - 0.24, z0 - 0.02, z0, false);
  box(neonPink, x0 - 0.02, x1 + 0.02, top - 0.32, top - 0.24, z1, z1 + 0.02, false);
  box(neonPink, x0 - 0.02, x0, top - 0.32, top - 0.24, z0, z1, false);
  // Front: a sill, glass, mullions, the door gap in the middle.
  box(charcoal, x1 - 0.2, x1, GY, GY + 0.45, z0, -DOOR);
  box(charcoal, x1 - 0.2, x1, GY, GY + 0.45, DOOR, z1);
  for (const [a, b] of [[z0 + WALL, -DOOR], [DOOR, z1 - WALL]] as const) {
    put(glass, new THREE.PlaneGeometry(b - a, SH - 0.45 - 1.15).rotateY(Math.PI / 2).translate(x1 - 0.1, GY + 0.45 + (SH - 1.6) / 2, (a + b) / 2));
    collide(x1 - 0.2, x1, a, b, GY, top - 1.15);
    for (let z = a; z <= b + 0.01; z += (b - a) / 3) box(charcoal, x1 - 0.18, x1 - 0.02, GY + 0.45, top - 1.15, z - 0.06, z + 0.06, false);
  }
  // Header band over the glass, where the ticker lives.
  box(charcoal, x1 - 0.25, x1, top - 1.15, top, z0, z1);
  // Door frame and a canopy.
  box(steel, x1 - 0.2, x1 + 0.05, GY, top - 1.15, -DOOR - 0.12, -DOOR, false);
  box(steel, x1 - 0.2, x1 + 0.05, GY, top - 1.15, DOOR, DOOR + 0.12, false);
  box(charcoal, x1, x1 + 2.2, GY + 3.05, GY + 3.25, -2.6, 2.6, false);
  strut(steel, new THREE.Vector3(x1 + 2.1, GY + 3.05, -2.5), new THREE.Vector3(x1 + 0.1, GY + 3.9, -2.5), 0.03);
  strut(steel, new THREE.Vector3(x1 + 2.1, GY + 3.05, 2.5), new THREE.Vector3(x1 + 0.1, GY + 3.9, 2.5), 0.03);
  // Interior: foam on the side walls, neon along the ceiling.
  put(foam, new THREE.PlaneGeometry(x1 - x0 - 2.2, SH - 1.2).translate((x0 + x1) / 2 - 0.8, GY + 0.6 + (SH - 1.2) / 2, z0 + WALL + 0.01));
  put(foam, new THREE.PlaneGeometry(x1 - x0 - 2.2, SH - 1.2).rotateY(Math.PI).translate((x0 + x1) / 2 - 0.8, GY + 0.6 + (SH - 1.2) / 2, z1 - WALL - 0.01));
  box(neonCyan, x0 + WALL, x1 - 0.4, top - 0.12, top - 0.04, z0 + WALL, z0 + WALL + 0.06, false);
  box(neonCyan, x0 + WALL, x1 - 0.4, top - 0.12, top - 0.04, z1 - WALL - 0.06, z1 - WALL, false);
  box(neonPink, x0 + WALL, x0 + WALL + 0.06, top - 0.12, top - 0.04, z0 + WALL, z1 - WALL, false);
  // A ceiling panel that glows, since the room gets no real light.
  box(lampGlow, x0 + 2, x1 - 2, top - 0.05, top - 0.01, -2.5, 2.5, false);

  // Record shelves along the north wall, spines in every colour.
  {
    const sx0 = x0 + 0.6;
    const sx1 = x0 + 4.4;
    for (const y of [GY + 0.5, GY + 1.3, GY + 2.1, GY + 2.9]) {
      box(timber, sx0, sx1, y - 0.04, y, z0 + WALL, z0 + WALL + 0.45, false);
      let x = sx0 + 0.04;
      while (x < sx1 - 0.08) {
        const w = 0.03 + rand() * 0.03;
        const hh = 0.5 + rand() * 0.22;
        put(records, paint(new THREE.BoxGeometry(w, hh, 0.38).translate(x + w / 2, y + hh / 2, z0 + WALL + 0.23), new THREE.Color().setHSL(rand(), 0.55 + rand() * 0.35, 0.35 + rand() * 0.3)));
        x += w + 0.006;
      }
    }
    collide(sx0, sx1, z0 + WALL, z0 + WALL + 0.45, GY, GY + 3.3);
  }

  // A sofa for visitors along the south wall, facing the desk.
  const benches: Bench[] = [];
  {
    const sx0 = x0 + 1.2;
    const sx1 = x0 + 4.6;
    box(sofaMat, sx0, sx1, GY, GY + 0.45, z1 - WALL - 0.9, z1 - WALL);
    box(sofaMat, sx0, sx1, GY + 0.45, GY + 1.05, z1 - WALL - 0.25, z1 - WALL, false);
    box(sofaMat, sx0 - 0.2, sx0, GY, GY + 0.75, z1 - WALL - 0.9, z1 - WALL, false);
    box(sofaMat, sx1, sx1 + 0.2, GY, GY + 0.75, z1 - WALL - 0.9, z1 - WALL, false);
    benches.push({
      x: CX + (sx0 + sx1) / 2,
      z: CZ + z1 - WALL - 0.5,
      top: GY + 0.45,
      yaw: Math.PI,
      half: (sx1 - sx0) / 2,
      depth: 0.45,
      sitOffset: 0.12,
    });
  }

  // The desk: a console with a sloped top, VU meters on the front.
  box(charcoal, DESK.x0, DESK.x1, GY, GY + DESK.h, DESK.z0, DESK.z1);
  box(steel, DESK.x0 - 0.05, DESK.x1 + 0.12, GY + DESK.h, GY + DESK.h + 0.05, DESK.z0 - 0.1, DESK.z1 + 0.1, false);
  box(neonPink, DESK.x1 + 0.005, DESK.x1 + 0.02, GY + 0.1, GY + 0.16, DESK.z0, DESK.z1, false);
  // Mixer, monitors, mic.
  const deskTop = GY + DESK.h + 0.05;
  box(painted, DESK.x0 + 0.35, DESK.x1 - 0.15, deskTop, deskTop + 0.08, -0.55, 0.55, false, 0x2e2c3a);
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      put(painted, paint(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8).translate(DESK.x0 + 0.5 + j * 0.22, deskTop + 0.1, -0.45 + i * 0.18), j === 0 ? 0xff4fd8 : j === 1 ? 0x5af0ff : 0xffd36b));
    }
  }
  for (const s of [-1, 1]) {
    box(charcoal, DESK.x0 + 0.1, DESK.x0 + 0.6, deskTop, deskTop + 0.75, s * 2.2 - 0.28, s * 2.2 + 0.28, false);
    put(steel, new THREE.CylinderGeometry(0.16, 0.16, 0.02, 16).rotateZ(Math.PI / 2).translate(DESK.x0 + 0.61, deskTop + 0.25, s * 2.2));
    put(steel, new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12).rotateZ(Math.PI / 2).translate(DESK.x0 + 0.61, deskTop + 0.58, s * 2.2));
  }
  {
    // Boom arm from the desk's back corner, the mic hanging in front of Vibey.
    const base = new THREE.Vector3(DESK.x0 + 0.15, deskTop, -1.3);
    const elbow = new THREE.Vector3(DESK.x0 - 0.05, deskTop + 0.55, -1.0);
    const tip = new THREE.Vector3(DESK.x0 - 0.3, deskTop + 0.3, -0.42);
    strut(charcoal, base, elbow, 0.025);
    strut(charcoal, elbow, tip, 0.022);
    put(charcoal, new THREE.CapsuleGeometry(0.07, 0.16, 4, 10).rotateZ(Math.PI / 2.6).translate(tip.x - 0.05, tip.y - 0.08, tip.z));
    put(steel, new THREE.TorusGeometry(0.12, 0.012, 6, 18).rotateY(Math.PI / 2).translate(tip.x - 0.05, tip.y - 0.08, tip.z));
  }
  // Turntables: plinths now, platters as live meshes below.
  const platters: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const pz = s * 1.35;
    box(painted, DESK.x0 + 0.3, DESK.x1 - 0.1, deskTop, deskTop + 0.1, pz - 0.5, pz + 0.5, false, 0x9aa0aa);
    const p = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.36, 0.36, 0.025, 28)), vinyl);
    p.position.set((DESK.x0 + DESK.x1) / 2 + 0.05, deskTop + 0.115, pz);
    const label = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 18)), labelMat);
    label.position.y = 0.002;
    const mark = new THREE.Mesh(geo(new THREE.BoxGeometry(0.03, 0.032, 0.08)), neonPink);
    mark.position.set(0, 0.003, 0.06);
    p.add(label, mark);
    group.add(p);
    platters.push(p);
    strut(steel, new THREE.Vector3(DESK.x1 - 0.18, deskTop + 0.14, pz + 0.38), new THREE.Vector3(DESK.x1 - 0.42, deskTop + 0.14, pz + 0.05), 0.012);
  }
  // VU meter: two columns of bars on the desk front.
  const vuMats = [
    mat(new THREE.MeshStandardMaterial({ color: 0x3bff8a, emissive: 0x3bff8a, emissiveIntensity: 1.2 })),
    mat(new THREE.MeshStandardMaterial({ color: 0xffd36b, emissive: 0xffd36b, emissiveIntensity: 1.2 })),
    mat(new THREE.MeshStandardMaterial({ color: 0xff3a4c, emissive: 0xff3a4c, emissiveIntensity: 1.2 })),
  ];
  const vuBars: THREE.Mesh[] = [];
  {
    const barGeo = geo(new THREE.BoxGeometry(0.02, 1, 0.18).translate(0, 0.5, 0));
    for (let i = 0; i < 12; i++) {
      const z = DESK.z0 + 0.5 + i * ((DESK.z1 - DESK.z0 - 1) / 11);
      const m = new THREE.Mesh(barGeo, vuMats[i < 7 ? 0 : i < 10 ? 1 : 2]);
      m.position.set(DESK.x1 + 0.015, GY + 0.3, z);
      m.scale.y = 0.1;
      m.userData.alwaysDraw = true;
      group.add(m);
      vuBars.push(m);
    }
  }

  // DJ Vibey, behind the desk, in headphones.
  const vibey = makeVibeyParts();
  {
    const v = vibey.root;
    v.scale.setScalar(2.3);
    v.position.set(DESK.x0 - 1.0, GY, 0);
    v.rotation.y = Math.PI / 2;
    const cans = mat(new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.4, metalness: 0.3 }));
    const band = new THREE.Mesh(geo(new THREE.TorusGeometry(0.3, 0.026, 6, 20, Math.PI)), cans);
    band.position.set(0, 0.04, -0.03);
    vibey.head.add(band);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 16).rotateZ(Math.PI / 2)), cans);
      cup.position.set(s * 0.3, 0.02, -0.03);
      const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(0.07, 0.012, 6, 16).rotateY(Math.PI / 2)), neonPink);
      ring.position.set(s * 0.335, 0.02, -0.03);
      vibey.head.add(cup, ring);
    }
    group.add(v);
  }
  // A stool for him to sit at, sort of.
  collide(DESK.x0 - 1.5, DESK.x0 - 0.5, -0.5, 0.5, GY, GY + 1.5);

  // The board on the back wall.
  const board = canvasTexture(1024, 560);
  tex(board.tex);
  let today: Today | null = null;
  const redrawBoard = () => {
    if (!board.ctx) return;
    drawBoard(board.ctx, today);
    board.tex.needsUpdate = true;
  };
  redrawBoard();
  {
    const m = mat(new THREE.MeshStandardMaterial({ map: board.tex, emissive: 0xffffff, emissiveMap: board.tex, emissiveIntensity: 0.9, roughness: 0.5 }));
    const p = new THREE.Mesh(geo(new THREE.PlaneGeometry(5.4, 2.95)), m);
    p.position.set(x0 + WALL + 0.02, GY + 3.05, 0);
    p.rotation.y = Math.PI / 2;
    group.add(p);
    box(charcoal, x0 + WALL, x0 + WALL + 0.015, GY + 1.5, GY + 4.6, -2.85, 2.85, false);
  }

  // ON AIR, over the door outside and again inside over the glass.
  const onAirTex = canvasTexture(512, 192);
  tex(onAirTex.tex);
  if (onAirTex.ctx) drawOnAir(onAirTex.ctx);
  const onAirMat = mat(new THREE.MeshStandardMaterial({ map: onAirTex.tex, emissive: 0xffffff, emissiveMap: onAirTex.tex, emissiveIntensity: 0.15, roughness: 0.4 }));
  {
    const outside = new THREE.Mesh(geo(new THREE.BoxGeometry(0.16, 0.66, 1.75)), onAirMat);
    outside.position.set(x1 + 2.0, GY + 3.65, 0);
    group.add(outside);
    const inside = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.4, 0.52)), onAirMat);
    inside.position.set(x1 - 0.27, top - 0.6, 0);
    inside.rotation.y = -Math.PI / 2;
    group.add(inside);
  }

  // LED ticker across the header band.
  const TICK_W = 4096;
  const ticker = canvasTexture(TICK_W, 64);
  ticker.tex.wrapS = THREE.RepeatWrapping;
  tex(ticker.tex);
  let tickerText = "";
  const setTicker = (text: string) => {
    if (text === tickerText || !ticker.ctx) return;
    tickerText = text;
    drawTicker(ticker.ctx, text);
    ticker.tex.needsUpdate = true;
  };
  setTicker("VIBE FM 88.8 · THE SOUND OF THE VERSE · DJ VIBEY ON THE DECKS");
  {
    const m = mat(new THREE.MeshBasicMaterial({ map: ticker.tex, toneMapped: false }));
    const len = z1 - z0 - 0.6;
    // Keep the letters square: 128 canvas pixels per metre both ways.
    ticker.tex.repeat.set((len * 128) / TICK_W, 1);
    const p = new THREE.Mesh(geo(new THREE.PlaneGeometry(len, 0.5)), m);
    p.position.set(x1 + 0.01, top - 0.58, 0);
    p.rotation.y = Math.PI / 2;
    group.add(p);
  }

  // The roof sign, turned to face the city across the water.
  const roofNeon = canvasTexture(1024, 400);
  tex(roofNeon.tex);
  if (roofNeon.ctx) drawNeon(roofNeon.ctx, "88.8 FM");
  {
    const m = mat(new THREE.MeshStandardMaterial({
      map: roofNeon.tex, emissive: 0xffffff, emissiveMap: roofNeon.tex, emissiveIntensity: 1.25, transparent: true, side: THREE.DoubleSide, roughness: 0.4,
    }));
    const sign = new THREE.Group();
    const face = new THREE.Mesh(geo(new THREE.PlaneGeometry(8.2, 3.2)), m);
    face.position.y = 2.6;
    face.userData.alwaysDraw = true;
    sign.add(face);
    const legs = new THREE.Mesh(geo(new THREE.BoxGeometry(7.4, 1.0, 0.12).translate(0, 0.5, -0.05)), charcoal);
    sign.add(legs);
    sign.position.set(-1.5, top + 0.35, -1);
    sign.rotation.y = Math.atan2(-WALK_D.x, -WALK_D.z);
    group.add(sign);
  }
  // Satellite dish on the roof.
  {
    const dish = new THREE.SphereGeometry(1.1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 3.2).scale(1, 0.55, 1);
    dish.rotateX(-Math.PI / 2 + 0.6).rotateY(-0.8).translate(x0 + 2.2, top + 1.9, z1 - 2.2);
    put(concrete, dish);
    strut(steel, new THREE.Vector3(x0 + 2.2, top + 0.35, z1 - 2.2), new THREE.Vector3(x0 + 2.2, top + 1.6, z1 - 2.2), 0.08);
    strut(steel, new THREE.Vector3(x0 + 2.0, top + 1.8, z1 - 2.6), new THREE.Vector3(x0 + 2.9, top + 2.6, z1 - 3.0), 0.025);
    put(charcoal, new THREE.BoxGeometry(1.4, 0.8, 1.0).translate(x0 + 1.6, top + 0.75, z0 + 2.2));
    put(charcoal, new THREE.BoxGeometry(1.0, 0.6, 0.8).translate(x0 + 3.4, top + 0.65, z0 + 1.6));
  }

  // ---- The mast ---------------------------------------------------------------------
  const beacons: THREE.Mesh[] = [];
  const beaconMat = mat(new THREE.MeshStandardMaterial({ color: 0xff2030, emissive: 0xff1020, emissiveIntensity: 2 }));
  let halo: THREE.Sprite | null = null;
  {
    const { x: mx, z: mz, h: H, base: B, top: T } = MAST;
    const legAt = (i: number, y: number) => {
      const r = B + (T - B) * (y / H);
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      return new THREE.Vector3(mx + Math.cos(a) * r, GY + y, mz + Math.sin(a) * r);
    };
    const SEG = 6;
    const segH = H / SEG;
    for (let s = 0; s < SEG; s++) {
      const col = s % 2 === 0 ? 0xe23b2e : 0xf4f1ea;
      for (let i = 0; i < 3; i++) strut(painted, legAt(i, s * segH), legAt(i, (s + 1) * segH), 0.11 - s * 0.01, 6, col);
      const sub = low ? 2 : 3;
      for (let k = 0; k < sub; k++) {
        const ya = s * segH + (k / sub) * segH;
        const yb = s * segH + ((k + 1) / sub) * segH;
        for (let i = 0; i < 3; i++) {
          strut(painted, legAt(i, ya), legAt((i + 1) % 3, yb), 0.04, 4, col);
          strut(painted, legAt(i, yb), legAt((i + 1) % 3, yb), 0.035, 4, col);
        }
      }
    }
    // Footings, a whip on top, dishes on the way up.
    for (let i = 0; i < 3; i++) {
      const p = legAt(i, 0);
      box(concrete, p.x - 0.5, p.x + 0.5, GY - 0.1, GY + 0.35, p.z - 0.5, p.z + 0.5);
    }
    strut(steel, new THREE.Vector3(mx, GY + H, mz), new THREE.Vector3(mx, GY + H + 5, mz), 0.06, 6);
    for (const [y, a] of [[H * 0.55, 0.6], [H * 0.7, 2.6], [H * 0.62, 4.4]] as const) {
      const d = new THREE.CylinderGeometry(0.75, 0.75, 0.3, 16).rotateX(Math.PI / 2).rotateY(a);
      const p = legAt(0, y);
      put(concrete, d.translate(mx + Math.cos(a) * 1.2, p.y, mz - Math.sin(a) * 1.2));
    }
    // Guy wires to three anchors, cheap as lines.
    const pts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      const ex = mx + Math.cos(a) * 8;
      const ez = mz + Math.sin(a) * 8;
      for (const y of [H * 0.45, H * 0.85]) pts.push(mx, GY + y, mz, ex, GY + 0.2, ez);
      box(concrete, ex - 0.35, ex + 0.35, GY, GY + 0.3, ez - 0.35, ez + 0.35, false);
    }
    const wg = geo(new THREE.BufferGeometry());
    wg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(wg, mat(new THREE.LineBasicMaterial({ color: 0x55585e, transparent: true, opacity: 0.7 }))));
    // Beacons: the top one is the one you see from downtown.
    const bg = geo(new THREE.SphereGeometry(0.42, 12, 10));
    for (const y of [H + 5.2, H * 0.66, H * 0.33]) {
      const b = new THREE.Mesh(bg, beaconMat);
      b.position.set(mx, GY + y, mz);
      b.userData.alwaysDraw = true;
      group.add(b);
      beacons.push(b);
    }
    const dot = softDot();
    if (dot) tex(dot);
    const hm = mat(new THREE.SpriteMaterial({ map: dot ?? undefined, color: 0xff3040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo = new THREE.Sprite(hm);
    halo.position.set(mx, GY + H + 5.2, mz);
    halo.scale.setScalar(7);
    group.add(halo);
  }

  // ---- Garden: palms and lamps round the deck ----------------------------------------
  {
    const palm = (x: number, z: number, hgt: number, lean: number) => {
      const base = new THREE.Vector3(x, GY, z);
      const tipP = new THREE.Vector3(x + Math.cos(lean) * hgt * 0.18, GY + hgt, z + Math.sin(lean) * hgt * 0.18);
      const mid = base.clone().lerp(tipP, 0.5).add(new THREE.Vector3(Math.cos(lean) * 0.4, 0, Math.sin(lean) * 0.4));
      strut(bark, base, mid, 0.24, 7);
      strut(bark, mid, tipP, 0.19, 7);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + rand() * 0.4;
        const f = new THREE.PlaneGeometry(0.9, 3.4, 1, 3);
        const fp = f.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < fp.count; k++) {
          const yy = fp.getY(k) + 1.7;
          fp.setXYZ(k, fp.getX(k) * (1 - yy / 4), yy, -0.12 * yy * yy);
        }
        f.rotateX(-0.9).rotateY(a).translate(tipP.x, tipP.y, tipP.z);
        put(leaf, f);
      }
      collide(x - 0.3, x + 0.3, z - 0.3, z + 0.3, GY, GY + hgt);
    };
    palm(12, 12, 7.5, 0.4);
    palm(16, 6, 6.2, -0.3);
    palm(-4, 16, 7, 1.8);
    palm(9, -15, 6.6, -1.2);
    palm(-18, -6, 6.8, 3.4);
    for (const [x, z] of [[8, -5], [8, 5], [-12, -12], [3, 14], [17, -10]] as const) {
      strut(charcoal, new THREE.Vector3(x, GY, z), new THREE.Vector3(x, GY + 3.2, z), 0.06, 6);
      put(lampGlow, new THREE.SphereGeometry(0.24, 10, 8).translate(x, GY + 3.35, z));
    }
    // A path of pavers from the boardwalk's landing to the door.
    const land = walkAt(WALK_LEN);
    const door = new THREE.Vector3(x1 + 3, 0, 0);
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const p = land.clone().lerp(door, i / n);
      put(concrete, new THREE.CylinderGeometry(0.75, 0.75, 0.06, 10).translate(p.x, GY + 0.06, p.z));
    }
  }

  // ---- Merge the buckets ---------------------------------------------------------------
  for (const [m, list] of buckets) {
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    geo(merged);
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = m !== glass && m !== lampGlow;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- Live ------------------------------------------------------------------------------
  const readFm = (): FmState =>
    (window as unknown as { __vibefm?: FmState }).__vibefm ?? { playing: false, talking: false, caption: null, track: null };
  let fm = readFm();
  const onState = (e: Event) => {
    fm = (e as CustomEvent<FmState>).detail ?? readFm();
  };
  window.addEventListener("vibefm:state", onState);

  const tickerFor = (s: FmState) => {
    if (s.talking && s.caption) return `DJ VIBEY: ${s.caption.toUpperCase()}`;
    if (s.playing && s.track) return `NOW PLAYING: ${s.track.title.toUpperCase()} · ${s.track.artist.toUpperCase()}`;
    return "VIBE FM 88.8 · THE SOUND OF THE VERSE · PRESS TUNE VIBE FM AT THE DESK";
  };

  const studioBox = { x0: CX + x0, x1: CX + x1, z0: CZ + z0, z1: CZ + z1 };
  const contains = (p: THREE.Vector3) =>
    p.x > studioBox.x0 && p.x < studioBox.x1 && p.z > studioBox.z0 && p.z < studioBox.z1 && p.y > GY - 1 && p.y < top;

  let clock = 0;
  let onAir = 0.15;
  let lastFetch = -1e9;
  let fetching = false;
  let wasInside = false;
  let lastHello = -1e9;
  const bars = new Float32Array(vuBars.length);

  const update = (dt: number, player: THREE.Vector3) => {
    clock += dt;
    // The beacons blink whether anybody is near or not: that is how you find it.
    const blink = (clock % 1.6) < 0.22 ? 1 : 0.08;
    beaconMat.emissiveIntensity = 0.4 + blink * 2.6;
    if (halo) {
      halo.material.opacity = 0.15 + blink * 0.85;
      halo.scale.setScalar(5 + blink * 4);
    }
    const dx = player.x - CX;
    const dz = player.z - CZ;
    const d2 = dx * dx + dz * dz;
    if (d2 > 220 * 220) return;

    const live = fm.playing || fm.talking;
    const want = fm.talking ? 1.6 + Math.sin(clock * 9) * 0.35 : live ? 1.3 : 0.15;
    onAir += (want - onAir) * Math.min(1, dt * 6);
    onAirMat.emissiveIntensity = onAir;

    setTicker(tickerFor(fm));
    // About 1.6 m a second along the strip.
    ticker.tex.offset.x = (ticker.tex.offset.x + (dt * 1.6 * 128) / TICK_W) % 1;

    // Turntables at 33 1/3 while a song plays.
    if (fm.playing) for (const p of platters) p.rotation.y -= dt * 3.49;

    // Meters: a believable dance from a few sines; Vibey's voice pushes them up.
    for (let i = 0; i < vuBars.length; i++) {
      const lvl = live
        ? 0.35 + 0.3 * Math.sin(clock * (5 + i * 0.7) + i) * Math.sin(clock * 2.3 + i * 1.7) + (fm.talking ? 0.3 * Math.abs(Math.sin(clock * 13 + i)) : 0.15 * Math.abs(Math.sin(clock * 7.7 + i * 2)))
        : 0.04;
      bars[i] += (Math.max(0.04, Math.min(1, lvl)) - bars[i]) * Math.min(1, dt * 12);
      vuBars[i].scale.y = 0.55 * bars[i];
    }

    // Vibey: nods to the beat, talks with his whole head.
    const beat = clock * Math.PI * 2 * 1.9;
    vibey.body.position.y = live ? Math.abs(Math.sin(beat / 2)) * 0.035 : Math.sin(clock * 1.3) * 0.01;
    vibey.head.rotation.x = fm.talking ? Math.sin(clock * 11) * 0.09 - 0.05 : live ? Math.sin(beat) * 0.12 : 0;
    vibey.head.rotation.z = fm.talking ? Math.sin(clock * 3.1) * 0.08 : live ? Math.sin(beat / 2) * 0.05 : 0;
    vibey.head.rotation.y = fm.talking ? Math.sin(clock * 0.9) * 0.25 : 0;
    for (const a of vibey.antennas) a.rotation.z = live ? Math.sin(beat + a.id) * 0.18 : 0;
    for (const m of vibey.eyeMats) m.emissiveIntensity = fm.talking ? 1.6 + Math.sin(clock * 14) * 0.5 : 0.9;

    // Today's board, once a minute while anybody is close enough to read it.
    if (d2 < 90 * 90 && !fetching && clock - lastFetch > 60) {
      fetching = true;
      lastFetch = clock;
      fetchToday()
        .then((t) => {
          today = t;
          redrawBoard();
        })
        .catch(() => undefined)
        .finally(() => {
          fetching = false;
        });
    }

    // Walking in says hello on air, at most every couple of minutes.
    const inside = contains(player);
    if (inside && !wasInside && clock - lastHello > 120) {
      lastHello = clock;
      window.dispatchEvent(new Event("vibefm:studio"));
    }
    wasInside = inside;
  };

  const entrance = new THREE.Vector3(CX + WALK_S.x + 4, beachY + 0.4, CZ + WALK_S.z - 4);
  const spawn = new THREE.Vector3(CX + x1 + 7, GY + 0.3, CZ);
  const desk = new THREE.Vector3(CX + DESK.x1 + 1.0, GY + 1, CZ);

  return {
    group,
    boxes,
    benches,
    entrance,
    spawn,
    spawnYaw: Math.PI / 2,
    desk,
    contains,
    update,
    debug: () => ({ today, ticker: tickerText, onAir, inStudio: wasInside }),
    showToday(t) {
      today = t;
      lastFetch = clock + 1e6;
      redrawBoard();
    },
    dispose() {
      window.removeEventListener("vibefm:state", onState);
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry && !geos.includes(m.geometry)) m.geometry.dispose();
      });
      vibey.root.traverse((o) => {
        const m = o as THREE.Mesh;
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        if (!mm) return;
        for (const x of Array.isArray(mm) ? mm : [mm]) if (!mats.includes(x)) x.dispose();
      });
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      group.removeFromParent();
    },
  };
}
