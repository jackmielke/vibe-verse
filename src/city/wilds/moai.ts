/**
 * A carved stone head, as one smooth vertex-coloured geometry.
 *
 * A subdivided box bent into shape: a long slab of a head with a heavy brow,
 * deep eye sockets, a long nose, pressed lips and a jutting chin, long ears,
 * a short neck and a torso with arms carved flat down its sides and long
 * fingers meeting over the belly. The face looks down local +z; the base is
 * at y = 0 and the crown at y = h.
 *
 * Colour comes from the shape: darker in the sockets and the carved grooves,
 * lighter where the rain has washed the stone, with patches of yellow lichen.
 * No UVs, so it merges with the Kit's buckets.
 */
import * as THREE from "three";

const g = (v: number, c: number, w: number) => Math.exp(-((v - c) * (v - c)) / (2 * w * w));
const sm = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface MoaiOpts {
  /** 0..1, how finished the carving is: 0 is a rough blank (the unfinished one). */
  finish?: number;
  /** Seed for the lichen and weathering. */
  seed?: number;
  /** Just the head, chin to crown (the Dreamers buried in the slope). */
  headOnly?: boolean;
  /** Eyes open: white coral sockets (drawn by `moaiEyes`); here only deepens them. */
  stone?: number;
}

/** Proportions, as fractions of the height. */
const NECK = 0.44;
const CHIN = 0.47;
const LIPS = 0.53;
const NOSE_TIP = 0.585;
const EYES = 0.745;
const BROW = 0.795;

/** Half width of the figure at height t (0 base .. 1 crown), before the ears. */
function halfWidth(t: number) {
  // One slab from base to crown: the body a touch narrower at the base,
  // the head as wide as the shoulders, narrowing a little to the crown.
  return 0.158 + 0.014 * sm(0, NECK, t) - 0.024 * sm(0.6, 1, t) + 0.004 * g(t, 0.5, 0.05);
}
/** Half depth (front to back) at height t. */
function halfDepth(t: number) {
  return 0.112 + 0.008 * sm(0, NECK, t) + 0.012 * sm(0.5, 0.9, t);
}

/**
 * How far the front stands out at (t, x across, -1..1 of the width), in
 * fractions of the height, and a darkness for the carving (0 bare .. 1 deep).
 */
function front(t: number, u: number, finish: number) {
  const au = Math.abs(u);
  let z = 0;
  let dark = 0;
  if (t >= NECK - 0.02) {
    // The brow: a heavy shelf right across.
    z += 0.05 * g(t, BROW, 0.022) * sm(1.05, 0.55, au);
    // The sockets: deep under the brow, either side of the nose.
    const sock = g(t, EYES, 0.026) * g(au, 0.48, 0.17);
    z -= 0.048 * sock;
    dark += 0.85 * sock;
    // The nose: a long ridge from the brow, wider and further out at its tip,
    // with flared nostrils.
    const along = sm(BROW - 0.005, NOSE_TIP + 0.01, t) * sm(NOSE_TIP - 0.035, NOSE_TIP + 0.005, t);
    const nw = 0.16 + 0.12 * sm(BROW, NOSE_TIP, t);
    const ridge = Math.max(0, 1 - (au / nw) * (au / nw));
    z += (0.022 + 0.09 * sm(BROW, NOSE_TIP, t)) * ridge * along;
    z += 0.035 * g(t, NOSE_TIP + 0.01, 0.012) * g(au, 0.22, 0.08);
    dark += 0.4 * g(t, NOSE_TIP - 0.004, 0.006) * g(au, 0.12, 0.06);
    // The lips: pressed together and pushed out, the line between them carved.
    const lip = g(t, LIPS, 0.022) * sm(0.75, 0.35, au);
    z += 0.045 * lip;
    const line = g(t, LIPS - 0.002, 0.0045) * sm(0.62, 0.3, au);
    z -= 0.012 * line;
    dark += 0.75 * line;
    // The chin juts; the jaw line is cut under it.
    z += 0.04 * g(t, CHIN, 0.018) * sm(0.85, 0.4, au);
    const jaw = g(t, CHIN - 0.022, 0.008);
    z -= 0.03 * jaw;
    dark += 0.5 * jaw;
    // The long flat cheeks fall back to the sides.
    z -= 0.025 * sm(0.55, 1, au) * sm(NOSE_TIP - 0.1, BROW, t);
  } else {
    // The torso: a rounded belly, the navel, and the hands meeting over it
    // with long fingers, the arms carved flat down the sides.
    z += 0.025 * g(t, 0.22, 0.09) * sm(1, 0.3, au);
    const hands = g(t, 0.17, 0.03) * sm(0.15, 0.6, au) * sm(1.0, 0.7, au);
    z += 0.014 * hands;
    for (let f = 0; f < 4; f++) dark += 0.45 * g(t, 0.17, 0.03) * g(au, 0.2 + f * 0.11, 0.012);
    dark += 0.5 * g(t, 0.245, 0.006) * g(au, 0, 0.05);
  }
  // A blank is only roughed out: everything carved is shallower.
  return { z: z * finish, dark: dark * finish };
}

export function moaiGeometry(h: number, opts: MoaiOpts = {}): THREE.BufferGeometry {
  const finish = opts.finish ?? 1;
  const seed = opts.seed ?? 1;
  const t0 = opts.headOnly ? NECK - 0.04 : 0;
  const base = new THREE.BoxGeometry(1, 1, 1, 14, opts.headOnly ? 30 : 56, 10);
  const geo = base.toNonIndexed();
  base.dispose();
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const stone = new THREE.Color(opts.stone ?? 0x6a6258);
  const wash = new THREE.Color(0x9c958a);
  const lichen = new THREE.Color(0xb7a24a);
  const deep = new THREE.Color(0x2e2a26);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const t = t0 + (py + 0.5) * (1 - t0);
    const u = px * 2;
    let w = halfWidth(t);
    // The ears: long and flat, down the sides of the head.
    const ear = g(t, 0.68, 0.06) * sm(0.6, 0.95, Math.abs(u)) * (pz < 0.2 && pz > -0.35 ? 1 : 0.4);
    w += 0.026 * ear * finish;
    let d = halfDepth(t);
    // The back of the head is flat and leans a little forward at the crown.
    let z: number;
    let dark = 0;
    if (pz <= 0) z = pz * 2 * d;
    else {
      const f = front(t, u, finish);
      z = pz * 2 * (d + f.z * Math.min(1, pz * 2));
      dark = f.dark * Math.min(1, pz * 2);
    }
    // The crown is a flat top with rounded edges.
    if (t > 0.97) {
      const k = sm(0.97, 1, t);
      w *= 1 - 0.12 * k;
      d *= 1 - 0.12 * k;
    }
    // Rough the surface: chisel facets on a blank, weathering on the rest.
    const rough = (1 - finish) * 0.012 + 0.0035;
    const nse = Math.sin(px * 31 + py * 17 + seed * 3.1) * Math.sin(pz * 23 + py * 29 + seed * 1.7);
    const x = u * w * (1 + rough * nse);
    z *= 1 + rough * nse;
    // Lean the head forward a touch above the neck.
    z += sm(NECK, 1, t) * 0.02;
    pos.setXYZ(i, x * h, t * h - t0 * h, z * h);
    // Colour: lighter up top and on the front where the rain runs, lichen on the shoulders and crown.
    c.copy(stone).lerp(wash, 0.35 * sm(0.5, 1, t) + 0.15 * Math.max(0, pz));
    const lch = Math.max(0, Math.sin(px * 9.3 + seed) * Math.sin(py * 7.7 + pz * 5.1 + seed * 2.3));
    c.lerp(lichen, 0.22 * sm(0.6, 0.9, lch) * (0.4 + 0.6 * sm(0.25, 0.45, t)));
    c.lerp(deep, Math.min(0.85, dark));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Where the eyes sit on a head of height h (local), for the white coral and the pupils. */
export function moaiEyeSpots(h: number) {
  const t = EYES;
  const y = t * h;
  const z = (halfDepth(t) - 0.018) * h;
  const x = 0.48 * halfWidth(t) * h;
  return [new THREE.Vector3(-x, y, z), new THREE.Vector3(x, y, z)];
}

/** A red stone topknot for a head of height h, sitting on the crown. */
export function topknotGeometry(h: number): THREE.BufferGeometry {
  const r = halfWidth(1) * h * 0.92;
  const geo = new THREE.CylinderGeometry(r * 0.92, r, h * 0.13, 18, 2).toNonIndexed();
  geo.translate(0, h + h * 0.06, -0.01 * h);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color(0x9a4632);
  const b = new THREE.Color(0x6e2f22);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(pos.getX(i) * 4 + pos.getY(i) * 7));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  geo.computeVertexNormals();
  return geo;
}
