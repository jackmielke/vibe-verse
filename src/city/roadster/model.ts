/**
 * The Volt Roadster: an original low electric two-seater, built in code.
 *
 * A long nose, a glass canopy that runs back into a fastback, a full-width
 * light bar at each end, and four wheels whose hubs are thruster rings: on
 * takeoff each wheel swings out flat on its pivot so the ring faces the
 * road and lights up. No marks, no badges, no real company's name.
 *
 * Faces -z, origin on the ground under the middle of the car. No lights
 * (Glitch Guard budgets those): the glow is additive basic material.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const PAINTS = [
  { name: "Volt Red", color: 0xb3121f },
  { name: "Pearl White", color: 0xe9ecef },
  { name: "Midnight", color: 0x17213a },
  { name: "Liquid Silver", color: 0x9aa3ad },
] as const;

const WHEEL_R = 0.36;
const WHEEL_W = 0.27;
/** Wheel hub positions: x half track, z from the middle. */
export const WHEELS: Array<[number, number]> = [
  [-0.9, -1.36],
  [0.9, -1.36],
  [-0.9, 1.34],
  [0.9, 1.34],
];

type P = [number, number];

/** Width of the car at height y and position u (u < 0 is the nose). */
function taper(y: number, u: number): number {
  const s = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // Narrower above the beltline (tumblehome), and the nose pinches in.
  return 1 - 0.24 * s(0.7, 1.18, y) - 0.12 * s(1.3, 2.25, -u) - 0.05 * s(1.6, 2.25, u);
}

/**
 * A side profile (u along the car, nose at -u; v up) extruded across the
 * width, turned to face -z and tapered.
 */
function extrudeProfile(pts: P[], width: number, bevel: number, curveSegs = 10): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: curveSegs,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i);
    const v = p.getY(i);
    const w = p.getZ(i);
    p.setZ(i, w * taper(v, u));
  }
  // Shape x (u) runs nose to tail; turn it so the nose faces -z.
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Points along a quadratic curve, for a smoother outline than lineTo alone. */
function q(a: P, c: P, b: P, n = 8): P[] {
  const out: P[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const m = 1 - t;
    out.push([m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]);
  }
  return out;
}

export interface RoadsterModel {
  group: THREE.Group;
  /** The part that leans and banks. */
  body: THREE.Group;
  setPaint(i: number): void;
  /**
   * Pose the car: fold 0 (wheels down) .. 1 (thrusters), thrust 0..1,
   * wheel spin and steer in radians, boost 0..1.
   */
  pose(fold: number, thrust: number, spin: number, steer: number, boost: number, t: number): void;
  dispose(): void;
}

export function buildRoadsterModel(lowDetail = false): RoadsterModel {
  const group = new THREE.Group();
  group.name = "roadster";
  const body = new THREE.Group();
  group.add(body);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // ---- Body -----------------------------------------------------------------
  // The body stops at the beltline; the cabin above it is all glass.
  const W = 1.9;
  const BEVEL = 0.06;
  const ARCH = 0.45;
  /** A wheel arch, run nose to tail (u increasing) over the wheel at uc. */
  const arch = (uc: number): P[] => {
    const out: P[] = [];
    for (let i = 0; i <= 10; i++) {
      const th = Math.PI - (i / 10) * Math.PI;
      out.push([uc + Math.cos(th) * ARCH, WHEEL_R + Math.max(0, Math.sin(th)) * ARCH - (i === 0 || i === 10 ? WHEEL_R - 0.3 : 0)]);
    }
    return out;
  };
  const outline: P[] = [
    [-2.2, 0.3],
    ...arch(WHEELS[0][1]),
    ...arch(WHEELS[2][1]),
    [2.12, 0.3],
    ...q([2.12, 0.3], [2.26, 0.34], [2.24, 0.62], 4),
    ...q([2.24, 0.62], [2.24, 0.86], [2.08, 0.9], 4),
    ...q([2.08, 0.9], [1.8, 0.92], [1.5, 0.92], 3),
    [-0.95, 0.9],
    ...q([-0.95, 0.9], [-1.8, 0.88], [-2.18, 0.62], 6),
    ...q([-2.18, 0.62], [-2.32, 0.46], [-2.2, 0.3], 4),
  ];
  const bodyGeo = extrudeProfile(outline, W, BEVEL, 12);
  geos.push(bodyGeo);
  const paint = new THREE.MeshStandardMaterial({ color: PAINTS[0].color, metalness: 0.55, roughness: 0.24 });
  mats.push(paint);
  const bodyMesh = new THREE.Mesh(bodyGeo, paint);
  bodyMesh.castShadow = true;
  body.add(bodyMesh);

  // ---- Glass canopy: a bubble from the windscreen back into a fastback --------
  const glassOutline: P[] = [
    [-1.05, 0.86],
    ...q([-1.05, 0.86], [-0.6, 1.12], [-0.15, 1.2], 6),
    ...q([-0.15, 1.2], [0.4, 1.24], [0.85, 1.12], 6),
    ...q([0.85, 1.12], [1.25, 1.0], [1.7, 0.9], 5),
    [1.7, 0.84],
    [-1.05, 0.84],
  ];
  const glassGeo = extrudeProfile(glassOutline, W * 0.93, 0.08, 8);
  geos.push(glassGeo);
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1018, metalness: 0.9, roughness: 0.06 });
  mats.push(glass);
  body.add(new THREE.Mesh(glassGeo, glass));

  // ---- Trim: the dark lower sills, the diffuser and the splitter -------------
  const trimParts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    trimParts.push(g);
  };
  box(1.6, 0.05, 0.3, 0, 0.24, -2.12); // splitter
  box(1.5, 0.14, 0.12, 0, 0.36, 2.27); // diffuser
  box(0.06, 0.1, 1.5, -0.94, 0.3, 0); // sills
  box(0.06, 0.1, 1.5, 0.94, 0.3, 0);
  const trimGeo = mergeGeometries(trimParts)!;
  trimParts.forEach((g) => g.dispose());
  geos.push(trimGeo);
  const trim = new THREE.MeshStandardMaterial({ color: 0x111317, metalness: 0.3, roughness: 0.6 });
  mats.push(trim);
  body.add(new THREE.Mesh(trimGeo, trim));

  // ---- Light bars -----------------------------------------------------------
  const headGeo = new THREE.BoxGeometry(1.5, 0.035, 0.05);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff, toneMapped: false });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 0.52, -2.3);
  body.add(head);
  const tailGeo = new THREE.BoxGeometry(1.7, 0.06, 0.05);
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2238, toneMapped: false });
  const tail = new THREE.Mesh(tailGeo, tailMat);
  tail.position.set(0, 0.74, 2.3);
  body.add(tail);
  geos.push(headGeo, tailGeo);
  mats.push(headMat, tailMat);

  // ---- Wheels that turn into thrusters ---------------------------------------
  const seg = lowDetail ? 16 : 24;
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, WHEEL_W, seg, 1);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(WHEEL_R * 0.7, WHEEL_R * 0.7, WHEEL_W + 0.02, seg, 1);
  rimGeo.rotateZ(Math.PI / 2);
  // Aero spokes, so the spin reads.
  const spokeParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) {
    const g = new THREE.BoxGeometry(WHEEL_W + 0.03, 0.05, WHEEL_R * 1.25);
    g.rotateX((k / 5) * Math.PI);
    spokeParts.push(g);
  }
  const spokeGeo = mergeGeometries(spokeParts)!;
  spokeParts.forEach((g) => g.dispose());
  const ringGeo = new THREE.TorusGeometry(WHEEL_R * 0.62, 0.035, 6, seg);
  ringGeo.rotateY(Math.PI / 2);
  geos.push(tireGeo, rimGeo, spokeGeo, ringGeo);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.8, roughness: 0.3 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: 0.25, toneMapped: false });
  mats.push(rubber, rimMat, ringMat);

  // The plume under a thruster: an open cone, wide at the ring, fading down.
  const plumeGeo = new THREE.ConeGeometry(0.28, 1.6, 16, 1, true);
  // Base (the wide, bright end) at the ring, point 1.6 m below it.
  plumeGeo.rotateX(Math.PI);
  plumeGeo.translate(0, -0.8, 0);
  const plumeTex = (() => {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 64;
    const x = c.getContext("2d")!;
    const g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.6, "rgba(160,240,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,1)");
    x.fillStyle = g;
    x.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x55ddff,
    map: plumeTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  geos.push(plumeGeo);
  mats.push(plumeMat);

  interface Wheel {
    pivot: THREE.Group;
    steer: THREE.Group;
    spinner: THREE.Group;
    plume: THREE.Mesh;
    side: number;
    front: boolean;
    x: number;
    z: number;
  }
  const wheels: Wheel[] = WHEELS.map(([x, z], i) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_R, z);
    body.add(pivot);
    const steer = new THREE.Group();
    pivot.add(steer);
    const spinner = new THREE.Group();
    steer.add(spinner);
    const tire = new THREE.Mesh(tireGeo, rubber);
    tire.castShadow = true;
    spinner.add(tire, new THREE.Mesh(rimGeo, rimMat), new THREE.Mesh(spokeGeo, rimMat));
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.x = Math.sign(x) * (WHEEL_W / 2 + 0.012);
    steer.add(ring);
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.visible = false;
    body.add(plume);
    return { pivot, steer, spinner, plume, side: Math.sign(x), front: i < 2, x, z };
  });

  // Two small rear boost nozzles, cold blue.
  const boostGeo = new THREE.ConeGeometry(0.12, 1.4, 12, 1, true);
  boostGeo.rotateX(Math.PI / 2);
  boostGeo.translate(0, 0, 0.7);
  geos.push(boostGeo);
  const boostMat = plumeMat.clone();
  boostMat.color.set(0x7fb4ff);
  mats.push(boostMat);
  const boosters = [-0.5, 0.5].map((x) => {
    const m = new THREE.Mesh(boostGeo, boostMat);
    m.position.set(x, 0.5, 2.3);
    m.visible = false;
    body.add(m);
    return m;
  });

  const smooth = (t: number) => t * t * (3 - 2 * t);
  return {
    group,
    body,
    setPaint(i) {
      paint.color.setHex(PAINTS[((i % PAINTS.length) + PAINTS.length) % PAINTS.length].color);
    },
    pose(fold, thrust, spin, steer, boost, t) {
      const f = smooth(Math.min(1, Math.max(0, fold)));
      for (const w of wheels) {
        // Swing out on the pivot: up, out, and flat with the ring facing down.
        // Left turns +90 degrees about z, right -90: either way the outer face points down.
        w.pivot.rotation.z = -w.side * f * (Math.PI / 2);
        w.pivot.position.set(w.x + w.side * f * 0.32, WHEEL_R + f * 0.18, w.z + (w.front ? -1 : 1) * f * 0.08);
        w.steer.rotation.y = w.front ? steer * (1 - f) : 0;
        w.spinner.rotation.x = f > 0.5 ? 0 : -spin;
        const on = f > 0.85 ? thrust : 0;
        w.plume.visible = on > 0.02;
        if (w.plume.visible) {
          w.plume.position.set(w.x + w.side * 0.32, WHEEL_R + 0.18 - WHEEL_W / 2 - 0.02, w.z + (w.front ? -1 : 1) * 0.08);
          const flicker = 0.92 + 0.08 * Math.sin(t * 47 + w.x * 9 + w.z * 5);
          w.plume.scale.set(1, (0.45 + on * 1.1) * flicker, 1);
        }
      }
      ringMat.opacity = 0.18 + 0.8 * f * Math.max(0.25, thrust);
      plumeMat.opacity = Math.min(0.85, 0.15 + thrust * 0.7);
      for (const b of boosters) {
        b.visible = boost > 0.02;
        b.scale.set(1, 1, 0.6 + boost * (0.8 + 0.2 * Math.sin(t * 53)));
      }
      boostMat.opacity = boost * 0.8;
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      plumeTex.dispose();
    },
  };
}
