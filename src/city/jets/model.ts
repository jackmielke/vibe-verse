/**
 * The Vibe Angel airframe: an original twin-tail stunt jet, built from
 * primitives with its paint in the vertex colours, so one geometry and one
 * material draw every jet in the squadron.
 *
 * Deep blue with gold: gold leading edges, gold fin tips, a gold cheat line
 * down each side and a gold chevron on the spine. No real squadron's crest,
 * numbers or lettering, on purpose.
 *
 * Body frame matches `flight.ts`: nose +Z, canopy +Y, left wing +X. About
 * 15 m long and 11 m across, which is roughly a real fighter.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const BLUE = 0x1a3d9c;
export const GOLD = 0xf3c13a;
export const DARK = 0x10131a;
export const GLASS = 0x0d1a33;
const STEEL = 0x50555e;

export function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal") n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  const c = new THREE.Color(hex);
  const count = n.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  n.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return n;
}

/** A flat panel from a polygon in the body's XZ plane, `t` thick, at height `y`. */
export function panel(pts: Array<[number, number]>, t: number, y: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // Shape (x, y) -> body (x, z); extrusion -> down.
  g.rotateX(Math.PI / 2);
  g.translate(0, y + t / 2, 0);
  return g;
}

export const mirror = (pts: Array<[number, number]>) => pts.map(([x, z]) => [-x, z] as [number, number]).reverse();

/** A fin from a polygon in the body's YZ plane (pts are [z, y]), `t` thick. */
export function fin(pts: Array<[number, number]>, t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // Shape (x, y) -> body (z, y); extrusion along x.
  g.rotateY(-Math.PI / 2);
  g.translate(t / 2, 0, 0);
  return g;
}

export function buildJetGeometry(BLUE_ = BLUE, GOLD_ = GOLD): THREE.BufferGeometry {
  const BLUE = BLUE_;
  const GOLD = GOLD_;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));

  // Fuselage: narrow at the front, fat over the engines.
  const body = new THREE.CylinderGeometry(0.62, 0.8, 9.5, 14, 1);
  body.rotateX(Math.PI / 2);
  body.translate(0, 0, -0.6);
  add(body, BLUE);
  const nose = new THREE.ConeGeometry(0.62, 3.6, 14);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 4.15 + 1.8);
  add(nose, BLUE);
  // Gold nose band.
  const band = new THREE.CylinderGeometry(0.64, 0.64, 0.35, 14, 1, true);
  band.rotateX(Math.PI / 2);
  band.translate(0, 0, 4.0);
  add(band, GOLD);
  // Engine section and two nozzles.
  const tailcone = new THREE.CylinderGeometry(0.8, 0.7, 1.6, 14);
  tailcone.rotateX(Math.PI / 2);
  tailcone.translate(0, 0, -6.1);
  add(tailcone, BLUE);
  for (const x of [0.38, -0.38]) {
    const n = new THREE.CylinderGeometry(0.36, 0.4, 1.1, 12, 1, true);
    n.rotateX(Math.PI / 2);
    n.translate(x, -0.05, -7.3);
    add(n, STEEL);
    const hole = new THREE.CircleGeometry(0.33, 12);
    hole.rotateY(Math.PI);
    hole.translate(x, -0.05, -7.6);
    add(hole, DARK);
  }
  // Canopy.
  const canopy = new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.95, 0.9, 2.7);
  canopy.translate(0, 0.42, 2.6);
  add(canopy, GLASS);
  // Intakes, either side under the wing root.
  for (const x of [0.9, -0.9]) {
    const box = new THREE.BoxGeometry(0.5, 0.8, 3.2);
    box.translate(x, -0.25, 0.2);
    add(box, BLUE);
    const mouth = new THREE.PlaneGeometry(0.42, 0.7);
    mouth.translate(x, -0.25, 1.81);
    add(mouth, DARK);
  }
  // Gold cheat lines along the sides.
  for (const x of [0.79, -0.79]) {
    const s = new THREE.BoxGeometry(0.05, 0.18, 8.2);
    s.translate(x, 0.05, -1.4);
    add(s, GOLD);
  }

  // Wings: a cropped delta with a leading-edge extension along the body.
  const wing: Array<[number, number]> = [
    [0.7, 3.0],
    [1.4, 0.6],
    [5.6, -2.5],
    [5.6, -3.6],
    [0.7, -4.2],
  ];
  add(panel(wing, 0.16, -0.1), BLUE);
  add(panel(mirror(wing), 0.16, -0.1), BLUE);
  // Gold leading edges and tips, a hair above the wing.
  const lead: Array<[number, number]> = [
    [1.4, 0.6],
    [5.6, -2.5],
    [5.6, -3.1],
    [1.4, 0.0],
  ];
  add(panel(lead, 0.04, 0.0), GOLD);
  add(panel(mirror(lead), 0.04, 0.0), GOLD);
  // Stabilators.
  const stab: Array<[number, number]> = [
    [0.7, -5.5],
    [3.3, -7.1],
    [3.3, -7.8],
    [0.7, -7.6],
  ];
  add(panel(stab, 0.12, -0.2), BLUE);
  add(panel(mirror(stab), 0.12, -0.2), BLUE);
  // Gold chevron on the spine, behind the canopy.
  const chev: Array<[number, number]> = [
    [0, 0.8],
    [0.55, -0.4],
    [0.55, -1.0],
    [0, 0.2],
    [-0.55, -1.0],
    [-0.55, -0.4],
  ];
  add(panel(chev, 0.03, 0.7), GOLD);

  // Twin tails, canted out.
  const tailPts: Array<[number, number]> = [
    [-4.2, 0.4],
    [-6.6, 3.0],
    [-7.6, 3.0],
    [-7.3, 0.4],
  ];
  const tipPts: Array<[number, number]> = [
    [-6.25, 2.6],
    [-6.6, 3.0],
    [-7.6, 3.0],
    [-7.55, 2.6],
  ];
  for (const side of [1, -1]) {
    for (const [pts, hex] of [[tailPts, BLUE], [tipPts, GOLD]] as const) {
      const f = fin(pts as Array<[number, number]>, hex === GOLD ? 0.16 : 0.12);
      f.rotateZ(-side * 0.36);
      f.translate(side * 0.75, 0.2, 0);
      add(f, hex);
    }
  }

  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Merge painted parts into one geometry. */
export function done(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? new THREE.BufferGeometry();
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** A tube along the body's Z, from z0 (tail) to z1 (nose). */
export function tube(r0: number, r1: number, z0: number, z1: number, seg = 14, y = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, (z0 + z1) / 2);
  return g;
}

/**
 * The Skylark: a red and cream aerobatic propeller plane. Straight wings,
 * a round cowling, a tail dragger's look. The propeller is its own mesh
 * (`buildPropGeometry`) so it can spin.
 */
export function buildSkylarkGeometry(): THREE.BufferGeometry {
  const RED = 0xc8342c;
  const CREAM = 0xf3ead6;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  add(tube(0.25, 0.75, -5.2, 1.2), CREAM);
  add(tube(0.75, 0.72, 1.2, 3.2), RED);
  const spinner = new THREE.ConeGeometry(0.3, 0.8, 12);
  spinner.rotateX(Math.PI / 2);
  spinner.translate(0, 0, 3.6);
  add(spinner, RED);
  const canopy = new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.9, 1, 1.8);
  canopy.translate(0, 0.55, -0.2);
  add(canopy, GLASS);
  const wing: Array<[number, number]> = [
    [0.6, 1.4],
    [4.6, 1.1],
    [4.8, 0.6],
    [4.6, -0.3],
    [0.6, -0.4],
  ];
  add(panel(wing, 0.18, -0.35), CREAM);
  add(panel(mirror(wing), 0.18, -0.35), CREAM);
  // Red sunburst stripes on the wings.
  const stripe: Array<[number, number]> = [
    [1.2, 1.3],
    [4.6, 1.05],
    [4.6, 0.75],
    [1.2, 1.0],
  ];
  add(panel(stripe, 0.04, -0.24), RED);
  add(panel(mirror(stripe), 0.04, -0.24), RED);
  const tip: Array<[number, number]> = [
    [4.0, 1.15],
    [4.8, 0.6],
    [4.6, -0.3],
    [4.0, -0.35],
  ];
  add(panel(tip, 0.05, -0.24), RED);
  add(panel(mirror(tip), 0.05, -0.24), RED);
  const stab: Array<[number, number]> = [
    [0.2, -4.0],
    [1.9, -4.4],
    [1.9, -5.0],
    [0.2, -5.1],
  ];
  add(panel(stab, 0.1, 0.05), CREAM);
  add(panel(mirror(stab), 0.1, 0.05), CREAM);
  add(fin([[-3.8, 0.3], [-4.9, 1.9], [-5.4, 1.9], [-5.3, 0.3]], 0.1), RED);
  // Cheat line.
  for (const x of [0.62, -0.62]) {
    const st = new THREE.BoxGeometry(0.05, 0.14, 5.6);
    st.translate(x, 0.0, -1.6);
    add(st, RED);
  }
  return done(parts);
}

/** Two blades, centred on the Skylark's spinner, in the body's XY plane. */
export function buildPropGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const a of [0, Math.PI / 2]) {
    const b = new THREE.BoxGeometry(0.22, 3.0, 0.06);
    b.rotateZ(a);
    parts.push(paint(b, DARK));
  }
  return done(parts);
}

/**
 * The Lancer: a needle-nosed silver delta interceptor with one tall fin and
 * a red stripe. Built for straight lines.
 */
export function buildLancerGeometry(): THREE.BufferGeometry {
  const SILVER = 0xc9ced6;
  const RED = 0xd23a2e;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  add(tube(0.75, 0.55, -6.4, 3.4), SILVER);
  const nose = new THREE.ConeGeometry(0.55, 5.2, 14);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 6.0);
  add(nose, SILVER);
  const probe = new THREE.CylinderGeometry(0.03, 0.05, 1.4, 6);
  probe.rotateX(Math.PI / 2);
  probe.translate(0, 0, 9.2);
  add(probe, DARK);
  const canopy = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.9, 0.85, 3.0);
  canopy.translate(0, 0.45, 2.6);
  add(canopy, GLASS);
  const n = new THREE.CylinderGeometry(0.6, 0.66, 1.0, 14, 1, true);
  n.rotateX(Math.PI / 2);
  n.translate(0, 0, -6.9);
  add(n, STEEL);
  const hole = new THREE.CircleGeometry(0.58, 14);
  hole.rotateY(Math.PI);
  hole.translate(0, 0, -7.35);
  add(hole, DARK);
  const delta: Array<[number, number]> = [
    [0.6, 1.8],
    [4.6, -5.4],
    [4.6, -6.1],
    [0.6, -6.1],
  ];
  add(panel(delta, 0.16, -0.2), SILVER);
  add(panel(mirror(delta), 0.16, -0.2), SILVER);
  const red: Array<[number, number]> = [
    [3.6, -3.6],
    [4.6, -5.4],
    [4.6, -6.1],
    [3.6, -6.1],
  ];
  add(panel(red, 0.04, -0.1), RED);
  add(panel(mirror(red), 0.04, -0.1), RED);
  add(fin([[-2.6, 0.5], [-5.9, 3.6], [-6.8, 3.6], [-6.6, 0.5]], 0.14), SILVER);
  add(fin([[-5.4, 2.9], [-5.9, 3.6], [-6.8, 3.6], [-6.7, 2.9]], 0.18), RED);
  for (const x of [0.6, -0.6]) {
    const st = new THREE.BoxGeometry(0.06, 0.2, 9.5);
    st.translate(x * 1.05, 0.1, -0.8);
    add(st, RED);
  }
  return done(parts);
}

/**
 * The Starwing: an original star fighter. A white pod with an orange nose
 * sits inside a ring wing held by four struts, two glowing ion engines at
 * the back. Nothing like it has ever come off a real flight deck.
 */
/** A star fighter's paint: hull, trim, and the dark structural parts. */
export interface Palette {
  hull: number;
  trim: number;
  dark: number;
  /** Engine and cockpit-glow colour. */
  glow: number;
}

export function buildStarwingGeometry(p: Palette = { hull: 0xeceff3, trim: 0xf27a1f, dark: 0x6d737c, glow: 0x7fd8ff }): THREE.BufferGeometry {
  const WHITE = p.hull;
  const ORANGE = p.trim;
  const GREY = p.dark;
  // The ring is squashed into a flat halo so it clears the deck on its gear.
  const SQ = 0.28;
  const OY = 0.35;
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  add(tube(0.7, 0.9, -3.6, 1.8, 10), WHITE);
  const nose = new THREE.ConeGeometry(0.9, 3.4, 10);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 0, 3.5);
  add(nose, ORANGE);
  const canopy = new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.9, 0.8, 1.9);
  canopy.translate(0, 0.65, 0.9);
  add(canopy, GLASS);
  // The ring wing.
  const ring = new THREE.TorusGeometry(4.2, 0.22, 8, 36);
  ring.scale(1, SQ, 1);
  ring.translate(0, OY, -1.6);
  add(ring, WHITE);
  const ringBand = new THREE.TorusGeometry(4.2, 0.24, 6, 36, Math.PI * 0.35);
  ringBand.rotateZ(Math.PI * 0.08);
  ringBand.scale(1, SQ, 1);
  ringBand.translate(0, OY, -1.6);
  add(ringBand, ORANGE);
  const ringBand2 = ringBand.clone();
  ringBand2.translate(0, -OY, 0);
  ringBand2.rotateZ(Math.PI);
  ringBand2.translate(0, OY, 0);
  add(ringBand2, ORANGE);
  // Four struts in an X.
  for (const a of [0.6, Math.PI - 0.6, Math.PI + 0.6, -0.6]) {
    const st = new THREE.BoxGeometry(4.0, 0.14, 1.6);
    st.translate(2.1, 0, 0);
    st.rotateZ(a);
    st.scale(1, SQ, 1);
    st.translate(0, OY, -1.6);
    add(st, GREY);
  }
  // Twin engines on the lower struts.
  for (const x of [1.3, -1.3]) {
    add(tube(0.42, 0.42, -4.6, -1.0, 10, -0.6).translate(x, 0, 0), GREY);
    const glow = new THREE.CircleGeometry(0.36, 10);
    glow.rotateY(Math.PI);
    glow.translate(x, -0.6, -4.62);
    add(glow, p.glow);
  }
  // Laser cannons along the ring.
  for (const a of [0.6, Math.PI - 0.6]) {
    const c = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6);
    c.rotateX(Math.PI / 2);
    c.translate(Math.cos(a) * 4.2, Math.sin(a) * 4.2 * SQ + OY, 0.4);
    add(c, GREY);
  }
  return done(parts);
}

/**
 * The Spearhead: an original wedge interceptor. A flat arrowhead hull with
 * a raised cockpit, a trim chevron, two engine pods at the trailing corners
 * and two small canted fins.
 */
export function buildSpearheadGeometry(p: Palette): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  const wedge: Array<[number, number]> = [
    [0, 7.0],
    [4.2, -3.6],
    [3.4, -4.4],
    [-3.4, -4.4],
    [-4.2, -3.6],
  ];
  add(panel(wedge, 0.55, -0.15), p.hull);
  const chev: Array<[number, number]> = [
    [0, 5.4],
    [3.3, -2.8],
    [2.5, -2.8],
    [0, 3.4],
    [-2.5, -2.8],
    [-3.3, -2.8],
  ];
  add(panel(chev, 0.04, 0.16), p.trim);
  const spine: Array<[number, number]> = [
    [0.7, 2.2],
    [0.9, -4.2],
    [-0.9, -4.2],
    [-0.7, 2.2],
  ];
  add(panel(spine, 0.5, 0.35), p.dark);
  const canopy = new THREE.SphereGeometry(0.62, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(1, 0.8, 2.0);
  canopy.translate(0, 0.6, 1.6);
  add(canopy, GLASS);
  for (const x of [2.9, -2.9]) {
    add(tube(0.55, 0.5, -5.0, -1.6, 10, 0.0).translate(x, 0, 0), p.dark);
    const ring = new THREE.CylinderGeometry(0.58, 0.58, 0.3, 10, 1, true);
    ring.rotateX(Math.PI / 2);
    ring.translate(x, 0, -1.9);
    add(ring, p.trim);
    const glow = new THREE.CircleGeometry(0.46, 10);
    glow.rotateY(Math.PI);
    glow.translate(x, 0, -5.02);
    add(glow, p.glow);
    const f = fin([[-1.8, 0.2], [-3.8, 2.0], [-4.6, 2.0], [-4.4, 0.2]], 0.1);
    f.rotateZ(x > 0 ? -0.3 : 0.3);
    f.translate(x * 0.55, 0.3, 0);
    add(f, p.hull);
  }
  // Twin cannons out front.
  for (const x of [1.4, -1.4]) {
    const c = new THREE.CylinderGeometry(0.06, 0.09, 2.6, 6);
    c.rotateX(Math.PI / 2);
    c.translate(x, 0.05, 3.6);
    add(c, p.dark);
  }
  return done(parts);
}

/**
 * The Trident: an original three-blade dogfighter. A round cockpit pod with
 * three long blade wings set in a Y (one up, two low to the sides), a glowing
 * engine at the back and a trim stripe on each blade.
 */
export function buildTridentGeometry(p: Palette): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  const OY = 0.45;
  const pod = new THREE.SphereGeometry(1.15, 16, 12);
  pod.scale(1, 1, 1.35);
  pod.translate(0, OY, 0);
  add(pod, p.hull);
  const eye = new THREE.SphereGeometry(0.72, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  eye.rotateX(Math.PI / 2);
  eye.translate(0, OY + 0.15, 1.25);
  add(eye, GLASS);
  add(tube(0.55, 0.75, -2.6, -1.0, 12, OY), p.dark);
  const glow = new THREE.CircleGeometry(0.5, 12);
  glow.rotateY(Math.PI);
  glow.translate(0, OY, -2.62);
  add(glow, p.glow);
  // The blades: long and swept, in the plane of the body's Z axis.
  const blade: Array<[number, number]> = [
    [1.6, 0.9],
    [0.6, 4.3],
    [-2.6, 4.3],
    [-2.0, 0.9],
  ];
  const stripe: Array<[number, number]> = [
    [0.95, 3.2],
    [0.55, 4.3],
    [-2.6, 4.3],
    [-2.4, 3.2],
  ];
  for (const a of [Math.PI / 2, Math.PI + 0.34, -0.34]) {
    for (const [pts, hex, t] of [[blade, p.hull, 0.12], [stripe, p.trim, 0.16]] as const) {
      const f = fin(pts as Array<[number, number]>, t);
      f.rotateZ(a - Math.PI / 2);
      f.translate(0, OY, 0);
      add(f, hex);
    }
    // A strut from the pod to the blade root.
    const st = new THREE.BoxGeometry(0.2, 1.1, 1.8);
    st.translate(0, 0.9, -0.3);
    st.rotateZ(a - Math.PI / 2);
    st.translate(0, OY, 0);
    add(st, p.dark);
  }
  return done(parts);
}

/**
 * The Nomad: an original heavy fighter. Two long hulls joined by a broad
 * wing with the cockpit pod in the middle, an engine at the back of each
 * hull and two more in the centre, and a trim band round the bows.
 */
export function buildNomadGeometry(p: Palette): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  for (const x of [2.6, -2.6]) {
    add(tube(0.75, 0.6, -4.6, 3.4, 12, 0.1).translate(x, 0, 0), p.hull);
    const nose = new THREE.ConeGeometry(0.6, 1.8, 12);
    nose.rotateX(Math.PI / 2);
    nose.translate(x, 0.1, 4.3);
    add(nose, p.trim);
    const band = new THREE.CylinderGeometry(0.7, 0.7, 0.4, 12, 1, true);
    band.rotateX(Math.PI / 2);
    band.translate(x, 0.1, 2.4);
    add(band, p.trim);
    const g = new THREE.CircleGeometry(0.6, 12);
    g.rotateY(Math.PI);
    g.translate(x, 0.1, -4.62);
    add(g, p.glow);
    add(fin([[-2.6, 0.6], [-4.0, 2.4], [-4.6, 2.4], [-4.5, 0.6]], 0.14).translate(x, 0, 0), p.dark);
  }
  const wing: Array<[number, number]> = [
    [2.6, 1.4],
    [2.6, -3.2],
    [-2.6, -3.2],
    [-2.6, 1.4],
  ];
  add(panel(wing, 0.3, -0.05), p.dark);
  const outer: Array<[number, number]> = [
    [3.2, 0.4],
    [5.4, -2.0],
    [5.4, -2.8],
    [3.2, -2.6],
  ];
  add(panel(outer, 0.16, 0.0), p.hull);
  add(panel(mirror(outer), 0.16, 0.0), p.hull);
  add(tube(0.7, 0.8, -3.4, 1.8, 12, 0.35), p.hull);
  const nose = new THREE.SphereGeometry(0.8, 12, 10);
  nose.scale(1, 0.85, 1.3);
  nose.translate(0, 0.35, 1.8);
  add(nose, p.hull);
  const canopy = new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  canopy.scale(0.95, 0.8, 1.6);
  canopy.translate(0, 0.85, 1.2);
  add(canopy, GLASS);
  for (const x of [0.7, -0.7]) {
    add(tube(0.36, 0.36, -4.2, -3.0, 10, 0.25).translate(x, 0, 0), p.dark);
    const g = new THREE.CircleGeometry(0.32, 10);
    g.rotateY(Math.PI);
    g.translate(x, 0.25, -4.22);
    add(g, p.glow);
  }
  return done(parts);
}

/** Landing gear: three legs and wheels, shown only on the ground. */
export function buildGearGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leg = (x: number, z: number, h: number) => {
    const l = new THREE.CylinderGeometry(0.07, 0.07, h, 6);
    l.translate(x, -0.6 - h / 2 + 0.3, z);
    parts.push(paint(l, STEEL));
    const w = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 12);
    w.rotateZ(Math.PI / 2);
    w.translate(x, -0.85, z);
    parts.push(paint(w, DARK));
  };
  leg(0, 3.6, 0.7);
  leg(1.6, -1.6, 0.7);
  leg(-1.6, -1.6, 0.7);
  return done(parts);
}
