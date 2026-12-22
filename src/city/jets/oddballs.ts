/**
 * The odd ones on the flight line: six original aircraft that are not stunt
 * jets or star fighters, built from primitives the same way as `model.ts`
 * (one merged geometry, paint in the vertex colours).
 *
 * - Honeybug: a round, striped bug of a jet with little wings and a stinger.
 * - Manta: a flat ray-shaped flying wing with a whip tail.
 * - Dart: a long needle racer with a huge engine and tiny wings.
 * - Skydisc: a flying saucer with a glass dome and a ring of lights.
 * - Origami: a giant folded paper plane.
 * - Comet: a fat finned rocket with a checker band.
 *
 * Body frame matches `flight.ts`: nose +Z, up +Y, left wing +X. The belly
 * sits near y = -0.6 so the shared landing gear reaches the deck.
 */
import * as THREE from "three";
import { seedshipParts } from "./seedship";
import { DARK, done, fin, GLASS, mirror, paint, panel, tube, type Palette } from "./model";

type Parts = THREE.BufferGeometry[];
const adder = (parts: Parts) => (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));

/** A disc of glow facing backwards (-Z) at (x, y, z). */
const glowDisc = (r: number, x: number, y: number, z: number) => {
  const g = new THREE.CircleGeometry(r, 14);
  g.rotateY(Math.PI);
  g.translate(x, y, z);
  return g;
};

export function buildHoneybugGeometry(): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  const YEL = 0xffc61a;
  const BLK = 0x1b1a1f;
  const body = new THREE.SphereGeometry(1, 20, 14);
  body.scale(1.35, 1.2, 2.6);
  body.translate(0, 0.3, 0);
  add(body, YEL);
  // Black bands round the abdomen.
  for (const [z, r] of [[-0.6, 1.33], [-1.5, 1.08], [-2.2, 0.66]] as const) {
    const b = new THREE.CylinderGeometry(r, r, 0.38, 20, 1, true);
    b.rotateX(Math.PI / 2);
    b.scale(1.02, 0.9, 1);
    b.translate(0, 0.3, z);
    add(b, BLK);
  }
  // Big bubble canopy at the front: the bug's eye.
  const eye = new THREE.SphereGeometry(0.85, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  eye.scale(1.1, 0.9, 1.2);
  eye.translate(0, 0.95, 1.3);
  add(eye, GLASS);
  // Antennae.
  for (const s of [1, -1]) {
    const a = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6);
    a.rotateX(-0.7);
    a.rotateZ(s * -0.35);
    a.translate(s * 0.45, 1.85, 2.3);
    add(a, BLK);
    const tip = new THREE.SphereGeometry(0.16, 8, 6);
    tip.translate(s * 0.75, 2.45, 2.85);
    add(tip, BLK);
  }
  // Wings: two pairs of pale, rounded panels, tilted up.
  const wing: Array<[number, number]> = [[0.9, 0.9], [3.2, 1.2], [4.6, 0.2], [4.3, -0.9], [2.6, -1.1], [0.9, -0.4]];
  for (const [pts, s] of [[wing, 1], [mirror(wing), -1]] as const) {
    const w = panel(pts as Array<[number, number]>, 0.08, 0);
    w.rotateZ(s * 0.28);
    w.translate(0, 1.0, 0.1);
    add(w, 0xe9f6ff);
    const w2 = panel((pts as Array<[number, number]>).map(([x, z]) => [x * 0.75, z * 0.8 - 1.4] as [number, number]), 0.08, 0);
    w2.rotateZ(s * 0.18);
    w2.translate(0, 0.85, 0);
    add(w2, 0xd4ecff);
  }
  // The stinger, which is also the exhaust.
  const st = new THREE.ConeGeometry(0.42, 1.4, 12);
  st.rotateX(-Math.PI / 2);
  st.translate(0, 0.3, -3.05);
  add(st, BLK);
  add(glowDisc(0.3, 0, 0.3, -2.62), 0xffb020);
  return done(parts);
}

export function buildMantaGeometry(p: Palette): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  // The wing: a wide, swept diamond with rounded tips.
  const wing: Array<[number, number]> = [
    [0, 4.6], [1.6, 3.6], [4.2, 1.4], [7.0, -0.6], [7.2, -1.3], [5.6, -1.7], [2.4, -2.6], [0, -3.0],
    [-2.4, -2.6], [-5.6, -1.7], [-7.2, -1.3], [-7.0, -0.6], [-4.2, 1.4], [-1.6, 3.6],
  ];
  add(panel(wing, 0.34, 0.0), p.hull);
  // A trim stripe along each leading edge.
  const edge: Array<[number, number]> = [[0.2, 4.55], [1.6, 3.6], [4.2, 1.4], [7.0, -0.6], [6.4, -0.6], [3.8, 1.1], [1.3, 3.0], [0.2, 3.8]];
  add(panel(edge, 0.38, 0.02), p.trim);
  add(panel(mirror(edge), 0.38, 0.02), p.trim);
  // The hump in the middle, with a cockpit slit.
  const hump = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  hump.scale(1.5, 0.75, 3.2);
  hump.translate(0, 0.15, 0.4);
  add(hump, p.hull);
  const cockpit = new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  cockpit.scale(1, 0.7, 1.7);
  cockpit.translate(0, 0.62, 1.4);
  add(cockpit, GLASS);
  // Two little horns at the front, like a ray's.
  for (const s of [1, -1]) {
    const h = new THREE.ConeGeometry(0.25, 1.6, 8);
    h.rotateX(Math.PI / 2);
    h.translate(s * 1.1, 0.05, 4.4);
    add(h, p.dark);
  }
  // The whip tail.
  const tail = new THREE.CylinderGeometry(0.04, 0.18, 4.4, 6);
  tail.rotateX(Math.PI / 2);
  tail.translate(0, 0.05, -5.0);
  add(tail, p.dark);
  for (const x of [1.0, -1.0]) {
    add(tube(0.38, 0.38, -3.1, -2.0, 10, 0.05).translate(x, 0, 0), p.dark);
    add(glowDisc(0.32, x, 0.05, -3.12), p.glow);
  }
  // Glow dots along the wing tips.
  for (const s of [1, -1]) {
    const d = new THREE.SphereGeometry(0.2, 8, 6);
    d.translate(s * 6.9, 0.05, -1.0);
    add(d, p.glow);
  }
  return done(parts);
}

export function buildDartGeometry(): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  const RED = 0xe2244a;
  const WHT = 0xf4f4f6;
  add(tube(0.7, 0.5, -4.2, 4.0, 14, 0), WHT);
  const nose = new THREE.ConeGeometry(0.5, 4.2, 14);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 6.1);
  add(nose, RED);
  // Racing stripe and number disc on each side.
  const stripe = new THREE.BoxGeometry(0.25, 0.12, 7.5);
  stripe.translate(0, 0.62, 0);
  add(stripe, RED);
  for (const s of [1, -1]) {
    const disc = new THREE.CircleGeometry(0.42, 16);
    disc.rotateY(s * Math.PI / 2);
    disc.translate(s * 0.64, 0, 0.4);
    add(disc, 0x1b1a1f);
  }
  const canopy = new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(1, 0.8, 2.6);
  canopy.translate(0, 0.42, 2.2);
  add(canopy, GLASS);
  // Tiny swept wings and canards.
  const wing: Array<[number, number]> = [[0.5, -1.0], [2.8, -2.6], [2.8, -3.2], [0.5, -3.0]];
  add(panel(wing, 0.1, -0.1), RED);
  add(panel(mirror(wing), 0.1, -0.1), RED);
  const can: Array<[number, number]> = [[0.45, 3.2], [1.3, 2.6], [1.3, 2.3], [0.45, 2.4]];
  add(panel(can, 0.08, 0), WHT);
  add(panel(mirror(can), 0.08, 0), WHT);
  add(fin([[-2.4, 0.5], [-3.9, 2.2], [-4.4, 2.2], [-4.2, 0.5]], 0.1), RED);
  // The engine: far too big for the plane, which is the point.
  add(tube(1.0, 0.75, -6.6, -3.8, 16, 0), 0x3a3d45);
  const lip = new THREE.CylinderGeometry(1.04, 1.04, 0.3, 16, 1, true);
  lip.rotateX(Math.PI / 2);
  lip.translate(0, 0, -6.45);
  add(lip, RED);
  add(glowDisc(0.85, 0, 0, -6.62), 0xff6a3a);
  return done(parts);
}

export function buildSkydiscGeometry(p: Palette): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  // Two shallow cones back to back make the disc.
  const top = new THREE.CylinderGeometry(1.6, 4.4, 0.7, 32, 1);
  top.translate(0, 0.35, 0);
  add(top, p.hull);
  const bot = new THREE.CylinderGeometry(4.4, 2.0, 0.55, 32, 1);
  bot.translate(0, -0.28, 0);
  add(bot, p.dark);
  const rim = new THREE.TorusGeometry(4.4, 0.16, 6, 40);
  rim.rotateX(Math.PI / 2);
  add(rim, p.trim);
  // The dome.
  const dome = new THREE.SphereGeometry(1.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.85, 1);
  dome.translate(0, 0.7, 0.2);
  add(dome, GLASS);
  // A ring of lights round the rim.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const l = new THREE.SphereGeometry(0.22, 8, 6);
    l.translate(Math.cos(a) * 3.6, 0.32, Math.sin(a) * 3.6);
    add(l, i % 2 ? p.glow : p.trim);
  }
  // A glowing belly lens.
  const lens = new THREE.CircleGeometry(1.3, 20);
  lens.rotateX(Math.PI / 2);
  lens.translate(0, -0.57, 0);
  add(lens, p.glow);
  // A little nose marker so you can tell which way is forward.
  const pip = new THREE.ConeGeometry(0.3, 0.9, 8);
  pip.rotateX(Math.PI / 2);
  pip.translate(0, 0.15, 4.75);
  add(pip, p.trim);
  add(glowDisc(0.5, 0, 0.05, -4.45), p.glow);
  return done(parts);
}

export function buildOrigamiGeometry(): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  const PAPER = 0xf7f3ea;
  const SHADE = 0xe2dccd;
  const INK = 0x3b5bd9;
  // Each wing is a long thin triangle, tilted up a touch.
  const wing: Array<[number, number]> = [[0.1, 7.5], [6.6, -6.5], [0.1, -6.5]];
  for (const [pts, s] of [[wing, 1], [mirror(wing), -1]] as const) {
    const w = panel(pts as Array<[number, number]>, 0.05, 0);
    w.rotateZ(s * 0.12);
    w.translate(0, 0.65, 0);
    add(w, s > 0 ? PAPER : SHADE);
    // A ruled line along the wing, like a page.
    const line = new THREE.BoxGeometry(0.06, 0.07, 9.5);
    line.rotateY(s * -0.24);
    line.rotateZ(s * 0.12);
    line.translate(s * 2.1, 0.68 + 2.1 * 0.12, -2.0);
    add(line, INK);
  }
  // The keel: the folded middle hanging below.
  add(fin([[7.5, 0.6], [-6.5, 0.6], [-6.5, -0.7], [3.0, -0.5]], 0.08).translate(0.07, 0, 0), SHADE);
  add(fin([[7.5, 0.6], [-6.5, 0.6], [-6.5, -0.7], [3.0, -0.5]], 0.08).translate(-0.07, 0, 0), PAPER);
  // A doodled smiley on the keel (a tiny cockpit for somebody small).
  const seat = new THREE.SphereGeometry(0.38, 10, 8);
  seat.scale(1, 0.8, 1.4);
  seat.translate(0, 0.95, 1.0);
  add(seat, GLASS);
  return done(parts);
}

/** The Life Star's seedship, legs up, turned to this frame's nose +Z. */
export function buildSeedshipGeometry(p: Palette): THREE.BufferGeometry {
  const parts: Parts = [];
  for (const { g, color } of seedshipParts(p.hull, p.trim, false)) {
    g.translate(0, -1.9, 0);
    g.rotateY(Math.PI);
    parts.push(paint(g, color));
  }
  return done(parts);
}

export function buildCometGeometry(): THREE.BufferGeometry {
  const parts: Parts = [];
  const add = adder(parts);
  const RED = 0xd8262b;
  const WHT = 0xf3f1ec;
  add(tube(1.05, 1.05, -3.6, 2.4, 18, 0.25), WHT);
  const nose = new THREE.SphereGeometry(1.05, 18, 12);
  nose.scale(1, 1, 2.2);
  nose.translate(0, 0.25, 2.4);
  add(nose, RED);
  // Checker band.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const sq = new THREE.BoxGeometry(0.56, 0.1, 0.55);
    sq.translate(0, 1.07, 0);
    sq.rotateZ(a);
    sq.translate(0, 0.25, i % 2 ? -0.3 : 0.25);
    add(sq, i % 2 ? RED : 0x1b1a1f);
  }
  // Porthole.
  const port = new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  port.scale(1, 0.6, 1.2);
  port.translate(0, 1.2, 1.4);
  add(port, GLASS);
  // Four swept fins.
  const f: Array<[number, number]> = [[-1.4, 0.9], [-3.4, 2.6], [-4.3, 2.6], [-3.9, 0.9]];
  for (let i = 0; i < 4; i++) {
    const g = fin(f, 0.14);
    g.rotateZ(Math.PI / 4 + (i * Math.PI) / 2);
    g.translate(0, 0.25, 0);
    add(g, RED);
  }
  // Bell nozzle.
  const bell = new THREE.CylinderGeometry(0.75, 1.05, 1.0, 16, 1, true);
  bell.rotateX(-Math.PI / 2);
  bell.translate(0, 0.25, -4.1);
  add(bell, DARK);
  add(glowDisc(0.7, 0, 0.25, -4.2), 0xffb04a);
  return done(parts);
}
