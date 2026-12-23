/**
 * The World: a residence ship at anchor off Vibe City's south shore.
 *
 * Every number is in `layout.ts`; this file draws her and runs what happens
 * aboard. The lore, in the ship's own words, is in `PLAQUE` and `VOYAGES`:
 * she belongs to the 165 households of the Founders' Circle, who vote each
 * season on which sea comes next, and this winter (82 to 81, a pug's paw
 * breaking the tie) the sea is Vibe City's.
 *
 * What is here:
 *  - The ship: a midnight hull with a gold sheer line, a white block of
 *    residences with balconies, five terraces stepping down to the stern,
 *    the sun deck with the infinity pool, the funnel wearing the crest, a
 *    padel court, the Owner's Lounge (glass, a grand piano, a bar), the
 *    bridge with its wings, the helipad on the foredeck, and the tender
 *    platform with the Grand Stair cut into the stern.
 *  - World Landing, a jetty off the foot of the x = 60 street, with a red
 *    carpet and a pavilion.
 *  - Two tenders that run you between the landing and the stern, and a
 *    helicopter on the bow, which you fly yourself (it is one of the
 *    city's mounts: `heliMount` hands it to the same flight code as the
 *    plaza's chopper). The tender is a pure function of its clock.
 *  - The horn (synthesised), a steam puff from the funnel, and a few lines at
 *    the bar, the piano, the pool and the telescope.
 *
 * Budget, the city's rules: no real lights (windows and lamps are emissive,
 * string lights are Points), the static ship is one vertex-coloured mesh
 * plus decks, facades, glass and a few signs, and nothing but the tenders,
 * the rotor and the night easing moves while nobody is near.
 *
 * Our own ship and crest: not anybody's real vessel, line or logo.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildCruiseInterior } from "./interior";
import type { PegasusWorld } from "@/components/city/pegasus";
import { softDot } from "@/city/softDot";
import {
  BAR_LINES,
  BATH,
  BRIDGE,
  COURT,
  DECK_H,
  FUNNEL,
  HALF_B,
  HALF_L,
  HELIPAD,
  HORN_LINES,
  GALLEY_LINES,
  CONCIERGE_LINES,
  AQUARIUM_LINES,
  SPA_LINES,
  JETTY,
  KEEL,
  LOUNGE,
  MAIN,
  PIANO_LINES,
  PLAQUE,
  PLATFORM,
  POOL,
  POOL_LINES,
  RAIL_H,
  REACH,
  SHIP,
  SPAWN,
  SPAWN_LANDING,
  SPAWN_SUN,
  SPOTS,
  STAIRS,
  STERN_STAIR,
  SUN,
  SUPER,
  TELESCOPE_LINES,
  TENDER_T,
  TERRACES,
  VOYAGES,
  aboard,
  deckName,
  halfBeam,
  onLanding,
  shipBoxes,
  tenderAt,
  tenderRest,
  wx,
  wz,
  type Spot,
} from "./layout";

export { SHIP } from "./layout";

export interface CruiseHost {
  say(text: string, emoji: string): void;
  /** E on the helipad: take the controls. */
  fly?(): void;
}

export interface CruiseUi {
  night: boolean;
  /** On board or on the landing. */
  here: boolean;
  deck: string | null;
  near: { id: Spot["id"]; name: string; emoji: string; verb: string } | null;
  riding: "tender" | null;
  /** Seconds left on a ride. */
  left: number;
  card: { title: string; lines: string[] } | null;
}

export interface CruiseRideState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: "rest-bench";
  done: boolean;
}

export type CruiseSpot = "ship" | "sundeck" | "landing" | "bridge" | "helipad" | "lounge" | "platform";

export interface Cruise {
  group: THREE.Group;
  boxes: WorldBox[];
  entrance: THREE.Vector3;
  /** E: whatever is in reach. True if something happened. */
  act(p: THREE.Vector3): boolean;
  canAct(p: THREE.Vector3): boolean;
  riding(): "tender" | null;
  ride(dt: number): CruiseRideState | null;
  ui(): CruiseUi;
  update(dt: number, player: THREE.Vector3, o: { night: boolean }): void;
  spot(k: CruiseSpot): { pos: THREE.Vector3; yaw: number };
  /** Start a ride straight away (dev hook and spawns). */
  board(kind: "tender" | "tender-back"): void;
  /** The helicopter as a city mount: pose null sits it on the pad. */
  heliMount: PegasusWorld;
  horn(): void;
  /** Jump a running ride forward (SwiftShader runs at a frame a second). */
  skip(seconds: number): void;
  debug(): Record<string, unknown>;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Little drawing helpers.

const tmpColor = new THREE.Color();
function paint(g: THREE.BufferGeometry, hex: number | string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  ng.deleteAttribute("uv");
  if (!ng.attributes.normal) ng.computeVertexNormals();
  tmpColor.set(hex as THREE.ColorRepresentation);
  const n = ng.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return ng;
}
/** A box from world corners. */
function wbox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
/** A box in ship coordinates. */
function sbox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  return wbox(wx(x0), wx(x1), y0, y1, wz(z0), wz(z1));
}
const UP = new THREE.Vector3(0, 1, 0);
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const SERIF = "Georgia, 'Times New Roman', serif";
const NAVY = "#101b33";
const GOLD = "#d8b25a";

/** The crest: a gold globe with meridians and a four-point star, on navy. */
function drawCrest(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, bg: string | null = NAVY) {
  if (bg) {
    g.fillStyle = bg;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = GOLD;
  g.lineWidth = r * 0.07;
  g.beginPath();
  g.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = r * 0.035;
  const gr = r * 0.58;
  const gy = cy + r * 0.08;
  g.beginPath();
  g.arc(cx, gy, gr, 0, Math.PI * 2);
  g.stroke();
  for (const k of [0.35, 0.72]) {
    g.beginPath();
    g.ellipse(cx, gy, gr * k, gr, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(cx, gy - gr);
  g.lineTo(cx, gy + gr);
  g.stroke();
  for (const k of [-0.45, 0, 0.45]) {
    const yy = gy + gr * k;
    const half = Math.sqrt(1 - k * k) * gr;
    g.beginPath();
    g.moveTo(cx - half, yy);
    g.lineTo(cx + half, yy);
    g.stroke();
  }
  // The star over the globe: the one you steer by.
  const sy = cy - r * 0.68;
  const s = r * 0.18;
  g.fillStyle = GOLD;
  g.beginPath();
  g.moveTo(cx, sy - s);
  g.lineTo(cx + s * 0.28, sy - s * 0.28);
  g.lineTo(cx + s, sy);
  g.lineTo(cx + s * 0.28, sy + s * 0.28);
  g.lineTo(cx, sy + s);
  g.lineTo(cx - s * 0.28, sy + s * 0.28);
  g.lineTo(cx - s, sy);
  g.lineTo(cx - s * 0.28, sy - s * 0.28);
  g.closePath();
  g.fill();
}

function nameTex(main: string, sub: string, w = 1024, h = 256, bg = NAVY) {
  return canvas(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    drawCrest(g, h * 0.5, h * 0.5, h * 0.42, null);
    g.fillStyle = GOLD;
    g.textBaseline = "middle";
    g.font = `500 ${Math.round(h * 0.42)}px ${SERIF}`;
    const spaced = main.split("").join(String.fromCharCode(8202));
    g.fillText(spaced, h * 1.05, sub ? h * 0.42 : h * 0.52);
    if (sub) {
      g.font = `italic ${Math.round(h * 0.15)}px ${SERIF}`;
      g.fillStyle = "#e9dcb5";
      g.fillText(sub, h * 1.08, h * 0.78);
    }
  });
}

/**
 * The residences' facade: eight 4 m bays by five decks, each a window wall
 * behind a glass balcony rail with white dividers. Two canvases, the same
 * layout: the colour, and the lights (some residents are home).
 */
function facadeTextures() {
  const W = 512;
  const H = 320;
  const BW = W / 8;
  const DH = H / 5;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const lit: number[] = [];
  for (let i = 0; i < 80; i++) lit.push(rnd());
  const color = canvas(W, H, (g) => {
    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, W, H);
    for (let d = 0; d < 5; d++) {
      for (let b = 0; b < 8; b++) {
        const x = b * BW;
        const y = d * DH;
        g.fillStyle = "#24344d";
        g.fillRect(x + 4, y + 6, BW - 8, DH - 16);
        g.fillStyle = "rgba(255,255,255,0.16)";
        g.fillRect(x + 4, y + 6, BW * 0.45, DH - 16);
        g.fillStyle = "#c8ccd2";
        g.fillRect(x + BW / 2 - 1, y + 6, 2, DH - 16);
        // The balcony rail: glass, with a teak cap.
        g.fillStyle = "rgba(170,205,225,0.75)";
        g.fillRect(x + 2, y + DH * 0.62, BW - 4, DH * 0.3);
        g.fillStyle = "#9a6b3f";
        g.fillRect(x + 2, y + DH * 0.62, BW - 4, 3);
        g.fillStyle = "#ffffff";
        g.fillRect(x, y, 4, DH);
        g.fillRect(x, y + DH - 6, BW, 6);
      }
    }
  });
  const glow = canvas(W, H, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    for (let d = 0; d < 5; d++) {
      for (let b = 0; b < 8; b++) {
        const v = lit[d * 8 + b];
        if (v < 0.3) continue;
        const warm = v > 0.85 ? "#ffd9a0" : v > 0.55 ? "#ffc070" : "#f0a860";
        g.fillStyle = warm;
        g.globalAlpha = 0.55 + v * 0.45;
        g.fillRect(b * BW + 4, d * DH + 6, BW - 8, DH * 0.56);
        g.globalAlpha = 0.35;
        g.fillRect(b * BW + 4, d * DH + 6 + DH * 0.56, BW - 8, DH * 0.24);
      }
    }
    g.globalAlpha = 1;
  });
  for (const t of [color, glow]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  return { color, glow };
}

/** Three rows of portholes along the hull. */
function portholeTextures() {
  const W = 1024;
  const H = 128;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots: Array<[number, number, number]> = [];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 32; i++) spots.push([i * 32 + 16 + (row % 2) * 0, 24 + row * 38, rnd()]);
  const color = canvas(W, H, (g) => {
    g.fillStyle = "#0f1a31";
    g.fillRect(0, 0, W, H);
    for (const [x, y] of spots) {
      g.fillStyle = "#c9a45a";
      g.beginPath();
      g.arc(x, y, 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#1d2e4a";
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();
    }
  });
  const glow = canvas(W, H, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    for (const [x, y, v] of spots) {
      if (v < 0.35) continue;
      g.fillStyle = v > 0.7 ? "#ffd59a" : "#f2b56a";
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();
    }
  });
  for (const t of [color, glow]) t.wrapS = THREE.RepeatWrapping;
  return { color, glow };
}

function plankTexture() {
  const t = canvas(256, 256, (g) => {
    g.fillStyle = "#a9794b";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 16; i++) {
      const y = i * 16;
      const l = 0.88 + ((i * 37) % 11) / 70;
      g.fillStyle = `rgb(${Math.round(186 * l)},${Math.round(134 * l)},${Math.round(86 * l)})`;
      g.fillRect(0, y + 1, 256, 14);
      g.fillStyle = "rgba(35,25,15,0.85)";
      g.fillRect(0, y, 256, 1.5);
      g.fillStyle = "rgba(35,25,15,0.5)";
      g.fillRect((i * 71) % 256, y, 1.5, 16);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A flat panel on a deck, planar-mapped in world metres (`tile` metres a repeat). */
function deckPanel(x0: number, x1: number, z0: number, z1: number, y: number, tile = 4) {
  const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y + 0.012, (z0 + z1) / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getZ(i) / tile, pos.getX(i) / tile);
  return g;
}

/**
 * The hull, lofted through stations along her length. Each station is a
 * U: flat-ish bottom, a turn of the bilge, then straight sides up to the
 * bulwark's cap. Coloured by height: antifouling under the water, a white
 * boot-top, midnight sides, a gold sheer line, a white bulwark.
 */
function hullGeometry() {
  const xs: number[] = [];
  for (let x = -HALF_L; x <= HALF_L + 1e-6; x += 2.5) xs.push(x);
  const top = MAIN + RAIL_H;
  // (fraction of half beam, y) from the keel round to the bulwark cap.
  const section = (hb: number, x: number): Array<[number, number]> => {
    // The bow rakes: the forefoot is cut away so the stem leans forward.
    const rake = x > 70 ? Math.min(1, (x - 70) / 35) : 0;
    const keel = KEEL + rake * 4.5;
    // Heights only ever rise round the section, so every station crosses
    // each colour band exactly once and the stations line up.
    return [
      [0, keel],
      [hb * 0.55, keel],
      [hb * 0.86, keel + 1.6],
      [hb * 0.98, keel + 1.6 + (1 - keel - 1.6) * 0.6],
      [hb, 1],
      [hb, 6],
      [hb, 12],
      [hb, top],
    ];
  };
  const colorAt = (y: number) => {
    if (y < -0.5) return 0x7a2230;
    if (y < 0.9) return 0xf2efe8;
    if (y > 12.35 && y < 12.85) return 0xd8b25a;
    if (y > 13.1) return 0xf6f3ec;
    return 0x121d36;
  };
  const pos: number[] = [];
  const col: number[] = [];
  const push = (x: number, y: number, z: number) => {
    pos.push(wx(x), y, wz(z));
    tmpColor.set(colorAt(y));
    col.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };
  // Split each side at the colour bands so the lines are crisp.
  const bands = [-0.5, 0.9, PLATFORM.top, 12.35, 12.85, 13.1];
  const refine = (pts: Array<[number, number]>) => {
    const out: Array<[number, number]> = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [a0, b0] = pts[i - 1];
      const [a1, b1] = pts[i];
      for (const y of bands) {
        if ((b0 < y && b1 > y) || (b0 > y && b1 < y)) {
          const t = (y - b0) / (b1 - b0);
          out.push([a0 + (a1 - a0) * t, y - 0.001]);
          out.push([a0 + (a1 - a0) * t, y + 0.001]);
        }
      }
      out.push(pts[i]);
    }
    return out;
  };
  const sections = xs.map((x) => refine(section(Math.max(0.05, halfBeam(Math.min(HALF_L - 0.01, x))), x)));
  const n = Math.min(...sections.map((s) => s.length));
  for (let i = 0; i < xs.length - 1; i++) {
    const A = sections[i];
    const B = sections[i + 1];
    for (const side of [1, -1]) {
      for (let k = 0; k < n - 1; k++) {
        const a0 = A[k], a1 = A[k + 1], b0 = B[k], b1 = B[k + 1];
        const P = (x: number, p: [number, number]) => push(x, p[1], side * p[0]);
        // Two triangles, wound outward on each side.
        if (side > 0) {
          P(xs[i], a0); P(xs[i + 1], b0); P(xs[i + 1], b1);
          P(xs[i], a0); P(xs[i + 1], b1); P(xs[i], a1);
        } else {
          P(xs[i], a0); P(xs[i + 1], b1); P(xs[i + 1], b0);
          P(xs[i], a0); P(xs[i], a1); P(xs[i + 1], b1);
        }
      }
    }
  }
  // The transom: a flat stern face, open on the centreline above the
  // platform where the Grand Stair climbs into the hull.
  const T = sections[0];
  const sh = STERN_STAIR.hz + 0.2;
  for (let k = 0; k < n - 1; k++) {
    const a = T[k], b = T[k + 1];
    if (b[1] <= PLATFORM.top + 0.01) {
      push(-HALF_L, a[1], a[0]); push(-HALF_L, b[1], b[0]); push(-HALF_L, b[1], -b[0]);
      push(-HALF_L, a[1], a[0]); push(-HALF_L, b[1], -b[0]); push(-HALF_L, a[1], -a[0]);
      continue;
    }
    for (const sg of [1, -1]) {
      const ao = Math.max(sh, a[0]), bo = Math.max(sh, b[0]);
      push(-HALF_L, a[1], sg * sh); push(-HALF_L, b[1], sg * bo); push(-HALF_L, b[1], sg * sh);
      push(-HALF_L, a[1], sg * sh); push(-HALF_L, a[1], sg * ao); push(-HALF_L, b[1], sg * bo);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------

export function buildCruise(host: CruiseHost, opts: { lowDetail?: boolean } = {}): Cruise {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "the-world";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const painted = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08 }));
  const hullMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15, side: THREE.DoubleSide }));
  const planks = keep(plankTexture());
  const teak = keep(new THREE.MeshStandardMaterial({ map: planks, roughness: 0.82, color: 0xffffff }));
  const fac = facadeTextures();
  keep(fac.color);
  keep(fac.glow);
  const facadeMat = keep(new THREE.MeshStandardMaterial({ map: fac.color, emissiveMap: fac.glow, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.4, metalness: 0.1 }));
  const port = portholeTextures();
  keep(port.color);
  keep(port.glow);
  const portMat = keep(new THREE.MeshStandardMaterial({ map: port.color, emissiveMap: port.glow, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.35, metalness: 0.2 }));
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: 0x9fc6dc, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
  const tintMat = keep(new THREE.MeshStandardMaterial({ color: 0x2a4a66, roughness: 0.05, metalness: 0.5, emissive: 0x6fa8d8, emissiveIntensity: 0.05, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
  const goldMat = keep(new THREE.MeshStandardMaterial({ color: 0xd4ad55, roughness: 0.28, metalness: 0.9, emissive: 0x3a2a08, emissiveIntensity: 0.4 }));
  const poolMat = keep(new THREE.MeshStandardMaterial({ color: 0x2ec4d6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.72, emissive: 0x0a6f86, emissiveIntensity: 0.35, depthWrite: false }));
  const glowMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd08a, emissiveIntensity: 0.4, roughness: 0.5 }));

  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number | string) => parts.push(paint(g, hex));
  const golds: THREE.BufferGeometry[] = [];
  const gold = (g: THREE.BufferGeometry) => golds.push(paint(g, 0xffffff));
  const glows: THREE.BufferGeometry[] = [];
  const glow = (g: THREE.BufferGeometry) => glows.push(paint(g, 0xffffff));
  const glass: THREE.BufferGeometry[] = [];
  const addGlass = (g: THREE.BufferGeometry) => glass.push(paint(g, 0xffffff));
  const teakParts: THREE.BufferGeometry[] = [];
  const tints: THREE.BufferGeometry[] = [];
  const addTint = (g: THREE.BufferGeometry) => tints.push(paint(g, 0xffffff));

  // String lights and deck lamps, shown after dark.
  const bulbPos: number[] = [];
  const bulbCol: number[] = [];
  const bulb = (x: number, y: number, z: number, hex: number) => {
    tmpColor.set(hex);
    bulbPos.push(x, y, z);
    bulbCol.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };
  const string = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number, hex: number[]) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      bulb(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t, hex[i % hex.length]);
    }
  };

  // ---- The hull.
  const hull = new THREE.Mesh(hullGeometry(), hullMat);
  keep(hull.geometry);
  hull.name = "the-world-hull";
  group.add(hull);
  // The main deck: teak, following the hull's plan.
  {
    const shape = new THREE.Shape();
    const pts: Array<[number, number]> = [];
    for (let x = -HALF_L; x <= HALF_L; x += 2.5) pts.push([x, halfBeam(Math.min(HALF_L - 0.01, x)) - 0.3]);
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (const [x, h] of pts) shape.lineTo(x, -h);
    for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(pts[i][0], pts[i][1]);
    shape.closePath();
    // The Grand Stair's well.
    const well = new THREE.Path();
    well.moveTo(STERN_STAIR.x0 + 0.01, -STERN_STAIR.hz);
    well.lineTo(STERN_STAIR.x1, -STERN_STAIR.hz);
    well.lineTo(STERN_STAIR.x1, STERN_STAIR.hz);
    well.lineTo(STERN_STAIR.x0 + 0.01, STERN_STAIR.hz);
    well.closePath();
    shape.holes.push(well);
    const g = new THREE.ShapeGeometry(shape, 1);
    // Shape y becomes -z; the hull is symmetric, so that is the same plan.
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getZ(i) / 4, pos.getX(i) / 4);
    }
    g.translate(SHIP.x, MAIN + 0.012, SHIP.z);
    teakParts.push(g);
  }
  // Portholes along the parallel sides.
  for (const s of [1, -1]) {
    const g = new THREE.PlaneGeometry(150, 6);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (150 / 32));
    if (s < 0) g.rotateY(Math.PI);
    g.translate(wx(-20), 6.1, wz(s * (HALF_B + 0.03)));
    const m = new THREE.Mesh(g, portMat);
    keep(g);
    group.add(m);
  }
  // Her name, bow quarter both sides, and on the transom with her home port.
  const signs: THREE.Mesh[] = [];
  const signTex = keep(nameTex("THE WORLD", ""));
  const sternTex = keep(nameTex("VIBE CITY", "Home port this winter", 1024, 256, "#121d36"));
  const signMat = keep(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, metalness: 0.2, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.15 }));
  const sternMat = keep(new THREE.MeshStandardMaterial({ map: sternTex, roughness: 0.4, metalness: 0.2, emissive: 0xffffff, emissiveMap: sternTex, emissiveIntensity: 0.15 }));
  for (const s of [1, -1]) {
    const g = keep(new THREE.PlaneGeometry(14, 3.5));
    if (s < 0) g.rotateY(Math.PI);
    g.translate(wx(44), 11.1, wz(s * (HALF_B + 0.05)));
    const m = new THREE.Mesh(g, signMat);
    signs.push(m);
    group.add(m);
  }
  // Her name to port of the Grand Stair, her home port to starboard.
  {
    const g = keep(new THREE.PlaneGeometry(10, 2.5));
    g.rotateY(-Math.PI / 2);
    g.translate(wx(-HALF_L - 0.05), 9.4, wz(-8));
    const m = new THREE.Mesh(g, signMat);
    signs.push(m);
    group.add(m);
    const g2 = keep(new THREE.PlaneGeometry(10, 2.5));
    g2.rotateY(-Math.PI / 2);
    g2.translate(wx(-HALF_L - 0.05), 9.4, wz(8));
    const m2 = new THREE.Mesh(g2, sternMat);
    signs.push(m2);
    group.add(m2);
  }

  // ---- The tender platform and the Grand Stair.
  add(sbox(PLATFORM.x0, PLATFORM.x1 + 0.4, PLATFORM.top - 0.6, PLATFORM.top, -PLATFORM.hz, PLATFORM.hz), 0xf2efe8);
  teakParts.push(deckPanel(wx(PLATFORM.x0), wx(PLATFORM.x1), wz(-PLATFORM.hz), wz(PLATFORM.hz), PLATFORM.top, 4));
  BATH.tops.forEach((top, i) => {
    add(sbox(BATH.x0, BATH.x1, top - 0.25, top, PLATFORM.hz + i * BATH.run, PLATFORM.hz + (i + 1) * BATH.run), 0xe9e4da);
  });
  {
    const n = STERN_STAIR.steps;
    const run = (STERN_STAIR.x1 - STERN_STAIR.x0) / n;
    const rise = (MAIN - PLATFORM.top) / n;
    for (let i = 0; i < n; i++) {
      const x0 = STERN_STAIR.x0 + i * run;
      const top = PLATFORM.top + (i + 1) * rise;
      add(sbox(x0, x0 + run, top - rise - 0.02, top, -STERN_STAIR.hz, STERN_STAIR.hz), i % 2 ? 0xb88a5a : 0xa77a4b);
      if (i % 3 === 0) bulb(wx(x0 + run / 2), top + 0.05, wz(-STERN_STAIR.hz + 0.1), 0xffd08a);
      if (i % 3 === 0) bulb(wx(x0 + run / 2), top + 0.05, wz(STERN_STAIR.hz - 0.1), 0xffd08a);
    }
    // The stairwell's walls, white, and a gold handrail each side.
    for (const s of [1, -1]) {
      add(sbox(STERN_STAIR.x0, STERN_STAIR.x1, PLATFORM.top, MAIN, s * STERN_STAIR.hz, s * (STERN_STAIR.hz + 0.2)), 0xf4f1ea);
      gold(rod(new THREE.Vector3(wx(STERN_STAIR.x0), PLATFORM.top + 1.0, wz(s * (STERN_STAIR.hz - 0.08))), new THREE.Vector3(wx(STERN_STAIR.x1), MAIN + 1.0, wz(s * (STERN_STAIR.hz - 0.08))), 0.045));
    }
  }

  // ---- Rails. Glass panels with a gold cap, along every edge `shipBoxes` rails.
  const railGlass = (ax: number, az: number, bx: number, bz: number, y: number) => {
    const a = new THREE.Vector3(wx(ax), y, wz(az));
    const b = new THREE.Vector3(wx(bx), y, wz(bz));
    const len = a.distanceTo(b);
    if (len < 0.2) return;
    const g = new THREE.BoxGeometry(len, RAIL_H - 0.06, 0.04);
    g.rotateY(-Math.atan2(b.z - a.z, b.x - a.x));
    g.translate((a.x + b.x) / 2, y + (RAIL_H - 0.06) / 2, (a.z + b.z) / 2);
    addGlass(g);
    gold(rod(new THREE.Vector3(a.x, y + RAIL_H, a.z), new THREE.Vector3(b.x, y + RAIL_H, b.z), 0.04, 5));
  };
  // The terraces, the sun deck and the stairs.
  for (const t of TERRACES) {
    add(sbox(t.x0, t.x1, MAIN, t.top - 0.05, -SUPER.hz, SUPER.hz), 0xf4f1ea);
    teakParts.push(deckPanel(wx(t.x0), wx(t.x1), wz(-SUPER.hz), wz(SUPER.hz), t.top - 0.05 + 0.02));
  }
  const levels = [...TERRACES.map((t) => ({ x0: t.x0, x1: t.x1, top: t.top, k: t.k })), { x0: SUPER.x0, x1: SUPER.x1, top: SUN, k: 6 }];
  for (const L of levels) {
    const s = STAIRS[L.k - 1];
    const lz0 = s.z0 + s.dir * s.steps * s.run;
    const lz1 = lz0 + s.dir * s.landing;
    const lo = Math.min(lz0, lz1) - 0.1;
    const hi = Math.max(lz0, lz1) + 0.1;
    railGlass(L.x0 + 0.15, -SUPER.hz, L.x0 + 0.15, lo, L.top);
    railGlass(L.x0 + 0.15, hi, L.x0 + 0.15, SUPER.hz, L.top);
    // Side rails only where the level is open sky.
    const openTo = L.k === 6 ? BRIDGE.wingX0 : (TERRACES[L.k]?.x0 ?? SUPER.x0);
    railGlass(L.x0, -SUPER.hz + 0.15, openTo, -SUPER.hz + 0.15, L.top);
    railGlass(L.x0, SUPER.hz - 0.15, openTo, SUPER.hz - 0.15, L.top);
    // The stair itself: teak treads on white stringers.
    const rise = (s.to - s.from) / s.steps;
    for (let i = 0; i < s.steps; i++) {
      const za = s.z0 + s.dir * i * s.run;
      const zb = s.z0 + s.dir * (i + 1) * s.run;
      add(sbox(s.x0, s.x1, s.from + i * rise, s.from + (i + 1) * rise, za, zb), i % 2 ? 0xb88a5a : 0xa77a4b);
    }
    add(sbox(s.x0, s.x1, s.from, s.to, lz0, lz1), 0xf4f1ea);
    teakParts.push(deckPanel(wx(s.x0), wx(s.x1), wz(Math.min(lz0, lz1)), wz(Math.max(lz0, lz1)), s.to));
    const outer = s.dir > 0 ? Math.max(lz0, lz1) : Math.min(lz0, lz1);
    railGlass(s.x0, outer, s.x1, outer, s.to);
    railGlass(s.x0 + 0.15, Math.min(lz0, lz1), s.x0 + 0.15, Math.max(lz0, lz1), s.to);
    // Handrails up the open side of the flight.
    const zA = s.z0;
    const zB = s.z0 + s.dir * s.steps * s.run;
    gold(rod(new THREE.Vector3(wx(s.x0 + 0.1), s.from + 0.95, wz(zA)), new THREE.Vector3(wx(s.x0 + 0.1), s.to + 0.95, wz(zB)), 0.04));
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const z = zA + (zB - zA) * t;
      gold(rod(new THREE.Vector3(wx(s.x0 + 0.1), s.from + (s.to - s.from) * t, wz(z)), new THREE.Vector3(wx(s.x0 + 0.1), s.from + (s.to - s.from) * t + 0.95, wz(z)), 0.025, 4));
    }
  }
  railGlass(SUPER.x1 - 0.15, -SUPER.hz, SUPER.x1 - 0.15, SUPER.hz, SUN);
  // The main deck's bulwark is the hull; a gold capping rail along it.
  for (const s of [1, -1]) {
    const pts: THREE.Vector3[] = [];
    for (let x = STERN_STAIR.x0; x <= HALF_L - 1; x += 2.5) pts.push(new THREE.Vector3(wx(x), MAIN + RAIL_H + 0.03, wz(s * (halfBeam(x) - 0.12))));
    for (let i = 0; i < pts.length - 1; i++) gold(rod(pts[i], pts[i + 1], 0.06, 5));
  }
  railGlass(PLATFORM.x0, -PLATFORM.hz, PLATFORM.x1, -PLATFORM.hz, PLATFORM.top);
  railGlass(PLATFORM.x0, PLATFORM.hz, BATH.x0, PLATFORM.hz, PLATFORM.top);
  railGlass(BATH.x1, PLATFORM.hz, PLATFORM.x1, PLATFORM.hz, PLATFORM.top);
  railGlass(PLATFORM.x0 + 0.15, -PLATFORM.hz, PLATFORM.x0 + 0.15, -2.2, PLATFORM.top);
  railGlass(PLATFORM.x0 + 0.15, 2.2, PLATFORM.x0 + 0.15, PLATFORM.hz, PLATFORM.top);

  // ---- The superstructure: white, with the residences' balconies on both
  // sides and the stern face, and a tinted band at the top.
  add(sbox(SUPER.x0, SUPER.x1, MAIN, POOL.floor, -SUPER.hz, SUPER.hz), 0xf4f1ea);
  {
    const facade = (x0: number, x1: number, y0: number, y1: number, z: number, face: 1 | -1 | 0, tileX0 = 0) => {
      const w = x1 - x0;
      const h = y1 - y0;
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (tileX0 + uv.getX(i) * w) / 32, (uv.getY(i) * h) / (DECK_H * 5));
      if (face === -1) g.rotateY(Math.PI);
      g.translate(wx((x0 + x1) / 2), (y0 + y1) / 2, wz(z));
      keep(g);
      group.add(new THREE.Mesh(g, facadeMat));
    };
    // Decks 5..10 of residences down each side (the sun deck is above).
    facade(SUPER.x0, BRIDGE.x0, MAIN + 0.4, MAIN + 0.4 + DECK_H * 5, SUPER.hz + 0.02, 1);
    facade(SUPER.x0, BRIDGE.x0, MAIN + 0.4, MAIN + 0.4 + DECK_H * 5, -SUPER.hz - 0.02, -1);
    // The terraces' faces, toward the stern: glass doors onto each one.
    for (const t of TERRACES) {
      const g = new THREE.PlaneGeometry(SUPER.hz * 2, DECK_H - 0.5);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * SUPER.hz * 2) / 32, 0.6 + uv.getY(i) * 0.19);
      g.rotateY(-Math.PI / 2);
      g.translate(wx(t.x0 - 0.02), t.top - DECK_H + 0.2 + (DECK_H - 0.5) / 2, wz(0));
      keep(g);
      group.add(new THREE.Mesh(g, facadeMat));
      // The terrace's side faces, toward the promenade.
      for (const s of [1, -1] as const) {
        const nx = (TERRACES[t.k]?.x0 ?? SUPER.x0) - t.x0;
        if (nx <= 0.1) continue;
        const gs = new THREE.PlaneGeometry(nx, DECK_H - 0.5);
        const uvs = gs.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uvs.count; i++) uvs.setXY(i, (uvs.getX(i) * nx) / 32, 0.6 + uvs.getY(i) * 0.19);
        if (s < 0) gs.rotateY(Math.PI);
        gs.translate(wx(t.x0 + nx / 2), t.top - DECK_H + 0.2 + (DECK_H - 0.5) / 2, wz(s * (SUPER.hz + 0.02)));
        keep(gs);
        group.add(new THREE.Mesh(gs, facadeMat));
      }
    }
    // The forward face, under the bridge: residences looking over the bow.
    {
      const g = new THREE.PlaneGeometry(SUPER.hz * 2, DECK_H * 5);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * SUPER.hz * 2) / 32, uv.getY(i));
      g.rotateY(Math.PI / 2);
      g.translate(wx(SUPER.x1 + 0.02), MAIN + 0.4 + (DECK_H * 5) / 2, wz(0));
      keep(g);
      group.add(new THREE.Mesh(g, facadeMat));
    }
    // A gold band and a tinted strip right under the sun deck all round.
    for (const s of [1, -1]) {
      add(sbox(SUPER.x0, SUPER.x1, POOL.floor - 0.6, SUN, s * SUPER.hz, s * (SUPER.hz + 0.25)), 0xf8f6f0);
      gold(sbox(SUPER.x0, BRIDGE.x0, POOL.floor - 0.75, POOL.floor - 0.6, s * (SUPER.hz + 0.05), s * (SUPER.hz + 0.12)));
    }
  }
  // The sun deck's top, round the pool.
  {
    const y = SUN;
    add(sbox(POOL.x0, POOL.x1, POOL.floor, y - 0.02, POOL.hz, SUPER.hz), 0xf4f1ea);
    add(sbox(POOL.x0, POOL.x1, POOL.floor, y - 0.02, -SUPER.hz, -POOL.hz), 0xf4f1ea);
    teakParts.push(deckPanel(wx(POOL.x0), wx(POOL.x1), wz(POOL.hz), wz(SUPER.hz), y - 0.02));
    teakParts.push(deckPanel(wx(POOL.x0), wx(POOL.x1), wz(-SUPER.hz), wz(-POOL.hz), y - 0.02));
    add(sbox(POOL.x1, SUPER.x1, POOL.floor, y - 0.02, -SUPER.hz, SUPER.hz), 0xf4f1ea);
    teakParts.push(deckPanel(wx(POOL.x1), wx(SUPER.x1), wz(-SUPER.hz), wz(SUPER.hz), y - 0.02));
  }
  // ---- The infinity pool: tiles, steps, and water that spills over the aft
  // edge into a gold trough.
  {
    add(sbox(POOL.x0, POOL.x1, POOL.floor - 0.02, POOL.floor + 0.01, -POOL.hz, POOL.hz), 0x2aa7c0);
    add(sbox(POOL.x1 - 2.4, POOL.x1 - 1.2, POOL.floor, POOL.floor + 0.33, -POOL.hz, POOL.hz), 0xdff4f7);
    add(sbox(POOL.x1 - 1.2, POOL.x1, POOL.floor, POOL.floor + 0.67, -POOL.hz, POOL.hz), 0xdff4f7);
    const water = new THREE.PlaneGeometry(POOL.x1 - POOL.x0 - 0.05, POOL.hz * 2 - 0.05);
    water.rotateX(-Math.PI / 2);
    water.translate(wx((POOL.x0 + POOL.x1) / 2), SUN - 0.12, wz(0));
    keep(water);
    const wm = new THREE.Mesh(water, poolMat);
    wm.renderOrder = 2;
    group.add(wm);
    gold(sbox(POOL.x0 - 0.25, POOL.x0, SUN - 0.6, SUN - 0.15, -POOL.hz, POOL.hz));
    // Cabanas and loungers either side.
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        const x = POOL.x0 + 1.5 + i * 3.2;
        add(sbox(x - 0.4, x + 0.4, SUN, SUN + 0.35, s * 9.2, s * 11.2), 0xffffff);
        add(sbox(x - 0.4, x + 0.4, SUN + 0.35, SUN + 0.75, s * 10.7, s * 11.2), 0xffffff);
        add(sbox(x - 0.42, x + 0.42, SUN + 0.36, SUN + 0.42, s * 9.2, s * 10.7), 0x1d3557);
      }
    }
    // Two cabanas forward of the pool, white canvas on teak posts.
    for (const s of [1, -1]) {
      const cx = POOL.x1 + 4;
      const cz = s * 9;
      for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) add(sbox(cx + dx - 0.08, cx + dx + 0.08, SUN, SUN + 2.6, cz + dz - 0.08, cz + dz + 0.08), 0x9a6b3f);
      add(sbox(cx - 1.8, cx + 1.8, SUN + 2.6, SUN + 2.75, cz - 1.8, cz + 1.8), 0xfbfaf6);
      add(sbox(cx - 1.2, cx + 1.2, SUN, SUN + 0.5, cz - 1.0, cz + 1.0), 0xfbfaf6);
    }
  }
  // ---- The funnel: an elongated oval, white, two gold bands and the crest.
  {
    const cx = wx((FUNNEL.x0 + FUNNEL.x1) / 2);
    const cz = wz(0);
    const len = FUNNEL.x1 - FUNNEL.x0;
    const g = new THREE.CylinderGeometry(1, 1.08, FUNNEL.top - SUN, 40, 1);
    g.scale(len / 2, 1, FUNNEL.hz);
    g.translate(cx, (SUN + FUNNEL.top) / 2, cz);
    add(g, 0xf8f6f0);
    const top = new THREE.CylinderGeometry(1.01, 1.01, 1.6, 40, 1);
    top.scale(len / 2, 1, FUNNEL.hz);
    top.translate(cx, FUNNEL.top - 0.8, cz);
    add(top, 0x101b33);
    for (const y of [FUNNEL.top - 2.6, FUNNEL.top - 3.4]) {
      const b = new THREE.CylinderGeometry(1.02, 1.02, 0.35, 40, 1);
      b.scale(len / 2, 1, FUNNEL.hz);
      b.translate(cx, y, cz);
      gold(b);
    }
    const crestTex = keep(canvas(256, 256, (cg) => drawCrest(cg, 128, 128, 124)));
    const crestMat = keep(new THREE.MeshStandardMaterial({ map: crestTex, transparent: true, roughness: 0.35, metalness: 0.4, emissive: 0xffffff, emissiveMap: crestTex, emissiveIntensity: 0.2 }));
    for (const s of [1, -1]) {
      const cgeo = keep(new THREE.CircleGeometry(3.2, 40));
      if (s < 0) cgeo.rotateY(Math.PI);
      cgeo.translate(cx, SUN + 6.2, cz + s * (FUNNEL.hz * 1.02 + 0.02));
      const m = new THREE.Mesh(cgeo, crestMat);
      signs.push(m);
      group.add(m);
    }
  }
  // ---- The padel court: blue, white lines, a net, glass walls at the ends.
  {
    const y = SUN + 0.02;
    add(sbox(COURT.x0, COURT.x1, SUN - 0.02, y, -COURT.hz, COURT.hz), 0x2f6fb3);
    const line = (x0: number, x1: number, z0: number, z1: number) => add(sbox(x0, x1, y, y + 0.012, z0, z1), 0xffffff);
    line(COURT.x0, COURT.x1, -COURT.hz, -COURT.hz + 0.08);
    line(COURT.x0, COURT.x1, COURT.hz - 0.08, COURT.hz);
    line(COURT.x0, COURT.x0 + 0.08, -COURT.hz, COURT.hz);
    line(COURT.x1 - 0.08, COURT.x1, -COURT.hz, COURT.hz);
    const mid = (COURT.x0 + COURT.x1) / 2;
    line(mid - 6.95, mid + 6.95, -0.04, 0.04);
    line(mid - 6.95, mid - 6.87, -COURT.hz, COURT.hz);
    line(mid + 6.87, mid + 6.95, -COURT.hz, COURT.hz);
    add(sbox(mid - 0.03, mid + 0.03, SUN, SUN + 0.88, -COURT.hz - 0.3, COURT.hz + 0.3), 0xeeeeee);
    for (const x of [COURT.x0, COURT.x1]) addGlass(sbox(x - 0.03, x + 0.03, SUN, SUN + 3, -COURT.hz, COURT.hz));
  }
  // ---- The Owner's Lounge.
  {
    const { x0, x1, hz, h, door } = LOUNGE;
    const y = SUN;
    addGlass(sbox(x0, x1, y, y + h, -hz - 0.04, -hz + 0.04));
    addGlass(sbox(x0, x1, y, y + h, hz - 0.04, hz + 0.04));
    for (const x of [x0, x1]) {
      addGlass(sbox(x - 0.04, x + 0.04, y, y + h, -hz, -door));
      addGlass(sbox(x - 0.04, x + 0.04, y, y + h, door, hz));
    }
    add(sbox(x0 - 0.6, x1 + 0.6, y + h, y + h + 0.35, -hz - 0.6, hz + 0.6), 0xf8f6f0);
    gold(sbox(x0 - 0.62, x1 + 0.62, y + h + 0.1, y + h + 0.2, -hz - 0.62, hz + 0.62));
    for (const [px, pz] of [[x0, -hz], [x1, -hz], [x0, hz], [x1, hz], [x0, -door], [x0, door], [x1, -door], [x1, door]]) gold(sbox(px - 0.08, px + 0.08, y, y + h, pz - 0.08, pz + 0.08));
    // A cream carpet, the bar (walnut and gold), the grand piano, sofas.
    add(sbox(x0 + 0.2, x1 - 0.2, y, y + 0.02, -hz + 0.2, hz - 0.2), 0xc9b48e);
    add(sbox(x0 + 0.3, x1 - 0.3, y + h - 0.02, y + h, -hz + 0.3, hz - 0.3), 0xf3e6c8);
    // A warm cove light round the ceiling.
    for (const sz of [1, -1]) glow(sbox(x0 + 0.5, x1 - 0.5, y + h - 0.14, y + h - 0.04, sz * (hz - 0.6), sz * (hz - 0.45)));
    for (const sx of [x0 + 0.5, x1 - 0.5]) glow(sbox(sx - 0.075, sx + 0.075, y + h - 0.14, y + h - 0.04, -hz + 0.6, hz - 0.6));
    add(sbox(x0 + 1.4, x0 + 6.6, y, y + 1.1, -hz + 0.6, -hz + 1.4), 0x5b3a22);
    gold(sbox(x0 + 1.35, x0 + 6.65, y + 1.1, y + 1.16, -hz + 0.55, -hz + 1.45));
    add(sbox(x0 + 1.2, x0 + 6.8, y + 1.9, y + 2.0, -hz + 0.12, -hz + 0.5), 0x5b3a22);
    for (let i = 0; i < 6; i++) glow(sbox(x0 + 1.6 + i * 0.85, x0 + 1.8 + i * 0.85, y + 2.0, y + 2.3, -hz + 0.2, -hz + 0.4));
    {
      const px = x1 - 4;
      const pz = hz - 3;
      add(sbox(px - 0.75, px + 0.75, y + 0.7, y + 1.0, pz - 1.2, pz + 1.0), 0x0b0b10);
      add(sbox(px - 0.7, px + 0.7, y + 1.0, y + 1.05, pz - 1.15, pz + 0.95), 0x111118);
      add(sbox(px - 0.72, px + 0.72, y + 0.98, y + 1.02, pz - 1.4, pz - 1.2), 0xf8f8f8);
      add(sbox(px - 0.05, px + 0.05, y + 1.0, y + 1.9, pz + 0.1, pz + 0.2), 0x0b0b10);
      for (const [dx, dz] of [[-0.6, -1.0], [0.6, -1.0], [0, 0.8]]) gold(sbox(px + dx - 0.06, px + dx + 0.06, y, y + 0.7, pz + dz - 0.06, pz + dz + 0.06));
      add(sbox(px - 0.5, px + 0.5, y, y + 0.5, pz - 2.2, pz - 1.8), 0x0b0b10);
    }
    for (const s of [1, -1]) {
      const sx = (x0 + x1) / 2 - 1.5;
      add(sbox(sx - 1.8, sx + 1.8, y, y + 0.45, s * 2.2 - 0.5, s * 2.2 + 0.5), 0xf1ead8);
      add(sbox(sx - 1.8, sx + 1.8, y + 0.45, y + 0.95, s * 2.2 + s * 0.35, s * 2.2 + s * 0.55), 0xf1ead8);
    }
    add(sbox((x0 + x1) / 2 - 2.2, (x0 + x1) / 2 - 0.8, y, y + 0.4, -0.6, 0.6), 0x5b3a22);
    // The chandelier: a ring of glowing drops under the roof.
    const cx = wx((x0 + x1) / 2);
    const cz = wz(0);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = i % 2 ? 1.1 : 0.7;
      const gg = new THREE.SphereGeometry(0.1, 6, 4);
      gg.translate(cx + Math.cos(a) * r, y + h - 0.9 - (i % 3) * 0.12, cz + Math.sin(a) * r);
      glow(gg);
    }
    gold(rod(new THREE.Vector3(cx, y + h, cz), new THREE.Vector3(cx, y + h - 0.7, cz), 0.05));
  }
  // ---- The bridge and its wings, the mast and the radar dome.
  {
    const { x0, x1, hz, h, door, wingX0, wingX1, wingHz } = BRIDGE;
    const y = SUN;
    // Aft wall with a door, a low console wall forward under the windows.
    add(sbox(x0 - 0.15, x0 + 0.15, y, y + h, -hz, -door), 0xf8f6f0);
    add(sbox(x0 - 0.15, x0 + 0.15, y, y + h, door, hz), 0xf8f6f0);
    add(sbox(x0 - 0.15, x0 + 0.15, y + 2.5, y + h, -door, door), 0xf8f6f0);
    add(sbox(x1 - 0.5, x1, y, y + 1.1, -hz, hz), 0xf8f6f0);
    addTint(sbox(x1 - 0.3, x1 - 0.1, y + 1.1, y + h - 0.2, -hz, hz));
    for (const [a, b] of [[x0, wingX0], [wingX1, x1]]) {
      for (const s of [1, -1]) {
        add(sbox(a, b, y, y + 1.1, s * (hz - 0.15), s * (hz + 0.15)), 0xf8f6f0);
        addTint(sbox(a, b, y + 1.1, y + h - 0.2, s * (hz - 0.08), s * (hz + 0.08)));
      }
    }
    add(sbox(x0 - 0.3, x1 + 0.5, y + h, y + h + 0.45, -hz - 0.4, hz + 0.4), 0xf8f6f0);
    gold(sbox(x0 - 0.32, x1 + 0.52, y + h + 0.15, y + h + 0.27, -hz - 0.42, hz + 0.42));
    // The helm: a console and a wheel in walnut and brass.
    const hx = x1 - 2.0;
    add(sbox(hx - 0.6, hx + 0.6, y, y + 1.0, -1.4, 1.4), 0x1d2433);
    glow(sbox(hx + 0.45, hx + 0.6, y + 0.8, y + 1.0, -1.2, 1.2));
    const wheel = new THREE.TorusGeometry(0.45, 0.04, 6, 24);
    wheel.rotateY(Math.PI / 2);
    wheel.translate(wx(hx - 0.7), y + 1.35, wz(0));
    gold(wheel);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      gold(rod(new THREE.Vector3(wx(hx - 0.7), y + 1.35, wz(0)), new THREE.Vector3(wx(hx - 0.7), y + 1.35 + Math.sin(a) * 0.6, wz(Math.cos(a) * 0.6)), 0.025, 4));
    }
    add(sbox(hx - 0.45, hx - 0.35, y, y + 1.35, -0.05, 0.05), 0x5b3a22);
    // Wing floors and their consoles; a brass telescope on the starboard wing.
    for (const s of [1, -1]) {
      add(sbox(wingX0, wingX1, y - 0.5, y - 0.02, s * hz, s * wingHz), 0xf8f6f0);
      teakParts.push(deckPanel(wx(wingX0), wx(wingX1), wz(Math.min(s * hz, s * wingHz)), wz(Math.max(s * hz, s * wingHz)), y - 0.02));
      railGlass(wingX0, s * (wingHz - 0.15), wingX1, s * (wingHz - 0.15), y);
      railGlass(wingX0 + 0.15, s * hz, wingX0 + 0.15, s * wingHz, y);
      railGlass(wingX1 - 0.15, s * hz, wingX1 - 0.15, s * wingHz, y);
      add(sbox(wingX1 - 1.4, wingX1 - 0.4, y, y + 1.0, s * (wingHz - 1.6), s * (wingHz - 0.6)), 0x1d2433);
    }
    {
      const tx = 65;
      const tz = HALF_B - 0.4;
      gold(rod(new THREE.Vector3(wx(tx), y, wz(tz)), new THREE.Vector3(wx(tx), y + 1.2, wz(tz)), 0.05));
      gold(rod(new THREE.Vector3(wx(tx - 0.5), y + 1.25, wz(tz - 0.2)), new THREE.Vector3(wx(tx + 0.6), y + 1.45, wz(tz + 0.3)), 0.09, 8));
    }
    // The mast, a radar dome, lamps.
    const mx = x0 + 4;
    const mtop = y + h + 9;
    gold(rod(new THREE.Vector3(wx(mx), y + h, wz(0)), new THREE.Vector3(wx(mx), mtop, wz(0)), 0.22, 8));
    add(sbox(mx - 0.15, mx + 0.15, mtop - 3, mtop - 2.8, -3, 3), 0xf8f6f0);
    const dome = new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.translate(wx(mx - 3), y + h + 0.45, wz(0));
    add(dome, 0xffffff);
    const dome2 = new THREE.SphereGeometry(0.8, 14, 8);
    dome2.translate(wx(mx), mtop - 4.2, wz(0));
    add(dome2, 0xffffff);
    bulb(wx(mx), mtop + 0.2, wz(0), 0xfff4d0);
    bulb(wx(mx), mtop - 3, wz(-3), 0xff4040);
    bulb(wx(mx), mtop - 3, wz(3), 0x40ff70);
    // Dressing lines: the mast to the stem and the mast to the funnel and on to the stern.
    const top = new THREE.Vector3(wx(mx), mtop - 0.3, wz(0));
    const cols = [0xffe6a8, 0xfff4d0, 0xffd08a];
    string(top, new THREE.Vector3(wx(HALF_L - 1), MAIN + 1.5, wz(0)), 2.2, low ? 30 : 56, cols);
    string(top, new THREE.Vector3(wx((FUNNEL.x0 + FUNNEL.x1) / 2), FUNNEL.top + 0.2, wz(0)), 1.5, low ? 24 : 44, cols);
    string(new THREE.Vector3(wx((FUNNEL.x0 + FUNNEL.x1) / 2), FUNNEL.top + 0.2, wz(0)), new THREE.Vector3(wx(PLATFORM.x0 + 1), MAIN + 2.5, wz(0)), 3, low ? 34 : 64, cols);
  }
  // ---- The helipad: a painted circle and a parked helicopter (built below).
  const padTex = keep(
    canvas(512, 512, (g) => {
      g.fillStyle = "#3a4250";
      g.beginPath();
      g.arc(256, 256, 254, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#f1c84b";
      g.lineWidth = 16;
      g.beginPath();
      g.arc(256, 256, 226, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "#ffffff";
      g.font = `bold 260px ${SERIF}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("H", 256, 270);
      g.font = `italic 34px ${SERIF}`;
      g.fillStyle = "#f1c84b";
      g.fillText("THE WORLD", 256, 450);
    }),
  );
  const padMat = keep(new THREE.MeshStandardMaterial({ map: padTex, transparent: true, roughness: 0.7 }));
  {
    const g = keep(new THREE.CircleGeometry(HELIPAD.r, 48));
    g.rotateX(-Math.PI / 2);
    g.rotateY(-Math.PI / 2);
    g.translate(wx(HELIPAD.x), MAIN + 0.03, wz(HELIPAD.z));
    group.add(new THREE.Mesh(g, padMat));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      bulb(wx(HELIPAD.x) + Math.cos(a) * (HELIPAD.r + 0.3), MAIN + 0.1, wz(HELIPAD.z) + Math.sin(a) * (HELIPAD.r + 0.3), 0x6fe3ff);
    }
  }
  // ---- The aft lido on the main deck: loungers, umbrellas, the plaque and the board.
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const x = -103 + i * 3;
      add(sbox(x - 0.4, x + 0.4, MAIN, MAIN + 0.35, s * 9.5, s * 11.5), 0xffffff);
      add(sbox(x - 0.42, x + 0.42, MAIN + 0.36, MAIN + 0.42, s * 9.5, s * 11.2), 0x1d3557);
    }
    const ux = -99;
    const uz = s * 12.6;
    add(sbox(ux - 0.05, ux + 0.05, MAIN, MAIN + 2.4, uz - 0.05, uz + 0.05), 0xdddddd);
    const um = new THREE.ConeGeometry(1.8, 0.6, 10, 1, true);
    um.translate(wx(ux), MAIN + 2.6, wz(uz));
    add(um, 0xfbfaf6);
  }
  const plaqueTex = keep(
    canvas(512, 384, (g) => {
      g.fillStyle = "#14203a";
      g.fillRect(0, 0, 512, 384);
      g.strokeStyle = GOLD;
      g.lineWidth = 6;
      g.strokeRect(12, 12, 488, 360);
      drawCrest(g, 256, 110, 74, null);
      g.fillStyle = GOLD;
      g.textAlign = "center";
      g.font = `500 42px ${SERIF}`;
      g.fillText("THE WORLD", 256, 232);
      g.font = `italic 22px ${SERIF}`;
      g.fillStyle = "#e9dcb5";
      g.fillText("Residences at Sea", 256, 266);
      g.font = `18px ${SERIF}`;
      g.fillText("The Founders' Circle · 165 households", 256, 306);
      g.fillText("Never the same port twice.", 256, 338);
    }),
  );
  const boardTex = keep(
    canvas(512, 384, (g) => {
      g.fillStyle = "#0e1628";
      g.fillRect(0, 0, 512, 384);
      g.strokeStyle = GOLD;
      g.lineWidth = 4;
      g.strokeRect(10, 10, 492, 364);
      g.fillStyle = GOLD;
      g.font = `500 30px ${SERIF}`;
      g.textAlign = "center";
      g.fillText("VOYAGES OF THE WORLD", 256, 52);
      g.textAlign = "left";
      VOYAGES.forEach((v, i) => {
        const y = 100 + i * 46;
        g.fillStyle = i === 4 ? "#ffe39a" : "#e9dcb5";
        g.font = `italic 17px ${SERIF}`;
        g.fillText(v.when, 30, y);
        g.font = `${i === 4 ? "bold " : ""}21px ${SERIF}`;
        g.fillText(v.where, 170, y);
      });
    }),
  );
  for (const [tex, z] of [[plaqueTex, -8.6], [boardTex, 8.6]] as const) {
    const m = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2 }));
    const g = keep(new THREE.PlaneGeometry(2.2, 1.65));
    g.rotateY(Math.PI / 2);
    g.translate(wx(-98.3), MAIN + 1.45, wz(z));
    group.add(new THREE.Mesh(g, m));
    add(sbox(-98.5, -98.35, MAIN, MAIN + 2.4, z - 1.25, z + 1.25), 0x5b3a22);
    signs.push(group.children[group.children.length - 1] as THREE.Mesh);
  }
  // Deck lamps along the promenades.
  for (let x = -94; x < 60; x += 8) for (const s of [1, -1]) bulb(wx(x), MAIN + 1.2, wz(s * (HALF_B - 0.35)), 0xffe2a8);

  // ---- World Landing.
  {
    const j = JETTY;
    add(wbox(j.x - j.hx, j.x + j.hx, 0.7, 1.08, j.z0, j.z0 + 1.0), 0xd8d2c4);
    add(wbox(j.x - j.hx, j.x + j.hx, j.top - 0.4, j.top - 0.02, j.z0 + 1.0, j.z1), 0xe2ddd0);
    teakParts.push(deckPanel(j.x - j.hx, j.x + j.hx, j.z0 + 1.0, j.z1, j.top - 0.02, 3));
    // The red carpet, and gold stanchions with a velvet rope.
    add(wbox(j.x - 1.0, j.x + 1.0, j.top, j.top + 0.015, j.z0 + 0.2, j.z1 - 4), 0x9c1c2b);
    for (let z = j.z0 + 3; z < j.z1 - 6; z += 4) {
      for (const s of [1, -1]) {
        gold(wbox(j.x + s * 1.35 - 0.04, j.x + s * 1.35 + 0.04, j.top, j.top + 0.95, z - 0.04, z + 0.04));
        if (z + 4 < j.z1 - 6) add(rod(new THREE.Vector3(j.x + s * 1.35, j.top + 0.85, z), new THREE.Vector3(j.x + s * 1.35, j.top + 0.85, z + 4), 0.035, 4), 0x7a1020);
      }
    }
    for (let z = j.z0 + 6; z < j.z1; z += 6) for (const s of [1, -1]) add(wbox(j.x + s * (j.hx + 0.2) - 0.18, j.x + s * (j.hx + 0.2) + 0.18, -6, j.top - 0.3, z - 0.18, z + 0.18), 0x6b5a48);
    // Glass rails as `shipBoxes` has them.
    const jr = (x0: number, z0: number, x1: number, z1: number) => {
      const g = wbox(x0, x1, j.top, j.top + RAIL_H - 0.06, z0, z1);
      addGlass(g);
      gold(rod(new THREE.Vector3((x0 + x1) / 2 - (x1 - x0) / 2, j.top + RAIL_H, (z0 + z1) / 2 - (z1 - z0) / 2), new THREE.Vector3((x0 + x1) / 2 + (x1 - x0) / 2, j.top + RAIL_H, (z0 + z1) / 2 + (z1 - z0) / 2), 0.035, 4));
    };
    jr(j.x - j.hx + 0.1, j.z0 + 3, j.x - j.hx + 0.14, j.z1);
    jr(j.x + j.hx - 0.14, j.z0 + 3, j.x + j.hx - 0.1, j.z1 - 8);
    jr(j.x - j.hx, j.z1 - 0.14, j.x + j.hx, j.z1 - 0.1);
    // The pavilion at the sea end: four white columns and a navy canopy with the name.
    const pz = j.z1 - 4;
    for (const [dx, dz] of [[-2.6, -3], [2.6, -3], [-2.6, 3], [2.6, 3]]) add(wbox(j.x + dx - 0.18, j.x + dx + 0.18, j.top, j.top + 3.4, pz + dz - 0.18, pz + dz + 0.18), 0xf8f6f0);
    add(wbox(j.x - 3.2, j.x + 3.2, j.top + 3.4, j.top + 3.7, pz - 3.6, pz + 3.6), 0x14203a);
    gold(wbox(j.x - 3.25, j.x + 3.25, j.top + 3.4, j.top + 3.48, pz - 3.65, pz + 3.65));
    // Lamps along the jetty.
    for (let z = j.z0 + 4; z < j.z1; z += 10) {
      add(wbox(j.x - j.hx + 0.3, j.x - j.hx + 0.42, j.top, j.top + 2.6, z - 0.06, z + 0.06), 0x14203a);
      const gl = new THREE.SphereGeometry(0.2, 10, 8);
      gl.translate(j.x - j.hx + 0.36, j.top + 2.75, z);
      glow(gl);
      bulb(j.x - j.hx + 0.36, j.top + 2.75, z, 0xffd9a0);
    }
  }
  const landingTex = keep(nameTex("THE WORLD", "Tender Landing · Residents and guests", 1024, 256));
  {
    const m = keep(new THREE.MeshStandardMaterial({ map: landingTex, roughness: 0.4, emissive: 0xffffff, emissiveMap: landingTex, emissiveIntensity: 0.2 }));
    for (const s of [1, -1]) {
      const g = keep(new THREE.PlaneGeometry(6.2, 1.55));
      if (s > 0) g.rotateY(Math.PI);
      g.translate(JETTY.x, JETTY.top + 4.5, JETTY.z1 - 4 + s * 3.66);
      const mesh = new THREE.Mesh(g, m);
      signs.push(mesh);
      group.add(mesh);
    }
    add(wbox(JETTY.x - 3.2, JETTY.x + 3.2, JETTY.top + 3.7, JETTY.top + 5.3, JETTY.z1 - 4 - 3.62, JETTY.z1 - 4 + 3.62), 0x14203a);
  }

  // ---- Merge the static ship.
  const mergeTo = (list: THREE.BufferGeometry[], mat: THREE.Material, name: string, order = 0) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    for (const p of list) p.dispose();
    if (!g) return null;
    keep(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.renderOrder = order;
    group.add(m);
    return m;
  };
  mergeTo(parts, painted, "the-world-body");
  mergeTo(golds, goldMat, "the-world-brass");
  mergeTo(glows, glowMat, "the-world-lamps");
  mergeTo(tints, tintMat, "the-world-bridge-glass", 3);
  mergeTo(glass, glassMat, "the-world-glass", 3);
  {
    const g = mergeGeometries(teakParts, false);
    for (const p of teakParts) p.dispose();
    if (g) {
      keep(g);
      group.add(new THREE.Mesh(g, teak));
    }
  }
  const dot = softDot();
  if (dot) keep(dot);
  const bulbGeo = keep(new THREE.BufferGeometry());
  bulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(bulbPos, 3));
  bulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(bulbCol, 3));
  bulbGeo.computeBoundingSphere();
  const bulbMat = keep(new THREE.PointsMaterial({ size: low ? 1.3 : 1.1, map: dot ?? undefined, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  const bulbs = new THREE.Points(bulbGeo, bulbMat);
  bulbs.name = "the-world-lights";
  bulbs.visible = false;
  group.add(bulbs);

  // ---- The tenders: two sleek navy launches, one at each end.
  const tenderMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 }));
  const buildTender = (name: string) => {
    const tp: THREE.BufferGeometry[] = [];
    const tadd = (g: THREE.BufferGeometry, hex: number) => tp.push(paint(g, hex));
    // Built bow to +z: hull, a white cabin with tinted glass, cream seats, a gold line.
    tadd(wbox(-1.4, 1.4, -0.4, 0.75, -3.6, 2.4), 0x121d36);
    const bow = new THREE.ConeGeometry(1.4, 2.6, 4, 1);
    bow.rotateX(Math.PI / 2);
    bow.rotateZ(Math.PI / 4);
    bow.scale(1, 0.82, 1);
    bow.translate(0, 0.17, 3.7);
    tadd(bow, 0x121d36);
    tadd(wbox(-1.42, 1.42, 0.55, 0.62, -3.62, 2.42), 0xd8b25a);
    tadd(wbox(-1.25, 1.25, 0.75, 0.8, -3.4, 2.4), 0xa77a4b);
    tadd(wbox(-1.1, 1.1, 0.8, 1.9, 0.0, 2.0), 0xf8f6f0);
    tadd(wbox(-1.12, 1.12, 1.25, 1.7, 1.8, 2.05), 0x1a2a3e);
    tadd(wbox(-1.1, 1.1, 0.8, 1.2, -3.2, -1.8), 0xf1ead8);
    tadd(wbox(-1.1, 1.1, 1.2, 1.5, -3.4, -3.1), 0xf1ead8);
    tadd(wbox(-0.15, 0.15, 1.9, 2.6, 0.6, 0.9), 0xd8b25a);
    const g = mergeGeometries(tp, false)!;
    for (const p of tp) p.dispose();
    keep(g);
    const m = new THREE.Mesh(g, tenderMat);
    m.name = name;
    group.add(m);
    return m;
  };
  const tenders = [
    { mesh: buildTender("the-world-tender-a"), home: false as boolean, atShip: false, run: null as null | { t: number; outbound: boolean; rider: boolean }, dwell: 0 },
    { mesh: buildTender("the-world-tender-b"), home: true as boolean, atShip: true, run: null as null | { t: number; outbound: boolean; rider: boolean }, dwell: 0 },
  ];
  const placeTender = (tm: (typeof tenders)[number], x: number, z: number, yaw: number, bob: number) => {
    tm.mesh.position.set(x, 0.4 + bob, z);
    tm.mesh.rotation.set(0, yaw, 0);
  };

  // ---- The helicopter.
  const heli = new THREE.Group();
  heli.name = "the-world-helicopter";
  const rotor = new THREE.Group();
  {
    const hp: THREE.BufferGeometry[] = [];
    const hadd = (g: THREE.BufferGeometry, hex: number) => hp.push(paint(g, hex));
    // Nose to +z.
    const body = new THREE.SphereGeometry(1.2, 16, 12);
    body.scale(1, 0.95, 1.7);
    body.translate(0, 1.5, 0.3);
    hadd(body, 0xf8f6f0);
    const glassNose = new THREE.SphereGeometry(1.0, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.2);
    glassNose.rotateX(Math.PI / 2);
    glassNose.scale(1.05, 0.9, 1.1);
    glassNose.translate(0, 1.65, 1.1);
    hadd(glassNose, 0x1a2a3e);
    hadd(wbox(-1.22, 1.22, 1.15, 1.3, -1.4, 2.0), 0xd8b25a);
    const boom = new THREE.CylinderGeometry(0.18, 0.32, 4.6, 8);
    boom.rotateX(Math.PI / 2);
    boom.translate(0, 1.75, -3.4);
    hadd(boom, 0x121d36);
    hadd(wbox(-0.06, 0.06, 1.6, 2.8, -5.8, -5.0), 0x121d36);
    hadd(wbox(-0.9, 0.9, 1.7, 1.8, -5.6, -5.2), 0x121d36);
    for (const s of [1, -1]) {
      hadd(wbox(s * 0.9 - 0.06, s * 0.9 + 0.06, 0.05, 0.12, -1.6, 2.0), 0xb9bec7);
      hadd(wbox(s * 0.9 - 0.04, s * 0.9 + 0.04, 0.1, 0.7, -0.8, -0.7), 0xb9bec7);
      hadd(wbox(s * 0.9 - 0.04, s * 0.9 + 0.04, 0.1, 0.7, 1.0, 1.1), 0xb9bec7);
    }
    hadd(wbox(-0.15, 0.15, 2.4, 2.75, -0.15, 0.15), 0x333a46);
    const g = mergeGeometries(hp, false)!;
    for (const p of hp) p.dispose();
    keep(g);
    heli.add(new THREE.Mesh(g, tenderMat));
    const blade = keep(paint(wbox(-0.14, 0.14, -0.03, 0.03, -5.2, 5.2), 0x22262e));
    const blade2 = keep(blade.clone());
    blade2.rotateY(Math.PI / 2);
    rotor.add(new THREE.Mesh(blade, tenderMat), new THREE.Mesh(blade2, tenderMat));
    rotor.position.set(0, 2.8, 0);
    heli.add(rotor);
  }
  // The mount's origin sits 0.6 m over the skids, like the plaza's chopper,
  // so the flight code's ground gap puts the skids on the deck.
  const HELI_GAP = 0.6;
  const heliHome = { x: wx(HELIPAD.x), y: MAIN + 0.02 + HELI_GAP, z: wz(HELIPAD.z), yaw: -Math.PI / 2 };
  const heliBody = new THREE.Group();
  heliBody.name = "the-world-helicopter-mount";
  heli.position.set(0, -HELI_GAP, 0);
  heliBody.add(heli);
  heliBody.position.set(heliHome.x, heliHome.y, heliHome.z);
  heliBody.rotation.y = heliHome.yaw;
  group.add(heliBody);
  let heliSpin = 0;
  const heliMount: PegasusWorld = {
    group: new THREE.Group(),
    body: heliBody,
    pose: null,
    update(dt) {
      const pose = this.pose;
      if (pose) {
        heliBody.position.set(pose.x, pose.y, pose.z);
        heliBody.rotation.set(pose.flap ? -0.05 : 0.04, pose.yaw, pose.bank * 0.6, "YXZ");
        heliSpin = Math.min(30, heliSpin + dt * 24);
      } else {
        heliBody.position.set(heliHome.x, heliHome.y, heliHome.z);
        heliBody.rotation.set(0, heliHome.yaw, 0);
        heliSpin = Math.max(0.4, heliSpin - dt * 8);
      }
      rotor.rotation.y += heliSpin * dt;
    },
    dispose() {},
  };

  // ---- Steam from the funnel when the horn sounds.
  const puffTex = dot;
  const puffMat = keep(new THREE.SpriteMaterial({ map: puffTex ?? undefined, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  const puffs = Array.from({ length: 10 }, () => {
    const s = new THREE.Sprite(puffMat.clone());
    keep(s.material);
    s.visible = false;
    group.add(s);
    return { s, t: 99 };
  });

  // ---- Horn (synthesised): two long blasts, a low chord through a filter.
  let ac: AudioContext | null = null;
  const ensureAudio = () => {
    if (ac) return ac;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new AC();
    } catch {
      ac = null;
    }
    return ac;
  };
  const blast = (c: AudioContext, t: number, len: number, vol: number) => {
    const out = c.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(vol, t + 0.25);
    out.gain.setValueAtTime(vol, t + len - 0.4);
    out.gain.linearRampToValueAtTime(0, t + len);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    lp.Q.value = 0.8;
    lp.connect(out);
    out.connect(c.destination);
    for (const [f, a] of [[73.4, 0.5], [110, 0.35], [146.8, 0.2], [55, 0.3]] as const) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * 0.97, t);
      o.frequency.linearRampToValueAtTime(f, t + 0.3);
      const g = c.createGain();
      g.gain.value = a;
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + len + 0.05);
    }
  };
  const chord = () => {
    const c = ensureAudio();
    if (!c) return;
    void c.resume();
    const t = c.currentTime + 0.02;
    [261.6, 329.6, 392, 523.3].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t + i * 0.06);
      g.gain.linearRampToValueAtTime(0.08, t + i * 0.06 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + 2.2);
      o.connect(g);
      g.connect(c.destination);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 2.3);
    });
  };
  let player = new THREE.Vector3();
  let hornCool = 0;
  const horn = () => {
    if (hornCool > 0) return;
    hornCool = 7;
    const d = player.distanceTo(new THREE.Vector3(wx((FUNNEL.x0 + FUNNEL.x1) / 2), FUNNEL.top, SHIP.z));
    const vol = Math.max(0, Math.min(0.32, 0.32 * (1 - d / 700)));
    const c = ensureAudio();
    if (c && vol > 0.01) {
      void c.resume();
      const t = c.currentTime + 0.05;
      blast(c, t, 2.1, vol);
      blast(c, t + 2.7, 2.1, vol);
    }
    puffs.forEach((p, i) => (p.t = -i * 0.35));
  };

  // ---- The rooms inside (the Galley, the Atrium, the Cove, the Spa).
  const interior = buildCruiseInterior({ lowDetail: low });
  group.add(interior.group);

  // ---- State.
  const boxes = shipBoxes();
  let nightK = 0;
  let night = false;
  let ride: null | { kind: "tender"; tm: (typeof tenders)[number]; outbound: boolean; t: number } = null;
  let card: CruiseUi["card"] = null;
  let cardAt: THREE.Vector3 | null = null;
  const lineIdx: Record<string, number> = {};
  const nextLine = (key: string, lines: string[]) => {
    const i = lineIdx[key] ?? 0;
    lineIdx[key] = i + 1;
    return lines[i % lines.length];
  };
  let clock = 0;

  const nearSpot = (p: THREE.Vector3): Spot | null => {
    let best: Spot | null = null;
    let bd = Infinity;
    for (const s of SPOTS) {
      if (Math.abs(p.y - s.y) > 2.2) continue;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < (s.reach ?? REACH) && d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };
  const idleTenderAt = (atShip: boolean) => tenders.find((t) => !t.run && t.atShip === atShip) ?? null;

  const startTender = (outbound: boolean) => {
    const tm = idleTenderAt(!outbound);
    if (!tm) {
      const away = tenders.find((t) => t.run && !t.run.rider);
      const left = away ? Math.ceil(TENDER_T - away.run!.t) + 2 : 20;
      host.say(`The tender is on its way back. About ${left} seconds.`, "🛥️");
      return false;
    }
    tm.run = { t: 0, outbound, rider: true };
    ride = { kind: "tender", tm, outbound, t: 0 };
    host.say(outbound ? "Pemberton's tender casts off for The World. Sit back." : "Back to Vibe City. Mind the wake.", "🛥️");
    return true;
  };
  const act = (p: THREE.Vector3) => {
    if (ride) return false;
    const s = nearSpot(p);
    if (!s) return false;
    switch (s.id) {
      case "tender-jetty":
        return startTender(true) || true;
      case "tender-ship":
        return startTender(false) || true;
      case "heli":
        if (!host.fly) return false;
        host.fly();
        return true;
      case "helm":
        horn();
        host.say(nextLine("horn", HORN_LINES), "📯");
        return true;
      case "bar":
        host.say(nextLine("bar", BAR_LINES), "🍹");
        return true;
      case "piano":
        chord();
        host.say(nextLine("piano", PIANO_LINES), "🎹");
        return true;
      case "galley":
        host.say(nextLine("galley", GALLEY_LINES), "🍳");
        return true;
      case "concierge":
        host.say(nextLine("concierge", CONCIERGE_LINES), "🛎️");
        return true;
      case "aquarium":
        host.say(nextLine("aquarium", AQUARIUM_LINES), "🐠");
        return true;
      case "spa":
        host.say(nextLine("spa", SPA_LINES), "🧖");
        return true;
      case "pool":
        host.say(nextLine("pool", POOL_LINES), "🏊");
        return true;
      case "telescope":
        host.say(nextLine("telescope", TELESCOPE_LINES), "🔭");
        return true;
      case "plaque":
        card = card?.title === "The World" ? null : { title: "The World", lines: PLAQUE };
        cardAt = p.clone();
        return true;
      case "board":
        card = card?.title === "Voyages of The World" ? null : { title: "Voyages of The World", lines: VOYAGES.map((v) => `${v.when}: ${v.where}. ${v.note}`) };
        cardAt = p.clone();
        return true;
    }
    return false;
  };

  const rideState = (): CruiseRideState | null => {
    if (!ride) return null;
    {
      const a = tenderAt(ride.t, ride.outbound);
      // Sit on the aft bench, facing forward.
      const sx = Math.sin(a.yaw);
      const sz = Math.cos(a.yaw);
      const bob = Math.sin(clock * 1.3) * 0.06;
      return { x: a.x - sx * 2.5, y: 1.17 + bob, z: a.z - sz * 2.5, yaw: a.yaw, pose: "rest-bench", done: a.done };
    }
    return null;
  };

  const spot = (k: CruiseSpot) => {
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y + 0.05, z);
    switch (k) {
      case "sundeck":
        return { pos: V(SPAWN_SUN.x, SPAWN_SUN.y, SPAWN_SUN.z), yaw: SPAWN_SUN.yaw };
      case "landing":
        return { pos: V(SPAWN_LANDING.x, SPAWN_LANDING.y, SPAWN_LANDING.z), yaw: SPAWN_LANDING.yaw };
      case "bridge":
        return { pos: V(wx(BRIDGE.x0 + 3), SUN, wz(0)), yaw: Math.PI / 2 };
      case "helipad":
        return { pos: V(wx(HELIPAD.x - 10), MAIN, wz(-4)), yaw: Math.PI / 2 };
      case "lounge":
        return { pos: V(wx(LOUNGE.x0 + 4), SUN, wz(0)), yaw: Math.PI / 2 };
      case "platform":
        return { pos: V(wx(PLATFORM.x0 + 3), PLATFORM.top, wz(0)), yaw: Math.PI / 2 };
      default:
        return { pos: V(SPAWN.x, SPAWN.y, SPAWN.z), yaw: SPAWN.yaw };
    }
  };

  const finishRide = (): CruiseRideState | null => {
    if (!ride) return null;
    let out: CruiseRideState;
    {
      const r = ride;
      r.tm.run = null;
      r.tm.atShip = r.outbound;
      r.tm.dwell = 0;
      const s = spot(r.outbound ? "platform" : "landing");
      if (!r.outbound) s.pos.set(JETTY.x, JETTY.top + 0.05, JETTY.z1 - 7);
      out = { x: s.pos.x, y: s.pos.y, z: s.pos.z, yaw: r.outbound ? Math.PI / 2 : Math.PI, pose: "rest-bench", done: true };
      host.say(r.outbound ? "Welcome aboard The World. Up the Grand Stair to the decks." : "World Landing. The tender will wait for you.", r.outbound ? "🌐" : "🛥️");
    }
    ride = null;
    return out;
  };

  const update = (dt: number, p: THREE.Vector3, o: { night: boolean }) => {
    clock += dt;
    player = p;
    hornCool = Math.max(0, hornCool - dt);
    night = o.night;
    const target = o.night ? 1 : 0;
    nightK += (target - nightK) * Math.min(1, dt * 0.6);
    facadeMat.emissiveIntensity = 0.12 + nightK * 1.25;
    portMat.emissiveIntensity = 0.1 + nightK * 1.1;
    glowMat.emissiveIntensity = 0.4 + nightK * 1.6;
    signMat.emissiveIntensity = sternMat.emissiveIntensity = 0.15 + nightK * 0.7;
    tintMat.emissiveIntensity = 0.05 + nightK * 0.6;
    poolMat.emissiveIntensity = 0.35 + nightK * 0.9;
    bulbMat.opacity = Math.min(1, nightK * 1.2);
    bulbs.visible = nightK > 0.02;
    // Card closes once you walk away from it.
    if (card && cardAt && p.distanceTo(cardAt) > 5) card = null;
    // Tenders: the one carrying you is placed by `ride`; an empty one that
    // has dwelt long enough at the far end sails home.
    const far = Math.hypot(p.x - SHIP.x, p.z - SHIP.z) > 650;
    for (const tm of tenders) {
      if (tm.run && !tm.run.rider) {
        tm.run.t += dt;
        const a = tenderAt(tm.run.t, tm.run.outbound);
        placeTender(tm, a.x, a.z, a.yaw, 0);
        if (a.done) {
          tm.atShip = tm.run.outbound;
          tm.run = null;
        }
      } else if (!tm.run) {
        if (tm.atShip !== tm.home) {
          tm.dwell += dt;
          if (tm.dwell > 25) {
            tm.dwell = 0;
            tm.run = { t: 0, outbound: tm.home, rider: false };
          }
        }
        if (!far || tm.mesh.position.lengthSq() === 0) {
          const r = tenderRest(tm.atShip);
          placeTender(tm, r.x + (tm.home ? 0 : 0), r.z, r.yaw, Math.sin(clock * 1.1 + (tm.home ? 1 : 0)) * 0.05);
        }
      }
    }
    if (ride?.kind === "tender") {
      const a = tenderAt(ride.t, ride.outbound);
      placeTender(ride.tm, a.x, a.z, a.yaw, Math.sin(clock * 1.3) * 0.06);
    }
    heliMount.update(dt, 0);
    interior.update(dt, p, nightK);
    // Steam puffs.
    const fx = wx((FUNNEL.x0 + FUNNEL.x1) / 2);
    for (const pf of puffs) {
      if (pf.t > 6) {
        pf.s.visible = false;
        continue;
      }
      pf.t += dt;
      if (pf.t < 0) continue;
      const k = pf.t / 6;
      pf.s.visible = true;
      pf.s.position.set(fx - k * 8, FUNNEL.top + 1 + k * 14, SHIP.z + Math.sin(pf.t * 2) * 0.8);
      pf.s.scale.setScalar(2 + k * 9);
      (pf.s.material as THREE.SpriteMaterial).opacity = 0.55 * (1 - k);
    }
  };

  // Settle the tenders on their first frame.
  for (const tm of tenders) {
    const r = tenderRest(tm.atShip);
    placeTender(tm, r.x, r.z, r.yaw, 0);
  }

  return {
    group,
    boxes,
    entrance: new THREE.Vector3(SPAWN_LANDING.x, SPAWN_LANDING.y, SPAWN_LANDING.z),
    act,
    canAct: (p) => !ride && !!nearSpot(p),
    riding: () => ride?.kind ?? null,
    ride: (dt) => {
      if (!ride) return null;
      ride.t += dt;
      const s = rideState();
      if (s?.done) return finishRide();
      return s;
    },
    ui: () => {
      const here = aboard(player.x, player.z, player.y) || onLanding(player.x, player.z);
      const s = ride ? null : nearSpot(player);
      return {
        night,
        here,
        deck: here && !onLanding(player.x, player.z) ? deckName(player.x, player.z, player.y) : here ? "World Landing" : null,
        near: s ? { id: s.id, name: s.name, emoji: s.emoji, verb: s.verb } : null,
        riding: ride?.kind ?? null,
        left: ride ? Math.max(0, Math.ceil(TENDER_T - ride.t)) : 0,
        card,
      };
    },
    update,
    spot,
    board: (kind) => {
      startTender(kind === "tender");
    },
    heliMount,
    horn,
    skip: (seconds) => {
      if (ride) ride.t += seconds;
    },
    debug: () => ({
      ride: ride ? { kind: ride.kind, t: ride.t } : null,
      tenders: tenders.map((t) => ({ atShip: t.atShip, run: t.run, x: t.mesh.position.x, z: t.mesh.position.z })),
      heli: heliBody.position.toArray(),
      night: nightK,
      boxes: boxes.length,
    }),
    dispose: () => {
      interior.dispose();
      for (const t of trash) t.dispose();
      for (const p of puffs) (p.s.material as THREE.Material).dispose();
      void ac?.close();
      ac = null;
      group.removeFromParent();
    },
  };
}
