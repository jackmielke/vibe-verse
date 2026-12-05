/**
 * Vibe Airport: a sky island floating over the sea off Vibe City's north-west
 * shore with a runway, a terminal, a control tower and Vibe Air, which flies
 * you to Mars, the Moon, Atlantis and the rest of the far-off places for a
 * few ✦ (or free, in the cargo hold). A shuttle flies circuits out over the sea.
 *
 * ## Getting a flight
 *
 * Walk the causeway from the north end of the street at x = -100, stand on
 * the Sky Lift's glowing pad to ride up, walk through the front doors, and either buy a ticket at the Vibe Air desk or go straight
 * through security (the queue, then the beeping arch; it always finds
 * something) to Gate 1, where the desk sells tickets too. With a ticket and
 * security behind you, E at Gate 1 boards.
 *
 * ## A flight
 *
 * The whole flight is a pure function of the flight clock (`layout.ts`), so
 * `devSeek` is the same as waiting: board, push back, taxi to the south end
 * of runway 36, take off north, turn for the destination, level off near it
 * and fade out; you step out at the destination. The page owns the coins and
 * the teleport; this file says where and when.
 *
 * Everything static is poured into one merged mesh per material. No real
 * lights (Glitch Guard): every glow is emissive.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import {
  APRON,
  bankAt,
  boardRows,
  captainLine,
  CARGO_LINE,
  CAUSEWAY,
  CHECKIN,
  circuitAt,
  circuitBank,
  circuitGear,
  DECK,
  DESTINATIONS,
  DOORS,
  DUTY_FREE_AT,
  GATE2_PLANE,
  GATE_DESK,
  GATE_PLANE,
  GY,
  ISLE,
  LIFT,
  phaseAt,
  planeAt,
  planFlight,
  QUEUE_IN,
  RAMP,
  RUNWAY,
  SCANNER,
  scanFor,
  T_AIR,
  T_LINEUP,
  T_PUSH,
  T_ROLL,
  T_TAXI,
  TERM,
  TOWER,
  UNDER,
  type Destination,
  type FlightPhase,
  type FlightPlan,
  type ScanResult,
} from "./layout";
import { BELLY_UP, buildPlaneKit, type VibePlane } from "./plane";

export { DESTINATIONS, CARGO_LINE } from "./layout";
export type { Destination } from "./layout";

export type AirportSpot = "checkin" | "gate" | null;

export interface AirportUi {
  /** On the island or the causeway. */
  here: boolean;
  /** Standing at a desk that sells tickets. */
  spot: AirportSpot;
  /** Through the scanner this visit. */
  cleared: boolean;
  /** The ticket in your pocket. */
  ticket: { dest: number; cargo: boolean } | null;
  flight: null | {
    phase: FlightPhase;
    dest: number;
    cargo: boolean;
    headline: string;
    caption: string;
    /** 0..1 white-out at the end. */
    fade: number;
  };
}

export type AirportEvent =
  | { type: "scan"; result: ScanResult }
  | { type: "refused"; reason: string }
  | { type: "ticket"; dest: Destination; cargo: boolean }
  | { type: "board"; dest: Destination; cargo: boolean }
  | { type: "takeoff"; dest: Destination }
  | { type: "arrived"; dest: Destination; at: THREE.Vector3; cargo: boolean }
  | { type: "lift"; up: boolean };

export interface Airport {
  group: THREE.Group;
  boxes: WorldBox[];
  /** The forecourt at the top of the Sky Lift, for "take me to the airport". */
  entrance: THREE.Vector3;
  /** In the forecourt facing the terminal, for ?spawn=airport. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  update(dt: number, ctx: { player: THREE.Vector3 }): THREE.Vector3 | null;
  events(): AirportEvent[];
  /** E: "book" means the page should open the booking panel. */
  act(player: THREE.Vector3): "book" | "board" | null;
  /** Buy a ticket (the page has already taken the coins). Boards at once at Gate 1. */
  book(dest: number, cargo: boolean, player: THREE.Vector3): boolean;
  /** Jump to the end of the flight. */
  skip(): void;
  flying(): boolean;
  ui(player: THREE.Vector3): AirportUi;
  cameraShot(): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  indoors(p: THREE.Vector3): boolean;
  /** Where Gate 1's desk and the duty-free counter are (for the shop list). */
  dutyFreeAt: THREE.Vector3;
  devSeek(t: number): void;
  /** Pin the shuttle's lap clock (seconds), or null for the wall clock. */
  devShuttle(t: number | null): void;
  devState(): unknown;
  devBoard(dest: number, cargo?: boolean): void;
  devClear(): void;
  dispose(): void;
}

const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D, c: HTMLCanvasElement) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, c);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const SANS = '"Trebuchet MS", "Helvetica Neue", Arial, sans-serif';

/** Sign text, sans serif, centred, on a flat colour. */
function signTex(lines: Array<{ text: string; size: number; color?: string; weight?: number }>, bg: string, w = 1024, h = 256) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    const total = lines.reduce((s, l) => s + l.size * 1.18, 0);
    let y = (h - total) / 2 + lines[0].size * 0.08;
    x.textAlign = "center";
    x.textBaseline = "top";
    for (const l of lines) {
      x.fillStyle = l.color ?? "#fff";
      x.font = `${l.weight ?? 800} ${l.size}px ${SANS}`;
      x.fillText(l.text, w / 2, y, w - 40);
      y += l.size * 1.18;
    }
  });
}

export function buildAirport(opts: { lowDetail?: boolean; muted?: () => boolean; where: (key: string) => THREE.Vector3 | null }): Airport {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-airport";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const tex = <T extends THREE.Texture>(t: T) => (texs.push(t), t);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);

  const collide = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => {
    boxes.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), base, height: top });
  };

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") ng.deleteAttribute(k);
    if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
    let l = buckets.get(m);
    if (!l) buckets.set(m, (l = []));
    l.push(ng);
    return ng;
  };
  /** An axis-aligned box from corners. */
  const box = (m: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return put(m, g);
  };
  /** A flat horizontal quad at height y. */
  const flat = (m: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number, tile = 0) => {
    const w = Math.abs(x1 - x0);
    const d = Math.abs(z1 - z0);
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    if (tile > 0) {
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * d) / tile);
    }
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    return put(m, g);
  };
  const cyl = (m: THREE.Material, x: number, z: number, y0: number, y1: number, r: number, seg = 10, r2 = r) => {
    const g = new THREE.CylinderGeometry(r2, r, y1 - y0, seg);
    g.translate(x, (y0 + y1) / 2, z);
    return put(m, g);
  };

  // ---- Materials ----------------------------------------------------------------
  const std = (color: number, roughness = 0.7, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
    mat(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const M = {
    grass: std(0x6c8d4c, 0.95),
    seawall: std(0x8a8c8f, 0.85),
    rock: std(0x5d5a55, 0.95),
    apron: std(0xb5b8bb, 0.85),
    asphalt: std(0x3a3d42, 0.9),
    paint: std(0xf2c230, 0.6, 0, { emissive: 0x2a1f00 }),
    white: std(0xf1f2f4, 0.5),
    floor: std(0xe2ddd3, 0.35, 0.05),
    wall: std(0xeeebe5, 0.6),
    mullion: std(0x2b3038, 0.4, 0.6),
    roof: std(0xf4f6f8, 0.4, 0.2),
    roofUnder: std(0xd9b98c, 0.6),
    purple: std(0x6a3fd8, 0.45, 0.1),
    teal: std(0x19c3c8, 0.45, 0.1),
    chrome: std(0xc6ccd4, 0.25, 0.85),
    strap: std(0x3a2b8f, 0.6),
    seat: std(0x2b63d9, 0.55),
    wood: std(0x9a6b43, 0.65),
    dark: std(0x1e2128, 0.6),
    paver: std(0xcfc7ba, 0.85),
    leaf: std(0x3f7a3a, 0.9),
    trunk: std(0x6b4a2e, 0.9),
    tower: std(0xe6e8ea, 0.5, 0.1),
    rubber: std(0x222326, 0.9),
    choc: std(0x5a3420, 0.5),
    gold: std(0xe8b73a, 0.3, 0.8),
    under: std(0x6e6153, 0.95, 0, { flatShading: true }),
    earth: std(0x7a5a3c, 0.95, 0, { flatShading: true }),
  };
  const glass = mat(new THREE.MeshStandardMaterial({ color: 0x9fd6ff, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.26, depthWrite: false }));
  const cabGlass = std(0x1c3a52, 0.1, 0.6, { emissive: 0x2a6f9a, emissiveIntensity: 0.55 });
  const glowWhite = mat(new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
  const glowBlue = mat(new THREE.MeshBasicMaterial({ color: 0x3f8cff }));
  const glowGreen = mat(new THREE.MeshBasicMaterial({ color: 0x3cff7a }));
  const glowRed = mat(new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  const glowAmber = mat(new THREE.MeshBasicMaterial({ color: 0xffb648 }));
  const glowTeal = mat(new THREE.MeshBasicMaterial({ color: 0x46f2ee }));
  const beamMat = mat(new THREE.MeshBasicMaterial({ color: 0x46f2ee, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  for (const m of mats) m.userData.noSnow = true;
  // Snow may settle on the grass and the roofs.
  M.grass.userData.noSnow = false;
  // Real grass on the infield (src/city/lawns.ts).
  markLawn(M.grass, { tint: "#7a9c58" });
  M.roof.userData.noSnow = false;

  // ---- The island: a slab with a hull band, rock hanging under it, thrusters --------
  {
    const { x0, x1, z0, z1 } = ISLE;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const hw = (x1 - x0) / 2;
    const hd = (z1 - z0) / 2;
    flat(M.grass, x0, x1, z0, z1, GY, 0);
    // The hull band round the edge, white with a glowing teal stripe.
    const HB = 3;
    box(M.white, x0, x1, GY - HB, GY - 0.02, z0, z0 + 0.6);
    box(M.white, x0, x1, GY - HB, GY - 0.02, z1 - 0.6, z1);
    box(M.white, x0, x0 + 0.6, GY - HB, GY - 0.02, z0, z1);
    box(M.white, x1 - 0.6, x1, GY - HB, GY - 0.02, z0, z1);
    box(glowTeal, x0 - 0.05, x1 + 0.05, GY - 1.7, GY - 1.35, z0 - 0.05, z0 + 0.2);
    box(glowTeal, x0 - 0.05, x1 + 0.05, GY - 1.7, GY - 1.35, z1 - 0.2, z1 + 0.05);
    box(glowTeal, x0 - 0.05, x0 + 0.2, GY - 1.7, GY - 1.35, z0, z1);
    box(glowTeal, x1 - 0.2, x1 + 0.05, GY - 1.7, GY - 1.35, z0, z1);
    box(M.earth, x0 + 0.4, x1 - 0.4, GY - HB - 2, GY - HB, z0 + 0.4, z1 - 0.4);
    // The rock: a rounded-square cone with its point far below, roughened
    // with a hash of each vertex's place so shared corners stay shut.
    const hash = (x: number, y: number, z: number) => {
      const h = Math.sin(Math.round(x * 10) * 12.9898 + Math.round(y * 10) * 78.233 + Math.round(z * 10) * 37.719) * 43758.5453;
      return h - Math.floor(h);
    };
    const rock = new THREE.CylinderGeometry(1, 0.05, 1, low ? 20 : 32, low ? 6 : 9, false);
    {
      const p = rock.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i);
        let z = p.getZ(i);
        const y = p.getY(i); // -0.5 (point) .. 0.5 (top)
        const r = Math.hypot(x, z);
        if (r > 1e-6) {
          // Circle to rounded square.
          const ca = x / r;
          const sa = z / r;
          const sq = 1 / Math.max(Math.abs(ca), Math.abs(sa));
          const k = THREE.MathUtils.lerp(1, sq, 0.75);
          x *= k;
          z *= k;
        }
        const top = y > 0.49;
        const n = top ? 0 : hash(x, y, z) - 0.5;
        const m = hash(z + 3, x, y);
        const wob = top ? 1 : 1 + n * 0.28;
        p.setXYZ(i, cx + x * hw * 0.99 * wob, GY - HB - 2 - (0.5 - y) * UNDER * (top ? 1 : 0.9 + m * 0.25), cz + z * hd * 0.99 * wob);
      }
      rock.deleteAttribute("normal");
      rock.deleteAttribute("uv");
    }
    const rockNI = rock.toNonIndexed();
    rock.dispose();
    rockNI.computeVertexNormals();
    put(M.under, rockNI);
    // Loose rocks drifting under the island.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const lump = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < (low ? 6 : 12); i++) {
      const a = rnd() * Math.PI * 2;
      const g = lump.clone();
      const sz = 1.5 + rnd() * 3;
      g.scale(sz, sz * 1.3, sz);
      g.rotateY(rnd() * 6);
      g.translate(cx + Math.cos(a) * (hw + 8 + rnd() * 14), GY - 12 - rnd() * 18, cz + Math.sin(a) * (hd + 8 + rnd() * 14));
      put(M.under, g);
    }
    lump.dispose();
    // Four hover thrusters under the corners, each with a soft beam.
    for (const [tx, tz] of [[x0 + 22, z0 + 26], [x1 - 22, z0 + 26], [x0 + 22, z1 - 26], [x1 - 22, z1 - 26]]) {
      cyl(M.chrome, tx, tz, GY - HB - 9, GY - HB, 4.2, 20, 3.4);
      cyl(M.dark, tx, tz, GY - HB - 9.6, GY - HB - 9, 4.4, 20);
      const ring = new THREE.TorusGeometry(3.7, 0.35, 8, 28);
      ring.rotateX(Math.PI / 2);
      ring.translate(tx, GY - HB - 9.8, tz);
      put(glowTeal, ring);
      const beam = new THREE.CylinderGeometry(3.6, 8, 26, 20, 1, true);
      beam.translate(tx, GY - HB - 9.8 - 13, tz);
      put(beamMat, beam);
    }
    collide(x0, x1, z0, z1, GY - HB, GY);
    // A glass balustrade all round, open where the runway runs off each end
    // and where the Sky Lift's balcony joins; the colliders run unbroken
    // except at the lift, so nobody strolls off the edge.
    const rail = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const g = new THREE.BoxGeometry(len, 0.08, 0.12);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, GY + 1.1, (az + bz) / 2);
      put(M.chrome, g);
      const pg = new THREE.PlaneGeometry(len, 0.95);
      pg.rotateY(-Math.atan2(bz - az, bx - ax));
      pg.translate((ax + bx) / 2, GY + 0.55, (az + bz) / 2);
      put(glass, pg);
      for (let d = 0; d <= len; d += 4) {
        const k = d / len;
        cyl(M.chrome, ax + (bx - ax) * k, az + (bz - az) * k, GY, GY + 1.1, 0.05, 6);
      }
    };
    const rwA = RUNWAY.x - RUNWAY.half - 1;
    const rwB = RUNWAY.x + RUNWAY.half + 1;
    const e = 0.4;
    rail(x0 + e, z0 + e, rwA, z0 + e);
    rail(rwB, z0 + e, x1 - e, z0 + e);
    rail(x0 + e, z1 - e, rwA, z1 - e);
    rail(rwB, z1 - e, LIFT.x - 4.5, z1 - e);
    rail(LIFT.x + 4.5, z1 - e, x1 - e, z1 - e);
    rail(x0 + e, z0 + e, x0 + e, z1 - e);
    rail(x1 - e, z0 + e, x1 - e, z1 - e);
    collide(x0 - 0.3, x1 + 0.3, z0 - 0.3, z0 + 0.3, GY, GY + 2.6);
    collide(x0 - 0.3, x0 + 0.3, z0, z1, GY, GY + 2.6);
    collide(x1 - 0.3, x1 + 0.3, z0, z1, GY, GY + 2.6);
    collide(x0, LIFT.x - 4.5, z1 - 0.3, z1 + 0.3, GY, GY + 2.6);
    collide(LIFT.x + 4.5, x1, z1 - 0.3, z1 + 0.3, GY, GY + 2.6);
  }

  // ---- Runway 36/18 ---------------------------------------------------------------------
  const runwayTex = tex(
    canvasTex(low ? 128 : 256, low ? 2048 : 4096, (x, c) => {
      const W = c.width;
      const H = c.height;
      const len = RUNWAY.z1 - RUNWAY.z0; // metres
      const py = H / len;
      const px = W / (RUNWAY.half * 2);
      x.fillStyle = "#34373c";
      x.fillRect(0, 0, W, H);
      // Tyre-rubber darkening at the touchdown zones.
      for (const end of [0, 1]) {
        const g = x.createLinearGradient(0, end ? H : 0, 0, end ? H - 160 * py : 160 * py);
        g.addColorStop(0, "rgba(20,20,22,0)");
        g.addColorStop(0.3, "rgba(20,20,22,0.55)");
        g.addColorStop(1, "rgba(20,20,22,0)");
        x.fillStyle = g;
        x.fillRect(W * 0.3, end ? H - 160 * py : 0, W * 0.4, 160 * py);
      }
      x.fillStyle = "#f4f4f2";
      // Edge lines.
      x.fillRect(0.6 * px, 0, 0.9 * px, H);
      x.fillRect(W - 1.5 * px, 0, 0.9 * px, H);
      // Centre line dashes, 30 m on, 20 off.
      for (let m = 40; m < len - 40; m += 50) x.fillRect(W / 2 - 0.45 * px, m * py, 0.9 * px, 30 * py);
      // Threshold piano keys and the numbers, both ends. Canvas y = 0 is the north end.
      const keys = 8;
      for (const end of [0, 1]) {
        for (let k = 0; k < keys; k++) {
          const kx = (2 + k * ((RUNWAY.half * 2 - 4) / keys)) * px;
          const ky = end ? H - 32 * py : 2 * py;
          x.fillRect(kx + 0.4 * px, ky, ((RUNWAY.half * 2 - 4) / keys - 0.8) * px, 30 * py);
        }
        // Aiming point blocks.
        for (const sx of [-1, 1]) {
          const bx = W / 2 + sx * 6 * px - (sx < 0 ? 4 * px : 0);
          x.fillRect(bx, end ? H - 170 * py : 140 * py, 4 * px, 30 * py);
        }
        x.save();
        x.translate(W / 2, end ? H - 52 * py : 52 * py);
        if (end === 0) x.rotate(Math.PI);
        x.font = `900 ${Math.round(16 * py)}px ${SANS}`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.save();
        x.scale(px / py, 1);
        x.fillText(end ? "36" : "18", 0, 0);
        x.restore();
        x.restore();
      }
    }),
  );
  runwayTex.wrapS = runwayTex.wrapT = THREE.ClampToEdgeWrapping;
  const runwayMat = mat(new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.85 }));
  runwayMat.userData.noSnow = true;
  {
    const g = new THREE.PlaneGeometry(RUNWAY.half * 2, RUNWAY.z1 - RUNWAY.z0);
    g.rotateX(-Math.PI / 2);
    g.translate(RUNWAY.x, GY + 0.05, (RUNWAY.z0 + RUNWAY.z1) / 2);
    const m = new THREE.Mesh(geo(g), runwayMat);
    m.receiveShadow = true;
    group.add(m);
    // Turn pads and blast pads past each end.
    flat(M.asphalt, RUNWAY.x - 17, RUNWAY.x + 17, RUNWAY.z1, ISLE.z1 - 0.6, GY + 0.04);
    flat(M.asphalt, RUNWAY.x - 14, RUNWAY.x + 14, ISLE.z0 + 0.6, RUNWAY.z0, GY + 0.04);
    // Shoulders.
    flat(M.apron, RUNWAY.x - RUNWAY.half - 4, RUNWAY.x - RUNWAY.half, RUNWAY.z0, RUNWAY.z1, GY + 0.03);
    flat(M.apron, RUNWAY.x + RUNWAY.half, RUNWAY.x + RUNWAY.half + 4, RUNWAY.z0, RUNWAY.z1, GY + 0.03);
    // The link from the apron to the runway's south end, and its yellow line.
    const LZ = RUNWAY.z1 - 9;
    flat(M.asphalt, RUNWAY.x + RUNWAY.half, APRON.x0, LZ - 12, LZ + 8, GY + 0.04);
    flat(M.paint, GATE_PLANE.x - 16.15, GATE_PLANE.x - 15.85, -400, GATE_PLANE.z, GY + 0.07);
    flat(M.paint, RUNWAY.x + RUNWAY.half + 1, GATE_PLANE.x - 28, LZ - 0.15, LZ + 0.15, GY + 0.07);
    {
      const ax = GATE_PLANE.x - 16;
      const bx = GATE_PLANE.x - 28;
      const len = Math.hypot(bx - ax, LZ - 1 + 400);
      const g = new THREE.PlaneGeometry(0.3, len);
      g.rotateX(-Math.PI / 2);
      g.rotateY(Math.atan2(bx - ax, LZ - 1 + 400));
      g.translate((ax + bx) / 2, GY + 0.07, (-400 + LZ - 1) / 2);
      put(M.paint, g);
    }
    // Hold short bar.
    flat(M.paint, RUNWAY.x + RUNWAY.half + 3, RUNWAY.x + RUNWAY.half + 3.6, LZ - 7, LZ + 7, GY + 0.07);
    // Edge lights: white along the runway, green at the south threshold, red at the north end, blue on the taxiway.
    const dot = new THREE.BoxGeometry(0.35, 0.3, 0.35);
    const light = (m: THREE.Material, x: number, z: number) => {
      const g = dot.clone();
      g.translate(x, GY + 0.2, z);
      put(m, g);
    };
    for (let z = RUNWAY.z0 + 5; z <= RUNWAY.z1 - 5; z += 30) for (const s of [-1, 1]) light(glowWhite, RUNWAY.x + s * (RUNWAY.half + 1), z);
    for (let x = -RUNWAY.half; x <= RUNWAY.half; x += 3) {
      light(glowGreen, RUNWAY.x + x, RUNWAY.z1 + 0.5);
      light(glowRed, RUNWAY.x + x, RUNWAY.z0 - 0.5);
    }
    for (let x = RUNWAY.x + RUNWAY.half + 2; x < APRON.x0; x += 4) for (const dz of [-12.6, 8.6]) light(glowBlue, x, LZ + dz);
    // Rabbit lights hung off the island's north edge, so the runway seems to run on into the sky.
    for (let i = 1; i <= 6; i++) light(glowWhite, RUNWAY.x, ISLE.z0 - i * 1.6);
    dot.dispose();
    // Runway signs: black and yellow.
    const sTex = tex(signTex([{ text: "36  ←  A", size: 120, color: "#ffd84a" }], "#141414", 512, 192));
    const sMat = mat(new THREE.MeshStandardMaterial({ map: sTex, emissive: 0xffffff, emissiveMap: sTex, emissiveIntensity: 0.45 }));
    for (const z of [LZ - 15]) {
      const g = new THREE.BoxGeometry(2.6, 1.0, 0.25);
      const m2 = new THREE.Mesh(geo(g), [M.dark, M.dark, M.dark, M.dark, sMat, sMat]);
      m2.position.set(RUNWAY.x + RUNWAY.half + 3, GY + 0.8, z);
      group.add(m2);
    }
  }

  // ---- Apron ------------------------------------------------------------------------------
  {
    flat(M.apron, APRON.x0, APRON.x1, APRON.z0, APRON.z1, GY + 0.03);
    // Lead-in lines to the gates and stand boxes.
    for (const gp of [GATE_PLANE, GATE2_PLANE]) {
      flat(M.paint, APRON.x0 + 4, gp.x + 12, gp.z - 0.15, gp.z + 0.15, GY + 0.06);
      flat(M.paint, gp.x + 11, gp.x + 11.3, gp.z - 3, gp.z + 3, GY + 0.06);
    }
    const nTex = tex(signTex([{ text: "1", size: 200, color: "#ffd84a" }], "#3a3d42", 256, 256));
    const n2Tex = tex(signTex([{ text: "2", size: 200, color: "#ffd84a" }], "#3a3d42", 256, 256));
    for (const [t, gp] of [[nTex, GATE_PLANE], [n2Tex, GATE2_PLANE]] as const) {
      const g = new THREE.PlaneGeometry(4, 4);
      g.rotateX(-Math.PI / 2);
      g.rotateY(-Math.PI / 2);
      const m = new THREE.Mesh(geo(g), mat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })));
      m.position.set(APRON.x1 - 6, GY + 0.07, gp.z - 8);
      group.add(m);
    }
    // Baggage carts and a tug by Gate 1.
    for (let i = 0; i < 3; i++) {
      const x = -120 - i * 3.4;
      const z = -470;
      box(M.dark, x - 1.3, x + 1.3, GY + 0.4, GY + 0.55, z - 0.9, z + 0.9);
      for (let k = 0; k < 3; k++) box([M.purple, M.teal, M.paint][(i + k) % 3], x - 1.1 + k * 0.75, x - 0.45 + k * 0.75, GY + 0.55, GY + 1.2, z - 0.6, z + 0.6);
      for (const [wx, wz] of [[-1, -0.8], [1, -0.8], [-1, 0.8], [1, 0.8]]) {
        const w = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10);
        w.rotateX(Math.PI / 2);
        w.translate(x + wx, GY + 0.3, z + wz);
        put(M.rubber, w);
      }
    }
    box(M.paint, -112.5, -109, GY + 0.3, GY + 1.6, -471, -469);
    box(M.dark, -111.5, -110, GY + 1.6, GY + 2.3, -470.8, -469.2);
    // Airstairs at the remote stand.
    {
      const sx = GATE2_PLANE.x + 9.4;
      const sz = GATE2_PLANE.z + 3.4;
      const g = new THREE.BoxGeometry(1.6, 0.25, 6.5);
      g.rotateX(-0.45);
      g.translate(sx, GY + 1.6, sz + 3);
      put(M.white, g);
      box(M.paint, sx - 1.2, sx + 1.2, GY + 0.3, GY + 1.2, sz + 4.5, sz + 8.5);
    }
  }

  // ---- The causeway, the Sky Lift and the forecourt -----------------------------------------
  let liftCar: THREE.Group;
  {
    const { x, half, z0, z1 } = CAUSEWAY;
    // Steps up from the street.
    const stepH = DECK / RAMP.steps;
    for (let i = 0; i < RAMP.steps; i++) {
      const za = z0 - i * RAMP.d;
      box(M.paver, x - half, x + half, -2, stepH * (i + 1), za - RAMP.d, za);
      collide(x - half, x + half, za - RAMP.d, za, -2, stepH * (i + 1));
    }
    const deckZ0 = z0 - RAMP.steps * RAMP.d;
    const end = LIFT.z - 6;
    box(M.paver, x - half, x + half, DECK - 0.6, DECK, end, deckZ0);
    collide(x - half, x + half, end, deckZ0, DECK - 0.6, DECK);
    // Piers into the sea.
    for (let z = deckZ0 - 6; z > end + 3; z -= 14) for (const s of [-1, 1]) box(M.seawall, x + s * (half - 0.8) - 0.5, x + s * (half - 0.8) + 0.5, -6, DECK - 0.6, z - 0.5, z + 0.5);
    // Rails with a lamp every 12 m, closed across the far end.
    for (const s of [-1, 1]) {
      box(M.chrome, x + s * half - 0.08, x + s * half + 0.08, DECK + 1.0, DECK + 1.12, end, deckZ0);
      collide(x + s * half - 0.15, x + s * half + 0.15, end, deckZ0, DECK, DECK + 1.1);
      for (let z = deckZ0 - 2; z > end; z -= 4) cyl(M.chrome, x + s * half, z, DECK, DECK + 1.05, 0.05, 6);
      for (let z = deckZ0 - 6; z > end + 2; z -= 12) {
        cyl(M.dark, x + s * (half - 0.3), z, DECK, DECK + 4.2, 0.09, 8);
        box(glowWhite, x + s * (half - 0.3) - 0.25, x + s * (half - 0.3) + 0.25, DECK + 4.1, DECK + 4.35, z - 0.25, z + 0.25);
      }
    }
    box(M.chrome, x - half, x + half, DECK + 1.0, DECK + 1.12, end - 0.08, end + 0.08);
    collide(x - half, x + half, end - 0.3, end + 0.3, DECK, DECK + 2.4);

    // The Sky Lift: a glass shaft with chrome hoops and a beam inside, a
    // lit pad at each end, and a balcony at the top that joins the island.
    const R = 3.4;
    const shaft = new THREE.CylinderGeometry(R, R, GY - DECK + 3, low ? 18 : 28, 1, true);
    shaft.translate(x, (GY + DECK + 3) / 2, LIFT.z);
    put(glass, shaft);
    for (let y = DECK + 3; y < GY + 3; y += 4.5) {
      const hoop = new THREE.TorusGeometry(R + 0.05, 0.12, 6, low ? 18 : 28);
      hoop.rotateX(Math.PI / 2);
      hoop.translate(x, y, LIFT.z);
      put(M.chrome, hoop);
    }
    for (const a of [0.6, 2.4, 3.9, 5.5]) cyl(M.chrome, x + Math.cos(a) * R, LIFT.z + Math.sin(a) * R, DECK, GY + 3, 0.14, 6);
    const shaftBeam = new THREE.CylinderGeometry(1.6, 1.6, GY - DECK, 16, 1, true);
    shaftBeam.translate(x, (GY + DECK) / 2, LIFT.z);
    put(beamMat, shaftBeam);
    const cap = new THREE.CylinderGeometry(R + 0.6, R + 0.6, 0.5, low ? 18 : 28);
    cap.translate(x, GY + 3.25, LIFT.z);
    put(M.purple, cap);
    for (const y of [DECK + 0.03, GY + 0.06]) {
      const pad = new THREE.CircleGeometry(LIFT.r, 32);
      pad.rotateX(-Math.PI / 2);
      pad.translate(x, y, LIFT.z);
      put(glowTeal, pad);
    }
    // The balcony at the top, out from the island's south edge.
    const bal = { x0: x - 6, x1: x + 6, z0: ISLE.z1, z1: LIFT.z + 5 };
    box(M.white, bal.x0, bal.x1, GY - 1.2, GY, bal.z0 - 0.6, bal.z1);
    box(glowTeal, bal.x0 - 0.05, bal.x1 + 0.05, GY - 0.8, GY - 0.5, bal.z1 - 0.05, bal.z1 + 0.05);
    collide(bal.x0, bal.x1, bal.z0 - 0.6, bal.z1, GY - 1.2, GY);
    for (const [ax, az, bx, bz] of [[bal.x0, bal.z0, bal.x0, bal.z1], [bal.x1, bal.z0, bal.x1, bal.z1], [bal.x0, bal.z1, bal.x1, bal.z1]]) {
      const len = Math.hypot(bx - ax, bz - az);
      const g = new THREE.BoxGeometry(len, 0.08, 0.12);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, GY + 1.1, (az + bz) / 2);
      put(M.chrome, g);
      const pg = new THREE.PlaneGeometry(len, 0.95);
      pg.rotateY(-Math.atan2(bz - az, bx - ax));
      pg.translate((ax + bx) / 2, GY + 0.55, (az + bz) / 2);
      put(glass, pg);
      collide(Math.min(ax, bx) - 0.3, Math.max(ax, bx) + 0.3, Math.min(az, bz) - 0.3, Math.max(az, bz) + 0.3, GY, GY + 2.6);
    }
    // A sign at the foot: SKY LIFT, with an arrow up.
    const lt = tex(signTex([{ text: "▲ SKY LIFT", size: 110, color: "#ffffff" }, { text: "stand on the light", size: 56, color: "#bff8f6", weight: 600 }], "#5a33c8", 1024, 256));
    const lm = new THREE.Mesh(geo(new THREE.PlaneGeometry(6, 1.5)), mat(new THREE.MeshStandardMaterial({ map: lt, emissive: 0xffffff, emissiveMap: lt, emissiveIntensity: 0.4, side: THREE.DoubleSide })));
    lm.position.set(x, DECK + 5.4, LIFT.z + R + 0.3);
    group.add(lm);
    // The car: a disc and a halo that ride with you.
    liftCar = new THREE.Group();
    const disc = new THREE.Mesh(geo(new THREE.CylinderGeometry(LIFT.r + 0.4, LIFT.r + 0.4, 0.18, 28)), M.chrome);
    disc.position.y = -0.1;
    const halo = new THREE.Mesh(geo(new THREE.TorusGeometry(LIFT.r + 0.5, 0.1, 6, 28).rotateX(Math.PI / 2)), glowTeal);
    halo.position.y = 0.05;
    liftCar.add(disc, halo);
    liftCar.position.set(x, DECK, LIFT.z);
    liftCar.visible = false;
    group.add(liftCar);

    // Forecourt.
    const F = { x0: -128, x1: -68, z0: TERM.zFront };
    // Paving by the doors, then lawns either side of a broad path.
    flat(M.paver, F.x0, F.x1, F.z0, -404, GY + 0.03, 0);
    flat(M.paver, x - 6, x + 6, -404, ISLE.z1 - 0.6, GY + 0.03);
    // A pond with a fountain jet on each lawn.
    for (const sx of [-1, 1]) {
      const pg = new THREE.CylinderGeometry(6, 6, 0.4, low ? 20 : 36);
      pg.translate(x + sx * 24, GY + 0.1, -385);
      put(M.white, pg);
      const wg = new THREE.CircleGeometry(5.5, low ? 20 : 36);
      wg.rotateX(-Math.PI / 2);
      wg.translate(x + sx * 24, GY + 0.32, -385);
      put(M.teal, wg);
      cyl(glowWhite, x + sx * 24, -385, GY + 0.3, GY + 2.6, 0.12, 8, 0.3);
      collide(x + sx * 24 - 5, x + sx * 24 + 5, -390, -380, GY, GY + 0.4);
    }
    // A walkway inlay from the causeway to the doors.
    flat(M.white, x - 2, x + 2, TERM.zFront, ISLE.z1 + 1, GY + 0.05);
    // Planters with trees down both sides.
    for (const sx of [-1, 1]) {
      for (let z = -374; z > TERM.zFront + 10; z -= 17) {
        const px = x + sx * 11;
        box(M.seawall, px - 1.6, px + 1.6, GY, GY + 0.7, z - 1.6, z + 1.6);
        collide(px - 1.6, px + 1.6, z - 1.6, z + 1.6, GY, GY + 0.7);
        cyl(M.trunk, px, z, GY + 0.7, GY + 3.6, 0.18, 6);
        const crown = new THREE.IcosahedronGeometry(1.7, 0);
        crown.scale(1, 1.15, 1);
        crown.translate(px, GY + 4.6, z);
        put(M.leaf, crown);
      }
    }
    // Flag poles.
    for (let i = 0; i < 3; i++) {
      cyl(M.chrome, -76 + i * 2.6, -384, GY, GY + 11, 0.09, 8);
      const fl = new THREE.BoxGeometry(2.2, 1.3, 0.04);
      fl.translate(-76 + i * 2.6 + 1.15, GY + 10.2, -384);
      put([M.purple, M.teal, M.white][i], fl);
    }
    // The big sign over the forecourt: a purple arch with lit letters.
    const arch = new THREE.TorusGeometry(10, 0.55, 8, low ? 24 : 48, Math.PI);
    arch.translate(x, GY, ISLE.z1 - 3);
    put(M.purple, arch);
    const sTex = tex(
      canvasTex(1024, 192, (c) => {
        c.clearRect(0, 0, 1024, 192);
        c.font = `900 120px ${SANS}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.shadowColor = "rgba(80,240,240,0.9)";
        c.shadowBlur = 20;
        c.fillStyle = "#ffffff";
        c.fillText("✦ VIBE AIRPORT", 512, 100);
      }),
    );
    const sMat = mat(new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const sg = new THREE.PlaneGeometry(15, 2.8);
    const sm = new THREE.Mesh(geo(sg), sMat);
    sm.position.set(x, GY + 7.6, ISLE.z1 - 3);
    group.add(sm);
  }

  // ---- The terminal ----------------------------------------------------------------------
  const boardTexs: THREE.CanvasTexture[] = [];
  let scannerLamp: THREE.Mesh;
  let xrayTex: THREE.CanvasTexture;
  let xrayCanvas: HTMLCanvasElement;
  {
    const T = TERM;
    const H = T.h;
    const top = GY + H;
    flat(M.floor, T.x0, T.x1, T.zBack, T.zFront, GY + 0.04, 0);
    // A purple carpet airside.
    flat(M.strap, -112, -96, -498, -474, GY + 0.06);
    // Columns and the glass skin.
    const mullX = (x0: number, x1: number, z: number, step = 3) => {
      for (let x = x0; x <= x1 + 0.01; x += step) box(M.mullion, x - 0.08, x + 0.08, GY, top, z - 0.08, z + 0.08);
      box(M.mullion, x0, x1, top - 0.25, top, z - 0.1, z + 0.1);
      box(M.mullion, x0, x1, GY + 3.2, GY + 3.35, z - 0.06, z + 0.06);
    };
    const mullZ = (z0: number, z1: number, x: number, step = 3) => {
      for (let z = z0; z <= z1 + 0.01; z += step) box(M.mullion, x - 0.08, x + 0.08, GY, top, z - 0.08, z + 0.08);
      box(M.mullion, x - 0.1, x + 0.1, top - 0.25, top, z0, z1);
      box(M.mullion, x - 0.06, x + 0.06, GY + 3.2, GY + 3.35, z0, z1);
    };
    const pane = (a: [number, number], b: [number, number], y0 = GY, y1 = top) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = new THREE.PlaneGeometry(len, y1 - y0);
      g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
      g.translate((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2);
      put(glass, g);
    };
    // West (apron) wall: all glass.
    pane([T.x0, T.zBack], [T.x0, T.zFront]);
    mullZ(T.zBack, T.zFront, T.x0);
    collide(T.x0 - 0.3, T.x0 + 0.1, T.zBack, T.zFront, GY, top);
    // East wall: solid below, glass above.
    box(M.wall, T.x1 - 0.3, T.x1 + 0.1, GY, GY + 3.3, T.zBack, T.zFront);
    pane([T.x1, T.zBack], [T.x1, T.zFront], GY + 3.3, top);
    mullZ(T.zBack, T.zFront, T.x1, 6);
    collide(T.x1 - 0.3, T.x1 + 0.1, T.zBack, T.zFront, GY, top);
    // North wall.
    box(M.wall, T.x0, T.x1, GY, top, T.zBack - 0.3, T.zBack);
    collide(T.x0, T.x1, T.zBack - 0.3, T.zBack, GY, top);
    // Front: glass with the doors.
    pane([T.x0, T.zFront], [DOORS.x0, T.zFront]);
    pane([DOORS.x1, T.zFront], [T.x1, T.zFront]);
    pane([DOORS.x0, T.zFront], [DOORS.x1, T.zFront], GY + 3.3, top);
    mullX(T.x0, T.x1, T.zFront);
    collide(T.x0, DOORS.x0, T.zFront - 0.1, T.zFront + 0.3, GY, top);
    collide(DOORS.x1, T.x1, T.zFront - 0.1, T.zFront + 0.3, GY, top);
    box(M.chrome, DOORS.x0, DOORS.x1, GY + 3.0, GY + 3.3, T.zFront - 0.2, T.zFront + 0.2);
    // The roof: a long wave, rising toward the apron like a wing.
    {
      const W = T.x1 - T.x0 + 8;
      const D = T.zFront - T.zBack + 10;
      const g = new THREE.BoxGeometry(W, 0.6, D, 24, 1, 32);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / W + 0.5; // 0 at the apron side
        const v = p.getZ(i) / D + 0.5;
        p.setY(i, p.getY(i) + (1 - u) * 2.2 + Math.sin(v * Math.PI * 2) * 0.6);
      }
      g.computeVertexNormals();
      g.translate((T.x0 + T.x1) / 2 - 1, top + 0.3, (T.zFront + T.zBack) / 2);
      put(M.roof, g);
      collide(T.x0 - 5, T.x1 + 4, T.zBack - 5, T.zFront + 5, top, top + 1.5);
      // Warm timber soffit just under it.
      flat(M.roofUnder, T.x0, T.x1, T.zBack, T.zFront, top - 0.02);
      // Skylight strips.
      for (let z = T.zBack + 6; z < T.zFront - 3; z += 10) flat(glowWhite, T.x0 + 4, T.x1 - 4, z - 0.4, z + 0.4, top - 0.05);
      // The soffit faces down: flip those quads.
    }
    // Partitions.
    const wallH = GY + 3.2;
    const partition = (z: number, gaps: Array<[number, number]>, m: THREE.Material) => {
      let x: number = T.x0;
      const segs: Array<[number, number]> = [];
      for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) {
        if (a > x) segs.push([x, a]);
        x = b;
      }
      if (x < T.x1) segs.push([x, T.x1]);
      for (const [a, b] of segs) {
        box(m, a, b, GY, wallH, z - 0.2, z + 0.2);
        collide(a, b, z - 0.25, z + 0.25, GY, wallH);
      }
    };
    partition(T.zSecA, [[QUEUE_IN.x0, QUEUE_IN.x1], [-88, -83]], M.wall);
    partition(T.zSecB, [[SCANNER.x0, SCANNER.x1]], M.wall);
    // Purple trim on the partitions.
    box(M.purple, T.x0, T.x1, wallH, wallH + 0.25, T.zSecA - 0.22, T.zSecA + 0.22);
    box(M.purple, T.x0, T.x1, wallH, wallH + 0.25, T.zSecB - 0.22, T.zSecB + 0.22);
    // The priority lane that has been closed since forever: a chain across it.
    {
      cyl(M.chrome, -87.6, T.zSecA, GY, GY + 1.0, 0.07, 8);
      cyl(M.chrome, -83.4, T.zSecA, GY, GY + 1.0, 0.07, 8);
      const chain = new THREE.TorusGeometry(2.1, 0.04, 4, 16, Math.PI);
      chain.rotateZ(Math.PI);
      chain.translate(-85.5, GY + 0.95, T.zSecA);
      put(M.gold, chain);
      collide(-88, -83, T.zSecA - 0.25, T.zSecA + 0.25, GY, GY + 1.6);
      const t = tex(signTex([{ text: "✓ VIBE PRIORITY", size: 64, color: "#ffd84a" }, { text: "CLOSED SINCE 1997", size: 44, color: "#ffffff" }], "#2a1f6b", 512, 192));
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.6, 1.0)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 })));
      m.position.set(-85.5, GY + 2.3, T.zSecA + 0.23);
      group.add(m);
    }
    // The queue: stanchions and straps, a short zigzag (you can always jump it).
    {
      const rows: Array<[number, number, number]> = [
        [-442.5, -113.5, -99],
        [-447, -109, -95],
        [-451.5, -113.5, -99],
      ];
      const post = (x: number, z: number) => {
        cyl(M.chrome, x, z, GY, GY + 1.0, 0.05, 8);
        cyl(M.chrome, x, z, GY, GY + 0.04, 0.22, 10);
        cyl(M.chrome, x, z, GY + 0.98, GY + 1.04, 0.07, 8);
      };
      for (const [z, a, b] of rows) {
        for (let x = a; x <= b + 0.01; x += (b - a) / 4) post(x, z);
        box(M.strap, a, b, GY + 0.86, GY + 0.95, z - 0.03, z + 0.03);
        collide(a, b, z - 0.15, z + 0.15, GY, GY + 1.0);
      }
      // East edge of the maze.
      for (let z = T.zSecA - 0.5; z >= -452; z -= (452 - 438.5) / 4) post(-95, z);
      box(M.strap, -95.03, -94.97, GY + 0.86, GY + 0.95, -452, T.zSecA - 0.5);
      collide(-95.15, -94.85, -452, T.zSecA - 0.3, GY, GY + 1.0);
      // A sign at the start.
      const t = tex(signTex([{ text: "SECURITY", size: 84, color: "#ffffff" }, { text: "queue time: yes", size: 44, color: "#bfe6ff", weight: 600 }], "#6a3fd8", 512, 192));
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(3.2, 1.2)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 })));
      m.position.set((QUEUE_IN.x0 + QUEUE_IN.x1) / 2, GY + 2.5, T.zSecA + 0.23);
      group.add(m);
    }
    // The walk-through scanner, the belt and the X-ray screen.
    {
      const { x0, x1, z } = SCANNER;
      box(M.dark, x0 - 0.3, x0, GY, GY + 2.6, z - 0.5, z + 0.5);
      box(M.dark, x1, x1 + 0.3, GY, GY + 2.6, z - 0.5, z + 0.5);
      box(M.dark, x0 - 0.3, x1 + 0.3, GY + 2.6, GY + 3.0, z - 0.5, z + 0.5);
      box(M.teal, x0 - 0.32, x0 - 0.28, GY + 0.3, GY + 2.4, z - 0.45, z + 0.45);
      box(M.teal, x1 + 0.28, x1 + 0.32, GY + 0.3, GY + 2.4, z - 0.45, z + 0.45);
      scannerLamp = new THREE.Mesh(geo(new THREE.BoxGeometry(1.2, 0.18, 0.3)), mat(new THREE.MeshBasicMaterial({ color: 0x3cff7a })));
      scannerLamp.position.set((x0 + x1) / 2, GY + 3.1, z + 0.35);
      group.add(scannerLamp);
      // The belt runs through the wall beside the arch.
      const bx0 = -88.4;
      const bx1 = -85.4;
      box(M.dark, bx0, bx1, GY, GY + 0.85, z + 6, z - 5);
      box(M.rubber, bx0 + 0.15, bx1 - 0.15, GY + 0.85, GY + 0.9, z + 6, z - 5);
      collide(bx0, bx1, z - 5, z + 6, GY, GY + 0.9);
      // The X-ray tunnel.
      box(M.white, bx0 - 0.1, bx1 + 0.1, GY + 0.85, GY + 2.0, z + 1.4, z - 1.4);
      box(M.purple, bx0 - 0.12, bx1 + 0.12, GY + 1.8, GY + 2.0, z + 1.42, z - 1.42);
      // Grey trays on the belt.
      for (const tz of [z + 4.8, z + 3.2, z - 2.6, z - 4.2]) box(M.seawall, bx0 + 0.4, bx1 - 0.4, GY + 0.9, GY + 1.02, tz - 0.55, tz + 0.55);
      // A boot and a rubber duck in the trays.
      box(M.dark, -87.4, -86.6, GY + 1.02, GY + 1.3, z + 4.6, z + 5.2);
      {
        const duck = new THREE.SphereGeometry(0.22, 10, 8);
        duck.translate(-86.9, GY + 1.25, z - 2.6);
        put(M.paint, duck);
        const head = new THREE.SphereGeometry(0.14, 10, 8);
        head.translate(-86.9, GY + 1.5, z - 2.45);
        put(M.paint, head);
      }
      // The X-ray screen, on a stand facing the queue.
      xrayCanvas = document.createElement("canvas");
      xrayCanvas.width = 512;
      xrayCanvas.height = 320;
      xrayTex = tex(new THREE.CanvasTexture(xrayCanvas));
      xrayTex.colorSpace = THREE.SRGBColorSpace;
      drawXray(xrayCanvas, null);
      xrayTex.needsUpdate = true;
      const scr = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.0, 1.25)), mat(new THREE.MeshBasicMaterial({ map: xrayTex })));
      scr.position.set(-84.6, GY + 2.2, z + 2.4);
      scr.rotation.y = -Math.PI / 2 + 0.5;
      group.add(scr);
      box(M.dark, -84.9, -84.3, GY, GY + 1.5, z + 2.1, z + 2.7);
      // Officer Beepo, a security robot who has seen everything.
      {
        const bx = -91;
        const bz = z + 2.2;
        cyl(M.white, bx, bz, GY, GY + 1.1, 0.42, 14, 0.36);
        const head = new THREE.SphereGeometry(0.36, 14, 10);
        head.translate(bx, GY + 1.45, bz);
        put(M.white, head);
        box(glowAmber, bx - 0.26, bx + 0.26, GY + 1.42, GY + 1.56, bz - 0.36, bz - 0.28);
        cyl(M.dark, bx, bz, GY + 1.75, GY + 1.95, 0.32, 14, 0.36);
        cyl(M.dark, bx, bz, GY + 1.7, GY + 1.76, 0.48, 14);
        box(M.gold, bx - 0.1, bx + 0.1, GY + 0.85, GY + 1.0, bz - 0.44, bz - 0.4);
        collide(bx - 0.45, bx + 0.45, bz - 0.45, bz + 0.45, GY, GY + 1.9);
        const t = tex(signTex([{ text: "OFFICER BEEPO", size: 54, color: "#ffffff" }, { text: "has seen it all", size: 34, color: "#ffd84a", weight: 600 }], "#1e2128", 512, 160));
        const tag = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.4, 0.44)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 })));
        tag.position.set(bx, GY + 2.4, bz - 0.05);
        tag.rotation.y = Math.PI;
        group.add(tag);
      }
      // The confiscated-items case.
      {
        const cx = -86;
        const cz = -444;
        box(M.wood, cx - 2.2, cx + 2.2, GY, GY + 0.9, cz - 0.8, cz + 0.8);
        collide(cx - 2.2, cx + 2.2, cz - 0.8, cz + 0.8, GY, GY + 2.0);
        const gl = new THREE.BoxGeometry(4.3, 1.1, 1.5);
        gl.translate(cx, GY + 1.45, cz);
        put(glass, gl);
        // A tiny cannon.
        const barrel = new THREE.CylinderGeometry(0.12, 0.16, 0.9, 12);
        barrel.rotateZ(Math.PI / 2 - 0.3);
        barrel.translate(cx - 1.4, GY + 1.25, cz);
        put(M.dark, barrel);
        for (const s of [-1, 1]) {
          const w = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12);
          w.rotateX(Math.PI / 2);
          w.translate(cx - 1.5, GY + 1.06, cz + s * 0.18);
          put(M.wood, w);
        }
        // A snowball, a pineapple and a very large wrench.
        const sb = new THREE.IcosahedronGeometry(0.2, 1);
        sb.translate(cx - 0.6, GY + 1.1, cz);
        put(M.white, sb);
        const pa = new THREE.SphereGeometry(0.2, 10, 8);
        pa.scale(1, 1.35, 1);
        pa.translate(cx + 0.1, GY + 1.17, cz);
        put(M.paint, pa);
        const crown = new THREE.ConeGeometry(0.12, 0.3, 6);
        crown.translate(cx + 0.1, GY + 1.55, cz);
        put(M.leaf, crown);
        box(M.chrome, cx + 0.7, cx + 1.9, GY + 0.95, GY + 1.05, cz - 0.08, cz + 0.08);
        box(M.chrome, cx + 1.8, cx + 2.0, GY + 0.95, GY + 1.25, cz - 0.15, cz + 0.15);
        const t = tex(signTex([{ text: "CONFISCATED TODAY", size: 70, color: "#ffffff" }, { text: "1 cannon · 1 snowball · 1 pineapple · 1 big wrench", size: 34, color: "#ffd84a", weight: 600 }], "#b3261e", 1024, 200));
        const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(4.2, 0.82)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 })));
        m.position.set(cx, GY + 0.5, cz + 0.81);
        group.add(m);
      }
    }
    // Check-in desks along the east wall, landside.
    {
      for (let i = 0; i < 3; i++) {
        const z = T.zFront - 5 - i * 4.5;
        box(M.white, -87.5, -85.5, GY, GY + 1.1, z - 1.6, z + 1.6);
        box(M.purple, -87.55, -87.45, GY + 0.15, GY + 1.0, z - 1.6, z + 1.6);
        box(M.dark, -86, -85.2, GY + 1.1, GY + 1.6, z - 0.4, z + 0.4);
        collide(-87.5, -85.5, z - 1.6, z + 1.6, GY, GY + 1.1);
      }
      const t = tex(signTex([{ text: "✦ VIBE AIR", size: 120, color: "#ffffff" }, { text: "tickets · check-in · good vibes", size: 46, color: "#bff6f2", weight: 600 }], "#4b2bb0", 1024, 256));
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(10, 2.5)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55 })));
      m.position.set(T.x1 - 0.35, GY + 4.6, T.zFront - 10);
      m.rotation.y = -Math.PI / 2;
      group.add(m);
    }
    // Benches landside.
    for (const z of [-424, -431]) {
      box(M.chrome, -110, -100, GY + 0.42, GY + 0.5, z - 0.35, z + 0.35);
      box(M.seat, -110, -100, GY + 0.5, GY + 0.62, z - 0.3, z + 0.3);
      for (const x of [-109.5, -100.5]) box(M.chrome, x - 0.05, x + 0.05, GY, GY + 0.45, z - 0.3, z + 0.3);
    }
    // Duty free, airside east.
    {
      const x0 = -92;
      const z0 = -459.5;
      const z1 = -475;
      void x0;
      // Shelves along the east wall with colourful boxes.
      const colors = [M.purple, M.teal, M.paint, M.choc, M.gold, M.seat];
      for (let s = 0; s < 3; s++) {
        const y = GY + 0.4 + s * 0.75;
        box(M.wood, -83.2, -82.4, y, y + 0.06, z1, z0);
        for (let i = 0; i < 18; i++) {
          const z = z0 - 0.6 - i * 0.85;
          const h = 0.3 + ((i * 7 + s * 3) % 4) * 0.08;
          box(colors[(i + s * 2) % colors.length], -83.1, -82.6, y + 0.06, y + 0.06 + h, z - 0.3, z + 0.3);
        }
      }
      collide(-83.4, -82, z1, z0, GY, GY + 2.6);
      // The counter.
      box(M.white, DUTY_FREE_AT.x - 0.5, DUTY_FREE_AT.x + 1.2, GY, GY + 1.05, DUTY_FREE_AT.z - 2.5, DUTY_FREE_AT.z + 2.5);
      box(M.gold, DUTY_FREE_AT.x - 0.52, DUTY_FREE_AT.x - 0.48, GY + 0.2, GY + 0.9, DUTY_FREE_AT.z - 2.5, DUTY_FREE_AT.z + 2.5);
      collide(DUTY_FREE_AT.x - 0.5, DUTY_FREE_AT.x + 1.2, DUTY_FREE_AT.z - 2.5, DUTY_FREE_AT.z + 2.5, GY, GY + 1.05);
      // The giant chocolate bar on its plinth: a triangular prism, obviously.
      box(M.white, -90.6, -88.6, GY, GY + 0.8, -472.5, -470.5);
      const bar = new THREE.CylinderGeometry(0.55, 0.55, 3.2, 3);
      bar.rotateZ(Math.PI / 2);
      bar.rotateX(Math.PI / 6);
      bar.translate(-89.6, GY + 1.3, -471.5);
      put(M.choc, bar);
      const wrap = new THREE.CylinderGeometry(0.57, 0.57, 1.4, 3);
      wrap.rotateZ(Math.PI / 2);
      wrap.rotateX(Math.PI / 6);
      wrap.translate(-89.0, GY + 1.3, -471.5);
      put(M.gold, wrap);
      collide(-90.6, -88.6, -472.5, -470.5, GY, GY + 1.9);
      const t = tex(signTex([{ text: "DUTY FREE ✦", size: 110, color: "#ffd84a" }, { text: "giant chocolate · perfume · balloons", size: 44, color: "#ffffff", weight: 600 }], "#1e2128", 1024, 256));
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(6, 1.5)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55 })));
      m.position.set(-86.5, GY + 3.6, z0 - 0.3);
      m.rotation.y = Math.PI;
      group.add(m);
    }
    // Gate 1: the desk, rows of seats, and a sign.
    {
      const { x, z } = GATE_DESK;
      box(M.white, x - 0.8, x + 0.8, GY, GY + 1.1, z - 2, z + 2);
      box(M.teal, x + 0.78, x + 0.82, GY + 0.15, GY + 1.0, z - 2, z + 2);
      collide(x - 0.8, x + 0.8, z - 2, z + 2, GY, GY + 1.1);
      const t = tex(signTex([{ text: "GATE 1", size: 120, color: "#ffffff" }, { text: "VIBE AIR · ALL DESTINATIONS", size: 44, color: "#bff6f2", weight: 600 }], "#4b2bb0", 1024, 256));
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(5, 1.25)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55 })));
      m.position.set(x + 0.2, GY + 3.6, z);
      m.rotation.y = Math.PI / 2;
      group.add(m);
      for (let r = 0; r < 4; r++) {
        const sz = -476 - r * 5.5;
        if (Math.abs(sz - z) < 3) continue;
        for (let c = 0; c < 2; c++) {
          const x0 = -104 + c * 8;
          box(M.chrome, x0, x0 + 6.5, GY + 0.4, GY + 0.45, sz - 0.3, sz + 0.3);
          for (let k = 0; k < 6; k++) {
            const sx = x0 + 0.55 + k * 1.08;
            box(M.seat, sx - 0.45, sx + 0.45, GY + 0.45, GY + 0.55, sz - 0.28, sz + 0.28);
            box(M.seat, sx - 0.45, sx + 0.45, GY + 0.55, GY + 1.1, sz + 0.24, sz + 0.32);
          }
        }
      }
      // A gate agent robot behind the desk.
      cyl(M.white, x - 1.6, z, GY, GY + 1.0, 0.35, 12, 0.3);
      const hd = new THREE.SphereGeometry(0.3, 12, 10);
      hd.translate(x - 1.6, GY + 1.3, z);
      put(M.white, hd);
      box(glowBlue, x - 1.33, x - 1.27, GY + 1.25, GY + 1.37, z - 0.22, z + 0.22);
      // The jet bridge out to Gate 1's door.
      const jz = GATE_PLANE.z + 2;
      const jx0 = TERM.x0;
      const jx1 = GATE_PLANE.x + 9.4 + 2.4;
      box(M.white, jx1, jx0, GY + 1.6, GY + 4.4, jz - 1.4, jz + 1.4);
      box(M.purple, jx1, jx0, GY + 3.6, GY + 3.9, jz - 1.45, jz + 1.45);
      box(M.dark, jx1 - 0.4, jx1, GY + 1.6, GY + 4.6, jz - 1.8, jz + 1.8);
      cyl(M.chrome, jx1 + 2.5, jz, GY, GY + 1.6, 0.25, 8);
      box(M.rubber, jx1 + 1.8, jx1 + 3.2, GY, GY + 0.6, jz - 1.2, jz + 1.2);
      collide(jx1, jx0, jz - 1.4, jz + 1.4, GY + 1.6, GY + 4.4);
    }
    // The departures boards: one hung in the hall, one over the front doors.
    const bTex = tex(new THREE.CanvasTexture(document.createElement("canvas")));
    (bTex.image as HTMLCanvasElement).width = 1024;
    (bTex.image as HTMLCanvasElement).height = 512;
    bTex.colorSpace = THREE.SRGBColorSpace;
    boardTexs.push(bTex);
    const bMat = mat(new THREE.MeshBasicMaterial({ map: bTex }));
    for (const [x, y, z, ry, w] of [
      [-98, GY + 6.0, T.zSecA + 0.4, 0, 9],
      [-98, GY + 5.9, T.zFront + 0.35, 0, 9],
    ] as Array<[number, number, number, number, number]>) {
      const frame = new THREE.BoxGeometry(w + 0.4, w / 2 + 0.4, 0.3);
      frame.translate(x, y, z - 0.2);
      put(M.dark, frame);
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, w / 2)), bMat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      group.add(m);
      for (const s of [-1, 1]) box(M.chrome, x + s * (w / 2 - 0.5) - 0.03, x + s * (w / 2 - 0.5) + 0.03, y + w / 4, GY + TERM.h, z - 0.23, z - 0.17);
    }
    // A lit sign on the front of the roof.
    const ft = tex(
      canvasTex(1024, 160, (c) => {
        c.clearRect(0, 0, 1024, 160);
        c.font = `900 110px ${SANS}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = 14;
        c.strokeStyle = "#2a1f6b";
        c.strokeText("TERMINAL 1", 512, 84);
        c.fillStyle = "#ffffff";
        c.fillText("TERMINAL 1", 512, 84);
      }),
    );
    const fm = new THREE.Mesh(geo(new THREE.PlaneGeometry(12, 1.9)), mat(new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false })));
    fm.position.set(-98, GY + TERM.h + 2.4, T.zFront + 5.4);
    group.add(fm);
  }

  // ---- The control tower ----------------------------------------------------------------
  let beacon: THREE.Mesh;
  {
    const { x, z, h } = TOWER;
    cyl(M.tower, x, z, GY, GY + h - 6, 3.2, 16, 2.2);
    for (let y = GY + 6; y < GY + h - 8; y += 6) cyl(M.purple, x, z, y, y + 0.4, 2.6 - (y - GY) * 0.012, 16);
    // Cab: wider, glazed, leaning out.
    cyl(M.dark, x, z, GY + h - 6, GY + h - 5.4, 4.4, 8);
    const cab = new THREE.CylinderGeometry(4.8, 4.0, 4.2, 8, 1, true);
    cab.translate(x, GY + h - 3.3, z);
    put(cabGlass, cab);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      box(M.dark, x + Math.cos(a) * 4.4 - 0.08, x + Math.cos(a) * 4.4 + 0.08, GY + h - 5.4, GY + h - 1.2, z + Math.sin(a) * 4.4 - 0.08, z + Math.sin(a) * 4.4 + 0.08);
    }
    cyl(M.tower, x, z, GY + h - 1.2, GY + h - 0.4, 5.2, 8);
    cyl(M.dark, x, z, GY + h - 0.4, GY + h + 6, 0.12, 6);
    box(M.dark, x - 1.8, x + 1.8, GY + h + 1.4, GY + h + 1.6, z - 0.1, z + 0.1);
    beacon = new THREE.Mesh(geo(new THREE.SphereGeometry(0.4, 10, 8)), glowRed);
    beacon.position.set(x, GY + h + 6.3, z);
    group.add(beacon);
    collide(x - 3, x + 3, z - 3, z + 3, GY, GY + h);
    const t = tex(signTex([{ text: "VIBE TOWER", size: 96, color: "#4b2bb0" }], "#f4f6f8", 1024, 160));
    const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(6, 0.95)), mat(new THREE.MeshStandardMaterial({ map: t })));
    m.position.set(x, GY + h - 7.5, z + 3.0);
    group.add(m);
  }

  // ---- A hangar north of the apron, and a windsock by the runway --------------------------
  let sock: THREE.Group;
  {
    const hx = -90;
    const hz = -538;
    const half = new THREE.CylinderGeometry(16, 16, 36, low ? 16 : 28, 1, true, -Math.PI / 2, Math.PI);
    half.rotateX(Math.PI / 2);
    half.rotateZ(0);
    half.translate(hx, GY, hz);
    // Flip it so the arch faces up.
    const p = half.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, GY + Math.abs(p.getY(i) - GY));
    half.computeVertexNormals();
    put(M.seawall, half);
    const backWall = new THREE.CircleGeometry(16, low ? 16 : 28, 0, Math.PI);
    backWall.translate(hx, GY, hz - 18);
    put(M.wall, backWall);
    collide(hx - 16, hx + 16, hz - 18, hz + 18, GY, GY + 16);
    const t = tex(signTex([{ text: "VIBE AIR HANGAR", size: 96, color: "#ffffff" }], "#6a3fd8", 1024, 160));
    const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(14, 2.2)), mat(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 })));
    m.position.set(hx, GY + 13.2, hz + 18.1);
    group.add(m);
    const door = new THREE.CircleGeometry(15.6, low ? 16 : 28, 0, Math.PI);
    door.translate(hx, GY, hz + 17.9);
    put(M.dark, door);

    sock = new THREE.Group();
    sock.position.set(RUNWAY.x - RUNWAY.half - 4, GY, -470);
    group.add(sock);
    const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.08, 0.1, 6, 6)), M.white);
    pole.position.y = 3;
    sock.add(pole);
    const cone = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.25, 0.55, 2.6, 10, 1, true).rotateZ(Math.PI / 2).translate(1.3, 0, 0)), mat(new THREE.MeshStandardMaterial({ color: 0xff7a1e, side: THREE.DoubleSide, roughness: 0.8 })));
    cone.position.y = 5.8;
    sock.add(cone);
  }

  // ---- Merge the buckets -------------------------------------------------------------------
  for (const [m, list] of buckets) {
    const g = geo(mergeGeometries(list));
    list.forEach((x) => x.dispose());
    const mesh = new THREE.Mesh(g, m);
    const lit = m instanceof THREE.MeshStandardMaterial && !(m as THREE.MeshStandardMaterial).transparent;
    mesh.castShadow = lit && m !== M.grass && m !== M.apron && m !== M.asphalt && m !== M.paint && m !== M.floor && m !== M.paver;
    mesh.receiveShadow = lit;
    mesh.userData.alwaysDraw = true;
    if (m === glass) mesh.renderOrder = 2;
    group.add(mesh);
  }
  // Soffit and skylights face up as built; turn the soffit to face down by drawing both sides.
  M.roofUnder.side = THREE.DoubleSide;
  glowWhite.side = THREE.DoubleSide;

  // ---- The planes ----------------------------------------------------------------------------
  const kit = buildPlaneKit({ lowDetail: low });
  const mine: VibePlane = kit.make();
  const show: VibePlane = kit.make();
  const parked: VibePlane = kit.make();
  group.add(mine.group, show.group, parked.group);
  for (const p of [mine, show, parked]) p.group.rotation.order = "YXZ";
  parked.group.position.set(GATE2_PLANE.x, GY, GATE2_PLANE.z);
  parked.group.rotation.y = Math.PI / 2;
  const restMine = () => {
    mine.group.position.set(GATE_PLANE.x, GY, GATE_PLANE.z);
    mine.group.rotation.set(0, Math.PI / 2, 0);
    mine.setGear(true);
  };
  restMine();

  // ---- The departures board ------------------------------------------------------------------
  let boardSlot = -1;
  const drawBoard = (ms: number) => {
    const slot = Math.floor(ms / 20000);
    if (slot === boardSlot) return;
    boardSlot = slot;
    const c = boardTexs[0].image as HTMLCanvasElement;
    const x = c.getContext("2d")!;
    x.fillStyle = "#0b1020";
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#4b2bb0";
    x.fillRect(0, 0, c.width, 64);
    x.font = `900 40px ${SANS}`;
    x.fillStyle = "#ffffff";
    x.textBaseline = "middle";
    x.textAlign = "left";
    x.fillText("✈  DEPARTURES", 24, 34);
    x.textAlign = "right";
    const d = new Date(ms);
    x.fillText(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, c.width - 24, 34);
    x.textAlign = "left";
    x.font = `700 20px ${SANS}`;
    x.fillStyle = "#8fa3c8";
    const cols = [24, 130, 260, 640, 720];
    ["TIME", "FLIGHT", "DESTINATION", "GATE", "STATUS"].forEach((h, i) => x.fillText(h, cols[i], 86));
    const rows = boardRows(ms, 8);
    rows.forEach((r, i) => {
      const y = 126 + i * 48;
      x.fillStyle = i % 2 ? "#10172c" : "#0d1326";
      x.fillRect(0, y - 22, c.width, 46);
      x.font = `700 30px "Courier New", monospace`;
      x.fillStyle = "#ffcf4a";
      x.fillText(r.time, cols[0], y);
      x.fillText(r.flight, cols[1], y);
      x.fillText(r.dest, cols[2], y);
      x.fillText(r.gate, cols[3] + 14, y);
      const hot = /BOARDING|LAST/.test(r.status);
      const bad = /DELAYED|NAPPING|CHANGE/.test(r.status);
      x.fillStyle = hot ? "#5dffa0" : bad ? "#ff7a6a" : "#ffffff";
      x.font = `700 24px ${SANS}`;
      x.fillText(r.status, cols[4], y);
    });
    boardTexs[0].needsUpdate = true;
  };
  drawBoard(Date.now());

  // ---- Sound: the scanner's beep -------------------------------------------------------------
  let ac: AudioContext | null = null;
  const beep = (bad: boolean) => {
    if (opts.muted?.()) return;
    try {
      if (!ac) ac = new AudioContext();
      const t0 = ac.currentTime;
      for (let i = 0; i < (bad ? 3 : 2); i++) {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = bad ? "square" : "sine";
        o.frequency.value = bad ? 880 : 1320 - i * 260;
        g.gain.setValueAtTime(0, t0 + i * 0.22);
        g.gain.linearRampToValueAtTime(bad ? 0.06 : 0.08, t0 + i * 0.22 + 0.01);
        g.gain.linearRampToValueAtTime(0, t0 + i * 0.22 + 0.17);
        o.connect(g).connect(ac.destination);
        o.start(t0 + i * 0.22);
        o.stop(t0 + i * 0.22 + 0.2);
      }
    } catch {
      /* no audio, no beep */
    }
  };

  // ---- State -----------------------------------------------------------------------------------
  let cleared = false;
  let scans = 0;
  let lampT = 0;
  let lampBad = false;
  let ticket: { dest: number; cargo: boolean } | null = null;
  let flight: { plan: FlightPlan; t: number; cargo: boolean; dest: number; tookOff: boolean } | null = null;
  const pending: AirportEvent[] = [];
  const prev = new THREE.Vector3(1e9, 0, 0);
  const pos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const lock = new THREE.Vector3();
  const showPos = new THREE.Vector3();
  const showFwd = new THREE.Vector3();
  let clock = 0;
  // The Sky Lift: -1 when parked, else seconds into a ride.
  let liftT = -1;
  let liftUp = true;
  let liftArmed = true;
  let liftWait = 0;
  let shuttleAt: number | null = null;
  const seed = Math.floor(Math.random() * 1000);

  const inTerminal = (p: THREE.Vector3) => p.x > TERM.x0 && p.x < TERM.x1 && p.z > TERM.zBack && p.z < TERM.zFront && p.y > GY - 1 && p.y < GY + TERM.h;
  const airside = (p: THREE.Vector3) => inTerminal(p) && p.z < TERM.zSecB;
  const near = (p: THREE.Vector3, x: number, z: number, r: number) => Math.hypot(p.x - x, p.z - z) < r && Math.abs(p.y - GY) < 2.5;
  const spotAt = (p: THREE.Vector3): AirportSpot => {
    if (flight) return null;
    if (near(p, GATE_DESK.x + 1.8, GATE_DESK.z, 2.6)) return "gate";
    if (near(p, CHECKIN.x - 2.6, CHECKIN.z - 4.5, 6.5) && inTerminal(p)) return "checkin";
    return null;
  };

  const placePlane = (pl: VibePlane, p: THREE.Vector3, f: THREE.Vector3, bank: number) => {
    pl.group.position.copy(p);
    pl.group.rotation.set(-Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)), Math.atan2(f.x, f.z), bank);
  };

  const startFlight = (dest: number, cargo: boolean) => {
    const d = DESTINATIONS[dest];
    const at = opts.where(d.key) ?? new THREE.Vector3(0, 2, 0);
    flight = { plan: planFlight(d, at), t: 0, cargo, dest, tookOff: false };
    ticket = null;
    pending.push({ type: "board", dest: d, cargo });
  };

  function drawXray(c: HTMLCanvasElement, r: ScanResult | null) {
    const x = c.getContext("2d")!;
    x.fillStyle = "#06121c";
    x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = "#1d4a66";
    x.lineWidth = 1;
    for (let i = 0; i < c.width; i += 32) {
      x.beginPath();
      x.moveTo(i, 0);
      x.lineTo(i, c.height);
      x.stroke();
    }
    x.font = `800 22px ${SANS}`;
    x.fillStyle = "#5de0ff";
    x.textAlign = "left";
    x.textBaseline = "top";
    x.fillText("X-RAY · LANE 1", 16, 12);
    if (!r) {
      x.font = `700 30px ${SANS}`;
      x.fillStyle = "#9fdcff";
      x.textAlign = "center";
      x.fillText("waiting for a bag...", c.width / 2, c.height / 2 - 14);
      return;
    }
    // A bag outline, then the list of what is in it.
    x.strokeStyle = "#7ff3ff";
    x.lineWidth = 4;
    x.strokeRect(24, 56, 200, 140);
    x.strokeRect(84, 40, 80, 18);
    x.fillStyle = "rgba(255,120,60,0.85)";
    for (let i = 0; i < Math.min(5, r.items.length + 1); i++) {
      x.beginPath();
      x.arc(70 + (i % 3) * 52, 100 + Math.floor(i / 3) * 52, 16 + (i % 2) * 8, 0, Math.PI * 2);
      x.fill();
    }
    x.textAlign = "left";
    x.fillStyle = "#ffffff";
    x.font = `800 22px ${SANS}`;
    x.fillText("FOUND:", 244, 56);
    x.font = `600 20px ${SANS}`;
    r.items.slice(0, 5).forEach((it, i) => {
      x.fillStyle = "#ffd27a";
      x.fillText("• " + it, 244, 88 + i * 28, c.width - 256);
    });
    x.fillStyle = r.extra ? "#ff7a6a" : "#5dffa0";
    x.font = `900 26px ${SANS}`;
    x.fillText(r.extra ? "EXTRA SCREENING" : "CLEARED ✓", 24, 230);
    x.font = `600 18px ${SANS}`;
    x.fillStyle = "#9fdcff";
    x.fillText("Have a vibey flight.", 24, 266);
  }

  const shot = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 55 };
  const tmp = new THREE.Vector3();
  const side = new THREE.Vector3();

  const api: Airport = {
    group,
    boxes,
    entrance: new THREE.Vector3(CAUSEWAY.x, GY + 0.3, ISLE.z1 - 8),
    spawn: new THREE.Vector3(CAUSEWAY.x, GY + 0.3, ISLE.z1 - 8),
    spawnYaw: 0,
    dutyFreeAt: new THREE.Vector3(DUTY_FREE_AT.x - 1.6, GY, DUTY_FREE_AT.z),
    update(dt, { player }) {
      clock += dt;
      const now = Date.now();
      drawBoard(now);
      beacon.visible = clock % 1.6 < 0.8;
      sock.rotation.y = -0.6 + Math.sin(clock * 0.4) * 0.15;
      sock.children[1].rotation.z = -0.15 + Math.sin(clock * 1.7) * 0.06;
      for (const p of [mine, show, parked]) p.update(clock);
      // The scanner: walking north through the arch.
      if (!flight && prev.x < 1e8) {
        const through = prev.z > SCANNER.z && player.z <= SCANNER.z && player.x > SCANNER.x0 && player.x < SCANNER.x1 && Math.abs(player.y - GY) < 2;
        if (through) {
          const r = scanFor(scans++, seed);
          cleared = true;
          lampT = 2.2;
          lampBad = r.extra || scans % 2 === 1;
          beep(lampBad);
          drawXray(xrayCanvas, r);
          xrayTex.needsUpdate = true;
          pending.push({ type: "scan", result: r });
        }
      }
      prev.copy(player);
      if (lampT > 0) {
        lampT -= dt;
        const on = lampT > 0 && Math.floor(lampT * 6) % 2 === 0;
        (scannerLamp.material as THREE.MeshBasicMaterial).color.setHex(lampT > 0 ? (lampBad ? (on ? 0xff3030 : 0x401010) : 0x3cff7a) : 0x3cff7a);
      }
      // The shuttle, hidden while a flight of yours is on the ground.
      const lap = shuttleAt ?? now / 1000;
      const vis = circuitAt(lap, showPos, showFwd);
      const busy = !!flight && flight.t < T_AIR + 8;
      show.group.visible = vis && !busy;
      if (show.group.visible) {
        placePlane(show, showPos, showFwd, circuitBank(lap));
        show.setGear(circuitGear(lap));
      }
      // The Sky Lift: stand on either pad for a moment and it carries you.
      if (!flight) {
        if (liftT >= 0) {
          liftT += dt;
          const u = smooth(0, LIFT.ride, liftT);
          const y = liftUp ? DECK + (GY - DECK) * u : GY - (GY - DECK) * u;
          liftCar.position.y = y;
          liftCar.visible = true;
          lock.set(LIFT.x, y + 0.05, LIFT.z);
          if (liftT >= LIFT.ride) {
            liftT = -1;
            liftCar.visible = false;
          }
          return lock;
        }
        const d = Math.hypot(player.x - LIFT.x, player.z - LIFT.z);
        if (d > LIFT.r + 1) liftArmed = true;
        const atFoot = Math.abs(player.y - DECK) < 1.5;
        const atTop = Math.abs(player.y - GY) < 1.5;
        if (liftArmed && d < LIFT.r && (atFoot || atTop)) {
          liftWait += dt;
          if (liftWait > 0.5) {
            liftUp = atFoot;
            liftT = 0;
            liftArmed = false;
            liftWait = 0;
            pending.push({ type: "lift", up: liftUp });
          }
        } else liftWait = 0;
        return null;
      }
      flight.t += dt;
      const f = flight;
      const t = f.t;
      if (!f.tookOff && t >= T_AIR) {
        f.tookOff = true;
        pending.push({ type: "takeoff", dest: f.plan.dest });
      }
      if (t >= f.plan.tEnd) {
        const d = f.plan.dest;
        pending.push({ type: "arrived", dest: d, at: f.plan.arrive.clone(), cargo: f.cargo });
        flight = null;
        restMine();
        return null;
      }
      planeAt(f.plan, t, pos, fwd);
      placePlane(mine, pos, fwd, bankAt(f.plan, t));
      mine.setGear(t < T_AIR + 2.5);
      lock.copy(pos);
      lock.y += BELLY_UP - 1.2;
      return lock;
    },
    events() {
      return pending.splice(0);
    },
    act(player) {
      const s = spotAt(player);
      if (!s) return null;
      if (s === "gate" && ticket) {
        if (!cleared) {
          pending.push({ type: "refused", reason: "Nice try. Security first, please: the beeping arch is just behind you." });
          return null;
        }
        startFlight(ticket.dest, ticket.cargo);
        return "board";
      }
      return "book";
    },
    book(dest, cargo, player) {
      if (flight || dest < 0 || dest >= DESTINATIONS.length) return false;
      const s = spotAt(player);
      if (s === "gate" && (cleared || airside(player))) {
        cleared = true;
        startFlight(dest, cargo);
        return true;
      }
      ticket = { dest, cargo };
      pending.push({ type: "ticket", dest: DESTINATIONS[dest], cargo });
      return true;
    },
    skip() {
      if (flight) flight.t = Math.max(flight.t, flight.plan.tEnd - 0.05);
    },
    flying: () => !!flight,
    ui(player) {
      const here = player.x > ISLE.x0 - 4 && player.x < ISLE.x1 + 4 && player.z > ISLE.z0 - 4 && player.z < CAUSEWAY.z0 + 2 && (player.z < CAUSEWAY.z1 + 10 || Math.abs(player.x - CAUSEWAY.x) < 12);
      let fl: AirportUi["flight"] = null;
      if (flight) {
        const c = captainLine(flight.plan, flight.t, flight.cargo);
        fl = {
          phase: phaseAt(flight.plan, flight.t),
          dest: flight.dest,
          cargo: flight.cargo,
          headline: c.headline,
          caption: c.caption,
          fade: smooth(flight.plan.tFade, flight.plan.tFade + 1.6, flight.t) - smooth(flight.plan.tEnd - 0.2, flight.plan.tEnd, flight.t),
        };
      }
      return { here: here || !!flight, spot: spotAt(player), cleared, ticket, flight: fl };
    },
    cameraShot() {
      if (!flight) return null;
      const f = flight;
      const t = f.t;
      const ph = phaseAt(f.plan, t);
      planeAt(f.plan, t, pos, fwd);
      side.set(fwd.z, 0, -fwd.x).normalize(); // the plane's left
      shot.fov = 55;
      if (ph === "boarding") {
        shot.eye.set(GATE_PLANE.x + 4, GY + 6.5, GATE_PLANE.z + 26);
        shot.look.set(GATE_PLANE.x + 6, GY + 3.5, GATE_PLANE.z);
      } else if (ph === "pushback") {
        shot.eye.set(GATE_PLANE.x - 30, GY + 14, GATE_PLANE.z + 34);
        shot.look.copy(pos).setY(GY + 3);
      } else if (ph === "taxi") {
        shot.eye.copy(pos).addScaledVector(fwd, -42).addScaledVector(side, 14);
        shot.eye.y = GY + 15;
        shot.look.copy(pos).addScaledVector(fwd, 12).setY(GY + 3);
      } else if (ph === "lineup" || (ph === "takeoff" && t < T_ROLL + 5.5)) {
        shot.eye.set(RUNWAY.x + RUNWAY.half + 9, GY + 2.4, RUNWAY.z0 + 22);
        shot.look.copy(pos).setY(pos.y + 3);
        shot.fov = ph === "lineup" ? 32 : 45;
      } else {
        // Chase, with a window seat in the middle of the cruise.
        const u = (t - T_AIR) / f.plan.cruise;
        if (ph === "cruise" && u > 0.42 && u < 0.62) {
          // Just outside a window over the left wing (or under the belly, in cargo).
          const q = mine.group.quaternion;
          if (f.cargo) {
            shot.eye.set(0, BELLY_UP - 3.2, -2).applyQuaternion(q).add(mine.group.position);
            shot.look.set(0, BELLY_UP - 30, -60).applyQuaternion(q).add(mine.group.position);
          } else {
            shot.eye.set(-2.4, BELLY_UP + 1.5, 4.2).applyQuaternion(q).add(mine.group.position);
            shot.look.set(-30, BELLY_UP - 9, -6).applyQuaternion(q).add(mine.group.position);
          }
          shot.fov = 62;
        } else {
          const back = ph === "takeoff" ? 46 : 52;
          shot.eye.copy(pos).addScaledVector(fwd, -back).addScaledVector(side, 6);
          shot.eye.y = pos.y + 11;
          shot.look.copy(pos).addScaledVector(fwd, 14);
          shot.look.y = pos.y + 3;
        }
      }
      void tmp;
      return shot;
    },
    indoors: (p) => inTerminal(p),
    devSeek(t) {
      if (flight) flight.t = Math.max(0, t);
    },
    devState() {
      return {
        cleared,
        scans,
        ticket,
        flight: flight ? { t: flight.t, dest: flight.plan.dest.key, phase: phaseAt(flight.plan, flight.t), tEnd: flight.plan.tEnd, at: flight.plan.arrive.toArray() } : null,
        plane: mine.group.position.toArray(),
        show: show.group.visible ? show.group.position.toArray() : null,
        lift: liftT >= 0 ? { t: liftT, up: liftUp } : null,
      };
    },
    devShuttle(t) {
      shuttleAt = t;
    },
    devBoard(dest, cargo = false) {
      cleared = true;
      startFlight(dest, cargo);
    },
    devClear() {
      cleared = true;
    },
    dispose() {
      group.removeFromParent();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      kit.dispose();
      try {
        void ac?.close();
      } catch {
        /* already closed */
      }
    },
  };
  void T_PUSH;
  void T_TAXI;
  void T_LINEUP;
  return api;
}
