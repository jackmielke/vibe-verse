/**
 * The Vibe Day Parade: giant balloons, floats and a marching band down the
 * street past Vibe City's plaza, between cheering crowds.
 *
 * Jack (2026-11-28): "if you toggle parade, there's actually a [big holiday]
 * parade. Make a big street on one of the streets." It runs in either holiday
 * mode, and only then; the Holiday pill in the world controls turns it on.
 *
 * ## The route
 *
 * The east-west street along the north edge of the town plaza (z = -20), from
 * a START arch at x = -150 to a FINISH arch at x = +150. That street passes
 * the plaza, the Arcade and the Space Needle, which is the best frontage the
 * city has. While the parade is out the traffic fleet is told the street is
 * closed (`Traffic.closeStreet`): its own cars leave, and the cross streets
 * hold a red at every junction on it, so nothing drives through a balloon.
 *
 * ## The clock
 *
 * Where every unit is is a pure function of the wall clock (`paradeX`), so
 * two people watching on two machines see the same balloon at the same
 * corner, and a harness can `seek` instead of waiting. Units inflate out of
 * the start arch and deflate into the finish arch over the last few metres,
 * which is what hides the wrap.
 *
 * ## The cast
 *
 * Every balloon is an original character built from primitives (no real
 * parade's characters, names or marks): Vibey the robot, Biscuit the pug,
 * Lucky the Vibe Coin and Starla the star, plus one that changes with the
 * holiday (Gobbles the turkey, Sir Flurry the snowman). Floats: The Vibe
 * Verse, Cape Vibe's rocket, and a holiday float (a harvest cornucopia, or a
 * gingerbread house). Two marching bands. Everything is decoration and
 * nothing collides.
 */
import * as THREE from "three";
import type { Holiday } from "./holiday";

export const PARADE_ROUTE = { z: -20, x0: -150, x1: 150, speed: 2.4 };
const LENGTH = PARADE_ROUTE.x1 - PARADE_ROUTE.x0;

export type UnitKind = "band" | "balloon" | "float";
interface UnitDef { kind: UnitKind; name: string }

/** The lineup, front to back. Equal spacing round the loop. */
export const LINEUP: UnitDef[] = [
  { kind: "band", name: "Vibe Verse Marching Band" },
  { kind: "balloon", name: "Vibey" },
  { kind: "float", name: "The Vibe Verse" },
  { kind: "balloon", name: "Holiday" },
  { kind: "balloon", name: "Biscuit" },
  { kind: "float", name: "Holiday float" },
  { kind: "band", name: "Cape Vibe Drumline" },
  { kind: "balloon", name: "Lucky" },
  { kind: "float", name: "Cape Vibe" },
  { kind: "balloon", name: "Starla" },
];
const SPACING = LENGTH / LINEUP.length;
/** Metres at each end over which a unit grows in or shrinks away. */
const FADE = 10;

/** Distance along the route of unit `i` at time `t` seconds. 0 = the start arch. */
export function paradeD(t: number, i: number): number {
  const d = t * PARADE_ROUTE.speed - i * SPACING;
  return ((d % LENGTH) + LENGTH) % LENGTH;
}
/** World x of unit `i` at time `t`. */
export function paradeX(t: number, i: number): number {
  return PARADE_ROUTE.x0 + paradeD(t, i);
}
/** 0 at the arches, 1 in between. */
export function paradeScale(d: number): number {
  const s = (v: number) => {
    const k = Math.max(0, Math.min(1, v / FADE));
    return k * k * (3 - 2 * k);
  };
  return Math.min(s(d), s(LENGTH - d));
}
/** The clock time at which unit `i` stands at world x = `x`. */
export function paradeTimeFor(i: number, x: number): number {
  return (x - PARADE_ROUTE.x0 + i * SPACING) / PARADE_ROUTE.speed;
}

export interface ParadeUnitInfo { kind: UnitKind; name: string; x: number; z: number; scale: number; drawn: { x: number; y: number; visible: boolean } }

export interface Parade {
  group: THREE.Group;
  setOn(on: boolean): void;
  setTheme(h: Holiday): void;
  /** `nowMs` is the wall clock (Date.now()), so everybody's parade agrees. */
  update(dt: number, nowMs: number, camera: THREE.Camera): void;
  /** 0..1: how loud the nearest band is from here. */
  bandLevel(p: THREE.Vector3): number;
  units(): ParadeUnitInfo[];
  /**
   * Put the `n`th unit of a kind at world x (default 0, level with the plaza).
   * With `hold`, the procession stops there until the next seek without it:
   * under SwiftShader a frame takes long enough that it walks out of shot.
   * Harness only.
   */
  seekTo(kind: UnitKind, n: number, x?: number, hold?: boolean): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------

function textTexture(lines: string[], w: number, h: number, bg: string, fg: string, border: string) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = border; g.lineWidth = Math.round(h * 0.07);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
  const size = Math.floor((h * 0.6) / lines.length);
  g.font = `900 ${size}px "Trebuchet MS", system-ui, sans-serif`;
  lines.forEach((l, i) => g.fillText(l, w / 2, h * ((i + 0.5) / lines.length) + size * 0.04));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A coin face: a big V in a ring, drawn once. */
function coinTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f5c234"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#c98d12"; g.lineWidth = 14;
  g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#b67a0c";
  g.font = '900 150px "Trebuchet MS", system-ui, sans-serif';
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("V", 128, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function confettiTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(8, 12, 16, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A tiny deterministic random, so the crowd stands in the same place for everybody.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildParade(opts: { lowDetail?: boolean } = {}): Parade {
  const low = !!opts.lowDetail;
  const Z = PARADE_ROUTE.z;
  const group = new THREE.Group();
  group.name = "vibe-day-parade";
  group.visible = false;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const geo = <G extends THREE.BufferGeometry>(g: G) => { geos.push(g); return g; };
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
    mats.push(m);
    return m;
  };
  /** Balloon skin: glossy, a little self-lit so it reads against the sky. */
  const skin = (color: number) => std(color, { roughness: 0.32, metalness: 0.05, emissive: color, emissiveIntensity: 0.12 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = shadow;
    x.receiveShadow = false;
    return x;
  };
  const sphere = geo(new THREE.SphereGeometry(1, 24, 16));
  const lowSphere = geo(new THREE.SphereGeometry(1, 12, 8));
  const cyl = geo(new THREE.CylinderGeometry(1, 1, 1, 20));
  const cone = geo(new THREE.ConeGeometry(1, 1, 20));
  const box = geo(new THREE.BoxGeometry(1, 1, 1));
  const torus = geo(new THREE.TorusGeometry(1, 0.28, 10, 28));
  const blob = (m: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, g = sphere) => {
    const o = mesh(g, m);
    o.scale.set(sx, sy, sz);
    o.position.set(x, y, z);
    return o;
  };

  // ---- Colours --------------------------------------------------------
  const black = std(0x15151a, { roughness: 0.4 });
  const white = skin(0xf7f7fb);
  const gold = std(0xf2c14e, { metalness: 0.55, roughness: 0.3, emissive: 0x5a3c00, emissiveIntensity: 0.25 });

  // =====================================================================
  // Balloons. Each is built facing +x (the way the parade walks), its
  // belly about 4 m under its own origin, which is where the ropes tie on.
  // =====================================================================
  type Balloon = { group: THREE.Group; height: number; ties: Array<[number, number, number]>; spin?: THREE.Object3D };

  const vibeyBalloon = (): Balloon => {
    const g = new THREE.Group();
    const shell = skin(0xeef6f8);
    const teal = skin(0x2fd3c0);
    const screen = std(0x10202a, { roughness: 0.2, metalness: 0.2 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x7ff7ff, emissive: 0x7ff7ff, emissiveIntensity: 1.3 });
    mats.push(eye);
    // Head: a soft rounded cube.
    g.add(blob(shell, 4.2, 3.6, 4.2, 0, 1.2, 0));
    const face = blob(screen, 0.6, 2.4, 3.1, 3.75, 1.3, 0);
    g.add(face);
    for (const z of [-1.05, 1.05]) g.add(blob(eye, 0.3, 0.75, 0.5, 4.3, 1.7, z));
    // A smile of three dots.
    for (const [z, y] of [[-0.7, 0.55], [0, 0.35], [0.7, 0.55]] as const) g.add(blob(eye, 0.2, 0.22, 0.22, 4.33, y, z));
    // Antenna.
    const stalk = mesh(cyl, teal); stalk.scale.set(0.25, 2.2, 0.25); stalk.position.set(0, 5.7, 0); g.add(stalk);
    g.add(blob(teal, 0.8, 0.8, 0.8, 0, 7, 0));
    // Ears.
    for (const z of [-4.1, 4.1]) { const e = mesh(cyl, teal); e.scale.set(1.1, 0.7, 1.1); e.rotation.x = Math.PI / 2; e.position.set(0, 1.4, z); g.add(e); }
    // Little body and arms, waving.
    g.add(blob(teal, 2.2, 2.4, 2.4, -0.4, -3.4, 0));
    for (const s of [-1, 1]) {
      const arm = blob(shell, 0.7, 2.4, 0.7, 0.3, -2.6, s * 2.9);
      arm.rotation.x = s * -0.9;
      g.add(arm);
    }
    return { group: g, height: 16, ties: [[2, -5.5, -1.5], [2, -5.5, 1.5], [-2.5, -5.5, -1.5], [-2.5, -5.5, 1.5]] };
  };

  const pugBalloon = (): Balloon => {
    // Lying belly down, flying head first, the way real parade dogs do.
    const g = new THREE.Group();
    const fawn = skin(0xe3b878);
    const mask = skin(0x3a2c26);
    const tongue = skin(0xf07a8a);
    g.add(blob(fawn, 6, 3.2, 3.6, -1.5, 0, 0)); // body
    g.add(blob(fawn, 3.3, 3.1, 3.4, 4.6, 1.6, 0)); // head
    g.add(blob(mask, 1.6, 1.6, 2.2, 7.2, 1.2, 0)); // muzzle
    g.add(blob(black, 0.55, 0.45, 0.8, 8.6, 1.9, 0)); // nose
    g.add(blob(tongue, 0.5, 0.25, 0.6, 8.0, 0.1, 0));
    for (const z of [-1.4, 1.4]) {
      g.add(blob(white, 0.6, 0.75, 0.75, 7.0, 2.9, z));
      g.add(blob(black, 0.3, 0.45, 0.45, 7.45, 2.95, z));
      const ear = blob(mask, 0.6, 1.4, 1.2, 4.0, 4.2, z * 1.6);
      ear.rotation.x = z > 0 ? 0.6 : -0.6;
      g.add(ear);
    }
    // Paws hanging down, and a curly tail.
    for (const [x, z] of [[2.5, -2], [2.5, 2], [-5, -2], [-5, 2]] as const) g.add(blob(fawn, 1.1, 2, 1.1, x, -2.6, z));
    const tail = mesh(torus, fawn); tail.scale.setScalar(1.1); tail.position.set(-7.4, 2.2, 0); tail.rotation.y = Math.PI / 2; g.add(tail);
    // A red collar with a gold tag.
    const collar = mesh(torus, skin(0xd9303b)); collar.scale.set(2.6, 2.6, 2.6); collar.rotation.y = Math.PI / 2; collar.position.set(2.6, 0.8, 0); collar.scale.z = 1.5; g.add(collar);
    g.add(blob(gold, 0.5, 0.5, 0.15, 3.0, -1.7, 0));
    return { group: g, height: 14, ties: [[4, -4, -1.5], [4, -4, 1.5], [-4, -4, -1.5], [-4, -4, 1.5]] };
  };

  const coinBalloon = (): Balloon => {
    const g = new THREE.Group();
    const face = coinTexture();
    texs.push(face);
    const faceMat = new THREE.MeshStandardMaterial({ map: face, metalness: 0.4, roughness: 0.3, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.25 });
    mats.push(faceMat);
    const rim = std(0xe0a41c, { metalness: 0.6, roughness: 0.3, emissive: 0x4a3000, emissiveIntensity: 0.3 });
    const spin = new THREE.Group();
    // A coin on its edge: the cylinder's caps carry the face.
    const c = new THREE.Mesh(geo(new THREE.CylinderGeometry(5, 5, 1.6, 40)), [rim, faceMat, faceMat]);
    c.castShadow = true;
    c.rotation.x = Math.PI / 2;
    spin.add(c);
    // Big cartoon eyes on both faces, and stubby arms.
    for (const s of [-1, 1]) {
      for (const x of [-1.4, 1.4]) {
        const e = blob(white, 0.75, 0.95, 0.3, x, 1.9, s * 0.95);
        spin.add(e);
        spin.add(blob(black, 0.35, 0.45, 0.2, x + 0.1, 1.8, s * 1.15));
      }
    }
    for (const s of [-1, 1]) {
      const arm = blob(rim, 0.55, 2.2, 0.55, s * 5.6, -0.8, 0);
      arm.rotation.z = s * 0.7;
      spin.add(arm);
    }
    g.add(spin);
    return { group: g, height: 14, ties: [[0, -5, -1.2], [0, -5, 1.2], [-1.5, -5, 0], [1.5, -5, 0]], spin };
  };

  const starBalloon = (): Balloon => {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? 5.2 : 2.4;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    const starGeo = geo(new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.7, bevelSegments: 4 }));
    starGeo.translate(0, 0, -0.8);
    const yellow = skin(0xffd23f);
    const s = mesh(starGeo, yellow);
    s.rotation.y = Math.PI / 2; // face +x
    g.add(s);
    for (const z of [-1.1, 1.1]) {
      g.add(blob(white, 0.4, 0.9, 0.7, 1.9, 0.9, z));
      g.add(blob(black, 0.3, 0.5, 0.4, 2.15, 0.85, z));
      g.add(blob(skin(0xff8fa3), 0.2, 0.35, 0.5, 1.75, -0.4, z * 1.6));
    }
    const smile = mesh(torus, black); smile.scale.set(0.8, 0.8, 0.5); smile.rotation.y = Math.PI / 2; smile.position.set(1.9, -0.5, 0); g.add(smile);
    return { group: g, height: 15, ties: [[0, -5.2, -1.5], [0, -5.2, 1.5], [0, -3, -4], [0, -3, 4]] };
  };

  const turkeyBalloon = (): Balloon => {
    const g = new THREE.Group();
    const brown = skin(0x8a5530);
    g.add(blob(brown, 4, 3.6, 3.4, 0, 0, 0));
    g.add(blob(brown, 1.6, 2.8, 1.5, 3.4, 2.6, 0)); // neck
    g.add(blob(skin(0xc98a55), 1.5, 1.4, 1.4, 4.2, 4.6, 0)); // head
    const beak = mesh(cone, skin(0xf2a81d)); beak.scale.set(0.5, 1.2, 0.5); beak.rotation.z = -Math.PI / 2; beak.position.set(5.9, 4.5, 0); g.add(beak);
    g.add(blob(skin(0xd2272e), 0.5, 1.3, 0.5, 5.4, 3.4, 0)); // wattle
    for (const z of [-0.8, 0.8]) { g.add(blob(white, 0.4, 0.5, 0.4, 5.2, 5.1, z)); g.add(blob(black, 0.22, 0.28, 0.25, 5.45, 5.1, z * 1.1)); }
    // The fan: eight feathers in harvest colours.
    const feathers = [0xc0392b, 0xe67e22, 0xf1c40f, 0x8e5a2b, 0xd35400, 0xf39c12, 0xa0522d, 0xe74c3c];
    for (let i = 0; i < 8; i++) {
      const a = -1.25 + (i / 7) * 2.5;
      const f = blob(skin(feathers[i]), 1, 3.4, 0.6, -3.8 + Math.cos(a) * -0.5, 2.5 + Math.cos(a) * 2.5, Math.sin(a) * 4.2);
      f.rotation.x = -a;
      g.add(f);
    }
    for (const z of [-1.4, 1.4]) { const leg = blob(skin(0xf2a81d), 0.4, 1.8, 0.4, 0.5, -4.2, z); g.add(leg); }
    return { group: g, height: 14, ties: [[1.5, -5, -1.4], [1.5, -5, 1.4], [-2, -4, -2], [-2, -4, 2]] };
  };

  const snowmanBalloon = (): Balloon => {
    const g = new THREE.Group();
    const snow = skin(0xffffff);
    g.add(blob(snow, 3.6, 3.4, 3.6, 0, -2, 0));
    g.add(blob(snow, 2.7, 2.6, 2.7, 0, 2.8, 0));
    g.add(blob(snow, 2.1, 2.1, 2.1, 0, 6.6, 0));
    const hat = mesh(cyl, black); hat.scale.set(1.6, 2.4, 1.6); hat.position.set(0, 9.6, 0); g.add(hat);
    const brim = mesh(cyl, black); brim.scale.set(2.5, 0.25, 2.5); brim.position.set(0, 8.4, 0); g.add(brim);
    const band = mesh(cyl, skin(0xc62828)); band.scale.set(1.65, 0.45, 1.65); band.position.set(0, 8.85, 0); g.add(band);
    const nose = mesh(cone, skin(0xff7a1a)); nose.scale.set(0.45, 2.2, 0.45); nose.rotation.z = -Math.PI / 2; nose.position.set(3.0, 6.5, 0); g.add(nose);
    for (const z of [-0.8, 0.8]) g.add(blob(black, 0.3, 0.35, 0.3, 1.85, 7.3, z));
    for (const y of [3.6, 2.6, 1.6]) g.add(blob(black, 0.3, 0.3, 0.3, 2.65, y, 0));
    const scarf = mesh(torus, skin(0xc62828)); scarf.scale.set(2.2, 2.2, 2.2); scarf.rotation.x = Math.PI / 2; scarf.position.y = 4.6; g.add(scarf);
    const tailEnd = blob(skin(0x2e7d32), 0.6, 2, 0.5, 1.4, 3.2, 1.8); tailEnd.rotation.x = 0.3; g.add(tailEnd);
    for (const s of [-1, 1]) { const arm = blob(skin(0x6d4c2f), 0.3, 3, 0.3, 0, 3.4, s * 3.6); arm.rotation.x = s * -1.0; g.add(arm); }
    return { group: g, height: 13, ties: [[1.5, -5.2, -1.5], [1.5, -5.2, 1.5], [-1.5, -5.2, -1.5], [-1.5, -5.2, 1.5]] };
  };

  // =====================================================================
  // Floats: a 4 x 9 m wagon with a skirt that names it, and a topper.
  // =====================================================================
  const wagon = (title: string, bg: string, fg: string, trim: number) => {
    const g = new THREE.Group();
    const tex = textTexture([title], 1024, 150, bg, fg, "#ffffff");
    texs.push(tex);
    const sign = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 });
    mats.push(sign);
    const skirt = mesh(box, std(new THREE.Color(bg).getHex()));
    skirt.scale.set(9, 1.1, 4); skirt.position.y = 0.75; g.add(skirt);
    for (const s of [-1, 1]) {
      const p = mesh(geo(new THREE.PlaneGeometry(8.6, 1.0)), sign, false);
      p.position.set(0, 0.75, s * 2.01);
      if (s < 0) p.rotation.y = Math.PI;
      g.add(p);
    }
    const deck = mesh(box, std(trim)); deck.scale.set(9.2, 0.25, 4.2); deck.position.y = 1.4; g.add(deck);
    return g;
  };
  const riders: Array<{ g: THREE.Group; x: number; y: number; z: number }> = [];
  const rider = (g: THREE.Group, x: number, y: number, z: number) => riders.push({ g, x, y, z });

  const vibeVerseFloat = () => {
    const g = wagon("THE VIBE VERSE", "#4b2a9c", "#ffffff", 0x2fd3c0);
    const planet = blob(skin(0x5b7cfa), 2.2, 2.2, 2.2, -0.5, 4.2, 0);
    g.add(planet);
    const ring = mesh(torus, skin(0xffc85a)); ring.scale.set(3.4, 3.4, 0.6); ring.rotation.set(Math.PI / 2.3, 0.3, 0); ring.position.copy(planet.position); g.add(ring);
    const stand = mesh(cyl, gold); stand.scale.set(0.3, 1.6, 0.3); stand.position.set(-0.5, 2.2, 0); g.add(stand);
    for (const [x, y, z] of [[3, 3.4, 1.2], [-3.6, 3, -1.3], [2.6, 5.6, -1], [-3, 5.4, 1.1]] as const) g.add(blob(gold, 0.45, 0.45, 0.45, x, y, z, lowSphere));
    rider(g, 3.2, 1.55, -1.1); rider(g, 3.2, 1.55, 1.1); rider(g, -3.4, 1.55, 0);
    return g;
  };
  const rocketFloat = () => {
    const g = wagon("CAPE VIBE", "#20262e", "#ffd23f", 0xc0c7d0);
    const steel = std(0xd7dde4, { metalness: 0.8, roughness: 0.25 });
    const body = mesh(cyl, steel); body.scale.set(1.2, 7, 1.2); body.position.set(-0.5, 5, 0); g.add(body);
    const nose = mesh(cone, steel); nose.scale.set(1.2, 2.4, 1.2); nose.position.set(-0.5, 9.7, 0); g.add(nose);
    for (let i = 0; i < 4; i++) {
      const fin = mesh(box, std(0xd9303b)); fin.scale.set(0.15, 1.8, 1.4);
      const a = (i / 4) * Math.PI * 2;
      fin.position.set(-0.5 + Math.cos(a) * 1.3, 2.2, Math.sin(a) * 1.3); fin.rotation.y = -a; g.add(fin);
    }
    const flame = mesh(cone, new THREE.MeshStandardMaterial({ color: 0xffa12b, emissive: 0xff6a00, emissiveIntensity: 1.4 }));
    mats.push(flame.material as THREE.Material);
    flame.scale.set(0.9, 1.6, 0.9); flame.rotation.x = Math.PI; flame.position.set(-0.5, 1.1, 0); g.add(flame);
    rider(g, 3.2, 1.55, -1.1); rider(g, 3.2, 1.55, 1.1);
    return g;
  };
  const harvestFloat = () => {
    const g = wagon("HAPPY THANKSGIVING", "#a8441a", "#fff1d0", 0x6b4423);
    const horn = mesh(cone, std(0xc99a4a, { roughness: 0.9 })); horn.scale.set(1.8, 5, 1.8); horn.rotation.z = Math.PI / 2 + 0.25; horn.position.set(-1.2, 3.3, 0); g.add(horn);
    const pk = [0xe8771e, 0xc95a12, 0xf2b636, 0x9b2d20, 0x5e8a2a];
    for (let i = 0; i < 9; i++) g.add(blob(std(pk[i % pk.length], { roughness: 0.5 }), 0.7, 0.55, 0.7, 1.6 + (i % 3) * 0.9, 1.9 + Math.floor(i / 3) * 0.5, -1.1 + (i % 3) * 1.1));
    rider(g, -3.6, 1.55, -1.2); rider(g, -3.6, 1.55, 1.2);
    return g;
  };
  const gingerFloat = () => {
    const g = wagon("MERRY CHRISTMAS", "#b3202a", "#ffffff", 0x1f6b35);
    const ginger = std(0xa8642c, { roughness: 0.8 });
    const icing = std(0xffffff, { roughness: 0.5 });
    const house = mesh(box, ginger); house.scale.set(4, 3, 3.2); house.position.set(-1, 3, 0); g.add(house);
    for (const s of [-1, 1]) {
      const roof = mesh(box, ginger); roof.scale.set(4.6, 0.3, 2.6); roof.position.set(-1, 5.1, s * 0.95); roof.rotation.x = s * 0.75; g.add(roof);
      const edge = mesh(box, icing); edge.scale.set(4.7, 0.3, 0.3); edge.position.set(-1, 4.25, s * 1.9); g.add(edge);
    }
    const door = mesh(box, std(0xf06292)); door.scale.set(0.1, 1.6, 1); door.position.set(1.02, 2.3, 0); g.add(door);
    for (const z of [-1.1, 1.1]) { const w = mesh(box, std(0xfff59d, { emissive: 0xffe066, emissiveIntensity: 0.9 })); w.scale.set(0.1, 0.8, 0.7); w.position.set(1.02, 3.4, z); g.add(w); }
    // Candy canes at the corners and a little tree up front.
    const red = std(0xd32f2f);
    for (const [x, z] of [[3.6, -1.6], [3.6, 1.6], [-4, -1.6], [-4, 1.6]] as const) {
      const p = mesh(cyl, red); p.scale.set(0.18, 2.2, 0.18); p.position.set(x, 2.5, z); g.add(p);
      const hook = mesh(torus, red); hook.scale.set(0.35, 0.35, 0.6); hook.position.set(x + 0.35, 3.6, z); hook.rotation.z = 0; g.add(hook);
    }
    const tree = mesh(cone, std(0x1b5e20)); tree.scale.set(1.2, 2.8, 1.2); tree.position.set(2.8, 2.9, 0); g.add(tree);
    g.add(blob(gold, 0.3, 0.3, 0.3, 2.8, 4.45, 0, lowSphere));
    rider(g, 2.6, 1.55, -1.4); rider(g, 2.6, 1.55, 1.4);
    return g;
  };

  // =====================================================================
  // Build the lineup.
  // =====================================================================
  interface Unit {
    def: UnitDef;
    index: number;
    group: THREE.Group;
    balloon?: Balloon;
    /** Only shown under this holiday, or always when undefined. */
    theme?: Holiday;
    /** Alternates under the other holiday (same slot). */
    alt?: { theme: Holiday; group: THREE.Group; balloon?: Balloon };
  }
  const units: Unit[] = [];
  const holidayBalloon = { thanksgiving: turkeyBalloon(), christmas: snowmanBalloon() };
  const holidayFloat = { thanksgiving: harvestFloat(), christmas: gingerFloat() };
  const balloonFor: Record<string, () => Balloon> = { Vibey: vibeyBalloon, Biscuit: pugBalloon, Lucky: coinBalloon, Starla: starBalloon };
  LINEUP.forEach((def, index) => {
    const g = new THREE.Group();
    g.name = `parade-${def.name}`;
    const u: Unit = { def, index, group: g };
    if (def.kind === "balloon") {
      if (def.name === "Holiday") {
        u.balloon = holidayBalloon.thanksgiving;
        g.add(holidayBalloon.thanksgiving.group, holidayBalloon.christmas.group);
      } else {
        u.balloon = balloonFor[def.name]();
        g.add(u.balloon.group);
      }
    } else if (def.kind === "float") {
      if (def.name === "Holiday float") g.add(holidayFloat.thanksgiving, holidayFloat.christmas);
      else g.add(def.name === "Cape Vibe" ? rocketFloat() : vibeVerseFloat());
    }
    group.add(g);
    units.push(u);
  });
  const holidayBalloonUnit = units.find((u) => u.def.name === "Holiday")!;
  let theme: Holiday = "thanksgiving";

  // =====================================================================
  // People, all instanced: handlers, the bands, riders and the crowd.
  // =====================================================================
  interface Walker { unit: number; lx: number; lz: number; ly: number; role: "handler" | "band" | "major" | "rider"; inst: 0 | 1 | 2 | 3; phase: number; rope?: [number, number, number] }
  const walkers: Walker[] = [];
  units.forEach((u, ui) => {
    if (u.def.kind === "balloon") {
      // Eight handlers in two files, four on ropes.
      for (let k = 0; k < 8; k++) {
        const s = k % 2 === 0 ? -1 : 1;
        const row = Math.floor(k / 2);
        const lx = 4.5 - row * 3;
        const lz = s * (2.2 + (row % 2) * 0.5);
        const w: Walker = { unit: ui, lx, lz, ly: 0, role: "handler", inst: 0, phase: k * 0.7 };
        if (row === 0 || row === 3) w.rope = row === 0 ? [2, 0, s * 1.5] : [-2.5, 0, s * 1.5];
        walkers.push(w);
      }
    } else if (u.def.kind === "band") {
      walkers.push({ unit: ui, lx: 5, lz: 0, ly: 0, role: "major", inst: 0, phase: 0 });
      const rows = low ? 3 : 5;
      for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) {
        const inst = (r === rows - 1 ? 1 : r === 0 ? 3 : 2) as 1 | 2 | 3; // drums at the back, horns, trumpets in front
        walkers.push({ unit: ui, lx: 2.6 - r * 1.6, lz: -2.4 + c * 1.6, ly: 0, role: "band", inst, phase: 0 });
      }
    }
  });
  // Riders on the floats. A holiday float's riders only show with it.
  const riderTheme = new Map<Walker, Holiday>();
  for (const r of riders) {
    const ui = units.findIndex((u) => u.group.children.includes(r.g));
    if (ui < 0) continue;
    const w: Walker = { unit: ui, lx: r.x, lz: r.z, ly: r.y, role: "rider", inst: 0, phase: (r.x + r.z) * 3 };
    walkers.push(w);
    if (r.g === holidayFloat.christmas) riderTheme.set(w, "christmas");
    else if (r.g === holidayFloat.thanksgiving) riderTheme.set(w, "thanksgiving");
  }

  // The crowd: both kerbs, the whole route, skipping the cross streets.
  interface Fan { x: number; z: number; h: number; phase: number; hop: number }
  const fans: Fan[] = [];
  const rnd = rng(20261128);
  const crossings = [-140, -100, -60, -20, 20, 60, 100, 140];
  const rows = low ? [1.2] : [1.0, 1.9];
  for (const side of [-1, 1]) {
    for (const off of rows) {
      for (let x = PARADE_ROUTE.x0 + 6; x < PARADE_ROUTE.x1 - 6; x += low ? 1.6 : 0.95) {
        if (crossings.some((c) => Math.abs(x - c) < 7.5)) continue;
        if (rnd() < 0.18) continue; // gaps, so it reads as people, not a wall
        fans.push({
          x: x + (rnd() - 0.5) * 0.4,
          z: Z + side * (6 + off + rnd() * 0.3),
          h: rnd() < 0.15 ? 0.7 : 0.9 + rnd() * 0.2,
          phase: rnd() * Math.PI * 2,
          hop: rnd() < 0.35 ? 1 : 0.25,
        });
      }
    }
  }

  const bodyGeo = geo(new THREE.CapsuleGeometry(0.24, 0.85, 4, 8));
  bodyGeo.translate(0, 0.66, 0);
  const headGeo = geo(new THREE.SphereGeometry(0.17, 10, 8));
  const totalPeople = walkers.length + fans.length;
  const bodyMat = std(0xffffff, { roughness: 0.8 });
  const headMat = std(0xffffff, { roughness: 0.7 });
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, totalPeople);
  const heads = new THREE.InstancedMesh(headGeo, headMat, totalPeople);
  bodies.frustumCulled = false; heads.frustumCulled = false;
  bodies.castShadow = !low;
  group.add(bodies, heads);
  const coats = [0xc62828, 0x1565c0, 0x2e7d32, 0xf9a825, 0x6a1b9a, 0x37474f, 0xef6c00, 0x00838f, 0xad1457, 0x4e342e, 0xeeeeee, 0x283593];
  const skins = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x5c3a1e];
  const col = new THREE.Color();
  for (let i = 0; i < totalPeople; i++) {
    const w = i < walkers.length ? walkers[i] : null;
    const c = w ? (w.role === "band" || w.role === "major" ? 0xb71c1c : w.role === "handler" ? 0x1e88e5 : coats[i % coats.length]) : coats[Math.floor(rnd() * coats.length)];
    bodies.setColorAt(i, col.setHex(c));
    heads.setColorAt(i, col.setHex(skins[Math.floor(rnd() * skins.length)]));
  }
  // Band hats and instruments.
  const bandIdx = walkers.map((w, i) => (w.role === "band" || w.role === "major" ? i : -1)).filter((i) => i >= 0);
  const shakoGeo = geo(new THREE.CylinderGeometry(0.15, 0.17, 0.38, 10));
  const shakos = new THREE.InstancedMesh(shakoGeo, std(0xffffff, { roughness: 0.5 }), bandIdx.length);
  const plumeGeo = geo(new THREE.SphereGeometry(0.09, 8, 6));
  const plumes = new THREE.InstancedMesh(plumeGeo, std(0xffd23f, { emissive: 0x6a4a00, emissiveIntensity: 0.4 }), bandIdx.length);
  const drumIdx = walkers.map((w, i) => (w.inst === 1 ? i : -1)).filter((i) => i >= 0);
  const hornIdx = walkers.map((w, i) => (w.inst === 2 ? i : -1)).filter((i) => i >= 0);
  const trumpIdx = walkers.map((w, i) => (w.inst === 3 ? i : -1)).filter((i) => i >= 0);
  const drumGeo = geo(new THREE.CylinderGeometry(0.3, 0.3, 0.32, 14));
  const drums = new THREE.InstancedMesh(drumGeo, std(0xf5f5f5, { roughness: 0.4 }), Math.max(1, drumIdx.length));
  const hornGeo = geo(new THREE.TorusGeometry(0.34, 0.08, 6, 16));
  const horns = new THREE.InstancedMesh(hornGeo, gold, Math.max(1, hornIdx.length));
  const trumpGeo = geo(new THREE.CylinderGeometry(0.05, 0.12, 0.55, 8));
  const trumps = new THREE.InstancedMesh(trumpGeo, gold, Math.max(1, trumpIdx.length));
  for (const m of [shakos, plumes, drums, horns, trumps]) { m.frustumCulled = false; group.add(m); }

  // Ropes: one line per tie, rebuilt every frame.
  const ropeWalkers = walkers.filter((w) => w.rope);
  const ropePos = new Float32Array(ropeWalkers.length * 6);
  const ropeGeo = geo(new THREE.BufferGeometry());
  ropeGeo.setAttribute("position", new THREE.BufferAttribute(ropePos, 3));
  const ropeMat = new THREE.LineBasicMaterial({ color: 0xf4f4f4 });
  mats.push(ropeMat);
  const ropes = new THREE.LineSegments(ropeGeo, ropeMat);
  ropes.frustumCulled = false;
  group.add(ropes);

  // =====================================================================
  // The street: barricades, banners, the start and finish arches.
  // =====================================================================
  const street = new THREE.Group();
  group.add(street);
  const barrierSpots: Array<[number, number]> = [];
  for (const side of [-1, 1]) for (let x = PARADE_ROUTE.x0; x <= PARADE_ROUTE.x1; x += 2.6) {
    if (crossings.some((c) => Math.abs(x - c) < 6.5)) continue;
    barrierSpots.push([x, Z + side * 5.6]);
  }
  const barrierGeo = geo(new THREE.BoxGeometry(2.3, 0.18, 0.08));
  const legGeo = geo(new THREE.BoxGeometry(0.08, 1.05, 0.5));
  const rails = new THREE.InstancedMesh(barrierGeo, std(0x1e4fd8, { roughness: 0.5 }), barrierSpots.length * 2);
  const legs = new THREE.InstancedMesh(legGeo, std(0xb0b8c4, { metalness: 0.5, roughness: 0.4 }), barrierSpots.length * 2);
  const m4 = new THREE.Matrix4();
  barrierSpots.forEach(([x, z], i) => {
    rails.setMatrixAt(i * 2, m4.makeTranslation(x, 0.95, z));
    rails.setMatrixAt(i * 2 + 1, m4.makeTranslation(x, 0.55, z));
    legs.setMatrixAt(i * 2, m4.makeTranslation(x - 1.05, 0.52, z));
    legs.setMatrixAt(i * 2 + 1, m4.makeTranslation(x + 1.05, 0.52, z));
  });
  street.add(rails, legs);

  // Banners across the street, a set per holiday.
  const poleGeo = geo(new THREE.CylinderGeometry(0.14, 0.16, 11, 8));
  const poleMat = std(0xdfe4ea, { metalness: 0.6, roughness: 0.35 });
  const bannerGeo = geo(new THREE.PlaneGeometry(11.4, 1.7));
  const bannerSet = (lines: string[], bg: string, fg: string, border: string) => {
    const t = textTexture(lines, 1024, 150, bg, fg, border);
    texs.push(t);
    const m = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 });
    mats.push(m);
    const g = new THREE.Group();
    for (const x of [-120, -80, -40, 40, 80, 120]) {
      const b = mesh(bannerGeo, m, false);
      b.position.set(x, 9.6, Z);
      b.rotation.y = Math.PI / 2;
      g.add(b);
    }
    return g;
  };
  for (const x of [-120, -80, -40, 40, 80, 120]) for (const s of [-1, 1]) {
    const p = mesh(poleGeo, poleMat); p.position.set(x, 5.5, Z + s * 5.9); street.add(p);
  }
  const banners = {
    thanksgiving: bannerSet(["VIBE DAY PARADE"], "#8a2a12", "#ffe6b0", "#f6b33a"),
    christmas: bannerSet(["VIBE DAY PARADE"], "#0f5132", "#ffffff", "#d32f2f"),
  };
  street.add(banners.thanksgiving, banners.christmas);

  // Arches at each end: two towers and a lintel with a sign.
  const archTex = {
    start: textTexture(["VIBE DAY PARADE", "START"], 1024, 256, "#ffffff", "#c62828", "#1e4fd8"),
    finish: textTexture(["VIBE DAY PARADE", "FINISH"], 1024, 256, "#ffffff", "#1e4fd8", "#c62828"),
  };
  texs.push(archTex.start, archTex.finish);
  for (const [x, tex] of [[PARADE_ROUTE.x0, archTex.start], [PARADE_ROUTE.x1, archTex.finish]] as const) {
    const a = new THREE.Group();
    a.position.set(x, 0, Z);
    for (const s of [-1, 1]) {
      const tower = mesh(box, std(0xc62828)); tower.scale.set(1.4, 13, 1.4); tower.position.set(0, 6.5, s * 6.6); a.add(tower);
      const cap = blob(gold, 1, 1, 1, 0, 13.6, s * 6.6); a.add(cap);
    }
    const lintel = mesh(box, std(0x1e4fd8)); lintel.scale.set(1.2, 3.6, 14.6); lintel.position.y = 11.2; a.add(lintel);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide });
    mats.push(m);
    const sign = mesh(geo(new THREE.PlaneGeometry(12.6, 3.2)), m, false);
    sign.rotation.y = Math.PI / 2;
    sign.position.set(0.62, 11.2, 0);
    a.add(sign);
    const back = sign.clone(); back.position.x = -0.62; a.add(back);
    street.add(a);
  }

  // Confetti round the camera while it is near the route.
  const CONF = low ? 140 : 320;
  const CBOX = 26;
  const confPos = new Float32Array(CONF * 3);
  const confCol = new Float32Array(CONF * 3);
  const confPal = [0xff3b3b, 0xffd23f, 0x3bc9ff, 0x7cff6b, 0xff6bd6, 0xffffff].map((h) => new THREE.Color(h));
  for (let i = 0; i < CONF; i++) {
    const c = confPal[i % confPal.length];
    confCol[i * 3] = c.r; confCol[i * 3 + 1] = c.g; confCol[i * 3 + 2] = c.b;
  }
  const confGeo = geo(new THREE.BufferGeometry());
  confGeo.setAttribute("position", new THREE.BufferAttribute(confPos, 3));
  confGeo.setAttribute("color", new THREE.BufferAttribute(confCol, 3));
  const confTex = confettiTexture();
  texs.push(confTex);
  const confMat = new THREE.PointsMaterial({ size: 0.28, map: confTex, vertexColors: true, transparent: true, alphaTest: 0.4, depthWrite: false });
  mats.push(confMat);
  const confetti = new THREE.Points(confGeo, confMat);
  confetti.frustumCulled = false;
  group.add(confetti);
  let confSeeded = false;

  // =====================================================================
  // Per frame.
  // =====================================================================
  let on = false;
  let seekShift = 0;
  const camPos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const unitX = new Float32Array(units.length);
  const unitS = new Float32Array(units.length);
  let held: number | null = null;
  const clockOf = (nowMs: number) => held ?? nowMs / 1000 + seekShift;
  let lastClock = 0;

  const applyTheme = () => {
    holidayBalloon.thanksgiving.group.visible = theme !== "christmas";
    holidayBalloon.christmas.group.visible = theme === "christmas";
    holidayBalloonUnit.balloon = theme === "christmas" ? holidayBalloon.christmas : holidayBalloon.thanksgiving;
    holidayFloat.thanksgiving.visible = theme !== "christmas";
    holidayFloat.christmas.visible = theme === "christmas";
    banners.thanksgiving.visible = theme !== "christmas";
    banners.christmas.visible = theme === "christmas";
  };
  applyTheme();

  const hideAt = (m: THREE.InstancedMesh, i: number) => m.setMatrixAt(i, m4.makeScale(0, 0, 0));

  const update = (dt: number, nowMs: number, camera: THREE.Camera) => {
    if (!on) return;
    const t = clockOf(nowMs);
    lastClock = t;
    // Units.
    units.forEach((u, i) => {
      const d = paradeD(t, i);
      const s = paradeScale(d);
      const x = PARADE_ROUTE.x0 + d;
      unitX[i] = x;
      unitS[i] = s;
      u.group.visible = s > 0.01;
      u.group.position.set(x, 0, Z);
      if (u.def.kind === "balloon") {
        const b = u.balloon!;
        const bob = Math.sin(t * 0.6 + i) * 0.5;
        u.group.position.y = (b.height + bob) * s + (1 - s) * 2;
        u.group.scale.setScalar(Math.max(0.001, s));
        u.group.rotation.set(Math.sin(t * 0.45 + i) * 0.05, Math.sin(t * 0.3 + i * 2) * 0.08, Math.sin(t * 0.5 + i) * 0.04);
        if (b.spin) b.spin.rotation.y = Math.sin(t * 0.35) * 0.9;
      } else {
        u.group.scale.setScalar(Math.max(0.001, s));
        if (u.def.kind === "float") u.group.position.y = Math.abs(Math.sin(t * 2.6 + i)) * 0.03;
      }
    });

    // People in the parade.
    const step = t * Math.PI * 2 * 1.0; // a march, two steps a second
    let r = 0;
    let si = 0, di = 0, hi = 0, ti = 0;
    walkers.forEach((w, i) => {
      const s = unitS[w.unit];
      const themeOk = !riderTheme.has(w) || riderTheme.get(w) === (theme === "christmas" ? "christmas" : "thanksgiving");
      const vis = s > 0.05 && themeOk;
      const wx = unitX[w.unit] + w.lx * s;
      const wz = Z + w.lz * s;
      const bob = w.role === "rider" ? Math.abs(Math.sin(t * 3 + w.phase)) * 0.06 : Math.abs(Math.sin(step + w.phase)) * 0.09;
      const wy = (w.role === "rider" ? w.ly * s : 0) + bob;
      if (!vis) { hideAt(bodies, i); hideAt(heads, i); }
      else {
        // Handlers lean back against their ropes; everybody faces +x.
        e.set(0, Math.PI / 2, w.role === "handler" ? 0 : 0);
        q.setFromEuler(e);
        const lean = w.role === "handler" ? -0.18 : w.role === "rider" ? Math.sin(t * 2 + w.phase) * 0.1 : 0;
        q.multiply(q2.setFromAxisAngle(v.set(1, 0, 0), lean));
        bodies.setMatrixAt(i, m4.compose(sc.set(wx, wy, wz), q, v.set(s, s, s)));
        heads.setMatrixAt(i, m4.makeTranslation(wx + (w.role === "handler" ? -0.3 : 0), wy + 1.62 * s, wz));
      }
      if (w.role === "band" || w.role === "major") {
        if (!vis) { hideAt(shakos, si); hideAt(plumes, si); }
        else {
          const tall = w.role === "major" ? 1.6 : 1;
          shakos.setMatrixAt(si, m4.compose(sc.set(wx, wy + 1.88 * s, wz), q.identity(), v.set(s, s * tall, s)));
          plumes.setMatrixAt(si, m4.makeTranslation(wx, wy + (2.1 + (tall - 1) * 0.3) * s, wz));
        }
        si++;
      }
      if (w.inst === 1) {
        if (!vis) hideAt(drums, di);
        else { e.set(Math.PI / 2, 0, 0); q.setFromEuler(e); drums.setMatrixAt(di, m4.compose(sc.set(wx + 0.38, wy + 0.95, wz), q, v.set(s, s, s))); }
        di++;
      }
      if (w.inst === 2) {
        if (!vis) hideAt(horns, hi);
        else { e.set(0, Math.PI / 2, 0); q.setFromEuler(e); horns.setMatrixAt(hi, m4.compose(sc.set(wx, wy + 1.35, wz), q, v.set(s, s, s))); }
        hi++;
      }
      if (w.inst === 3) {
        if (!vis) hideAt(trumps, ti);
        else { e.set(0, 0, -Math.PI / 2 + 0.25); q.setFromEuler(e); trumps.setMatrixAt(ti, m4.compose(sc.set(wx + 0.45, wy + 1.55, wz), q, v.set(s, s, s))); }
        ti++;
      }
      if (w.rope) {
        const u = units[w.unit];
        const b = u.balloon!;
        // The tie nearest this handler's side of the balloon.
        const tie = b.ties.reduce((best, tt) => (Math.abs(tt[2] - w.rope![2]) + Math.abs(tt[0] - w.rope![0]) < Math.abs(best[2] - w.rope![2]) + Math.abs(best[0] - w.rope![0]) ? tt : best), b.ties[0]);
        v.set(tie[0], tie[1], tie[2]).applyEuler(u.group.rotation).multiplyScalar(s);
        ropePos[r++] = wx + 0.2; ropePos[r++] = vis ? 1.35 : -50; ropePos[r++] = wz;
        ropePos[r++] = u.group.position.x + v.x; ropePos[r++] = vis ? u.group.position.y + v.y : -50; ropePos[r++] = u.group.position.z + v.z;
      }
    });
    ropeGeo.attributes.position.needsUpdate = true;

    // The crowd: cheering, some jumping when a unit is close.
    fans.forEach((f, k) => {
      const i = walkers.length + k;
      let near = 0;
      for (let u = 0; u < units.length; u++) if (unitS[u] > 0.2 && Math.abs(unitX[u] - f.x) < 18) { near = 1; break; }
      const hop = Math.max(0, Math.sin(t * (near ? 7 : 2.2) + f.phase)) * (near ? 0.22 * f.hop + 0.04 : 0.03);
      bodies.setMatrixAt(i, m4.makeScale(f.h, f.h, f.h).setPosition(f.x, hop, f.z));
      heads.setMatrixAt(i, m4.makeScale(f.h, f.h, f.h).setPosition(f.x, hop + 1.62 * f.h, f.z));
    });
    for (const m of [bodies, heads, shakos, plumes, drums, horns, trumps]) m.instanceMatrix.needsUpdate = true;

    // Confetti, only near the route.
    camera.getWorldPosition(camPos);
    const near = Math.abs(camPos.z - Z) < 70 && camPos.y < 60 && camPos.x > PARADE_ROUTE.x0 - 30 && camPos.x < PARADE_ROUTE.x1 + 30;
    confetti.visible = near;
    if (near) {
      if (!confSeeded) {
        for (let i = 0; i < CONF; i++) {
          confPos[i * 3] = camPos.x + (Math.random() - 0.5) * CBOX * 2;
          confPos[i * 3 + 1] = Math.random() * 16;
          confPos[i * 3 + 2] = Z + (Math.random() - 0.5) * 16;
        }
        confSeeded = true;
      }
      const k = Math.min(dt, 0.05);
      for (let i = 0; i < CONF; i++) {
        const j = i * 3;
        confPos[j] += Math.sin(t * 2 + i) * 0.8 * k;
        confPos[j + 1] -= (0.9 + (i % 5) * 0.15) * k;
        confPos[j + 2] += Math.cos(t * 1.7 + i * 1.3) * 0.8 * k;
        if (confPos[j + 1] < 0.05 || Math.abs(confPos[j] - camPos.x) > CBOX) {
          confPos[j] = camPos.x + (Math.random() - 0.5) * CBOX * 2;
          confPos[j + 1] = 10 + Math.random() * 8;
          confPos[j + 2] = Z + (Math.random() - 0.5) * 16;
        }
      }
      confGeo.attributes.position.needsUpdate = true;
    } else confSeeded = false;
  };

  return {
    group,
    setOn(v) {
      on = v;
      group.visible = v;
    },
    setTheme(h) {
      theme = h === "off" ? "thanksgiving" : h;
      applyTheme();
    },
    update,
    bandLevel(p) {
      if (!on) return 0;
      let best = 0;
      units.forEach((u, i) => {
        if (u.def.kind !== "band" || unitS[i] < 0.05) return;
        const d = Math.hypot(p.x - unitX[i], p.z - Z, p.y * 0.5);
        best = Math.max(best, unitS[i] * Math.max(0, 1 - d / 90));
      });
      return best;
    },
    units() {
      return units.map((u, i) => ({
        kind: u.def.kind,
        name: u.def.name === "Holiday" ? (theme === "christmas" ? "Sir Flurry" : "Gobbles") : u.def.name,
        x: paradeX(lastClock, i),
        z: Z,
        scale: paradeScale(paradeD(lastClock, i)),
        drawn: { x: u.group.position.x, y: u.group.position.y, visible: u.group.visible && group.visible },
      }));
    },
    seekTo(kind, n, x = 0, hold = false) {
      const matches = units.filter((u) => u.def.kind === kind);
      const u = matches[Math.max(0, Math.min(matches.length - 1, n))];
      if (!u) return;
      const target = paradeTimeFor(u.index, x);
      const now = Date.now() / 1000;
      const lap = LENGTH / PARADE_ROUTE.speed;
      seekShift = target - now;
      seekShift -= Math.floor(seekShift / lap) * lap;
      lastClock = now + seekShift;
      held = hold ? lastClock : null;
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      for (const m of [bodies, heads, shakos, plumes, drums, horns, trumps, rails, legs]) m.dispose();
      group.removeFromParent();
    },
  };
}
