/**
 * The Vibe Air airliner: an original twin-jet, white with a purple and teal
 * cheat line and a ✦ on the tail. No real airline's colours or marks.
 *
 * Built nose along +z, origin on the ground under the fuselage, so a plane
 * sitting on its wheels is simply placed at ground height. Every part is
 * poured into one merged geometry per material, so a whole airliner is
 * seven draw calls, and the geometry is built once and shared by every
 * plane at the airport.
 *
 * No real lights: the nav lights are emissive.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Fuselage centre line above the ground with the gear down. */
export const BELLY_UP = 3.6;
const R = 2;

export interface PlaneKit {
  make(): VibePlane;
  dispose(): void;
}

export interface VibePlane {
  group: THREE.Group;
  /** Wheels down on the ground, up in the air. */
  setGear(down: boolean): void;
  /** Blink the strobes. */
  update(time: number): void;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A flat planform (x, z pairs) extruded `thick` upward, as geometry in x-y-z. */
function planform(pts: Array<[number, number]>, thick: number) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], -pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  // Shape is drawn in x/y with y = -z; extrusion runs along +z. Lay it flat.
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thick / 2, 0);
  return g;
}

/** A side profile (z, y pairs) extruded `thick` sideways, centred on x = 0. */
function profile(pts: Array<[number, number]>, thick: number) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  // Shape x is our z: turn so the extrusion runs along x.
  g.rotateY(-Math.PI / 2);
  g.translate(thick / 2, 0, 0);
  return g;
}

function strip(g: THREE.BufferGeometry) {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  for (const k of Object.keys(ng.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") ng.deleteAttribute(k);
  if (!ng.attributes.uv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  return ng;
}

export function buildPlaneKit(opts: { lowDetail?: boolean } = {}): PlaneKit {
  const low = !!opts.lowDetail;
  const seg = low ? 20 : 32;
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (disposables.push(t), t);

  const mats = {
    white: keep(new THREE.MeshStandardMaterial({ color: 0xf3f5fa, roughness: 0.32, metalness: 0.25 })),
    purple: keep(new THREE.MeshStandardMaterial({ color: 0x6a3fd8, roughness: 0.4, metalness: 0.2 })),
    teal: keep(new THREE.MeshStandardMaterial({ color: 0x19c3c8, roughness: 0.4, metalness: 0.2 })),
    glass: keep(new THREE.MeshStandardMaterial({ color: 0x14202e, roughness: 0.15, metalness: 0.6, emissive: 0x0d1a2a, emissiveIntensity: 0.6 })),
    metal: keep(new THREE.MeshStandardMaterial({ color: 0xa9b0bb, roughness: 0.35, metalness: 0.8 })),
    dark: keep(new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.7, metalness: 0.2 })),
    belly: keep(new THREE.MeshStandardMaterial({ color: 0xc8ccd6, roughness: 0.45, metalness: 0.25 })),
  };
  for (const m of Object.values(mats)) m.userData.noSnow = true;
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    let l = buckets.get(m);
    if (!l) buckets.set(m, (l = []));
    l.push(strip(g));
  };
  const Y = BELLY_UP;

  // ---- Fuselage: one lathe, nose round, tail cone tapering up to the fin.
  {
    const pts: THREE.Vector2[] = [];
    const prof: Array<[number, number]> = [
      [0.0, -17.2], [0.45, -16.8], [0.9, -15.6], [1.35, -13.6], [1.7, -11.4], [1.92, -9.2], [2, -7],
      [2, 9.5], [1.96, 11.2], [1.85, 12.6], [1.62, 14], [1.25, 15.4], [0.75, 16.4], [0.3, 16.9], [0, 17],
    ];
    for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));
    const body = new THREE.LatheGeometry(pts, seg);
    body.rotateX(Math.PI / 2); // lathe axis y -> z
    // The tail cone sweeps upward: lift the rear vertices.
    const p = body.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      if (z < -7) {
        const k = (-7 - z) / 10.2;
        p.setY(i, p.getY(i) + k * k * 1.3);
      }
    }
    body.computeVertexNormals();
    body.translate(0, Y, 0);
    put(mats.white, body);
    // Belly fairing.
    const fair = new THREE.CapsuleGeometry(1.2, 9, 4, seg / 2);
    fair.rotateX(Math.PI / 2);
    fair.scale(1.35, 0.6, 1);
    fair.translate(0, Y - 1.45, 0.5);
    put(mats.belly, fair);
    // Cheat lines: a purple band over a teal one, both sides, along the
    // straight barrel, under the windows. A cylinder laid along z puts theta 0
    // at the belly and pi/2 on the +x side; heights are fractions of the radius.
    for (const [m, f0, f1] of [
      [mats.purple, 0.02, 0.18],
      [mats.teal, -0.16, 0.0],
    ] as Array<[THREE.Material, number, number]>) {
      for (const side of [-1, 1]) {
        const t0 = side > 0 ? Math.PI / 2 + Math.asin(f0) : (3 * Math.PI) / 2 - Math.asin(f1);
        const len = Math.asin(f1) - Math.asin(f0);
        const g = new THREE.CylinderGeometry(R + 0.025, R + 0.025, 17, 3, 1, true, t0, len);
        g.rotateX(Math.PI / 2);
        g.translate(0, Y, 0.8);
        put(m, g);
      }
    }
    // Cabin windows, a row each side.
    const win = new THREE.BoxGeometry(0.08, 0.42, 0.3);
    const n = low ? 16 : 26;
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const z = -6.4 + (i / (n - 1)) * 15.4;
        if (Math.abs(z - 9.4) < 0.7 || Math.abs(z + 5.4) < 0.5) continue; // doors
        const g = win.clone();
        g.translate(side * (R - 0.01), Y + 0.55, z);
        put(mats.glass, g);
      }
      // Doors: a slim outline, front and back.
      for (const z of [9.4, -5.4]) {
        const d = new THREE.BoxGeometry(0.06, 1.7, 0.85);
        d.translate(side * (R + 0.005), Y + 0.1, z);
        put(mats.belly, d);
      }
    }
    win.dispose();
    // Cockpit glazing: four panes wrapped round the nose.
    for (let i = 0; i < 4; i++) {
      const a = (-0.55 + (i / 3) * 1.1);
      const g = new THREE.BoxGeometry(0.62, 0.42, 0.1);
      g.rotateX(-0.5);
      g.rotateY(a);
      g.translate(Math.sin(a) * 1.25, Y + 0.95, 14.1 + Math.cos(a) * 0.35);
      put(mats.glass, g);
    }
  }

  // ---- Wings, low and swept, with a little dihedral and purple winglets.
  for (const side of [-1, 1]) {
    const w = planform(
      [
        [1.2, 4.0],
        [16, -5.2],
        [16, -7.0],
        [1.2, -4.2],
      ],
      0.5,
    );
    if (side < 0) {
      w.scale(-1, 1, 1);
      // Mirroring flips the winding: fix normals.
      const idx = w.index;
      if (idx) for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); }
      else {
        const p = w.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i += 3) for (const k of [0, 1, 2]) { const t = p.getComponent(i + 1, k); p.setComponent(i + 1, k, p.getComponent(i + 2, k)); p.setComponent(i + 2, k, t); }
      }
      w.computeVertexNormals();
    }
    w.applyMatrix4(new THREE.Matrix4().makeRotationZ(side * 0.08));
    w.translate(0, Y - 1.1, 0);
    put(mats.white, w);
    const tipX = side * 16;
    const tipY = Y - 1.1 + 16 * 0.08;
    const wl = profile([[-5.0, 0], [-7.0, 0], [-7.6, 2.4], [-6.6, 2.4]], 0.18);
    wl.translate(tipX, tipY, 0);
    put(mats.purple, wl);
    // Engine nacelle under the wing.
    const ex = side * 6.2;
    const ey = Y - 2.25;
    const nac = new THREE.CylinderGeometry(1.15, 0.85, 4.6, seg / 2, 1, false);
    nac.rotateX(Math.PI / 2);
    nac.translate(ex, ey, 1.8);
    put(mats.white, nac);
    const lip = new THREE.TorusGeometry(1.08, 0.12, 6, seg / 2);
    lip.translate(ex, ey, 4.1);
    put(mats.metal, lip);
    const fan = new THREE.CircleGeometry(1.02, seg / 2);
    fan.translate(ex, ey, 3.95);
    put(mats.dark, fan);
    const cone = new THREE.ConeGeometry(0.32, 0.6, 10);
    cone.rotateX(Math.PI / 2);
    cone.translate(ex, ey, 4.05);
    put(mats.metal, cone);
    const ring = new THREE.CylinderGeometry(1.17, 1.17, 1.1, seg / 2, 1, true);
    ring.rotateX(Math.PI / 2);
    ring.translate(ex, ey, 2.6);
    put(mats.teal, ring);
    const exh = new THREE.CylinderGeometry(0.55, 0.4, 1.2, 12);
    exh.rotateX(Math.PI / 2);
    exh.translate(ex, ey, -0.9);
    put(mats.metal, exh);
    const pylon = new THREE.BoxGeometry(0.3, 1.0, 3.2);
    pylon.translate(ex, ey + 1.05, 1.2);
    put(mats.white, pylon);
    // Horizontal stabiliser.
    const hs = planform([[0.4, -12.6], [6.2, -15.6], [6.2, -16.8], [0.4, -15.4]], 0.3);
    if (side < 0) {
      hs.scale(-1, 1, 1);
      const p = hs.attributes.position as THREE.BufferAttribute;
      if (!hs.index) for (let i = 0; i < p.count; i += 3) for (const k of [0, 1, 2]) { const t = p.getComponent(i + 1, k); p.setComponent(i + 1, k, p.getComponent(i + 2, k)); p.setComponent(i + 2, k, t); }
      else { const idx = hs.index; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
      hs.computeVertexNormals();
    }
    hs.translate(0, Y + 0.9, 0);
    put(mats.white, hs);
  }

  // ---- The fin, purple, with the ✦ on both sides.
  const fin = profile([[-10.5, 0], [-16.8, 0], [-18.6, 7.4], [-15.7, 7.4]], 0.4);
  fin.translate(0, Y + 1.0, 0);
  put(mats.purple, fin);

  const logoTex = keep(
    canvasTex(256, 256, (x) => {
      x.clearRect(0, 0, 256, 256);
      x.fillStyle = "#3fe6e0";
      x.beginPath();
      // A four-point star.
      const c = 128;
      x.moveTo(c, 18);
      x.quadraticCurveTo(c + 16, c - 16, 238, c);
      x.quadraticCurveTo(c + 16, c + 16, c, 238);
      x.quadraticCurveTo(c - 16, c + 16, 18, c);
      x.quadraticCurveTo(c - 16, c - 16, c, 18);
      x.fill();
    }),
  );
  const logoMat = keep(new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, alphaTest: 0.4, roughness: 0.4, emissive: 0x0d6b6a, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
  const nameTex = keep(
    canvasTex(1024, 192, (x) => {
      x.clearRect(0, 0, 1024, 192);
      x.font = '900 128px "Trebuchet MS", "Arial Black", sans-serif';
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = "#4b2bb0";
      x.fillText("VIBE AIR", 512, 100);
    }),
  );
  const nameMat = keep(new THREE.MeshStandardMaterial({ map: nameTex, transparent: true, alphaTest: 0.35, roughness: 0.4 }));
  const decals: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const g = new THREE.PlaneGeometry(3.6, 3.6);
      g.rotateY(side * Math.PI / 2);
      g.translate(side * 0.22, Y + 4.6, -15.3);
      parts.push(g);
    }
    decals.push({ geo: keep(mergeGeometries(parts)), mat: logoMat });
    parts.forEach((p) => p.dispose());
    const nparts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const g = new THREE.PlaneGeometry(8.2, 1.55);
      g.rotateY(side * Math.PI / 2);
      g.translate(side * (R + 0.03), Y + 1.25, 3.2);
      nparts.push(g);
    }
    decals.push({ geo: keep(mergeGeometries(nparts)), mat: nameMat });
    nparts.forEach((p) => p.dispose());
  }

  // ---- Gear: nose leg and two mains, its own geometry so it can retract.
  const gearParts: THREE.BufferGeometry[] = [];
  const tyreParts: THREE.BufferGeometry[] = [];
  const leg = (x: number, z: number, h: number, wheels: number) => {
    const l = new THREE.CylinderGeometry(0.16, 0.16, h, 8);
    l.translate(x, h / 2 + 0.5, z);
    gearParts.push(l);
    for (let i = 0; i < wheels; i++) {
      const wz = z + (wheels > 2 ? (i < 2 ? 0.7 : -0.7) : 0);
      const wx = x + (i % 2 ? 0.42 : -0.42);
      const w = new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14);
      w.rotateZ(Math.PI / 2);
      w.translate(wx, 0.52, wz);
      tyreParts.push(w);
    }
  };
  leg(0, 12.2, 2.4, 2);
  leg(2.6, -1.2, 2.2, 4);
  leg(-2.6, -1.2, 2.2, 4);
  const gearGeo = keep(mergeGeometries(gearParts.map(strip)));
  const tyreGeo = keep(mergeGeometries(tyreParts.map(strip)));

  // ---- Nav lights.
  const navGeo = keep(new THREE.SphereGeometry(0.16, 8, 6));
  const redMat = keep(new THREE.MeshBasicMaterial({ color: 0xff3030 }));
  const greenMat = keep(new THREE.MeshBasicMaterial({ color: 0x30ff70 }));
  const strobeMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));

  const merged: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  for (const [m, list] of buckets) {
    const g = keep(mergeGeometries(list));
    list.forEach((x) => x.dispose());
    merged.push({ geo: g, mat: m });
  }

  return {
    make() {
      const group = new THREE.Group();
      group.name = "vibe-air-plane";
      for (const { geo, mat } of [...merged, ...decals]) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = mat !== logoMat && mat !== nameMat;
        m.receiveShadow = true;
        m.userData.alwaysDraw = true;
        group.add(m);
      }
      const gear = new THREE.Group();
      const gm = new THREE.Mesh(gearGeo, mats.metal);
      const tm = new THREE.Mesh(tyreGeo, mats.dark);
      gm.castShadow = tm.castShadow = true;
      gear.add(gm, tm);
      group.add(gear);
      const tipY = BELLY_UP - 1.1 + 16 * 0.08;
      const red = new THREE.Mesh(navGeo, redMat);
      red.position.set(-16.1, tipY, -6.2);
      const green = new THREE.Mesh(navGeo, greenMat);
      green.position.set(16.1, tipY, -6.2);
      const strobe = new THREE.Mesh(navGeo, strobeMat);
      strobe.position.set(0, BELLY_UP + 8.5, -18.6);
      const belly = new THREE.Mesh(navGeo, redMat);
      belly.position.set(0, BELLY_UP - 2.1, 2);
      group.add(red, green, strobe, belly);
      return {
        group,
        setGear(down) {
          gear.visible = down;
        },
        update(time) {
          strobe.visible = time % 1.3 < 0.12;
          belly.visible = (time + 0.6) % 1.1 < 0.5;
        },
      };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
