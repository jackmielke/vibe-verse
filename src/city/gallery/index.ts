/**
 * The Vibe Gallery: a white-cube art gallery on Vibe City's south block
 * (cell 7,8), across the street from the Vibe Cinema's marquee.
 *
 * Walk in through the door on the east side (it faces the cinema's), and
 * AI-made art hangs on every wall and on both faces of a freestanding wall
 * down the middle. A staircase just inside the door climbs to a balcony that
 * runs round three sides with a second floor of walls: `GALLERY_SLOTS`
 * frames in all, each with a picture light and a plaque.
 * Stand in front of one and press E (or tap the pill) for a closer look, a
 * full-screen view with its title, maker and a line about it; arrows walk
 * the room from there.
 *
 * What hangs is `art.ts`, one entry per piece. The frame takes each
 * picture's own shape once it loads.
 *
 * Like the arcade and the cinema: no real lights (every glow is an additive
 * quad, the art is unlit), so the city's materials never recompile. The art
 * starts loading only when you come within a block or so. The pill and the
 * closer look are plain DOM owned by this module, so the page only builds,
 * ticks and disposes it.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { ART, COMICS, NEXT_ISSUE, hangFor, utcDay, type Artwork, type ComicIssue } from "./art";

import { findBench, type Bench } from "../seats";
export { ART, COMICS, type Artwork, type ComicIssue } from "./art";

/** Cell (7,8) of the 9×9 district: world (120, 160). */
export const GALLERY_AT: [number, number] = [120, 160];
export const GALLERY_RESERVE = { gx: 7, gz: 8, ground: "pave" as const, trees: false };

const CX = GALLERY_AT[0];
const CZ = GALLERY_AT[1];
const HX = 13;
const HZ = 13;
const H = 11.6;
const T = 0.4;
const DOOR = 2.4; // half width
const DOOR_H = 4.4;
const X0 = CX - HX;
const X1 = CX + HX;
const Z0 = CZ - HZ;
const Z1 = CZ + HZ;
/** The freestanding wall down the middle. */
const PX0 = CX - 7;
const PX1 = CX + 7;
const PT = 0.3;
const PH = 5;
/** The upstairs balcony: its floor, how deep it is, and the stair up. */
const UP = 6;
const UP_THICK = 0.25;
const UP_DEPTH = 4.6;
const STAIR_X0 = X1 - T - 2.3;
const STAIR_Z0 = Z0 + T + 2.2;
const STAIR_Z1 = CZ - DOOR - 0.3;
const STEPS = 17;
/** Frames fit inside this box, keeping the picture's shape. */
const MAX_W = 4.6;
const MAX_H = 2.8;
const ART_Y = 3.2;
const UP_ART_Y = UP + 2.75;
/** How near before the art starts loading. */
const WAKE_DIST = 90;
/** How near a frame (and in front of it) for the closer-look pill. */
const LOOK_DIST = 5;

interface Slot {
  x: number;
  z: number;
  yaw: number;
  /** The frame box and the picture's centre height, when not the usual. */
  maxW?: number;
  maxH?: number;
  y?: number;
}

/**
 * The frames. Downstairs first: the north wall, the middle wall's north
 * face, the west wall, the south wall and the one spot on the east wall the
 * stair leaves free. Then the balcony: north, west, south. The middle wall's
 * south face is the Vibe Life Comics wall (`comicSlots`).
 */
const SLOTS: Slot[] = [
  ...[111, 117, 123, 129].map((x) => ({ x, z: Z0 + T, yaw: 0 })),
  ...[CX - 3.5, CX + 3.5].map((x) => ({ x, z: CZ - PT / 2, yaw: Math.PI })),
  ...[CZ - 9, CZ - 3, CZ + 3, CZ + 9].map((z) => ({ x: X0 + T, z, yaw: Math.PI / 2 })),
  ...[111, 117, 123, 129].map((x) => ({ x, z: Z1 - T, yaw: Math.PI })),
  { x: X1 - T, z: CZ + 8.5, yaw: -Math.PI / 2 },
  ...[126.5, 120, 113.5].map((x) => ({ x, z: Z0 + T, yaw: 0, y: UP_ART_Y })),
  ...[CZ - 9, CZ - 3, CZ + 3, CZ + 9].map((z) => ({ x: X0 + T, z, yaw: Math.PI / 2, y: UP_ART_Y })),
  ...[111, 117, 123, 129].map((x) => ({ x, z: Z1 - T, yaw: Math.PI, y: UP_ART_Y })),
];
export const GALLERY_SLOTS = SLOTS.length;

/** The comic wall: the middle wall's south face, 14 m wide and 5 m tall. */
const COMIC_Y = 2.6;
const COMIC_H = 3.0;
const COMIC_FACE = CZ + PT / 2;
/** Where the teaser card for the next issue stands, when one issue is up. */
const TEASER_X = CX + 4.6;

/**
 * Frames for the newest `n` issues (at most three). One issue hangs big
 * left of centre with the teaser card to its right; more share the wall.
 */
export function comicSlots(n: number): Slot[] {
  const k = Math.min(3, Math.max(0, n));
  if (k === 0) return [];
  if (k === 1) return [{ x: CX - 1.5, z: COMIC_FACE, yaw: 0, maxW: 6.2, maxH: COMIC_H, y: COMIC_Y }];
  const span = PX1 - PX0 - 0.6;
  const each = span / k;
  return Array.from({ length: k }, (_, i) => ({
    x: PX0 + 0.3 + each * (i + 0.5),
    z: COMIC_FACE,
    yaw: 0,
    maxW: each - 0.6,
    maxH: COMIC_H,
    y: COMIC_Y,
  }));
}

export interface Gallery {
  group: THREE.Group;
  boxes: WorldBox[];
  /** Just inside the door, for "take me to the gallery". */
  entrance: THREE.Vector3;
  /** In the north half, facing the Penguin Legion, for /city?spawn=gallery. */
  spawn: THREE.Vector3;
  /** Which way the spawn faces, as the page's camera yaw. */
  spawnYaw: number;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  /** The piece you are standing in front of, if any. */
  near(): Artwork | null;
  /** What is on the walls, frame by frame, for scripts. */
  hang(): Array<{ key: string; at: [number, number, number]; loaded: boolean } | null>;
  /** Open the closer look on a piece (by key), or on the one you face. */
  look(key?: string): void;
  close(): void;
  isOpen(): boolean;
  update(dt: number, player: THREE.Vector3): void;
  /** The four benches down the middle, for sitting and looking (src/city/seats.ts). */
  benches: Bench[];
  dispose(): void;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function fitText(x: CanvasRenderingContext2D, text: string, weight: string, size: number, maxW: number) {
  x.font = `${weight} ${size}px system-ui, sans-serif`;
  while (size > 10 && x.measureText(text).width > maxW) {
    size -= 2;
    x.font = `${weight} ${size}px system-ui, sans-serif`;
  }
}

function neonTex(text: string, color: string, w = 1024, h = 220): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#0d0d12";
    x.fillRect(0, 0, w, h);
    fitText(x, text, "900", Math.round(h * 0.6), w * 0.9);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = color;
    for (const blur of [h * 0.35, h * 0.16, h * 0.05]) {
      x.shadowBlur = blur;
      x.strokeStyle = color;
      x.lineWidth = h * 0.045;
      x.strokeText(text, w / 2, h / 2 + h * 0.03);
    }
    x.shadowBlur = h * 0.04;
    x.fillStyle = "#ffffff";
    x.fillText(text, w / 2, h / 2 + h * 0.03);
  });
}

function plaqueTex(a: Artwork): THREE.CanvasTexture {
  const w = 512;
  const h = 150;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#fbfaf6";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#d8d4ca";
    x.lineWidth = 4;
    x.strokeRect(2, 2, w - 4, h - 4);
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    x.fillStyle = "#16161a";
    fitText(x, a.title, "800", 36, w - 40);
    x.fillText(a.title, 20, 52);
    x.fillStyle = "#6a6a72";
    fitText(x, a.by, "600", 26, w - 40);
    x.fillText(a.by, 20, 90);
    if (a.note) {
      x.fillStyle = "#8a8a92";
      fitText(x, a.note, "italic 500", 22, w - 40);
      x.fillText(a.note, 20, 126);
    }
  });
}

/** Fit a picture of aspect `a` (w / h) inside the frame box. */
function fit(a: number, mw = MAX_W, mh = MAX_H): [number, number] {
  return mw / a <= mh ? [mw, mw / a] : [mh * a, mh];
}

/** The comic wall's header: yellow block letters on a pink burst. */
function comicHeaderTex(): THREE.CanvasTexture {
  const w = 1024;
  const h = 160;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#ff4fa3";
    x.fillRect(0, 0, w, h);
    // Halftone dots, the comic-print look.
    x.fillStyle = "rgba(255,255,255,0.18)";
    for (let yy = 6; yy < h; yy += 12) for (let xx = (yy / 12) % 2 ? 6 : 0; xx < w; xx += 12) {
      x.beginPath();
      x.arc(xx, yy, 2.4, 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = "#111";
    x.lineWidth = 10;
    x.strokeRect(5, 5, w - 10, h - 10);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "italic 900 96px Impact, 'Arial Black', system-ui, sans-serif";
    x.lineJoin = "round";
    x.lineWidth = 16;
    x.strokeStyle = "#111";
    x.strokeText("VIBE LIFE COMICS", w / 2, h / 2 + 4);
    x.fillStyle = "#ffe14a";
    x.fillText("VIBE LIFE COMICS", w / 2, h / 2 + 4);
  });
}

/** The card beside the newest issue: what comes next. */
function teaserTex(next: { issue: number; title: string; line: string }): THREE.CanvasTexture {
  const w = 512;
  const h = 640;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#5ad0ff";
    x.fillRect(0, 0, w, h);
    x.fillStyle = "rgba(255,255,255,0.22)";
    for (let yy = 8; yy < h; yy += 16) for (let xx = (yy / 16) % 2 ? 8 : 0; xx < w; xx += 16) {
      x.beginPath();
      x.arc(xx, yy, 3.5, 0, Math.PI * 2);
      x.fill();
    }
    // A starburst behind the number.
    x.save();
    x.translate(w / 2, 250);
    x.beginPath();
    for (let i = 0; i < 28; i++) {
      const r = i % 2 ? 120 : 190;
      const a = (i / 28) * Math.PI * 2;
      x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    x.closePath();
    x.fillStyle = "#ffe14a";
    x.fill();
    x.lineWidth = 8;
    x.strokeStyle = "#111";
    x.stroke();
    x.restore();
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    const big = (t: string, y: number, size: number, fill: string) => {
      x.font = `italic 900 ${size}px Impact, 'Arial Black', system-ui, sans-serif`;
      while (size > 20 && x.measureText(t).width > w - 60) {
        size -= 4;
        x.font = `italic 900 ${size}px Impact, 'Arial Black', system-ui, sans-serif`;
      }
      x.lineWidth = size * 0.16;
      x.strokeStyle = "#111";
      x.strokeText(t, w / 2, y);
      x.fillStyle = fill;
      x.fillText(t, w / 2, y);
    };
    big("VIBE LIFE", 70, 70, "#ffffff");
    big(`#${next.issue}`, 250, 150, "#ff4fa3");
    big(next.title.toUpperCase(), 470, 64, "#ffffff");
    // A caption box, like the comic's own.
    x.fillStyle = "#ffe14a";
    x.fillRect(36, 520, w - 72, 84);
    x.lineWidth = 6;
    x.strokeStyle = "#111";
    x.strokeRect(36, 520, w - 72, 84);
    x.fillStyle = "#111";
    fitText(x, "COMING SOON", "900", 34, w - 110);
    x.fillText("COMING SOON", w / 2, 548);
    fitText(x, next.line, "700", 24, w - 110);
    x.fillText(next.line, w / 2, 582);
    x.lineWidth = 10;
    x.strokeRect(5, 5, w - 10, h - 10);
  });
}

export function buildGallery(opts: {
  lowDetail?: boolean;
  art?: Artwork[];
  comics?: ComicIssue[];
  day?: number;
  /**
   * The Bureau Report (src/city/bureau/comic.ts), a living page drawn from
   * real raids. While only one issue hangs it takes the teaser card's spot.
   */
  live?: THREE.Texture;
} = {}): Gallery {
  const low = !!opts.lowDetail;
  const hung = hangFor(opts.art ?? ART, SLOTS.length, opts.day ?? utcDay());
  const comics = [...(opts.comics ?? COMICS)].sort((a, b) => a.issue - b.issue).slice(-3);
  const cSlots = comicSlots(comics.length);
  const group = new THREE.Group();
  group.name = "vibe-gallery";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const tex = <X extends THREE.Texture>(t: X) => (texs.push(t), t);

  const solid = (
    m: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number,
    collide = true,
  ) => {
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
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  geos.push(unitPlane);
  const plane = (m: THREE.Material, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const mesh = new THREE.Mesh(unitPlane, m);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  };

  const blob = tex(canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  }));
  const haloMats = new Map<string, THREE.MeshBasicMaterial>();
  const halo = (color: string, w: number, h: number, x: number, y: number, z: number, yaw: number, opacity: number) => {
    const k = `${color}|${opacity}`;
    let m = haloMats.get(k);
    if (!m) {
      m = mat(new THREE.MeshBasicMaterial({ color, map: blob, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      haloMats.set(k, m);
    }
    const mesh = plane(m, w, h, x, y, z, yaw);
    mesh.renderOrder = 2;
    return mesh;
  };

  // ---- Materials -----------------------------------------------------------
  const outer = mat(new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.85 }));
  const wall = mat(new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.95, emissive: 0x4a4844 }));
  const darkTrim = mat(new THREE.MeshStandardMaterial({ color: 0x1b1b20, roughness: 0.5, metalness: 0.4 }));
  const roofM = mat(new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.9 }));
  const ceilM = mat(new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 1, emissive: 0x3a3936, side: THREE.DoubleSide }));
  const skylight = mat(new THREE.MeshBasicMaterial({ color: 0xf4f8ff }));
  const floorTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#b98d5e";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? "#c49a6a" : "#ad8254";
      x.fillRect(0, i * 32, 256, 31);
      x.fillStyle = "rgba(60,36,16,0.35)";
      x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 31);
    }
  }));
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(4, 4);
  const floorM = mat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, emissive: 0x2a1c10 }));
  floorM.polygonOffset = true;
  floorM.polygonOffsetFactor = -4;
  floorM.polygonOffsetUnits = -8;
  const frameM = mat(new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.4, metalness: 0.3 }));
  const benchTop = mat(new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.6, emissive: 0x1a1008 }));

  // ---- The shell -----------------------------------------------------------
  // East wall faces the cinema across the street, with the doors in the middle.
  solid(outer, X1 - T, X1, Z0, CZ - DOOR, 0, H);
  solid(outer, X1 - T, X1, CZ + DOOR, Z1, 0, H);
  solid(outer, X1 - T, X1, CZ - DOOR, CZ + DOOR, DOOR_H, H);
  solid(outer, X0, X0 + T, Z0, Z1, 0, H);
  solid(outer, X0, X1, Z0, Z0 + T, 0, H);
  solid(outer, X0, X1, Z1 - T, Z1, 0, H);
  solid(darkTrim, X0 - 0.12, X1 + 0.12, Z0 - 0.12, Z1 + 0.12, H, H + 0.3, false);
  solid(roofM, X0, X1, Z0, Z1, H + 0.3, H + 0.55);
  // A black door surround, and a low step.
  solid(darkTrim, X1, X1 + 0.15, CZ - DOOR - 0.3, CZ - DOOR, 0, DOOR_H + 0.3, false);
  solid(darkTrim, X1, X1 + 0.15, CZ + DOOR, CZ + DOOR + 0.3, 0, DOOR_H + 0.3, false);
  solid(darkTrim, X1, X1 + 0.15, CZ - DOOR - 0.3, CZ + DOOR + 0.3, DOOR_H, DOOR_H + 0.3, false);
  // Inside faces: gallery white.
  plane(wall, Z1 - Z0 - 2 * T, H, X0 + T + 0.01, H / 2, CZ, Math.PI / 2);
  plane(wall, X1 - X0 - 2 * T, H, CX, H / 2, Z0 + T + 0.01, 0);
  plane(wall, X1 - X0 - 2 * T, H, CX, H / 2, Z1 - T - 0.01, Math.PI);
  plane(wall, CZ - DOOR - Z0 - T, H, X1 - T - 0.01, H / 2, (Z0 + T + CZ - DOOR) / 2, -Math.PI / 2);
  plane(wall, Z1 - T - CZ - DOOR, H, X1 - T - 0.01, H / 2, (Z1 - T + CZ + DOOR) / 2, -Math.PI / 2);
  plane(wall, DOOR * 2, H - DOOR_H, X1 - T - 0.01, (H + DOOR_H) / 2, CZ, -Math.PI / 2);
  // Ceiling, with three long skylights.
  {
    const c = plane(ceilM, X1 - X0 - 2 * T, Z1 - Z0 - 2 * T, CX, H - 0.01, CZ, 0);
    c.rotation.x = Math.PI / 2;
    for (const z of [CZ - 7, CZ, CZ + 7]) {
      const s = plane(skylight, X1 - X0 - 6, 1.2, CX, H - 0.03, z, 0);
      s.rotation.x = Math.PI / 2;
    }
  }
  // Wooden floor, lifted clear of the block's paving.
  {
    const f = plane(floorM, X1 - X0 - 2 * T, Z1 - Z0 - 2 * T, CX, 0.09, CZ, 0);
    f.rotation.x = -Math.PI / 2;
    f.receiveShadow = true;
  }
  // ---- Upstairs: a balcony on three sides, and the stair up from the door ---
  {
    const inX0 = X0 + T;
    const inX1 = X1 - T;
    const inZ0 = Z0 + T;
    const inZ1 = Z1 - T;
    const holeX0 = inX0 + UP_DEPTH;
    const holeZ0 = inZ0 + UP_DEPTH;
    const holeZ1 = inZ1 - UP_DEPTH;
    const decks: Array<[number, number, number, number]> = [
      [inX0, STAIR_X0, inZ0, holeZ0],
      [STAIR_X0, inX1, inZ0, STAIR_Z0],
      [inX0, holeX0, holeZ0, holeZ1],
      [inX0, inX1, holeZ1, inZ1],
    ];
    for (const [x0, x1, z0, z1] of decks) {
      solid(ceilM, x0, x1, z0, z1, UP - UP_THICK, UP - 0.02);
      boxes[boxes.length - 1].height = UP;
      const f = plane(floorM, x1 - x0, z1 - z0, (x0 + x1) / 2, UP, (z0 + z1) / 2, 0);
      f.rotation.x = -Math.PI / 2;
    }
    // The stair climbs north along the east wall, a slab per step.
    const run = (STAIR_Z1 - STAIR_Z0) / STEPS;
    const rise = UP / (STEPS + 1);
    for (let i = 0; i < STEPS; i++) {
      const z1 = STAIR_Z1 - i * run;
      const top = rise * (i + 1);
      solid(benchTop, STAIR_X0, inX1, z1 - run, z1, Math.max(0, top - 0.42), top);
    }
    // Glass balustrades with a black rail along every open edge.
    const glass = mat(new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }));
    const rail = (x0: number, x1: number, z0: number, z1: number) => {
      solid(glass, x0, x1, z0, z1, UP, UP + 1.0).castShadow = false;
      solid(darkTrim, x0 - 0.02, x1 + 0.02, z0 - 0.02, z1 + 0.02, UP + 1.0, UP + 1.07, false);
    };
    rail(holeX0, STAIR_X0, holeZ0 - 0.06, holeZ0);
    rail(STAIR_X0 - 0.06, STAIR_X0, STAIR_Z0, holeZ0);
    rail(holeX0 - 0.06, holeX0, holeZ0, holeZ1);
    rail(holeX0, inX1, holeZ1, holeZ1 + 0.06);
    // The stair's own rail: slim posts and a sloping bar.
    const len = Math.hypot(STAIR_Z1 - STAIR_Z0, UP);
    const bar = solid(darkTrim, 0, 0.07, 0, len, 0, 0.07, false);
    bar.position.set(STAIR_X0 + 0.04, UP / 2 + 1.05, (STAIR_Z0 + STAIR_Z1) / 2);
    bar.rotation.x = Math.atan2(UP, STAIR_Z1 - STAIR_Z0);
    for (let i = 0; i < STEPS; i += 4) {
      const z = STAIR_Z1 - (i + 0.5) * run;
      const top = rise * (i + 1);
      solid(darkTrim, STAIR_X0 + 0.02, STAIR_X0 + 0.06, z - 0.02, z + 0.02, top, top + 1.0, false);
    }
  }
  // The wall down the middle, white with a dark skirting.
  solid(wall, PX0, PX1, CZ - PT / 2, CZ + PT / 2, 0, PH);
  solid(darkTrim, PX0 - 0.02, PX1 + 0.02, CZ - PT / 2 - 0.02, CZ + PT / 2 + 0.02, 0, 0.18, false);
  // Two benches each side of it, for sitting and looking.
  const benches: Bench[] = [];
  for (const z of [CZ - 6.5, CZ + 6.5]) {
    for (const x of [CX - 4, CX + 4]) {
      benches.push({ x, z, top: 0.5, yaw: 0, half: 1.8, depth: 0.45, backless: true });
      solid(benchTop, x - 1.8, x + 1.8, z - 0.45, z + 0.45, 0.38, 0.5);
      solid(darkTrim, x - 1.6, x - 1.4, z - 0.35, z + 0.35, 0, 0.38, false);
      solid(darkTrim, x + 1.4, x + 1.6, z - 0.35, z + 0.35, 0, 0.38, false);
    }
  }

  // ---- Out front -----------------------------------------------------------
  {
    const sign = mat(new THREE.MeshBasicMaterial({ map: tex(neonTex("VIBE GALLERY", "#ff5ad8")), toneMapped: false }));
    plane(sign, 8.5, 1.8, X1 + 0.06, 8.2, CZ, Math.PI / 2);
    halo("#ff5ad8", 12, 4, X1 + 0.1, 8.2, CZ, Math.PI / 2, 0.22);
    const sub = mat(new THREE.MeshBasicMaterial({ map: tex(neonTex("ART MADE WITH AI", "#5ae0ff", 1024, 140)), toneMapped: false }));
    plane(sub, 5.4, 0.74, X1 + 0.06, DOOR_H + 0.9, CZ, Math.PI / 2);
  }

  // ---- The art -------------------------------------------------------------
  // Every picture starts on a 1x1 grey stand-in, so swapping in the real one
  // changes a texture, not a shader.
  const blank = tex(new THREE.DataTexture(new Uint8Array([60, 60, 66, 255]), 1, 1));
  blank.needsUpdate = true;
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin("anonymous");

  interface Hung {
    art: Artwork;
    slot: Slot;
    pic: THREE.Mesh;
    picMat: THREE.MeshBasicMaterial;
    frame: THREE.Mesh;
    plaque: THREE.Mesh;
    light: THREE.Mesh;
    outside: Array<{ pic: THREE.Mesh; frame: THREE.Mesh; scale: number }>;
    loaded: boolean;
    comic: boolean;
  }
  const pieces: Hung[] = [];
  const along = (s: Slot, d: number) => new THREE.Vector3(Math.sin(s.yaw) * d, 0, Math.cos(s.yaw) * d);

  const sizeTo = (h: Hung, aspect: number) => {
    const [w, hh] = fit(aspect, h.slot.maxW, h.slot.maxH);
    h.pic.scale.set(w, hh, 1);
    h.frame.scale.set(w + 0.24, hh + 0.24, 0.06);
    h.plaque.position.y = (h.slot.y ?? ART_Y) - hh / 2 - 0.42;
    h.light.scale.set(w + 1.2, hh + 1.8, 1);
    for (const o of h.outside) {
      o.pic.scale.set(w * o.scale, hh * o.scale, 1);
      o.frame.scale.set((w + 0.24) * o.scale, (hh + 0.24) * o.scale, 0.06);
    }
  };

  const frameGeo = new THREE.BoxGeometry(1, 1, 1);
  geos.push(frameGeo);
  const hangOne = (s: Slot, art: Artwork, comic: boolean) => {
    const n = along(s, 1);
    const y = s.y ?? ART_Y;
    const picMat = mat(new THREE.MeshBasicMaterial({ map: blank, toneMapped: false }));
    const pic = plane(picMat, 1, 1, s.x + n.x * 0.09, y, s.z + n.z * 0.09, s.yaw);
    pic.userData.alwaysDraw = true;
    const frame = new THREE.Mesh(frameGeo, frameM);
    frame.position.set(s.x + n.x * 0.03, y, s.z + n.z * 0.03);
    frame.rotation.y = s.yaw;
    group.add(frame);
    const plaqueMat = mat(new THREE.MeshBasicMaterial({ map: tex(plaqueTex(art)), toneMapped: false }));
    const plaque = plane(plaqueMat, 1.2, 0.35, s.x + n.x * 0.06, y - 1.8, s.z + n.z * 0.06, s.yaw);
    // The picture light: a slim black bar over the frame and its warm wash.
    // The comic wall is lit by its header instead.
    if (!comic) {
      const bar = solid(darkTrim, 0, 0.6, 0, 0.12, 0, 0.1, false);
      bar.scale.set(4, 1, 1);
      bar.position.set(s.x + n.x * 0.35, y + (s.maxH ?? MAX_H) / 2 + 0.45, s.z + n.z * 0.35);
      bar.rotation.y = s.yaw;
    }
    const light = halo("#fff0d0", 1, 1, s.x + n.x * 0.11, y + 0.25, s.z + n.z * 0.11, s.yaw, comic ? 0.1 : 0.16);
    pieces.push({ art, slot: s, pic, picMat, frame, plaque, light, outside: [], loaded: false, comic });
  };
  SLOTS.forEach((s, i) => {
    const art = hung[i];
    if (art) hangOne(s, art, false);
  });
  cSlots.forEach((s, i) => hangOne(s, comics[i], true));

  // ---- The Vibe Life Comics wall -------------------------------------------
  if (comics.length) {
    const head = mat(new THREE.MeshBasicMaterial({ map: tex(comicHeaderTex()), toneMapped: false }));
    plane(head, 6.4, 1.0, CX, PH - 0.62, COMIC_FACE + 0.05, 0);
    halo("#ff4fa3", 9, 2.6, CX, PH - 0.62, COMIC_FACE + 0.07, 0, 0.14);
    if (opts.live && comics.length === 1) {
      const ch = COMIC_H * 0.92;
      const cw = ch * 0.8;
      const f = new THREE.Mesh(frameGeo, frameM);
      f.scale.set(cw + 0.2, ch + 0.2, 0.06);
      f.position.set(TEASER_X, COMIC_Y, COMIC_FACE + 0.03);
      group.add(f);
      // Not ours to dispose: the Bureau owns the page.
      const live = plane(mat(new THREE.MeshBasicMaterial({ map: opts.live, toneMapped: false })), cw, ch, TEASER_X, COMIC_Y, COMIC_FACE + 0.09, 0);
      live.userData.alwaysDraw = true;
    } else if (NEXT_ISSUE && comics.length === 1) {
      const card = mat(new THREE.MeshBasicMaterial({ map: tex(teaserTex(NEXT_ISSUE)), toneMapped: false }));
      const ch = COMIC_H * 0.92;
      const cw = ch * 0.8;
      const f = new THREE.Mesh(frameGeo, frameM);
      f.scale.set(cw + 0.2, ch + 0.2, 0.06);
      f.position.set(TEASER_X, COMIC_Y, COMIC_FACE + 0.03);
      group.add(f);
      plane(card, cw, ch, TEASER_X, COMIC_Y, COMIC_FACE + 0.09, 0);
    }
  }
  // The first piece and the newest comic (or the sixth piece), big on the
  // street front either side of the door, so you can see what is on from
  // the cinema's steps. Above them, two from upstairs.
  const right = comics.length ? pieces.length - 1 : Math.min(5, pieces.length - 1);
  const upFirst = pieces.findIndex((h) => h.slot.y === UP_ART_Y && h.slot.yaw !== 0);
  const fronts: Array<[number, number, number]> = [[0, CZ - 7.6, 4.0], [right, CZ + 7.6, 4.0]];
  if (upFirst >= 0) fronts.push([upFirst, CZ - 7.6, 8.5], [Math.min(upFirst + 3, pieces.length - 1 - cSlots.length), CZ + 7.6, 8.5]);
  for (const [idx, z, y] of fronts) {
    const h = pieces[idx];
    if (!h) continue;
    const pic = plane(h.picMat, 1, 1, X1 + 0.1, y, z, Math.PI / 2);
    pic.userData.alwaysDraw = true;
    const frame = new THREE.Mesh(frameGeo, frameM);
    frame.position.set(X1 + 0.03, y, z);
    frame.rotation.y = Math.PI / 2;
    group.add(frame);
    h.outside.push({ pic, frame, scale: 1.15 });
  }
  pieces.forEach((h) => sizeTo(h, 16 / 9));

  let woke = false;
  const wake = () => {
    if (woke) return;
    woke = true;
    for (const h of pieces) {
      loader.load(h.art.src, (t) => {
        if (disposed) { t.dispose(); return; }
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        texs.push(t);
        h.picMat.map = t;
        h.picMat.needsUpdate = true;
        h.loaded = true;
        const img = t.image as { width?: number; height?: number } | undefined;
        if (img?.width && img?.height) sizeTo(h, img.width / img.height);
      }, undefined, () => { /* a missing picture keeps its grey card */ });
    }
  };

  // ---- Who is near what ----------------------------------------------------
  const containsP = (p: THREE.Vector3) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y < H;
  let nearPiece: Hung | null = null;
  const pick = (p: THREE.Vector3): Hung | null => {
    if (!containsP(p)) return null;
    // At a bench, E sits you down (the page's job), so the art steps aside.
    if (findBench(benches, p)) return null;
    let best: Hung | null = null;
    let bestD = LOOK_DIST;
    for (const h of pieces) {
      const dx = p.x - h.slot.x;
      const dz = p.z - h.slot.z;
      const n = along(h.slot, 1);
      // Upstairs and downstairs hang on the same walls: only this floor's.
      const above = (h.slot.y ?? ART_Y) - p.y;
      if (above < 0 || above > 4.5) continue;
      const front = dx * n.x + dz * n.z;
      if (front < 0.3) continue;
      const side = Math.abs(dx * n.z - dz * n.x);
      if (side > (h.slot.maxW ?? MAX_W) / 2 + 0.8) continue;
      const d = Math.hypot(dx, dz);
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  };

  // ---- The pill and the closer look (plain DOM) ----------------------------
  const root = document.createElement("div");
  root.dataset.galleryHud = "";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;font-family:system-ui,sans-serif;";
  const pill = document.createElement("button");
  pill.type = "button";
  pill.dataset.galleryPill = "";
  pill.style.cssText = [
    "position:absolute;left:50%;bottom:24%;transform:translateX(-50%);pointer-events:auto;display:none",
    "padding:10px 18px;border-radius:999px;border:2px solid rgba(255,90,216,0.7);color:#fff;font-size:14px;cursor:pointer",
    "background:rgba(20,12,24,0.62);backdrop-filter:blur(10px);box-shadow:0 0 24px rgba(255,90,216,0.4);max-width:86vw",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
  ].join(";");
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  root.appendChild(pill);
  const box = document.createElement("div");
  box.dataset.galleryLook = "";
  box.style.cssText = [
    "position:absolute;inset:0;display:none;pointer-events:auto;background:rgba(6,6,10,0.92)",
    "flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;color:#fff",
  ].join(";");
  const img = document.createElement("img");
  img.alt = "";
  img.style.cssText = "max-width:min(92vw,1600px);max-height:72vh;object-fit:contain;border:10px solid #111;box-shadow:0 10px 60px rgba(0,0,0,0.7);background:#222";
  const cap = document.createElement("div");
  cap.style.cssText = "text-align:center;max-width:90vw";
  const capT = document.createElement("div");
  capT.style.cssText = "font-weight:800;font-size:20px";
  const capB = document.createElement("div");
  capB.style.cssText = "opacity:0.75;font-size:14px;margin-top:2px";
  const capN = document.createElement("div");
  capN.style.cssText = "opacity:0.6;font-size:14px;font-style:italic;margin-top:4px";
  cap.append(capT, capB, capN);
  const btn = (label: string, css: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = `position:absolute;${css};width:48px;height:48px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.08);color:#fff;font-size:22px;cursor:pointer`;
    return b;
  };
  const closeB = btn("✕", "top:16px;right:16px");
  const prevB = btn("‹", "left:12px;top:50%;transform:translateY(-50%)");
  const nextB = btn("›", "right:12px;top:50%;transform:translateY(-50%)");
  const count = document.createElement("div");
  count.style.cssText = "position:absolute;top:24px;left:50%;transform:translateX(-50%);font-size:12px;letter-spacing:0.2em;text-transform:uppercase;opacity:0.7";
  box.append(img, cap, closeB, prevB, nextB, count);
  root.appendChild(box);
  document.body.appendChild(root);

  let openIdx = -1;
  const show = (i: number) => {
    if (!pieces.length) return;
    openIdx = ((i % pieces.length) + pieces.length) % pieces.length;
    const a = pieces[openIdx].art;
    img.src = a.src;
    capT.textContent = a.title;
    capB.textContent = a.by;
    capN.textContent = a.note ?? "";
    const p = pieces[openIdx];
    count.textContent = p.comic
      ? `📖 Vibe Life Comics · Issue #${(p.art as ComicIssue).issue}`
      : `🖼 Vibe Gallery · ${openIdx + 1} of ${pieces.length}`;
    box.style.display = "flex";
    pill.style.display = "none";
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const close = () => {
    openIdx = -1;
    box.style.display = "none";
  };
  const lookAt = (h: Hung | null) => { if (h) show(pieces.indexOf(h)); };
  pill.addEventListener("click", (e) => { e.stopPropagation(); lookAt(nearPiece); });
  closeB.addEventListener("click", (e) => { e.stopPropagation(); close(); });
  prevB.addEventListener("click", (e) => { e.stopPropagation(); show(openIdx - 1); });
  nextB.addEventListener("click", (e) => { e.stopPropagation(); show(openIdx + 1); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  for (const ev of ["pointerdown", "mousedown", "touchstart", "wheel"] as const) {
    box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  // Captured ahead of the page's own keys, so E here never also does
  // something else, and nothing moves you while you are looking.
  const onKey = (e: KeyboardEvent) => {
    if (openIdx >= 0) {
      if (e.code === "Escape" || (e.code === "KeyE" && !e.repeat)) close();
      else if (e.code === "ArrowLeft" || e.code === "KeyA") show(openIdx - 1);
      else if (e.code === "ArrowRight" || e.code === "KeyD") show(openIdx + 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.code === "KeyE" && !e.repeat && nearPiece) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      lookAt(nearPiece);
    }
  };
  window.addEventListener("keydown", onKey, true);
  let pillKey = "";

  let disposed = false;
  const snowMaterials: THREE.Material[] = [roofM];

  return {
    group,
    boxes,
    entrance: new THREE.Vector3(X1 - 2.5, 0, CZ),
    spawn: new THREE.Vector3(CX + 2, 0.1, CZ - 4.5),
    spawnYaw: 0,
    snowMaterials,
    contains: containsP,
    near: () => nearPiece?.art ?? null,
    hang: () => [...SLOTS, ...cSlots].map((s) => {
      const h = pieces.find((p) => p.slot === s);
      return h ? { key: h.art.key, at: [h.pic.position.x, h.pic.position.y, h.pic.position.z] as [number, number, number], loaded: h.loaded } : null;
    }),
    look(key) {
      lookAt(key ? pieces.find((h) => h.art.key === key) ?? null : nearPiece);
    },
    close,
    isOpen: () => openIdx >= 0,
    benches,
    update(_dt, player) {
      if (!woke && Math.hypot(player.x - CX, player.z - CZ) < WAKE_DIST) wake();
      nearPiece = pick(player);
      const k = nearPiece && openIdx < 0 ? nearPiece.art.key : "";
      if (k !== pillKey) {
        pillKey = k;
        if (nearPiece && k) {
          pill.textContent = `${nearPiece.comic ? "📖" : "🖼"} ${nearPiece.art.title}${touch ? " · tap to look closer" : " · E to look closer"}`;
          pill.style.display = "block";
        } else {
          pill.style.display = "none";
        }
      }
      // Walked out with it open (a teleport, say): put it away.
      if (openIdx >= 0 && !containsP(player)) close();
    },
    dispose() {
      disposed = true;
      window.removeEventListener("keydown", onKey, true);
      root.remove();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
