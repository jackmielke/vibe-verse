/**
 * The Mielke Way: a 1983 Tollycraft 48 cockpit motor yacht, built as close to
 * the real boat as primitives allow. Jack's family owns one by that name
 * (Dec 20 2026), so this is the marina's showpiece and the name goes on the
 * transom in script, the way it is painted on a real stern.
 *
 * The numbers are the real boat's: 48 ft 2 in hull, 15 ft 2 in beam, 3 ft 8 in
 * draught, about 17 ft to the top of the mast. A semi-displacement hull with
 * rounded chines and a long keel; a big cockpit aft with a transom door and a
 * swim step; the raised aft cabin, its top an aft deck with a rail and the
 * dinghy on a davit; the salon with big smoked windows and a raked
 * windshield; the flybridge on its roof with a canvas top, and the radar
 * mast; full walkaround side decks inside high bulwarks and a stainless rail;
 * a bow pulpit with the anchor. White gelcoat, a navy boot stripe and sheer
 * stripe, dark red bottom paint, teak where a Tollycraft has teak.
 *
 * Built facing +z (bow), waterline at y = 0, centred on the hull's midpoint.
 * The hull is a loft: cross-sections at stations along the length, each a
 * rounded-chine curve from the keel up to a flared topside, stitched into
 * one surface. Its stripes are a texture indexed by height, so they are
 * crisp at any distance.
 */
import * as THREE from "three";
import { merge } from "@/city/landmarks/common";
import { TOLLY_BEAM, TOLLY_DRAFT, TOLLY_LEN, TOLLY_STEP, type Slab } from "./layout";

const L = TOLLY_LEN;
const HL = L / 2;
const HB = TOLLY_BEAM / 2;

/** u: 0 at the transom, 1 at the stem. */
const zAt = (u: number) => -HL + u * L;

/** Half-beam at the sheer. Full aft (a wide transom), fullest just aft of amidships, a fine entry. */
function halfBeam(u: number) {
  if (u < 0.45) return HB * (0.93 + 0.07 * Math.sin((u / 0.45) * Math.PI * 0.5));
  const k = (u - 0.45) / 0.55;
  return HB * Math.pow(Math.cos(k * Math.PI * 0.5), 0.72);
}
/** Sheer height above the waterline: a straight run with a lift forward. */
export function sheerAt(u: number) {
  return 1.62 + 0.72 * Math.pow(u, 2.4);
}
/** Keel line (the bottom of the canoe body), raking up into the stem. */
function keelAt(u: number) {
  if (u < 0.06) return -0.5 + (0.06 - u) * 1.2; // the run up to the transom
  if (u < 0.74) return -0.66;
  const k = (u - 0.74) / 0.26;
  return -0.66 + k * k * (sheerAt(1) + 0.66);
}

/** One side's section at station u: points from the keel (x = 0) to the sheer. */
function section(u: number, n: number): Array<[number, number]> {
  const hb = halfBeam(u);
  const ky = keelAt(u);
  const sh = sheerAt(u);
  // Waterline half-beam a touch inside the sheer: the topsides flare out.
  const wl = hb * (u > 0.7 ? 0.86 : 0.93);
  const pts: Array<[number, number]> = [];
  const nb = Math.ceil(n * 0.55);
  const chineY = Math.min(0, ky * 0.2);
  for (let i = 0; i <= nb; i++) {
    // Bottom: a rounded chine, a soft V near the keel.
    const th = (i / nb) * Math.PI * 0.5;
    const x = wl * Math.pow(Math.sin(th), 0.85);
    const y = chineY + (ky - chineY) * Math.pow(Math.cos(th), 1.25);
    pts.push([x, y]);
  }
  const nt = n - nb;
  for (let i = 1; i <= nt; i++) {
    const k = i / nt;
    // Topsides: flare out to the sheer, slightly convex.
    const x = wl + (hb - wl) * Math.sin(k * Math.PI * 0.5);
    const y = chineY + (sh - chineY) * k;
    pts.push([x, y]);
  }
  return pts;
}

/** Inside width of the hull at the deck: the deck plates' outline. */
const deckHalf = (u: number) => halfBeam(u) - 0.12;
const uOf = (z: number) => (z + HL) / L;

const COCKPIT_Y = 0.98;
const DECK_Y = 1.5;
const AFTCAB_Z0 = zAt(0) + 2.0; // aft cabin's after bulkhead: the cockpit is ~2 m deep
const SALON_Z0 = AFTCAB_Z0 + 4.1;
const SALON_Z1 = SALON_Z0 + 5.4;
const AFT_TOP = 2.7;
const ROOF = 3.62;
const FLY = ROOF + 0.12;
/** The flybridge's half width, inside its coaming. */
const FLY_HW = deckHalf(0.55) - 0.95;
const SALON_HW = deckHalf(0.55) - 0.72;

/**
 * The main deck's height: level along the salon, then following the sheer up
 * into the bow so the bulwark stays about 0.42 m tall. A flat deck sank out of
 * sight under the rising sheer forward and its teak poked out through the hull.
 */
export function deckY(u: number) {
  return Math.max(DECK_Y, sheerAt(u) - 0.42);
}


/** The cockpit steps up to the aft deck, starboard side against the aft cabin. */
const STAIR = Array.from({ length: 4 }, (_, k) => ({
  top: COCKPIT_Y + ((AFT_TOP - COCKPIT_Y) * (k + 1)) / 5,
  z1: AFTCAB_Z0 - (3 - k) * 0.3,
}));
/** The ladder from the aft deck up to the flybridge, port side, rising forward. */
const LADDER = Array.from({ length: 3 }, (_, k) => ({ top: AFT_TOP + ((FLY - AFT_TOP) * (k + 1)) / 4, z: SALON_Z0 - 0.75 + k * 0.25 }));

/**
 * What you can stand on, as boxes in the boat's own space: the swim step,
 * cockpit, stairs, aft deck, side decks and foredeck in slices that follow
 * the hull in, the salon roof (the flybridge), the ladder, the bimini top and
 * the pulpit. Each slice is as narrow as the hull anywhere along it, so the
 * edge never stands on water.
 */
export function tollySlabs(): Slab[] {
  const out: Slab[] = [];
  const box = (x0: number, x1: number, z0: number, z1: number, base: number, top: number) => out.push({ x0, x1, z0, z1, base, top });
  const z0 = zAt(0);
  const sw = halfBeam(0) - 0.2;
  box(-sw, sw, z0 - TOLLY_STEP - 0.02, z0, -1.4, 0.46);
  box(-halfBeam(0), halfBeam(0), z0, AFTCAB_Z0, -1.4, COCKPIT_Y + 0.03);
  const ahw = deckHalf(0.2) - 0.05;
  for (const st of STAIR) box(-ahw, -ahw + 0.75, st.z1 - 0.3, st.z1, COCKPIT_Y, st.top);
  box(-ahw, ahw, AFTCAB_Z0, SALON_Z0, -1.4, AFT_TOP + 0.04);
  // Side decks and foredeck, in slices.
  const uA = uOf(SALON_Z0);
  const uB = 0.97;
  const N = 9;
  for (let i = 0; i < N; i++) {
    const a = uA + ((uB - uA) * i) / N;
    const b = uA + ((uB - uA) * (i + 1)) / N;
    const w = Math.min(deckHalf(a), deckHalf(b));
    box(-w, w, zAt(a), zAt(b), -1.4, deckY((a + b) / 2) + 0.03);
  }
  // Salon roof: the flybridge sole.
  box(-SALON_HW - 0.15, SALON_HW + 0.15, SALON_Z0, SALON_Z1 - 0.7, DECK_Y, FLY);
  for (const l of LADDER) box(FLY_HW - 0.7, FLY_HW - 0.1, l.z - 0.125, l.z + 0.125, AFT_TOP, l.top);
  // The bimini top (navy canvas): somewhere to land from a jetpack.
  box(-FLY_HW - 0.1, FLY_HW + 0.1, SALON_Z0 + 0.3, SALON_Z1 - 0.8, FLY + 1.98, FLY + 2.08);
  // The pulpit plank.
  box(-0.31, 0.31, zAt(0.97), zAt(0.97) + 1.2, sheerAt(1) - 0.3, sheerAt(1) - 0.01);
  return out;
}

const Y_MIN = -1.2;
const Y_SPAN = 3.8;

/** The hull's paint: bottom, boot stripe, white topsides, sheer stripe, and the forward ports. */
function hullTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const x = c.getContext("2d")!;
  const yToPx = (y: number) => 512 - ((y - Y_MIN) / Y_SPAN) * 512;
  x.fillStyle = "#f4f4ef";
  x.fillRect(0, 0, 1024, 512);
  // Gelcoat: a faint vertical sheen so it is not plastic flat.
  const g = x.createLinearGradient(0, yToPx(2.4), 0, yToPx(0));
  g.addColorStop(0, "rgba(255,255,255,0.0)");
  g.addColorStop(1, "rgba(200,205,210,0.18)");
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 512);
  // Bottom paint, then the navy boot stripe just above the waterline.
  x.fillStyle = "#5a1d1f";
  x.fillRect(0, yToPx(0.02), 1024, 512);
  x.fillStyle = "#14233f";
  x.fillRect(0, yToPx(0.26), 1024, yToPx(0.06) - yToPx(0.26));
  x.fillStyle = "#f4f4ef";
  x.fillRect(0, yToPx(0.06), 1024, yToPx(0.02) - yToPx(0.06));
  // The sheer stripe follows the sheer line: drawn per column of u.
  for (let px = 0; px < 1024; px++) {
    const u = px / 1023;
    const sh = sheerAt(u);
    x.fillStyle = "#14233f";
    x.fillRect(px, yToPx(sh - 0.2), 1, yToPx(sh - 0.42) - yToPx(sh - 0.2));
    x.fillStyle = "#b08a4a";
    x.fillRect(px, yToPx(sh - 0.46), 1, 2);
  }
  // Forward stateroom ports: three ovals each side, and the aft cabin's two.
  const port = (u: number, y: number) => {
    x.fillStyle = "#c9ced3";
    x.beginPath();
    x.ellipse(u * 1023, yToPx(y), 15, 8, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#1b232b";
    x.beginPath();
    x.ellipse(u * 1023, yToPx(y), 12, 6, 0, 0, Math.PI * 2);
    x.fill();
  };
  for (const u of [0.7, 0.75, 0.8]) port(u, 1.38 + 0.72 * Math.pow(u, 2.4) - 0.5);
  for (const u of [0.14, 0.2, 0.3]) port(u, 1.06);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The transom: white with the stripes carried round, the door, and the name in script. */
function transomTexture(name: string, port: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f4f4ef";
  x.fillRect(0, 0, 1024, 512);
  // The panel runs y 0.3 to 1.62 on the boat; stripes at the same heights as the hull.
  const yToPx = (y: number) => 512 - ((y - 0.3) / (1.62 - 0.3)) * 512;
  x.fillStyle = "#14233f";
  x.fillRect(0, yToPx(1.42), 1024, yToPx(1.2) - yToPx(1.42));
  x.fillStyle = "#b08a4a";
  x.fillRect(0, yToPx(1.16), 1024, 4);
  // Boot stripe along the bottom edge (the panel's foot is just above the water).
  x.fillStyle = "#14233f";
  x.fillRect(0, yToPx(0.5), 1024, 512);
  // Transom door, starboard side (the viewer's left, looking at the stern).
  x.fillStyle = "#e6e6df";
  x.fillRect(96, yToPx(1.12), 190, yToPx(0.52) - yToPx(1.12));
  x.strokeStyle = "#9aa1a8";
  x.lineWidth = 5;
  x.strokeRect(96, yToPx(1.12), 190, yToPx(0.52) - yToPx(1.12));
  x.fillStyle = "#c0c6cc";
  x.fillRect(258, yToPx(0.86), 14, 30);
  // The name: italic script, navy with a gold shadow, as a sign writer would.
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  const font = (px: number) =>
    `italic 700 ${px}px "Snell Roundhand", "Brush Script MT", "Segoe Script", "Lucida Handwriting", "Apple Chancery", "Zapf Chancery", cursive`;
  let size = 150;
  x.font = font(size);
  while (x.measureText(name).width > 640 && size > 60) {
    size -= 6;
    x.font = font(size);
  }
  const cx = 640;
  const base = yToPx(0.72);
  x.fillStyle = "#b08a4a";
  x.fillText(name, cx + 4, base + 4);
  x.fillStyle = "#14233f";
  x.fillText(name, cx, base);
  x.font = `600 40px Georgia, "Times New Roman", serif`;
  x.fillStyle = "#14233f";
  x.fillText(port.split("").join(String.fromCharCode(8202)), cx, yToPx(0.56));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function teakTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "#a9773f";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    x.fillStyle = `rgba(${90 + (i % 3) * 20},${58 + (i % 2) * 10},28,0.35)`;
    x.fillRect(0, i * 16, 256, 13);
    x.fillStyle = "#2b2118";
    x.fillRect(0, i * 16 + 13, 256, 3); // the black caulking seams
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export interface Tollycraft {
  group: THREE.Group;
  /** The helm on the flybridge, in the boat's own space: where the skipper stands. */
  helm: [number, number, number];
  setNight(night: boolean): void;
  dispose(): void;
}

export function buildTollycraft(opts: { name?: string; port?: string; lowDetail?: boolean } = {}): Tollycraft {
  const name = opts.name ?? "The Mielke Way";
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "tollycraft-48";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  // ---- Materials ---------------------------------------------------------------------
  const hullTex = keep(hullTexture());
  const hullMat = keep(new THREE.MeshStandardMaterial({ map: hullTex, roughness: 0.22, metalness: 0.02, side: THREE.DoubleSide }));
  const gel = keep(new THREE.MeshStandardMaterial({ color: 0xf4f4ef, roughness: 0.28 }));
  const gelShade = keep(new THREE.MeshStandardMaterial({ color: 0xe4e4dd, roughness: 0.4 }));
  const navy = keep(new THREE.MeshStandardMaterial({ color: 0x14233f, roughness: 0.45 }));
  const canvasNavy = keep(new THREE.MeshStandardMaterial({ color: 0x1c2b4a, roughness: 0.95, side: THREE.DoubleSide }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 0.9, roughness: 0.18 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x18222b, metalness: 0.6, roughness: 0.08, emissive: 0xffc77a, emissiveIntensity: 0 }));
  const frame = keep(new THREE.MeshStandardMaterial({ color: 0xbfc5cb, metalness: 0.7, roughness: 0.3 }));
  const teakTex = keep(teakTexture());
  const teak = keep(new THREE.MeshStandardMaterial({ map: teakTex, roughness: 0.75 }));
  const cushion = keep(new THREE.MeshStandardMaterial({ color: 0xece3d0, roughness: 0.9 }));
  const black = keep(new THREE.MeshStandardMaterial({ color: 0x1a1d21, roughness: 0.6 }));
  const tube = keep(new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.8 }));
  const navRed = keep(new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 0.2 }));
  const navGreen = keep(new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x22ff66, emissiveIntensity: 0.2 }));
  const anchorLight = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dd, emissiveIntensity: 0.2 }));

  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const o = new THREE.Mesh(keep(g), m);
    o.position.set(x, y, z);
    o.castShadow = shadow && !low;
    o.receiveShadow = !low;
    group.add(o);
    return o;
  };

  // ---- The hull: a loft through stations ----------------------------------------------
  const NS = low ? 26 : 44;
  const NP = low ? 9 : 14;
  {
    const rings: Array<Array<[number, number]>> = [];
    const us: number[] = [];
    for (let i = 0; i <= NS; i++) {
      // Closer stations toward the bow, where the shape changes fastest.
      const u = Math.pow(i / NS, 0.85) * 0.995;
      us.push(u);
      rings.push(section(u, NP));
    }
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const W = NP + 1;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= NS; i++) {
        const z = zAt(us[i]);
        for (const [x, y] of rings[i]) {
          pos.push(x * side, y, z);
          uv.push(us[i], (y - Y_MIN) / Y_SPAN);
        }
      }
      for (let i = 0; i < NS; i++) {
        for (let j = 0; j < NP; j++) {
          const a = base + i * W + j;
          const b = a + W;
          if (side < 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
          else idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    // Close the stem: the last station's two sides meet at the centreline.
    const stemU = 1;
    const sz = zAt(stemU);
    const tip = pos.length / 3;
    pos.push(0, sheerAt(1), sz + 0.08);
    uv.push(1, (sheerAt(1) - Y_MIN) / Y_SPAN);
    for (const side of [0, 1]) {
      const base = side * (NS + 1) * W + NS * W;
      for (let j = 0; j < NP; j++) {
        if (side === 0) idx.push(base + j, tip, base + j + 1);
        else idx.push(base + j, base + j + 1, tip);
      }
    }
    const hull = new THREE.BufferGeometry();
    hull.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    hull.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    hull.setIndex(idx);
    hull.computeVertexNormals();
    const m = add(hull, hullMat);
    m.name = "hull";

    // The transom: a flat panel across the stern section, painted.
    const st = rings[0];
    const shape = new THREE.Shape();
    shape.moveTo(0, st[0][1]);
    for (const [x, y] of st) shape.lineTo(x, y);
    for (let k = st.length - 1; k >= 0; k--) shape.lineTo(-st[k][0], st[k][1]);
    shape.closePath();
    const tg = new THREE.ShapeGeometry(shape);
    tg.rotateY(Math.PI); // face aft (-z)
    add(tg, gelShade, 0, 0, zAt(0) - 0.005, false);
    // The painted part of the transom (above the boot stripe) carries the name.
    const tw = halfBeam(0) * 2 * 0.97;
    const panel = new THREE.PlaneGeometry(tw, 1.62 - 0.3);
    panel.rotateY(Math.PI);
    const tm = keep(new THREE.MeshStandardMaterial({ map: keep(transomTexture(name, opts.port ?? "VIBE CITY")), roughness: 0.3 }));
    add(panel, tm, 0, (1.62 + 0.3) / 2, zAt(0) - 0.02, false).name = "transom";

    // Rub rail: a teak and stainless strake along the sheer, each side.
    const rub: THREE.BufferGeometry[] = [];
    for (const side of [1, -1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 30; i++) {
        const u = (i / 30) * 0.99;
        pts.push(new THREE.Vector3(halfBeam(u) * side + 0.03 * side, sheerAt(u) - 0.04, zAt(u)));
      }
      pts.push(new THREE.Vector3(0, sheerAt(1) - 0.04, zAt(1) + 0.1));
      rub.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.06, 6, false));
    }
    add(merge(rub), steel, 0, 0, 0, false);
  }


  // ---- Decks --------------------------------------------------------------------------
  /**
   * A strip of deck lofted along the hull, between xa(u) and xb(u) at y(u):
   * it follows both the hull's taper and the sheer's rise, faces up.
   */
  const loft = (u0: number, u1: number, n: number, xa: (u: number) => number, xb: (u: number) => number, y: (u: number) => number) => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      pos.push(xa(u), y(u), zAt(u), xb(u), y(u), zAt(u));
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    // Planking UVs: across the strip and along it, in metres.
    const uv: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n;
      const zz = zAt(u) / 1.2;
      uv.push(xa(u) / 1.2, zz, xb(u) / 1.2, zz);
    }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  {
    // Main deck plate (bulwarks stand above it all the way round), lofted so
    // it rises with the sheer into the bow.
    const u0 = uOf(AFTCAB_Z0);
    add(loft(u0, 0.985, 36, (u) => -deckHalf(u), (u) => deckHalf(u), deckY), gel, 0, 0, 0, false);
    // Teak side decks along the salon, and the foredeck planking, laid on top
    // and following the hull in, so none of it can stand proud of the topsides.
    const uS0 = uOf(SALON_Z0);
    const uS1 = uOf(SALON_Z1);
    const ty = (u: number) => deckY(u) + 0.012;
    for (const sd of [1, -1]) {
      add(
        loft(uS0, uS1, 16, (u) => (sd > 0 ? deckHalf(u) - 0.62 : -deckHalf(u) + 0.02), (u) => (sd > 0 ? deckHalf(u) - 0.02 : -deckHalf(u) + 0.62), ty),
        teak, 0, 0, 0, false,
      );
    }
    const fw = (u: number) => Math.max(0.05, Math.min(1.3, deckHalf(u) - 0.18));
    add(loft(uS1 + 0.01, 0.955, 14, (u) => -fw(u), fw, ty), teak, 0, 0, 0, false);
    // The cockpit stairs up to the aft deck: teak treads on white risers.
    {
      const ahw = deckHalf(0.2) - 0.05;
      for (const st of STAIR) {
        add(new THREE.BoxGeometry(0.75, st.top - COCKPIT_Y, 0.3), gel, -ahw + 0.375, (st.top + COCKPIT_Y) / 2, st.z1 - 0.15);
        add(new THREE.BoxGeometry(0.75, 0.03, 0.3), teak, -ahw + 0.375, st.top + 0.005, st.z1 - 0.15, false);
      }
    }

    // Cockpit sole (teak) and its coaming, a step down aft.
    const cw = deckHalf(0.03) * 2;
    add(new THREE.BoxGeometry(cw, 0.06, AFTCAB_Z0 - zAt(0)), teak, 0, COCKPIT_Y, (AFTCAB_Z0 + zAt(0)) / 2, false);
    // Cockpit coaming: the gunwale cap round the cockpit, teak.
    for (const side of [1, -1]) add(new THREE.BoxGeometry(0.22, 0.05, AFTCAB_Z0 - zAt(0)), teak, side * (deckHalf(0.03) + 0.02), sheerAt(0.04) + 0.02, (AFTCAB_Z0 + zAt(0)) / 2, false);
    add(new THREE.BoxGeometry(cw + 0.2, 0.05, 0.22), teak, 0, sheerAt(0) + 0.02, zAt(0) + 0.1, false);
    // Swim step: teak on stainless brackets, the whole width of the transom.
    add(new THREE.BoxGeometry(halfBeam(0) * 2 - 0.4, 0.08, TOLLY_STEP), teak, 0, 0.42, zAt(0) - TOLLY_STEP / 2 - 0.02);
    for (const sx of [-1.4, -0.45, 0.45, 1.4]) add(new THREE.BoxGeometry(0.05, 0.3, TOLLY_STEP * 0.9), steel, sx, 0.27, zAt(0) - TOLLY_STEP / 2, false);
    // Boarding ladder folded on the step.
    for (const sx of [-1.75, -1.45]) add(new THREE.BoxGeometry(0.03, 0.03, 0.5), steel, sx, 0.5, zAt(0) - 0.32, false);
    // Fighting-chair socket and a pair of cleats: it is a working cockpit.
    for (const sx of [-1.7, 1.7]) add(new THREE.BoxGeometry(0.28, 0.06, 0.08), steel, sx, sheerAt(0) + 0.07, zAt(0) + 0.35, false);
  }

  // ---- Aft cabin, with the aft deck on its roof --------------------------------------
  {
    const z0 = AFTCAB_Z0;
    const z1 = SALON_Z0;
    const hw = deckHalf(0.2) - 0.05;
    // Full-width aft cabin, raised: its sides carry on up from the hull.
    add(new THREE.BoxGeometry(hw * 2, AFT_TOP - DECK_Y, z1 - z0), gel, 0, (AFT_TOP + DECK_Y) / 2, (z0 + z1) / 2);
    // Its after face, into the cockpit, with a door and two windows.
    add(new THREE.BoxGeometry(hw * 2, AFT_TOP - COCKPIT_Y, 0.08), gel, 0, (AFT_TOP + COCKPIT_Y) / 2, z0 - 0.04);
    add(new THREE.PlaneGeometry(0.75, 1.5).rotateY(Math.PI), gelShade, 0.0, COCKPIT_Y + 0.8, z0 - 0.09, false);
    for (const sx of [-1.25, 1.25]) add(new THREE.PlaneGeometry(0.9, 0.42).rotateY(Math.PI), glass, sx, 2.15, z0 - 0.09, false);
    // Rectangular ports in the aft cabin sides.
    for (const side of [1, -1]) {
      for (const dz of [0.9, 2.2, 3.2]) {
        const w = new THREE.PlaneGeometry(0.62, 0.3);
        w.rotateY((side * Math.PI) / 2);
        add(w, glass, side * (hw + 0.005), 2.15, z0 + dz, false);
      }
    }
    // Aft deck sole (teak) and its stainless rail.
    add(new THREE.BoxGeometry(hw * 2 - 0.1, 0.04, z1 - z0 - 0.1), teak, 0, AFT_TOP + 0.02, (z0 + z1) / 2, false);
    const rails: THREE.BufferGeometry[] = [];
    const railY = AFT_TOP + 0.9;
    const run = (a: [number, number], b: [number, number], y0: number, y1: number, posts: number) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const top = new THREE.CylinderGeometry(0.025, 0.025, len, 6);
      top.rotateX(Math.PI / 2);
      top.rotateY(ang);
      top.translate((a[0] + b[0]) / 2, y1, (a[1] + b[1]) / 2);
      rails.push(top);
      const mid = top.clone();
      mid.translate(0, (y0 - y1) / 2, 0);
      rails.push(mid);
      for (let i = 0; i <= posts; i++) {
        const k = i / posts;
        const p = new THREE.CylinderGeometry(0.02, 0.02, y1 - y0, 6);
        p.translate(a[0] + (b[0] - a[0]) * k, (y0 + y1) / 2, a[1] + (b[1] - a[1]) * k);
        rails.push(p);
      }
    };
    run([-hw + 0.05, z0 + 0.05], [hw - 0.05, z0 + 0.05], AFT_TOP, railY, 6);
    for (const s of [1, -1]) run([s * (hw - 0.05), z0 + 0.05], [s * (hw - 0.05), z1 - 0.4], AFT_TOP, railY, 4);

    // Side-deck rails: from the cockpit forward to the bow pulpit, inside the bulwark.
    const N = 12;
    for (const s of [1, -1]) {
      let prev: [number, number] | null = null;
      for (let i = 0; i <= N; i++) {
        const u = (SALON_Z0 + HL) / L + (i / N) * (0.97 - (SALON_Z0 + HL) / L);
        const p: [number, number] = [s * (halfBeam(u) - 0.08), zAt(u)];
        const yb = sheerAt(u);
        if (prev) {
          const pu = (prev[1] + HL) / L;
          const len = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
          const ang = Math.atan2(p[0] - prev[0], p[1] - prev[1]);
          const top = new THREE.CylinderGeometry(0.022, 0.022, len, 5);
          top.rotateX(Math.PI / 2);
          top.rotateY(ang);
          top.translate((p[0] + prev[0]) / 2, (sheerAt(pu) + yb) / 2 + 0.62, (p[1] + prev[1]) / 2);
          rails.push(top);
        }
        const post = new THREE.CylinderGeometry(0.018, 0.018, 0.62, 5);
        post.translate(p[0], yb + 0.31, p[1]);
        rails.push(post);
        prev = p;
      }
    }
    add(merge(rails), steel, 0, 0, 0, false);

    // The dinghy on the aft deck, under its cover, with the davit crane.
    const dz = (z0 + z1) / 2 + 0.2;
    const tubes: THREE.BufferGeometry[] = [];
    for (const s of [1, -1]) {
      const t = new THREE.CapsuleGeometry(0.2, 2.3, 4, 10);
      t.rotateX(Math.PI / 2);
      t.translate(s * 0.55, AFT_TOP + 0.38, dz - 0.4);
      tubes.push(t);
    }
    const bowTube = new THREE.TorusGeometry(0.55, 0.2, 6, 12, Math.PI);
    bowTube.rotateX(-Math.PI / 2);
    bowTube.translate(0, AFT_TOP + 0.38, dz + 0.75);
    tubes.push(bowTube);
    add(merge(tubes), tube, 0, 0, 0);
    add(new THREE.BoxGeometry(1.1, 0.12, 2.6), canvasNavy, 0, AFT_TOP + 0.5, dz - 0.2);
    add(new THREE.BoxGeometry(0.25, 0.25, 0.25), black, 0, AFT_TOP + 0.38, dz - 1.75);
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.5, 0.12, 0.18), steel, s * 0.55, AFT_TOP + 0.1, dz - 0.4, false);
    const davit = add(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8), steel, hw - 0.4, AFT_TOP + 1.1, z0 + 0.6);
    davit.name = "davit";
    const boom = new THREE.CylinderGeometry(0.045, 0.045, 1.8, 6);
    boom.rotateZ(Math.PI / 2 - 0.25);
    add(boom, steel, hw - 1.25, AFT_TOP + 2.0, z0 + 0.6, false);
  }

  // ---- Salon -------------------------------------------------------------------------
  {
    const z0 = SALON_Z0;
    const z1 = SALON_Z1;
    const hw = SALON_HW; // walkaround side decks either side
    // Side profile: a box with a raked windshield face, extruded across the beam.
    // Shape x is the boat's z; rotateY(-90deg) maps (x, y, z) to (-z, y, x), so
    // the profile keeps its z and the extrusion runs across the beam.
    const prof = new THREE.Shape();
    prof.moveTo(z0, DECK_Y);
    prof.lineTo(z1, DECK_Y);
    prof.lineTo(z1 - 1.0, ROOF);
    prof.lineTo(z0, ROOF);
    prof.closePath();
    const house = new THREE.ExtrudeGeometry(prof, { depth: hw * 2, bevelEnabled: false });
    house.rotateY(-Math.PI / 2);
    house.translate(hw, 0, 0);
    house.computeVertexNormals();
    add(house, gel);
    // The big smoked salon windows, both sides: one long band with mullions.
    for (const s of [1, -1]) {
      const wl = z1 - z0 - 1.6;
      const w = new THREE.PlaneGeometry(wl, 0.95);
      w.rotateY((s * Math.PI) / 2);
      add(w, glass, s * (hw + 0.01), 2.62, z0 + 0.35 + wl / 2, false).name = "salon-window";
      for (let k = 0; k <= 3; k++) {
        add(new THREE.BoxGeometry(0.03, 1.0, 0.06), frame, s * (hw + 0.02), 2.62, z0 + 0.35 + (wl * k) / 3, false);
      }
      add(new THREE.BoxGeometry(0.03, 0.05, wl + 0.06), frame, s * (hw + 0.02), 3.12, z0 + 0.35 + wl / 2, false);
      add(new THREE.BoxGeometry(0.03, 0.05, wl + 0.06), frame, s * (hw + 0.02), 2.12, z0 + 0.35 + wl / 2, false);
      // The side door into the salon (port and starboard on a Tollycraft 48).
      const d = new THREE.PlaneGeometry(0.72, 1.75);
      d.rotateY((s * Math.PI) / 2);
      add(d, gelShade, s * (hw + 0.012), DECK_Y + 0.9, z1 - 0.95, false);
      add(new THREE.BoxGeometry(0.04, 0.5, 0.36), glass, s * (hw + 0.02), DECK_Y + 1.35, z1 - 0.95, false);
    }
    // Raked windshield: three panes on the sloping front, with frames and wipers.
    const rake = Math.atan2(1.0, ROOF - DECK_Y);
    const fy = 2.72;
    const fz = z1 - ((fy - DECK_Y) / (ROOF - DECK_Y)) * 1.0 + 0.02;
    for (let k = -1; k <= 1; k++) {
      const pane = new THREE.PlaneGeometry(hw * 0.62, 0.86);
      pane.rotateX(-rake);
      add(pane, glass, k * hw * 0.66, fy, fz, false).name = "windshield";
      const wiper = new THREE.BoxGeometry(0.02, 0.5, 0.02);
      wiper.rotateZ(0.6);
      wiper.rotateX(-rake);
      add(wiper, black, k * hw * 0.66 + 0.1, fy - 0.1, fz + 0.03, false);
    }
    // Eyebrow over the windshield.
    add(new THREE.BoxGeometry(hw * 2 + 0.2, 0.1, 0.35), gel, 0, ROOF - 0.03, z1 - 1.0 + 0.1, false);
    // Roof (the flybridge sole), overhanging a little.
    add(new THREE.BoxGeometry(hw * 2 + 0.3, 0.12, z1 - z0 - 0.7), gel, 0, ROOF + 0.06, z0 + (z1 - z0 - 0.7) / 2);
    // Foredeck: hatch, windlass, cleats, and a sun pad on the cabin top.
    const fz0 = SALON_Z1 + 0.6;
    const hy = deckY(uOf(fz0 + 0.9));
    add(new THREE.BoxGeometry(0.75, 0.12, 0.75), gelShade, 0, hy + 0.08, fz0 + 0.9);
    add(new THREE.BoxGeometry(0.62, 0.02, 0.62), glass, 0, hy + 0.15, fz0 + 0.9, false);
    add(new THREE.CylinderGeometry(0.18, 0.2, 0.3, 10), steel, 0, deckY(0.93) + 0.15, zAt(0.93));
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.06, 0.3), steel, s * 0.5, deckY(0.9) + 0.07, zAt(0.9), false);
  }

  // ---- Bow pulpit and anchor --------------------------------------------------------
  {
    const zs = zAt(0.97);
    const len = 1.2;
    const y = sheerAt(1) - 0.05;
    add(new THREE.BoxGeometry(0.62, 0.07, len), teak, 0, y, zs + len / 2);
    // The pulpit rail carries on from the side rails' last posts, at their
    // height, round the plank's tip and back: one continuous run.
    const railY = sheerAt(0.97) + 0.62;
    const ex = halfBeam(0.97) - 0.08;
    const pts: THREE.Vector3[] = [new THREE.Vector3(ex, railY, zs)];
    pts.push(new THREE.Vector3(0.36, railY, zs + len * 0.45));
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.36, railY, zs + len * 0.65 + Math.sin(a) * 0.32));
    }
    pts.push(new THREE.Vector3(-0.36, railY, zs + len * 0.45));
    pts.push(new THREE.Vector3(-ex, railY, zs));
    const rail: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.022, 5, false)];
    for (const [x, z] of [[0.36, zs + len * 0.45], [-0.36, zs + len * 0.45], [0.36, zs + len * 0.65], [-0.36, zs + len * 0.65], [0, zs + len * 0.65 + 0.32]]) {
      const p = new THREE.CylinderGeometry(0.018, 0.018, railY - y, 5);
      p.translate(x, (railY + y) / 2, z);
      rail.push(p);
    }
    add(merge(rail), steel, 0, 0, 0, false);
    // The plough anchor in its roller at the pulpit's tip.
    const anchor = new THREE.ConeGeometry(0.16, 0.5, 4);
    anchor.rotateX(Math.PI / 2 + 0.6);
    add(anchor, steel, 0, y - 0.12, zs + len + 0.06);
  }

  // ---- Flybridge ---------------------------------------------------------------------
  const helmZ = SALON_Z1 - 2.1;
  {
    const z0 = SALON_Z0 + 0.4;
    const z1 = SALON_Z1 - 0.9;
    const hw = FLY_HW;
    // Coaming round the flybridge.
    add(new THREE.BoxGeometry(hw * 2, 0.55, 0.1), gel, 0, FLY + 0.27, z1);
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.1, 0.55, z1 - z0), gel, s * hw, FLY + 0.27, (z0 + z1) / 2);
    // Helm console, starboard, with the smoked acrylic windscreen wrapping it.
    add(new THREE.BoxGeometry(hw * 2 - 0.3, 0.9, 0.7), gel, 0, FLY + 0.45, z1 - 0.45);
    add(new THREE.BoxGeometry(hw * 2 - 0.4, 0.04, 0.55), black, 0, FLY + 0.92, z1 - 0.48, false);
    const ws = new THREE.CylinderGeometry(hw + 0.05, hw + 0.05, 0.42, 20, 1, true, -Math.PI * 0.32, Math.PI * 0.64);
    ws.scale(1, 1, 0.35);
    ws.rotateY(0);
    add(ws, keep(new THREE.MeshStandardMaterial({ color: 0x223040, transparent: true, opacity: 0.55, roughness: 0.05, side: THREE.DoubleSide })), 0, FLY + 1.1, z1 - 0.62, false);
    // Wheel and throttles at the starboard helm.
    const wheel = new THREE.TorusGeometry(0.22, 0.025, 6, 18);
    wheel.rotateX(-1.0);
    add(wheel, steel, -0.6, FLY + 1.05, z1 - 0.85, false);
    for (const dx of [-0.15, -0.05]) add(new THREE.BoxGeometry(0.03, 0.18, 0.03), black, dx, FLY + 1.02, z1 - 0.6, false);
    // Helm chairs and the L-shaped guest settee aft.
    for (const sx of [-0.6, 0.6]) {
      add(new THREE.CylinderGeometry(0.05, 0.08, 0.55, 8), steel, sx, FLY + 0.28, z1 - 1.5, false);
      add(new THREE.BoxGeometry(0.55, 0.14, 0.5), cushion, sx, FLY + 0.6, z1 - 1.5);
      add(new THREE.BoxGeometry(0.55, 0.55, 0.12), cushion, sx, FLY + 0.92, z1 - 1.75);
    }
    add(new THREE.BoxGeometry(hw * 2 - 0.3, 0.4, 0.55), cushion, 0, FLY + 0.2, z0 + 0.4);
    add(new THREE.BoxGeometry(0.55, 0.4, 1.6), cushion, hw - 0.4, FLY + 0.2, z0 + 1.3);
    add(new THREE.BoxGeometry(0.9, 0.05, 0.6), teak, -0.2, FLY + 0.55, z0 + 1.3, false);
    // Ladder down to the aft deck.
    for (const l of LADDER) add(new THREE.BoxGeometry(0.6, 0.04, 0.2), steel, hw - 0.4, l.top - 0.02, l.z, false);
    for (const sx of [hw - 0.72, hw - 0.08]) {
      const rl = new THREE.CylinderGeometry(0.02, 0.02, 1.25, 5);
      rl.rotateX(-0.72);
      add(rl, steel, sx, (AFT_TOP + FLY) / 2 + 0.05, SALON_Z0 - 0.4, false);
    }
    // The bimini: navy canvas on a stainless frame, over the helm and settee.
    const top = new THREE.BoxGeometry(hw * 2 + 0.2, 0.05, z1 - z0 + 0.2);
    add(top, canvasNavy, 0, FLY + 2.05, (z0 + z1) / 2, true);
    const bows: THREE.BufferGeometry[] = [];
    for (const zz of [z0 + 0.1, (z0 + z1) / 2, z1 - 0.1]) {
      for (const s of [1, -1]) {
        const p = new THREE.CylinderGeometry(0.025, 0.025, 2.05, 6);
        p.translate(s * (hw + 0.05), FLY + 1.02, zz);
        bows.push(p);
      }
    }
    add(merge(bows), steel, 0, 0, 0, false);
    // Radar mast aft of the bimini: radome, antennas, horn, anchor light.
    const mz = z0 - 0.15;
    const mast = new THREE.CylinderGeometry(0.06, 0.1, 1.5, 8);
    add(mast, gel, 0, FLY + 2.05 + 0.6, mz);
    add(new THREE.BoxGeometry(0.9, 0.08, 0.5), gel, 0, FLY + 2.75, mz);
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 18), gel, 0, FLY + 2.93, mz).name = "radome";
    add(new THREE.SphereGeometry(0.06, 8, 6), anchorLight, 0, FLY + 3.5, mz, false);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), steel, 0, FLY + 3.25, mz, false);
    for (const s of [1, -1]) {
      const whip = new THREE.CylinderGeometry(0.012, 0.02, 2.6, 5);
      whip.rotateZ(-s * 0.12);
      add(whip, gel, s * 0.55, FLY + 2.75 + 1.25, mz, false);
    }
    add(new THREE.CylinderGeometry(0.05, 0.12, 0.35, 8).rotateX(Math.PI / 2), steel, 0.3, FLY + 2.86, mz + 0.3, false);
    // Navigation lights on the flybridge's forward corners.
    add(new THREE.BoxGeometry(0.05, 0.1, 0.16), navRed, hw + 0.06, FLY + 0.45, z1 - 0.2, false);
    add(new THREE.BoxGeometry(0.05, 0.1, 0.16), navGreen, -hw - 0.06, FLY + 0.45, z1 - 0.2, false);
  }

  // Underwater: the long keel's skeg, twin shafts, props and rudders.
  {
    add(new THREE.BoxGeometry(0.16, TOLLY_DRAFT - 0.6, L * 0.5), navy, 0, -0.6 - (TOLLY_DRAFT - 0.6) / 2, -L * 0.1, false);
    for (const s of [1, -1]) {
      const shaft = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6);
      shaft.rotateX(Math.PI / 2 - 0.08);
      add(shaft, steel, s * 0.9, -0.7, zAt(0.16), false);
      add(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 12).rotateX(Math.PI / 2), keep(new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.8, roughness: 0.3 })), s * 0.9, -0.78, zAt(0.07), false);
      add(new THREE.BoxGeometry(0.04, 0.55, 0.42), steel, s * 0.9, -0.62, zAt(0.03), false);
    }
  }

  // The skipper's spot on the flybridge, at the starboard helm chair.
  const helm: [number, number, number] = [-0.6, FLY, helmZ + 0.2];

  return {
    group,
    helm,
    setNight(night) {
      glass.emissiveIntensity = night ? 0.35 : 0;
      navRed.emissiveIntensity = night ? 2.2 : 0.2;
      navGreen.emissiveIntensity = night ? 2.2 : 0.2;
      anchorLight.emissiveIntensity = night ? 2.5 : 0.2;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
    },
  };
}
