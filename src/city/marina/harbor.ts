/**
 * The marina's dressing: everything at Vibe Marina that is not a deck or a
 * boat you drive. The breakwater and its lighthouse, the Vibe Yacht Club,
 * the plaza and its sign arch, lamps, palms, benches, life rings, and the
 * moored fleet riding the swell in the slips (the superyacht among them).
 *
 * No real lights: lamps, the lighthouse lantern and the club's windows glow by
 * emissive, and the lighthouse beam is an additive cone. Static geometry is
 * merged per material, the moored boats are one group each (they bob).
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { canvas, merge, rng, signTexture, tex } from "@/city/landmarks/common";
import { BREAK_HEAD, BREAKWATER, CLUB_DECK, CLUBHOUSE, DECK, FINGER_Z, FINGER, GRAND, LIGHTHOUSE, MOORED, PLAZA, PROM, RACE_DOCK, type Moored } from "./layout";

export interface Bobber {
  obj: THREE.Object3D;
  x: number;
  z: number;
  yaw: number;
  ph: number;
  /** Sits this far under the surface: big hulls sit deeper. */
  sink: number;
}

/** A moored boat, built at the origin and handed to the marina to float and drive. */
export interface FleetBoat {
  m: Moored;
  obj: THREE.Group;
}

export interface Harbor {
  group: THREE.Group;
  bobbers: Bobber[];
  /** The Yacht Club's boats: `marina.ts` makes each one a craft you can take out. */
  fleet: FleetBoat[];
  roofs: THREE.Material[];
  update(t: number): void;
  setNight(night: boolean): void;
  dispose(): void;
}

function hullShape(len: number, beam: number, bow = 0.42) {
  const s = new THREE.Shape();
  const L = len / 2;
  const B = beam / 2;
  s.moveTo(-B * 0.92, -L);
  s.lineTo(B * 0.92, -L);
  s.quadraticCurveTo(B, -L * 0.2, B * 0.96, L * (1 - bow));
  s.quadraticCurveTo(B * 0.6, L * 0.92, 0, L);
  s.quadraticCurveTo(-B * 0.6, L * 0.92, -B * 0.96, L * (1 - bow));
  s.quadraticCurveTo(-B, -L * 0.2, -B * 0.92, -L);
  return s;
}

/** A hull standing on its keel, facing +z, waterline at 0, sheer at `h - 0.5`. */
function hull(len: number, beam: number, h: number, bow = 0.42) {
  const g = new THREE.ExtrudeGeometry(hullShape(len, beam, bow), { depth: h, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  // That put the stem at -z; turn it round so the bow leads, the way the
  // cabins, masts and the superyacht's name on her stern were laid out.
  g.rotateY(Math.PI);
  g.translate(0, -0.5, 0);
  // Taper the bottom: a vee below the waterline.
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 0.6 + 0.4 * THREE.MathUtils.clamp((y + 0.5) / h, 0, 1);
    p.setX(i, p.getX(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export function buildHarbor(opts: { boxes: WorldBox[]; lowDetail: boolean }): Harbor {
  const { boxes } = opts;
  const low = opts.lowDetail;
  const group = new THREE.Group();
  group.name = "marina-harbor";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    boxes.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), base: y0, height: y1 });

  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf6f7f8, roughness: 0.45 }));
  const offWhite = keep(new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.7 }));
  const navy = keep(new THREE.MeshStandardMaterial({ color: 0x14233f, roughness: 0.5 }));
  const metal = keep(new THREE.MeshStandardMaterial({ color: 0xb9c1c9, metalness: 0.75, roughness: 0.3 }));
  const dark = keep(new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x24394a, metalness: 0.5, roughness: 0.08, emissive: 0xffd08a, emissiveIntensity: 0.0 }));
  const teak = keep(new THREE.MeshStandardMaterial({ color: 0xa8763f, roughness: 0.8 }));
  const stone = keep(new THREE.MeshStandardMaterial({ color: 0x8b8984, roughness: 0.95, flatShading: true }));
  const concrete = keep(new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 0.92 }));
  const lampMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd27a, emissiveIntensity: 0.15 }));
  const red = keep(new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.5 }));
  const leaf = keep(new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.85, side: THREE.DoubleSide }));
  const trunk = keep(new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.95 }));
  const roofs: THREE.Material[] = [offWhite];

  // Static parts, merged per material at the end.
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    g.translate(x, y, z);
    if (!parts.has(m)) parts.set(m, []);
    parts.get(m)!.push(g);
  };
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => put(m, new THREE.BoxGeometry(w, h, d), x, y, z);

  // ---- Breakwater: a rubble mound with a concrete crown and a round head ----------
  {
    const r = rng(4242);
    const rocks: Array<[number, number, number, number]> = [];
    const edge = (x0: number, x1: number, z0: number, z1: number) => {
      const len = Math.max(x1 - x0, z1 - z0);
      const n = Math.round(len / 1.6);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = x0 + (x1 - x0) * t + (r() - 0.5) * 0.8;
        const z = z0 + (z1 - z0) * t + (r() - 0.5) * 0.8;
        rocks.push([x, -0.4 + r() * 0.8, z, 1.3 + r() * 0.9]);
      }
    };
    const B = BREAKWATER;
    edge(B.x0 - 1.4, B.x0 - 1.4, B.z0, B.z1);
    edge(B.x1 + 1.4, B.x1 + 1.4, B.z0, B.z1);
    edge(B.x0 - 2.8, B.x0 - 2.8, B.z0 + 2, B.z1);
    edge(B.x1 + 2.8, B.x1 + 2.8, B.z0 + 2, B.z1);
    const H = BREAK_HEAD;
    const hx = (H.x0 + H.x1) / 2;
    const hz = (H.z0 + H.z1) / 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      for (const rr of [7.6, 9.2]) rocks.push([hx + Math.cos(a) * rr, -0.6 + r() * 0.8, hz + Math.sin(a) * rr, 1.4 + r() * 1.0]);
    }
    const rockGeo = keep(new THREE.DodecahedronGeometry(1, 0));
    const inst = new THREE.InstancedMesh(rockGeo, stone, rocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    rocks.forEach(([x, y, z, s], i) => {
      e.set(r() * 3, r() * 3, r() * 3);
      q.setFromEuler(e);
      inst.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * 0.75, s)));
    });
    inst.castShadow = !low;
    inst.receiveShadow = true;
    group.add(inst);
    trash.push({ dispose: () => inst.dispose() });
    // The crown: a concrete walk, with a low wall on the seaward side.
    box(concrete, B.x1 - B.x0, DECK + 1, B.z1 - B.z0, (B.x0 + B.x1) / 2, (DECK - 1) / 2, (B.z0 + B.z1) / 2);
    const head = new THREE.CylinderGeometry((H.x1 - H.x0) / 2, (H.x1 - H.x0) / 2 + 0.6, DECK + 1, 24);
    put(concrete, head, hx, (DECK - 1) / 2, hz);
    box(concrete, 0.6, 1.0, B.z1 - B.z0 - 2, B.x1 - 0.3, DECK + 0.5, (B.z0 + B.z1) / 2 - 1);
    solid(B.x1 - 0.6, B.x1, B.z0, B.z1 - 2, DECK, DECK + 1);
  }

  // ---- Lighthouse on the breakwater head -------------------------------------------
  const beamMat = keep(new THREE.MeshBasicMaterial({ color: 0xfff3c4, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false }));
  const beam = new THREE.Group();
  const lanternMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffe6a0, emissiveIntensity: 0.3, transparent: true, opacity: 0.85 }));
  {
    const { x, z, r, h } = LIGHTHOUSE;
    // Banded tower, tapering: red and white bands as separate rings.
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const y0 = DECK + (i / bands) * h;
      const y1 = DECK + ((i + 1) / bands) * h;
      const r0 = r * (1 - 0.28 * (i / bands));
      const r1 = r * (1 - 0.28 * ((i + 1) / bands));
      put(i % 2 ? white : red, new THREE.CylinderGeometry(r1, r0, y1 - y0, 20), x, (y0 + y1) / 2, z);
    }
    const top = DECK + h;
    put(dark, new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.3, 20), x, top + 0.15, z); // gallery
    const lantern = new THREE.Mesh(keep(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 1.8, 12)), lanternMat);
    lantern.position.set(x, top + 1.2, z);
    group.add(lantern);
    put(red, new THREE.ConeGeometry(r * 0.7, 1.4, 12), x, top + 2.8, z);
    put(dark, new THREE.SphereGeometry(0.18, 8, 6), x, top + 3.6, z);
    // Gallery rail.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      put(dark, new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4), x + Math.cos(a) * r * 0.92, top + 0.75, z + Math.sin(a) * r * 0.92);
    }
    put(dark, new THREE.TorusGeometry(r * 0.92, 0.03, 4, 24).rotateX(Math.PI / 2), x, top + 1.2, z);
    // The door, facing the breakwater walk (north, -z).
    box(navy, 1.0, 2.0, 0.1, x, DECK + 1.0, z - r * 0.98);
    solid(x - r, x + r, z - r, z + r, DECK, top + 3);
    // Two beams turning, as long additive cones from the lantern.
    for (const s of [0, Math.PI]) {
      // Bright at the lantern, gone by the far end: with additive blending
      // a black vertex adds nothing, so the colour is the fade.
      const cone = new THREE.ConeGeometry(4.5, 60, 16, 6, true);
      cone.translate(0, -30, 0);
      const pos = cone.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const k = Math.pow(1 - Math.min(1, -pos.getY(i) / 60), 1.6);
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
      }
      cone.setAttribute("color", new THREE.BufferAttribute(col, 3));
      cone.rotateZ(Math.PI / 2);
      const mesh = new THREE.Mesh(keep(cone), beamMat);
      mesh.rotation.y = s;
      mesh.frustumCulled = false;
      beam.add(mesh);
    }
    beam.position.set(x, top + 1.2, z);
    group.add(beam);
  }

  // ---- The Vibe Yacht Club ----------------------------------------------------------
  const clubWindows = keep(new THREE.MeshStandardMaterial({ color: 0x223644, metalness: 0.5, roughness: 0.06, emissive: 0xffd9a0, emissiveIntensity: 0.0 }));
  {
    const C = CLUBHOUSE;
    const cx = (C.x0 + C.x1) / 2;
    const cz = (C.z0 + C.z1) / 2;
    const w = C.x1 - C.x0;
    const d = C.z1 - C.z0;
    const y0 = DECK;
    // Ground floor: glass all round behind white piers.
    box(offWhite, w, 0.4, d, cx, y0 + 0.2, cz);
    put(clubWindows, new THREE.BoxGeometry(w - 0.6, 3.4, d - 0.6), cx, y0 + 2.1, cz);
    for (let i = 0; i <= 8; i++) {
      const x = C.x0 + 0.3 + ((w - 0.6) * i) / 8;
      box(white, 0.45, 3.6, 0.45, x, y0 + 2.0, C.z1 - 0.3);
      box(white, 0.45, 3.6, 0.45, x, y0 + 2.0, C.z0 + 0.3);
    }
    // First-floor slab sweeping out over the water as a balcony, with a glass rail.
    box(white, w + 4, 0.45, d + 5, cx, y0 + 4.0, cz + 1.5);
    put(keep(new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, roughness: 0.05 })), new THREE.BoxGeometry(w + 4, 1.0, 0.06), cx, y0 + 4.75, C.z1 + 4);
    // Upper floor: set back, ribbon windows.
    put(clubWindows, new THREE.BoxGeometry(w - 6, 2.8, d - 3), cx - 1, y0 + 5.65, cz - 0.5);
    box(white, w - 5.6, 0.35, d - 2.6, cx - 1, y0 + 4.4, cz - 0.5);
    // Flat roof with a deep fascia, and a navy band.
    box(white, w - 4, 0.6, d - 1.4, cx - 1, y0 + 7.35, cz - 0.5);
    box(navy, w - 3.9, 0.18, d - 1.3, cx - 1, y0 + 7.0, cz - 0.5);
    // Solid where the walls are; the balcony is walkable from the stairs.
    solid(C.x0, C.x1, C.z0, C.z1, y0, y0 + C.h);
    // Club sign facing the Grand Pier side (south, +z, over the basin).
    const sign = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(16, 1.6)),
      keep(new THREE.MeshStandardMaterial({ map: keep(signTexture([{ text: "VIBE YACHT CLUB", size: 120, color: "#14233f" }], "#f6f7f8", 1600, 160, "#b08a4a")), emissive: 0xffffff, emissiveIntensity: 0.05 })),
    );
    sign.position.set(cx - 1, y0 + 7.35, C.z1 + 0.25 - 0.7);
    group.add(sign);
    // Flagpoles with the club burgee and signal flags dressed overall.
    for (const fx of [C.x0 - 3, C.x1 + 3]) {
      put(white, new THREE.CylinderGeometry(0.08, 0.12, 12, 8), fx, y0 + 6, C.z1 + 2);
      put(white, new THREE.CylinderGeometry(0.05, 0.05, 3, 6).rotateZ(Math.PI / 2), fx, y0 + 9.5, C.z1 + 2);
    }
    const burgee = new THREE.BufferGeometry();
    burgee.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.6, 0, 2.2, 0, 0, 0, -0.6, 0], 3));
    burgee.computeVertexNormals();
    const bMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b6fd6, side: THREE.DoubleSide }));
    for (const fx of [C.x0 - 3, C.x1 + 3]) {
      const b = new THREE.Mesh(keep(burgee.clone()), bMat);
      b.position.set(fx + 0.1, y0 + 11.4, C.z1 + 2);
      group.add(b);
    }
    burgee.dispose();
    // Outdoor tables on the platform under parasols.
    for (let i = 0; i < 5; i++) {
      const tx = CLUB_DECK.x0 + 5 + i * 10;
      const tz = CLUB_DECK.z1 - 4;
      put(white, new THREE.CylinderGeometry(0.6, 0.6, 0.06, 14), tx, DECK + 0.75, tz);
      put(metal, new THREE.CylinderGeometry(0.05, 0.05, 0.75, 6), tx, DECK + 0.37, tz);
      put(metal, new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), tx, DECK + 1.3, tz);
      put(i % 2 ? navy : white, new THREE.ConeGeometry(1.6, 0.6, 8), tx, DECK + 2.6, tz);
    }
  }

  // ---- Lamps, bollards, benches, palms, life rings ---------------------------------
  {
    const lamp = (x: number, z: number) => {
      put(navy, new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8), x, DECK + 1.8, z);
      put(lampMat, new THREE.SphereGeometry(0.24, 12, 8), x, DECK + 3.75, z);
      put(navy, new THREE.CylinderGeometry(0.12, 0.3, 0.16, 10), x, DECK + 4.0, z);
    };
    const bollard = (x: number, z: number) => put(dark, new THREE.CylinderGeometry(0.16, 0.2, 0.45, 10), x, DECK + 0.22, z);
    for (let z = PROM.z1 - 6; z > PROM.z0 + 4; z -= 12) {
      lamp(PROM.x0 + 0.4, z);
      lamp(PROM.x1 - 0.4, z - 6);
    }
    for (let x = GRAND.x0 + 10; x < GRAND.x1 - 2; x += 14) lamp(x, GRAND.z0 + 0.4);
    for (const z of FINGER_Z) {
      for (let x = FINGER.x0 + 6; x < FINGER.x1; x += 8) {
        bollard(x, z - FINGER.half + 0.2);
        bollard(x + 4, z + FINGER.half - 0.2);
      }
      // Dock letter posts at the head of each finger.
      lamp(FINGER.x1 - 0.5, z);
    }
    for (let x = GRAND.x0 + 6; x < GRAND.x1; x += 9) bollard(x, GRAND.z1 - 0.25);
    for (let x = RACE_DOCK.x0 + 4; x < RACE_DOCK.x1; x += 8) bollard(x, RACE_DOCK.z0 + 0.25);
    // Benches facing the basin along the Promenade.
    for (let z = PROM.z1 - 60; z > PROM.z0 + 20; z -= 24) {
      box(teak, 0.5, 0.08, 1.8, PROM.x1 - 0.6, DECK + 0.45, z);
      box(teak, 0.08, 0.45, 1.8, PROM.x1 - 0.85, DECK + 0.72, z);
      box(dark, 0.4, 0.45, 0.08, PROM.x1 - 0.6, DECK + 0.22, z - 0.8);
      box(dark, 0.4, 0.45, 0.08, PROM.x1 - 0.6, DECK + 0.22, z + 0.8);
    }
    // Life rings on posts at the ends of the fingers and on the Grand Pier.
    const ringGeo = new THREE.TorusGeometry(0.38, 0.1, 8, 18);
    const ringMat = keep(new THREE.MeshStandardMaterial({ color: 0xff5a36, roughness: 0.6 }));
    for (const z of FINGER_Z) put(ringMat, ringGeo.clone().rotateY(Math.PI / 2), FINGER.x1 + 0.12, DECK + 0.95, z + 0.7);
    for (const x of [190, 230, 280]) put(ringMat, ringGeo.clone(), x, DECK + 0.95, GRAND.z0 - 0.12);
    ringGeo.dispose();
    // Palms in planters round the plaza.
    const palm = (x: number, z: number, s: number) => {
      box(offWhite, 1.6, 0.6, 1.6, x, DECK + 0.3, z);
      const tr = new THREE.CylinderGeometry(0.16 * s, 0.26 * s, 6 * s, 7);
      tr.rotateZ(0.08);
      put(trunk, tr, x, DECK + 0.6 + 3 * s, z);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const f = new THREE.PlaneGeometry(0.9 * s, 3.2 * s);
        f.translate(0, 1.6 * s, 0);
        f.rotateX(1.15);
        f.rotateY(a);
        put(leaf, f, x + 0.25 * s, DECK + 0.6 + 6 * s, z);
      }
      solid(x - 0.8, x + 0.8, z - 0.8, z + 0.8, DECK, DECK + 0.6);
    };
    const pr = rng(77);
    for (let i = 0; i < 6; i++) {
      palm(PLAZA.x0 + 4 + i * 11.5, PLAZA.z1 - 3, 0.9 + pr() * 0.3);
      if (i !== 2) palm(PLAZA.x0 + 4 + i * 11.5, PLAZA.z0 + 3, 0.9 + pr() * 0.3);
    }
    for (let i = 0; i < 4; i++) lamp(PLAZA.x0 + 9.5 + i * 15, PLAZA.z1 - 6);
  }

  // ---- The plaza's sign arch over the Promenade -----------------------------------
  {
    const z = PLAZA.z0 - 1.5;
    const cx = (PROM.x0 + PROM.x1) / 2;
    for (const s of [-1, 1]) {
      put(white, new THREE.BoxGeometry(0.7, 6.4, 0.7), cx + s * 5.4, DECK + 3.2, z);
      solid(cx + s * 5.4 - 0.35, cx + s * 5.4 + 0.35, z - 0.35, z + 0.35, DECK, DECK + 6.4);
    }
    const face = keep(
      new THREE.MeshStandardMaterial({
        map: keep(signTexture([{ text: "VIBE MARINA", size: 150, color: "#ffffff" }, { text: "YACHT CLUB · SLIPS · SPACEPORT", size: 54, color: "#ffd98a" }], "#14233f", 1400, 300, "#ffd27a")),
        emissive: 0xffffff,
        emissiveIntensity: 0.06,
      }),
    );
    const sign = new THREE.Mesh(keep(new THREE.BoxGeometry(12.2, 2.4, 0.3)), [white, white, white, white, face, face]);
    sign.position.set(cx, DECK + 7.2, z);
    group.add(sign);
    // A swoop of stainless over it.
    const arc = new THREE.TorusGeometry(6.2, 0.12, 6, 30, Math.PI);
    put(metal, arc, cx, DECK + 7.3, z);
  }

  // ---- The moored fleet --------------------------------------------------------------
  const bobbers: Bobber[] = [];
  const sailTex = (stripe: string) => {
    const { c, x } = canvas(128);
    x.fillStyle = "#fbfaf4";
    x.fillRect(0, 0, 128, 128);
    x.fillStyle = stripe;
    x.fillRect(0, 100, 128, 10);
    return keep(tex(c, false));
  };
  const hullCols = [0xffffff, 0xffffff, 0x14233f, 0xffffff, 0x0f5a54, 0xffffff];
  const build = (m: Moored, i: number) => {
    const b = new THREE.Group();
    const col = keep(new THREE.MeshStandardMaterial({ color: hullCols[i % hullCols.length], roughness: 0.35 }));
    const L = m.len;
    const B = m.beam;
    if (m.kind === "sail") {
      b.add(new THREE.Mesh(keep(hull(L, B, 1.6, 0.5)), col));
      const deck = new THREE.Mesh(keep(new THREE.BoxGeometry(B * 0.7, 0.05, L * 0.62)), teak);
      deck.position.set(0, 1.18, -L * 0.06);
      b.add(deck);
      const cabin = new THREE.Mesh(keep(new THREE.BoxGeometry(B * 0.55, 0.55, L * 0.3)), white);
      cabin.position.set(0, 1.45, L * 0.02);
      b.add(cabin);
      const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.07, 0.09, L * 1.25, 6)), metal);
      mast.position.set(0, 1.2 + L * 0.62, L * 0.14);
      b.add(mast);
      const furl = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.17, 0.13, L * 0.42, 8)), keep(new THREE.MeshStandardMaterial({ color: 0x1d3557 })));
      furl.rotation.x = Math.PI / 2;
      furl.position.set(0, 2.25, -L * 0.07);
      b.add(furl);
      const jib = new THREE.BufferGeometry();
      jib.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.2 + L * 1.2, L * 0.15, 0, 1.4, L * 0.16, 0, 1.4, L * 0.47], 3));
      jib.setAttribute("uv", new THREE.Float32BufferAttribute([0.5, 1, 0, 0, 1, 0], 2));
      jib.computeVertexNormals();
      b.add(new THREE.Mesh(keep(jib), keep(new THREE.MeshStandardMaterial({ map: sailTex(["#e63946", "#2a9d8f", "#f4a261"][i % 3]), side: THREE.DoubleSide, roughness: 0.9 }))));
    } else if (m.kind === "superyacht") {
      // Three decks of white over a navy hull, a sweeping profile, dark glass.
      const h = new THREE.Mesh(keep(hull(L, B, 3.4, 0.36)), navy);
      b.add(h);
      const band = new THREE.Mesh(keep(hull(L * 1.003, B * 1.003, 0.35, 0.36)), white);
      band.position.y = 2.9;
      b.add(band);
      const levels: Array<[number, number, number, number]> = [
        [B * 0.86, 2.6, L * 0.62, -L * 0.04],
        [B * 0.74, 2.3, L * 0.44, -L * 0.08],
        [B * 0.6, 2.0, L * 0.26, -L * 0.06],
      ];
      let y = 3.3;
      levels.forEach(([w, hh, d, z]) => {
        const deck = new THREE.Mesh(keep(new THREE.BoxGeometry(w, hh, d)), white);
        deck.position.set(0, y + hh / 2, z);
        b.add(deck);
        const glassBand = new THREE.Mesh(keep(new THREE.BoxGeometry(w + 0.04, hh * 0.45, d * 0.9)), glass);
        glassBand.position.set(0, y + hh * 0.55, z + d * 0.02);
        b.add(glassBand);
        y += hh;
      });
      const radar = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 2.4, 1.4)), white);
      radar.position.set(0, y + 1.2, -L * 0.06);
      b.add(radar);
      for (const s of [-0.6, 0.6]) {
        const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(0.7, 12, 8)), white);
        dome.position.set(s, y + 2.9, -L * 0.06);
        b.add(dome);
      }
      // Name on her stern, aft (toward -z).
      const nm = new THREE.Mesh(
        keep(new THREE.PlaneGeometry(B * 0.7, 0.7)),
        keep(new THREE.MeshStandardMaterial({ map: keep(signTexture([{ text: "STARGAZER", size: 110, color: "#f2d48a" }], "#14233f", 900, 160)) })),
      );
      nm.rotation.y = Math.PI;
      nm.position.set(0, 2.2, -L / 2 - 0.12);
      b.add(nm);
    } else {
      // Motor boats: cruiser, sportfish (tower), trawler (high bow, mast).
      b.add(new THREE.Mesh(keep(hull(L, B, m.kind === "trawler" ? 2.2 : 1.8, 0.45)), col));
      const cabW = B * 0.72;
      const cabin = new THREE.Mesh(keep(new THREE.BoxGeometry(cabW, 1.3, L * 0.42)), white);
      cabin.position.set(0, 1.3 + 0.65 + (m.kind === "trawler" ? 0.3 : 0), L * 0.02);
      b.add(cabin);
      const win = new THREE.Mesh(keep(new THREE.BoxGeometry(cabW + 0.04, 0.5, L * 0.36)), glass);
      win.position.set(0, cabin.position.y + 0.15, L * 0.02);
      b.add(win);
      if (m.kind === "sportfish") {
        const tower = new THREE.Mesh(keep(new THREE.BoxGeometry(cabW * 0.8, 0.08, 1.6)), white);
        tower.position.set(0, 5.4, L * 0.05);
        b.add(tower);
        for (const s of [-1, 1]) for (const dz of [-0.7, 0.7]) {
          const leg = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 5)), metal);
          leg.position.set(s * cabW * 0.38, 4.0, L * 0.05 + dz);
          b.add(leg);
        }
        for (const s of [-1, 1]) {
          const rig = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.03, 0.03, 7, 5)), metal);
          rig.rotation.z = s * 0.6;
          rig.position.set(s * 2.4, 4.6, L * 0.0);
          b.add(rig);
        }
      } else if (m.kind === "trawler") {
        const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.08, 0.1, 4, 6)), white);
        mast.position.set(0, 4.8, -L * 0.05);
        b.add(mast);
        const fly = new THREE.Mesh(keep(new THREE.BoxGeometry(cabW * 0.9, 0.1, L * 0.3)), canvasTop);
        fly.position.set(0, 4.3, L * 0.0);
        b.add(fly);
      } else {
        const top = new THREE.Mesh(keep(new THREE.BoxGeometry(cabW * 0.9, 0.08, L * 0.28)), canvasTop);
        top.position.set(0, 3.9, -L * 0.05);
        b.add(top);
      }
    }
    if (m.kind !== "superyacht") {
      // Her name across the transom, now that she can be taken out.
      const hh = m.kind === "sail" ? 1.6 : m.kind === "trawler" ? 2.2 : 1.8;
      const nm = new THREE.Mesh(
        keep(new THREE.PlaneGeometry(B * 0.62, B * 0.62 * 0.2)),
        keep(new THREE.MeshStandardMaterial({ map: keep(signTexture([{ text: m.name, size: 64, color: "#14233f", font: "italic 700" }], "#ffffff", 512, 102)), roughness: 0.4 })),
      );
      nm.rotation.y = Math.PI;
      nm.position.set(0, hh - 0.85, -L / 2 - 0.13);
      b.add(nm);
    }
    b.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = !low;
    });
    fleet.push({ m, obj: b });
  };
  const fleet: FleetBoat[] = [];
  const canvasTop = keep(new THREE.MeshStandardMaterial({ color: 0x1c2b4a, roughness: 0.95 }));
  MOORED.forEach(build);

  for (const [m, list] of parts) {
    const mesh = new THREE.Mesh(keep(merge(list)), m);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    list.forEach((g) => g.dispose());
  }

  return {
    group,
    bobbers,
    fleet,
    roofs,
    update(t) {
      beam.rotation.y = t * 0.9;
    },
    setNight(night) {
      lampMat.emissiveIntensity = night ? 2.4 : 0.15;
      lanternMat.emissiveIntensity = night ? 3 : 0.3;
      beamMat.opacity = night ? 0.32 : 0;
      beam.visible = night;
      glass.emissiveIntensity = night ? 0.25 : 0;
      clubWindows.emissiveIntensity = night ? 0.45 : 0;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
    },
  };
}
