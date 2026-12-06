/**
 * Dude Heaven, the building: the shell, five floors of rooms, the roof court
 * and the VR arena under the street. Everything static, merged one mesh per
 * material per floor, and handed back with the few things that move (the
 * dance floor's tiles, the video wall, the stage's beams, the barbells) so
 * `index.ts` can animate them.
 *
 * Jack's direction (Dec 5): dark and moody. Black walls, floors and ceilings,
 * and the light comes from the things in the room: Tron lines along every
 * edge, hanging lanterns, big spotted mushroom lamps. So almost nothing here
 * is lit by the sun: the interior is near-black standard material, and the
 * glow is unlit neon (`MeshBasicMaterial`, not tone mapped) plus soft halos.
 * Four point lights, one per indoor floor, give the black surfaces a colour
 * to reflect; they are always on, because a light count that changes
 * recompiles every shader in the city (see glitchGuard.ts).
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Bench } from "@/city/seats";
import { canvas, merge, rng, solid, tex } from "../landmarks/common";
import {
  BACK_Z, BAG, BAR, BARBER, BARBER_CHAIRS, BLEACHERS, BOOTHS, BOOTH_Z, C, CAGE, CORE, COURT, COURT_CZ, DANCE, DESK, DIRECTORY, DJ,
  DOOR, FLOORS, GYM, HALF, HALF_COURT, HOLO, HOOP_E, HOOP_H, HOOP_W, ORDER, PARAPET, POD_R, POOL, POOL_TABLES, PONG, PONG_TABLES,
  RACK, RIM_R, RIM_Y, ROOF_Y, SCORER, SLAB, STAGE, STAGE_STEPS, STOOLS, STOOL_X, VR, VR_PODS, WALL, floorByKey, type FloorKey,
} from "./layout";
import {
  ballTexture, chainLink, directoryFace, glowDot, heavenSign, mushroomCap, neonSign, northFacade, promoStrip, sideFacade, tvPainter,
} from "./paint";

export interface GymGear {
  /** The barbell (squat, press) or the pair of dumbbells (curl), resting. */
  objs: THREE.Object3D[];
  rest: THREE.Vector3[];
}

export interface HubBuild {
  shell: THREE.Group;
  floors: Record<FloorKey, THREE.Group>;
  holo: THREE.Group;
  boxes: WorldBox[];
  benches: Bench[];
  textures: THREE.Texture[];
  snowMaterials: THREE.Material[];
  tiles: THREE.InstancedMesh;
  tileCenters: Array<{ x: number; z: number }>;
  promo: THREE.CanvasTexture;
  tv: { paint(i: number): void };
  belts: THREE.Texture[];
  pole: THREE.Texture;
  beams: THREE.Mesh[];
  backdrop: THREE.MeshBasicMaterial;
  disco: THREE.Object3D;
  halo: THREE.Object3D;
  podRings: THREE.Mesh[];
  gym: Record<string, GymGear>;
  ballMat: THREE.Material;
  glow: THREE.Texture;
  /** Pulses with the music: the club's neon. */
  clubNeon: THREE.MeshBasicMaterial[];
  dispose(): void;
}

const W = (lx: number, lz: number) => ({ x: C.x + lx, z: C.z + lz });

/** Merge-per-material accumulator for one group. */
class Parts {
  map = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, g: THREE.BufferGeometry) {
    let l = this.map.get(m);
    if (!l) this.map.set(m, (l = []));
    l.push(g);
  }
  flush(group: THREE.Group, cast = false) {
    for (const [m, list] of this.map) {
      const mesh = new THREE.Mesh(merge(list), m);
      mesh.castShadow = cast;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
    this.map.clear();
  }
}

export function buildHub(opts: { lowDetail?: boolean } = {}): HubBuild {
  const low = !!opts.lowDetail;
  const boxes: WorldBox[] = [];
  const benches: Bench[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };
  const textures: THREE.Texture[] = [];
  const keepTex = <T extends THREE.Texture>(t: T) => { textures.push(t); trash.push(t); return t; };

  const shell = new THREE.Group();
  shell.name = "hub-shell";
  const floors = {} as Record<FloorKey, THREE.Group>;
  for (const f of FLOORS) {
    const g = new THREE.Group();
    g.name = `hub-${f.key}`;
    floors[f.key] = g;
  }
  const holo = new THREE.Group();
  holo.name = "hub-holo";
  holo.visible = false;

  /* ---------------- materials ---------------- */
  const std = (color: string, rough = 0.6, metal = 0.1, extra: THREE.MeshStandardMaterialParameters = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
  const black = std("#0b0b10", 0.7);
  const blackGloss = std("#08080b", 0.22, 0.25);
  const ceiling = std("#050507", 0.95);
  const graphite = std("#16161d", 0.5, 0.3);
  const chrome = std("#9aa3b2", 0.22, 0.85);
  const leather = std("#2a1218", 0.55);
  const leatherBlack = std("#111015", 0.5);
  const woodDark = std("#24170f", 0.55);
  const rubber = std("#0e0e11", 0.95);
  const felt = std("#0c4a32", 0.9, 0, { emissive: new THREE.Color("#06301f"), emissiveIntensity: 0.6 });
  const pongTop = std("#0c2347", 0.45, 0.05, { emissive: new THREE.Color("#04122a"), emissiveIntensity: 0.6 });
  const mirror = std("#20232b", 0.06, 1.0);
  const glassDark = keep(new THREE.MeshStandardMaterial({ color: "#1b2030", transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.6, depthWrite: false }));
  const plate = std("#121216", 0.45, 0.4);
  const courtMat = std("#0d1018", 0.55, 0.05);
  const paintMat = keep(new THREE.MeshBasicMaterial({ color: "#3a0c3a", transparent: true, opacity: 0.55, depthWrite: false }));

  const neonCache = new Map<string, THREE.MeshBasicMaterial>();
  const neon = (color: string) => {
    let m = neonCache.get(color);
    if (!m) {
      m = keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      neonCache.set(color, m);
    }
    return m;
  };
  const CY = "#53f3ff", PK = "#ff4fd8", AM = "#ffb547", LM = "#7cff6b", OR = "#ff7a3d", VI = "#9d7bff", WH = "#fff4e0", GD = "#ffd65a";

  const glow = keepTex(glowDot());
  const halos: Array<{ x: number; y: number; z: number; c: string; s: number }> = [];
  const halo = (lx: number, y: number, lz: number, c: string, s = 1) => halos.push({ x: C.x + lx, y, z: C.z + lz, c, s });

  /* ---------------- geometry helpers (local x/z, absolute y) ---------------- */
  const bx = (p: Parts, m: THREE.Material, lx: number, y0: number, lz: number, w: number, h: number, d: number, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(C.x + lx, y0 + h / 2, C.z + lz);
    p.add(m, g);
  };
  const cyl = (p: Parts, m: THREE.Material, lx: number, y0: number, lz: number, r0: number, r1: number, h: number, seg = 14) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg);
    g.translate(C.x + lx, y0 + h / 2, C.z + lz);
    p.add(m, g);
  };
  const sph = (p: Parts, m: THREE.Material, lx: number, y: number, lz: number, r: number, seg = 12) => {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1));
    g.translate(C.x + lx, y, C.z + lz);
    p.add(m, g);
  };
  const ring = (p: Parts, m: THREE.Material, lx: number, y: number, lz: number, R: number, r: number, flat = true, seg = 48) => {
    const g = new THREE.TorusGeometry(R, r, 6, seg);
    if (flat) g.rotateX(Math.PI / 2);
    g.translate(C.x + lx, y, C.z + lz);
    p.add(m, g);
  };
  /** A neon tube from a to b (any direction). */
  const tube = (p: Parts, color: string, ax: number, ay: number, az: number, bxp: number, by: number, bz: number, t = 0.045) => {
    const a = new THREE.Vector3(C.x + ax, ay, C.z + az);
    const b = new THREE.Vector3(C.x + bxp, by, C.z + bz);
    const len = a.distanceTo(b);
    if (len < 1e-3) return;
    const g = new THREE.BoxGeometry(t, t, len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
    g.applyQuaternion(q);
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    p.add(neon(color), g);
  };
  /** A flat rectangle outline of neon on the floor. */
  const floorRect = (p: Parts, color: string, x0: number, z0: number, x1: number, z1: number, y: number, t = 0.06) => {
    tube(p, color, x0, y, z0, x1, y, z0, t);
    tube(p, color, x1, y, z0, x1, y, z1, t);
    tube(p, color, x1, y, z1, x0, y, z1, t);
    tube(p, color, x0, y, z1, x0, y, z0, t);
  };
  /** An arc of neon on the floor: centre, radius, from/to angle (radians, 0 = +x). */
  const floorArc = (p: Parts, color: string, cx: number, cz: number, r: number, a0: number, a1: number, y: number, t = 0.06) => {
    const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) * r * 1.5));
    for (let i = 0; i < n; i++) {
      const u0 = a0 + ((a1 - a0) * i) / n, u1 = a0 + ((a1 - a0) * (i + 1)) / n;
      tube(p, color, cx + Math.cos(u0) * r, y, cz + Math.sin(u0) * r, cx + Math.cos(u1) * r, y, cz + Math.sin(u1) * r, t);
    }
  };
  /** A textured vertical panel facing `ry` (0 faces +z). */
  const panel = (group: THREE.Group, m: THREE.Material, lx: number, yc: number, lz: number, w: number, h: number, ry: number) => {
    const g = keep(new THREE.PlaneGeometry(w, h));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(C.x + lx, yc, C.z + lz);
    mesh.rotation.y = ry;
    group.add(mesh);
    return mesh;
  };
  const sign = (group: THREE.Group, lines: Array<{ text: string; color: string; size?: number }>, lx: number, yc: number, lz: number, w: number, h: number, ry: number) => {
    const t = keepTex(neonSign(lines, 1024, Math.round((1024 * h) / w)));
    const m = keep(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    return panel(group, m, lx, yc, lz, w, h, ry);
  };
  const solidL = (lx: number, lz: number, w: number, d: number, y0: number, y1: number) => solid(boxes, C.x + lx, C.z + lz, w, d, y0, y1);

  /** A trippy mushroom lamp: a stem with a neon band and a spotted, glowing cap. */
  const capMats = new Map<string, THREE.Material>();
  const capMat = (color: string) => {
    let m = capMats.get(color);
    if (!m) {
      const t = keepTex(mushroomCap(color));
      m = keep(new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      capMats.set(color, m);
    }
    return m;
  };
  const stemMat = std("#d9d2c4", 0.8, 0, { emissive: new THREE.Color("#3a3226"), emissiveIntensity: 0.5 });
  const underMat = keep(new THREE.MeshBasicMaterial({ color: "#f6e9c8", toneMapped: false }));
  const mushroom = (p: Parts, lx: number, y0: number, lz: number, h: number, r: number, color: string) => {
    cyl(p, stemMat, lx, y0, lz, r * 0.16, r * 0.24, h, 10);
    ring(p, neon(color), lx, y0 + h * 0.35, lz, r * 0.2, 0.015, true, 16);
    const cap = new THREE.SphereGeometry(r, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.62, 1);
    cap.translate(C.x + lx, y0 + h, C.z + lz);
    p.add(capMat(color), cap);
    // The gills: a pale disc underneath that glows.
    const under = new THREE.CircleGeometry(r * 0.98, 18);
    under.rotateX(Math.PI / 2);
    under.translate(C.x + lx, y0 + h - 0.005, C.z + lz);
    p.add(underMat, under);
    halo(lx, y0 + h + r * 0.2, lz, color, r * 3.2);
    halo(lx, y0 + 0.05, lz, color, r * 2.6);
  };
  /** A paper lantern on a cord. */
  const lantern = (p: Parts, lx: number, y: number, lz: number, top: number, color: string, r = 0.28) => {
    tube(p, "#222228", lx, y + r, lz, lx, top, lz, 0.012);
    const g = new THREE.SphereGeometry(r, 12, 8);
    g.scale(1, 1.2, 1);
    g.translate(C.x + lx, y, C.z + lz);
    p.add(neon(color), g);
    bx(p, graphite, lx, y + r * 1.15, lz, r * 0.7, 0.05, r * 0.7);
    bx(p, graphite, lx, y - r * 1.25, lz, r * 0.6, 0.05, r * 0.6);
    halo(lx, y, lz, color, r * 6);
  };

  /* ================================================================== */
  /* The shell                                                           */
  /* ================================================================== */
  const sp = new Parts();
  const TOP = ROOF_Y + PARAPET;
  const COLL_TOP = ROOF_Y + CAGE;
  const inner = HALF - WALL;
  // Walls, black. North wall leaves the doors open.
  bx(sp, black, -HALF + WALL / 2, 0, 0, WALL, TOP, HALF * 2);
  bx(sp, black, HALF - WALL / 2, 0, 0, WALL, TOP, HALF * 2);
  bx(sp, black, 0, 0, HALF - WALL / 2, HALF * 2, TOP, WALL);
  const sideW = HALF - DOOR.half;
  bx(sp, black, -HALF + sideW / 2, 0, -HALF + WALL / 2, sideW, TOP, WALL);
  bx(sp, black, HALF - sideW / 2, 0, -HALF + WALL / 2, sideW, TOP, WALL);
  bx(sp, black, 0, DOOR.h, -HALF + WALL / 2, DOOR.half * 2, TOP - DOOR.h, WALL);
  solidL(-HALF + WALL / 2, 0, WALL, HALF * 2, 0, COLL_TOP);
  solidL(HALF - WALL / 2, 0, WALL, HALF * 2, 0, COLL_TOP);
  solidL(0, HALF - WALL / 2, HALF * 2, WALL, 0, COLL_TOP);
  solidL(-HALF + sideW / 2, -HALF + WALL / 2, sideW, WALL, 0, COLL_TOP);
  solidL(HALF - sideW / 2, -HALF + WALL / 2, sideW, WALL, 0, COLL_TOP);
  solidL(0, -HALF + WALL / 2, DOOR.half * 2, WALL, DOOR.h, COLL_TOP);
  // Slabs between the floors (their tops are the floors above), and the roof.
  for (const f of FLOORS) {
    if (f.key === "lobby") continue;
    bx(sp, ceiling, 0, f.y - SLAB, 0, inner * 2, SLAB, inner * 2);
    solidL(0, 0, inner * 2, inner * 2, f.y - SLAB, f.y);
  }
  // The lobby's floor stands a hair over the block's paving.
  solidL(0, 0, inner * 2, inner * 2, -0.4, floorByKey("lobby").y);

  // Facades: painted quads just outside the walls, UVs from position so the
  // north face's three pieces round the doors share one picture.
  const nTex = keepTex(northFacade());
  const nMat = keep(new THREE.MeshStandardMaterial({ map: nTex, emissiveMap: nTex, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.5, color: 0x6a6a72 }));
  const sMats = [11, 12, 13].map((s) => {
    const t = keepTex(sideFacade(s));
    return keep(new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.8, roughness: 0.25, metalness: 0.5, color: 0x6a6a72 }));
  });
  const faceQuad = (m: THREE.Material, u0: number, u1: number, y0: number, y1: number, place: (u: number, y: number) => THREE.Vector3) => {
    const g = new THREE.BufferGeometry();
    const a = place(u0, y0), b = place(u1, y0), c = place(u1, y1), d = place(u0, y1);
    g.setAttribute("position", new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
    const U = (u: number) => (u + HALF) / (2 * HALF), V = (y: number) => y / TOP;
    g.setAttribute("uv", new THREE.Float32BufferAttribute([U(u0), V(y0), U(u1), V(y0), U(u1), V(y1), U(u0), V(y0), U(u1), V(y1), U(u0), V(y1)], 2));
    g.computeVertexNormals();
    sp.add(m, g);
  };
  const out = HALF + 0.02;
  // Each face runs u left to right as seen from outside, so the winding faces out.
  // North (faces -z): seen from the street, +x is on the viewer's left.
  const north = (u: number, y: number) => new THREE.Vector3(C.x - u, y, C.z - out);
  faceQuad(nMat, -HALF, -DOOR.half, 0, TOP, north);
  faceQuad(nMat, DOOR.half, HALF, 0, TOP, north);
  faceQuad(nMat, -DOOR.half, DOOR.half, DOOR.h, TOP, north);
  // East (faces +x): u along -z so that it reads left to right from outside.
  faceQuad(sMats[0], -HALF, HALF, 0, TOP, (u, y) => new THREE.Vector3(C.x + out, y, C.z - u));
  // South (faces +z): u along +x.
  faceQuad(sMats[1], -HALF, HALF, 0, TOP, (u, y) => new THREE.Vector3(C.x + u, y, C.z + out));
  // West (faces -x): u along +z.
  faceQuad(sMats[2], -HALF, HALF, 0, TOP, (u, y) => new THREE.Vector3(C.x - out, y, C.z + u));
  // A canopy over the doors with a strip of light under it, and a red carpet out to the kerb.
  bx(sp, black, 0, DOOR.h + 0.2, -HALF - 1.6, DOOR.half * 2 + 2.4, 0.25, 3.2);
  tube(sp, CY, -DOOR.half - 1.2, DOOR.h + 0.18, -HALF - 3.2, DOOR.half + 1.2, DOOR.h + 0.18, -HALF - 3.2, 0.06);
  tube(sp, PK, -DOOR.half - 1.2, DOOR.h + 0.18, -HALF - 0.1, -DOOR.half - 1.2, DOOR.h + 0.18, -HALF - 3.2, 0.06);
  tube(sp, PK, DOOR.half + 1.2, DOOR.h + 0.18, -HALF - 0.1, DOOR.half + 1.2, DOOR.h + 0.18, -HALF - 3.2, 0.06);
  bx(sp, std("#3a0a14", 0.9), 0, 0.012, -HALF - 0.6 - 0.6, 3.2, 0.03, 1.2 + 0.4);
  // Velvet ropes and chrome posts either side of the carpet.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) cyl(sp, chrome, side * 2.2, 0, -HALF - 0.6 - i * 0.7, 0.04, 0.06, 0.95, 8);
    tube(sp, "#c0163c", side * 2.2, 0.85, -HALF - 0.6, side * 2.2, 0.85, -HALF - 2.0, 0.035);
  }
  // Big glowing halo-letters sign on the roof edge, and a halo floating over it.
  const signTex = keepTex(heavenSign());
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, toneMapped: false, color: 0xd8d8d8 }));
  const signW = 21, signH = signW / 4;
  const signY = TOP + 0.5 + signH / 2;
  panel(shell, signMat, 0, signY, -HALF + 0.4, signW, signH, Math.PI).renderOrder = 2;
  // Its black truss.
  for (const sx of [-8, -3, 3, 8]) bx(sp, black, sx, TOP, -HALF + 0.55, 0.18, signH + 0.6, 0.18);
  bx(sp, black, 0, TOP + 0.3, -HALF + 0.55, signW, 0.15, 0.2);
  const haloRing = new THREE.Mesh(keep(new THREE.TorusGeometry(2.0, 0.16, 10, 64)), neon("#fffbe6"));
  haloRing.position.set(C.x + 0, signY + signH / 2 + 1.5, C.z - HALF + 0.4);
  haloRing.rotation.x = Math.PI / 2 - 0.35;
  shell.add(haloRing);
  halo(0, signY + signH / 2 + 1.5, -HALF + 0.4, "#fffbe6", 7);
  sp.flush(shell, true);

  let promo!: THREE.CanvasTexture;
  /* ================================================================== */
  /* Floor 1: the Grand Lobby, the barber shop, the VR lab               */
  /* ================================================================== */
  {
    const F = floorByKey("lobby");
    const y = F.y, top = F.y + F.h - SLAB;
    const g = floors.lobby;
    const p = new Parts();
    // Floor: black gloss, Tron lines to the elevators and round the walls.
    bx(p, blackGloss, 0, y - 0.02, 0, inner * 2, 0.02, inner * 2);
    floorRect(p, CY, -inner + 0.15, -inner + 0.15, inner - 0.15, BACK_Z - 0.15, y + 0.01);
    for (const sx of [-1.6, 1.6]) tube(p, CY, sx, y + 0.01, -HALF + 0.4, sx, y + 0.01, CORE.z0 - 0.2, 0.06);
    ring(p, neon(CY), 0, y + 0.01, -5.2, 3.4, 0.05);
    ring(p, neon(PK), 0, y + 0.01, -5.2, 2.6, 0.04);
    ring(p, neon(CY), 0, y + 0.01, -5.2, 1.0, 0.04);
    // Ceiling edge: a magenta line round the top of the walls.
    floorRect(p, PK, -inner + 0.05, -inner + 0.05, inner - 0.05, BACK_Z - 0.05, top - 0.05, 0.05);
    // Vertical neon pinstripes on the side walls.
    for (let zz = -11; zz <= -1; zz += 2) {
      tube(p, zz % 4 === 0 ? PK : CY, -inner + 0.03, y + 0.3, zz, -inner + 0.03, top - 0.3, zz, 0.035);
      tube(p, zz % 4 === 0 ? PK : CY, inner - 0.03, y + 0.3, zz, inner - 0.03, top - 0.3, zz, 0.035);
    }
    // Lantern cluster over the ring.
    const lr = rng(5);
    for (let i = 0; i < (low ? 7 : 13); i++) {
      const a = i * 2.4, rr = 0.6 + lr() * 2.6;
      lantern(p, Math.cos(a) * rr, top - 1.4 - lr() * 2.4, -5.2 + Math.sin(a) * rr, top, [AM, PK, "#ff9a5a", GD][i % 4], 0.22 + lr() * 0.12);
    }
    // Giant mushrooms in the corners, little ones at their feet.
    const shrooms: Array<[number, number, number, number, string]> = [
      [-10.6, -10.6, 3.4, 1.5, PK], [10.6, -10.6, 3.0, 1.3, CY], [-11.2, -1.6, 2.4, 1.0, VI], [5.6, -1.2, 2.0, 0.8, LM],
    ];
    for (const [sx, sz, h, r, c] of shrooms) {
      mushroom(p, sx, y, sz, h, r, c);
      mushroom(p, sx + r * 0.9, y, sz + r * 0.5, h * 0.25, r * 0.3, c === PK ? AM : PK);
      mushroom(p, sx - r * 0.6, y, sz + r * 0.9, h * 0.18, r * 0.22, CY);
    }
    // Front desk with a lit front and a neon "welcome" strip.
    bx(p, graphite, DESK.x, y, DESK.z, DESK.w, 1.1, DESK.d);
    bx(p, blackGloss, DESK.x, y + 1.1, DESK.z, DESK.w + 0.2, 0.06, DESK.d + 0.2);
    tube(p, CY, DESK.x - DESK.w / 2, y + 0.9, DESK.z - DESK.d / 2 - 0.02, DESK.x + DESK.w / 2, y + 0.9, DESK.z - DESK.d / 2 - 0.02);
    tube(p, PK, DESK.x - DESK.w / 2, y + 0.15, DESK.z - DESK.d / 2 - 0.02, DESK.x + DESK.w / 2, y + 0.15, DESK.z - DESK.d / 2 - 0.02);
    solidL(DESK.x, DESK.z, DESK.w, DESK.d, y, y + 1.15);
    sign(g, [{ text: "WELCOME TO", color: CY, size: 0.6 }, { text: "DUDE HEAVEN", color: PK, size: 1 }], -inner + 0.06, y + 4.4, -6, 6.4, 2.4, Math.PI / 2);
    // The directory pylon by the doors.
    const dTex = keepTex(directoryFace());
    bx(p, black, DIRECTORY.x, y, DIRECTORY.z + 0.12, 1.3, 2.6, 0.22);
    panel(g, keep(new THREE.MeshBasicMaterial({ map: dTex, toneMapped: false })), DIRECTORY.x, y + 1.35, DIRECTORY.z - 0.005, 1.15, 2.3, Math.PI);
    floorRect(p, CY, DIRECTORY.x - 0.9, DIRECTORY.z - 0.6, DIRECTORY.x + 0.9, DIRECTORY.z + 0.6, y + 0.012, 0.04);
    solidL(DIRECTORY.x, DIRECTORY.z + 0.12, 1.3, 0.3, y, y + 2.6);
    // Trophy case on the east wall.
    bx(p, black, inner - 0.35, y, -7.2, 0.6, 0.6, 4.4);
    bx(p, glassDark, inner - 0.35, y + 0.6, -7.2, 0.6, 2.2, 4.4);
    for (let i = 0; i < 3; i++) tube(p, GD, inner - 0.62, y + 0.62 + i * 0.72, -9.4, inner - 0.62, y + 0.62 + i * 0.72, -5.0, 0.03);
    const goldM = std("#d9a53a", 0.25, 0.9, { emissive: new THREE.Color("#5a3a08"), emissiveIntensity: 0.6 });
    for (let i = 0; i < 9; i++) {
      const ty = y + 0.64 + Math.floor(i / 3) * 0.72, tz = -8.8 + (i % 3) * 1.6;
      cyl(p, goldM, inner - 0.35, ty, tz, 0.07, 0.11, 0.12, 8);
      cyl(p, goldM, inner - 0.35, ty + 0.12, tz, 0.03, 0.03, 0.18, 6);
      sph(p, goldM, inner - 0.35, ty + 0.38, tz, 0.13, 10);
    }
    solidL(inner - 0.35, -7.2, 0.6, 4.4, y, y + 2.8);
    sign(g, [{ text: "HALL OF FAME", color: GD }], inner - 0.06, y + 3.4, -7.2, 4, 0.7, -Math.PI / 2);
    // The lounge: two sofas facing each other over a low table.
    const sofa = (sx: number, facing: 1 | -1) => {
      const back = sx - facing * 0.45;
      bx(p, leatherBlack, sx, y, -2.2, 0.9, 0.44, 3.6);
      bx(p, leatherBlack, back, y, -2.2, 0.22, 1.0, 3.6);
      bx(p, leatherBlack, sx, y, -4.1, 0.9, 0.65, 0.2);
      bx(p, leatherBlack, sx, y, -0.3, 0.9, 0.65, 0.2);
      tube(p, VI, back - facing * 0.12, y + 0.08, -4.0, back - facing * 0.12, y + 0.08, -0.4, 0.03);
      benches.push({ x: C.x + sx, z: C.z - 2.2, top: y + 0.44, yaw: facing > 0 ? Math.PI / 2 : -Math.PI / 2, half: 1.5, depth: 0.45, sitOffset: 0.12 });
    };
    sofa(7.4, 1);
    sofa(11.4, -1);
    bx(p, blackGloss, 9.4, y, -2.2, 1.2, 0.38, 2.2);
    tube(p, CY, 8.8, y + 0.39, -3.3, 10.0, y + 0.39, -3.3, 0.025);
    // Back wall: the video wall over the two shop fronts.
    promo = keepTex(promoStrip());
    promo.repeat.set(26 / 13, 1);
    panel(g, keep(new THREE.MeshBasicMaterial({ map: promo, toneMapped: false })), 0, y + 5.9, BACK_Z - 0.2, inner * 2 - 0.4, 2.6, Math.PI);
    tube(p, CY, -inner + 0.2, y + 4.55, BACK_Z - 0.18, inner - 0.2, y + 4.55, BACK_Z - 0.18, 0.05);
    tube(p, CY, -inner + 0.2, y + 7.25, BACK_Z - 0.18, inner - 0.2, y + 7.25, BACK_Z - 0.18, 0.05);
    // The wall itself (segments round the two doors and the corridor), black above, dark glass below.
    const segs: Array<[number, number, boolean]> = [
      [-inner, BARBER.door.x - BARBER.door.half, true], [BARBER.door.x + BARBER.door.half, CORE.x0, true],
      [CORE.x1, VR.door.x - VR.door.half, true], [VR.door.x + VR.door.half, inner, true],
    ];
    for (const [x0, x1] of segs) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      bx(p, black, cx, y, BACK_Z, w, 0.4, 0.2);
      bx(p, glassDark, cx, y + 0.4, BACK_Z, w, 3.0, 0.08);
      bx(p, black, cx, y + 3.4, BACK_Z, w, top - y - 3.4, 0.2);
      tube(p, CY, x0, y + 3.42, BACK_Z - 0.11, x1, y + 3.42, BACK_Z - 0.11, 0.03);
      solidL(cx, BACK_Z, w, 0.22, y, top);
    }
    // Over the doors and the corridor.
    for (const [cx, w] of [[BARBER.door.x, BARBER.door.half * 2], [VR.door.x, VR.door.half * 2], [0, CORE.x1 - CORE.x0]] as const) {
      bx(p, black, cx, y + 3.0, BACK_Z, w, top - y - 3.0, 0.2);
      solidL(cx, BACK_Z, w, 0.22, y + 3.0, top);
    }
    floorRect(p, GD, BARBER.door.x - BARBER.door.half, BACK_Z - 0.1, BARBER.door.x + BARBER.door.half, BACK_Z - 0.1, y + 3.0, 0.04);
    // Corridor walls to the elevator, with neon arrows on the floor.
    for (const sx of [CORE.x0, CORE.x1]) {
      bx(p, black, sx, y, (BACK_Z + CORE.z0) / 2, 0.2, top - y, CORE.z0 - BACK_Z);
      tube(p, PK, sx + (sx < 0 ? 0.11 : -0.11), y + 1.2, BACK_Z, sx + (sx < 0 ? 0.11 : -0.11), y + 1.2, CORE.z0, 0.03);
      solidL(sx, (BACK_Z + CORE.z0) / 2, 0.22, CORE.z0 - BACK_Z, y, top);
    }
    for (let i = 0; i < 3; i++) {
      const zz = 2.6 + i * 1.8;
      tube(p, CY, -0.6, y + 0.012, zz, 0, y + 0.012, zz + 0.6, 0.06);
      tube(p, CY, 0.6, y + 0.012, zz, 0, y + 0.012, zz + 0.6, 0.06);
    }
    // Barber pole outside the shop, VR sign outside the lab.
    sign(g, [{ text: "FADE STREET BARBERS", color: GD }], BARBER.door.x, y + 3.95, BACK_Z - 0.13, 5.6, 0.8, Math.PI);
    sign(g, [{ text: "VR LAB · HAPTIC ZONE", color: VI }], VR.door.x, y + 3.95, BACK_Z - 0.13, 5.6, 0.8, Math.PI);
    p.flush(g);
  }

  // ---- The barber shop ----
  const poleTex = (() => {
    const { c, x } = canvas(64, 128);
    for (let i = -4; i < 12; i++) {
      x.fillStyle = ["#e8e8ee", "#d61a3c", "#e8e8ee", "#1a4fd6"][((i % 4) + 4) % 4];
      x.beginPath();
      x.moveTo(0, i * 16); x.lineTo(64, i * 16 - 32); x.lineTo(64, i * 16 - 16); x.lineTo(0, i * 16 + 16);
      x.closePath(); x.fill();
    }
    return keepTex(tex(c, true));
  })();
  const tv = tvPainter();
  keepTex(tv.tex);
  {
    const y = floorByKey("lobby").y, top = floorByKey("club").y - SLAB;
    const g = floors.lobby;
    const p = new Parts();
    const B = BARBER;
    // Floor: black and charcoal checks.
    const ck = (() => {
      const { c, x } = canvas(128, 128);
      x.fillStyle = "#08080a"; x.fillRect(0, 0, 128, 128);
      x.fillStyle = "#1a1a20"; x.fillRect(0, 0, 64, 64); x.fillRect(64, 64, 64, 64);
      return keepTex(tex(c, true));
    })();
    ck.repeat.set((B.x1 - B.x0) / 1.2, (B.z1 - B.z0) / 1.2);
    const fl = new THREE.PlaneGeometry(B.x1 - B.x0, B.z1 - B.z0);
    fl.rotateX(-Math.PI / 2);
    fl.translate(C.x + (B.x0 + B.x1) / 2, y + 0.006, C.z + (B.z0 + B.z1) / 2);
    p.add(std("#ffffff", 0.35, 0.1, { map: ck }), fl);
    // Mirrors on the west wall, one per chair, framed in warm light.
    for (const ch of BARBER_CHAIRS) {
      bx(p, mirror, -inner + 0.04, y + 0.9, ch.z, 0.04, 1.6, 2.0);
      floorRect(p, WH, -inner + 0.08, ch.z - 1.05, -inner + 0.08, ch.z + 1.05, y + 0.86, 0.035);
      floorRect(p, WH, -inner + 0.08, ch.z - 1.05, -inner + 0.08, ch.z + 1.05, y + 2.54, 0.035);
      tube(p, WH, -inner + 0.08, y + 0.86, ch.z - 1.05, -inner + 0.08, y + 2.54, ch.z - 1.05, 0.035);
      tube(p, WH, -inner + 0.08, y + 0.86, ch.z + 1.05, -inner + 0.08, y + 2.54, ch.z + 1.05, 0.035);
      // Counter under the mirror with tools on it.
      bx(p, graphite, -inner + 0.3, y, ch.z, 0.55, 0.85, 1.9);
      cyl(p, std("#3fd0e0", 0.2, 0.1, { emissive: new THREE.Color("#0a6070"), emissiveIntensity: 0.8 }), -inner + 0.3, y + 0.85, ch.z - 0.5, 0.06, 0.06, 0.24, 10);
      bx(p, chrome, -inner + 0.3, y + 0.85, ch.z + 0.3, 0.12, 0.04, 0.24);
      // The chair: chrome base, red leather, footrest.
      cyl(p, chrome, ch.x, y, ch.z, 0.32, 0.36, 0.08, 16);
      cyl(p, chrome, ch.x, y + 0.08, ch.z, 0.07, 0.07, 0.42, 10);
      bx(p, leather, ch.x, y + 0.48, ch.z, 0.62, 0.14, 0.6);
      bx(p, leather, ch.x + 0.33, y + 0.6, ch.z, 0.12, 0.95, 0.6);
      bx(p, leather, ch.x + 0.33, y + 1.6, ch.z, 0.1, 0.22, 0.32);
      bx(p, chrome, ch.x, y + 0.75, ch.z - 0.32, 0.5, 0.06, 0.07);
      bx(p, chrome, ch.x, y + 0.75, ch.z + 0.32, 0.5, 0.06, 0.07);
      bx(p, chrome, ch.x - 0.42, y + 0.2, ch.z, 0.1, 0.05, 0.42);
      solidL(-inner + 0.3, ch.z, 0.55, 1.9, y, y + 0.9);
    }
    // Waiting bench along the corridor wall, magazines, the TV.
    bx(p, leatherBlack, CORE.x0 - 0.55, y, 6.6, 0.6, 0.46, 4.6);
    bx(p, leatherBlack, CORE.x0 - 0.2, y, 6.6, 0.16, 1.05, 4.6);
    tube(p, GD, CORE.x0 - 0.3, y + 1.1, 4.3, CORE.x0 - 0.3, y + 1.1, 8.9, 0.03);
    benches.push({ x: C.x + CORE.x0 - 0.55, z: C.z + 6.6, top: y + 0.46, yaw: -Math.PI / 2, half: 2.1, depth: 0.3, sitOffset: 0.08 });
    panel(g, keep(new THREE.MeshBasicMaterial({ map: tv.tex, toneMapped: false })), -7.2, y + 2.6, inner - 0.06, 2.6, 1.46, Math.PI);
    bx(p, black, -7.2, y + 1.82, inner - 0.04, 2.8, 1.62, 0.06);
    // The pole outside the door (spun by its texture), and one inside.
    const poleM = keep(new THREE.MeshBasicMaterial({ map: poleTex, toneMapped: false }));
    for (const [px, pz] of [[B.door.x - B.door.half - 0.45, BACK_Z - 0.35], [-3.6, 12.2]] as const) {
      cyl(p, chrome, px, y + 1.4, pz, 0.14, 0.14, 0.08, 12);
      cyl(p, poleM, px, y + 1.48, pz, 0.11, 0.11, 0.9, 14);
      sph(p, chrome, px, y + 2.42, pz, 0.13, 10);
      cyl(p, chrome, px, y + 2.38, pz, 0.14, 0.14, 0.06, 12);
      halo(px, y + 1.9, pz, "#ff6a6a", 1.6);
    }
    // Neon on the ceiling edge, mushroom lamp in the corner, lanterns over the chairs.
    floorRect(p, GD, B.x0 + 0.4, B.z0 + 0.4, B.x1 - 0.4, B.z1 - 0.4, top - 0.06, 0.04);
    mushroom(p, -4.0, y, 2.2, 1.6, 0.6, AM);
    for (const ch of BARBER_CHAIRS) lantern(p, ch.x + 0.4, y + 3.3, ch.z, top, WH, 0.24);
    sign(g, [{ text: "FRESH CUTS · GOOD TALK", color: GD }], -7.4, y + 4.4, inner - 0.08, 5.2, 0.7, Math.PI);
    p.flush(g);
  }

  // ---- The VR lab ----
  const podRings: THREE.Mesh[] = [];
  {
    const y = floorByKey("lobby").y, top = floorByKey("club").y - SLAB;
    const g = floors.lobby;
    const p = new Parts();
    // Floor: a violet hex grid on black.
    const hx = (() => {
      const { c, x } = canvas(256, 256);
      x.fillStyle = "#050409"; x.fillRect(0, 0, 256, 256);
      x.strokeStyle = "rgba(157,123,255,0.55)"; x.lineWidth = 2;
      const R = 32, hgt = Math.sqrt(3) * R;
      for (let col = -1; col < 6; col++) for (let row = -1; row < 6; row++) {
        const cx = col * 1.5 * R, cy = row * hgt + (col % 2 ? hgt / 2 : 0);
        x.beginPath();
        for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI * 2; const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R; if (k) x.lineTo(px, py); else x.moveTo(px, py); }
        x.stroke();
      }
      return keepTex(tex(c, true));
    })();
    hx.repeat.set((VR.x1 - VR.x0) / 2.2, (VR.z1 - VR.z0) / 2.2);
    const fl = new THREE.PlaneGeometry(VR.x1 - VR.x0, VR.z1 - VR.z0);
    fl.rotateX(-Math.PI / 2);
    fl.translate(C.x + (VR.x0 + VR.x1) / 2, y + 0.006, C.z + (VR.z0 + VR.z1) / 2);
    p.add(keep(new THREE.MeshBasicMaterial({ map: hx, toneMapped: false })), fl);
    for (const pod of VR_PODS) {
      cyl(p, graphite, pod.x, y, pod.z, POD_R, POD_R + 0.08, 0.1, 32);
      ring(p, neon(VI), pod.x, y + 0.11, pod.z, POD_R, 0.03, true, 40);
      ring(p, neon(CY), pod.x, y + 0.11, pod.z, POD_R * 0.55, 0.02, true, 32);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.5;
        cyl(p, chrome, pod.x + Math.cos(a) * POD_R, y, pod.z + Math.sin(a) * POD_R, 0.035, 0.035, 2.85, 6);
      }
      const r = new THREE.Mesh(keep(new THREE.TorusGeometry(POD_R * 0.95, 0.05, 8, 48)), neon(VI));
      r.position.set(C.x + pod.x, y + 2.8, C.z + pod.z);
      r.rotation.x = Math.PI / 2;
      g.add(r);
      podRings.push(r);
      halo(pod.x, y + 0.2, pod.z, VI, 3);
      halo(pod.x, y + 2.8, pod.z, CY, 2.2);
    }
    // Haptic suits on the east wall: dark bodies traced in neon.
    const suitM = std("#15131c", 0.4, 0.3);
    for (let i = 0; i < 5; i++) {
      const sz = 2.2 + i * 2.2, sx = inner - 0.45;
      bx(p, black, sx + 0.2, y, sz, 0.3, 2.4, 1.6);
      bx(p, suitM, sx, y + 1.05, sz, 0.26, 0.62, 0.44);
      sph(p, suitM, sx, y + 1.58, sz, 0.16, 10);
      bx(p, suitM, sx, y + 0.3, sz - 0.12, 0.18, 0.75, 0.16);
      bx(p, suitM, sx, y + 0.3, sz + 0.12, 0.18, 0.75, 0.16);
      bx(p, suitM, sx, y + 0.8, sz - 0.32, 0.14, 0.58, 0.12);
      bx(p, suitM, sx, y + 0.8, sz + 0.32, 0.14, 0.58, 0.12);
      tube(p, i % 2 ? VI : CY, sx - 0.14, y + 0.4, sz, sx - 0.14, y + 1.35, sz, 0.025);
      tube(p, i % 2 ? VI : CY, sx - 0.14, y + 1.2, sz - 0.2, sx - 0.14, y + 1.2, sz + 0.2, 0.025);
      ring(p, neon(CY), sx - 0.1, y + 1.62, sz, 0.12, 0.012, false, 16);
      solidL(sx + 0.1, sz, 0.5, 1.6, y, y + 2.4);
    }
    floorRect(p, VI, VR.x0 + 0.4, VR.z0 + 0.4, VR.x1 - 0.4, VR.z1 - 0.4, top - 0.06, 0.04);
    sign(g, [{ text: "SUIT UP", color: VI }], (VR.x0 + VR.x1) / 2 - 1, y + 4.4, inner - 0.08, 4.4, 0.8, Math.PI);
    mushroom(p, 3.6, y, 12.0, 1.3, 0.5, VI);
    p.flush(g);
  }

  /* ================================================================== */
  /* Floor 2: the bar, the dance floor, the stage                        */
  /* ================================================================== */
  const clubNeon: THREE.MeshBasicMaterial[] = [];
  const beams: THREE.Mesh[] = [];
  let backdrop!: THREE.MeshBasicMaterial;
  let tiles!: THREE.InstancedMesh;
  const tileCenters: Array<{ x: number; z: number }> = [];
  const disco = new THREE.Group();
  {
    const F = floorByKey("club");
    const y = F.y, top = F.y + F.h - SLAB;
    const g = floors.club;
    const p = new Parts();
    bx(p, blackGloss, 0, y - 0.02, 0, inner * 2, 0.02, inner * 2);
    // Pulsing neon (its own materials, so the music can drive them).
    const pulseA = keep(new THREE.MeshBasicMaterial({ color: PK, toneMapped: false }));
    const pulseB = keep(new THREE.MeshBasicMaterial({ color: CY, toneMapped: false }));
    clubNeon.push(pulseA, pulseB);
    const ptube = (m: THREE.Material, ax: number, ay: number, az: number, bxx: number, by: number, bz: number, t = 0.045) => {
      const a = new THREE.Vector3(C.x + ax, ay, C.z + az), b = new THREE.Vector3(C.x + bxx, by, C.z + bz);
      const len = a.distanceTo(b);
      const gg = new THREE.BoxGeometry(t, t, len);
      gg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()));
      gg.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      p.add(m, gg);
    };
    // Walls: vertical stripes alternating, a ceiling grid of light.
    for (let k = -11; k <= 11; k += 2) {
      ptube(k % 4 === 1 || k % 4 === -3 ? pulseA : pulseB, k, y + 0.2, -inner + 0.03, k, top - 0.2, -inner + 0.03, 0.035);
      if (k < CORE.x0 - 0.5 || k > CORE.x1 + 0.5) ptube(k % 4 === 1 || k % 4 === -3 ? pulseB : pulseA, k, y + 0.2, inner - 0.03, k, top - 0.2, inner - 0.03, 0.035);
    }
    for (let k = -11; k <= 11; k += 3) {
      ptube(pulseA, -inner + 0.2, top - 0.04, k, inner - 0.2, top - 0.04, k, 0.03);
      ptube(pulseB, k, top - 0.04, -inner + 0.2, k, top - 0.04, inner - 0.2, 0.03);
    }
    // The bar: black counter with a pink lip of light, the back bar of glowing bottles.
    const bx0 = BAR.x - BAR.depth;
    bx(p, graphite, (bx0 + BAR.x) / 2, y, (BAR.z0 + BAR.z1) / 2, BAR.depth, BAR.h, BAR.z1 - BAR.z0);
    bx(p, blackGloss, (bx0 + BAR.x) / 2 + 0.05, y + BAR.h, (BAR.z0 + BAR.z1) / 2, BAR.depth + 0.25, 0.06, BAR.z1 - BAR.z0 + 0.1);
    ptube(pulseA, BAR.x + 0.02, y + BAR.h - 0.08, BAR.z0, BAR.x + 0.02, y + BAR.h - 0.08, BAR.z1, 0.05);
    tube(p, CY, BAR.x + 0.02, y + 0.12, BAR.z0, BAR.x + 0.02, y + 0.12, BAR.z1, 0.04);
    solidL((bx0 + BAR.x) / 2, (BAR.z0 + BAR.z1) / 2, BAR.depth, BAR.z1 - BAR.z0, y, y + BAR.h + 0.05);
    // Back bar shelves and bottles.
    const bottleColors = [AM, LM, PK, CY, GD, VI, OR];
    const br = rng(17);
    for (let s = 0; s < 3; s++) {
      const sy = y + 1.25 + s * 0.6;
      bx(p, black, -inner + 0.22, sy, (BAR.z0 + BAR.z1) / 2, 0.4, 0.04, BAR.z1 - BAR.z0);
      tube(p, AM, -inner + 0.42, sy - 0.02, BAR.z0, -inner + 0.42, sy - 0.02, BAR.z1, 0.02);
      for (let zz = BAR.z0 + 0.3; zz < BAR.z1 - 0.2; zz += 0.34 + br() * 0.2) {
        const c = bottleColors[Math.floor(br() * bottleColors.length)];
        const h = 0.26 + br() * 0.16;
        cyl(p, neon(c), -inner + 0.22, sy + 0.04, zz, 0.045, 0.06, h, 8);
        cyl(p, black, -inner + 0.22, sy + 0.04 + h, zz, 0.02, 0.03, 0.08, 6);
      }
    }
    bx(p, mirror, -inner + 0.03, y + 1.2, (BAR.z0 + BAR.z1) / 2, 0.02, 1.9, BAR.z1 - BAR.z0);
    sign(g, [{ text: "THE BAR", color: PK }], -inner + 0.06, y + 4.2, (BAR.z0 + BAR.z1) / 2, 6, 1.4, Math.PI / 2);
    sign(g, [{ text: "no bad vibes", color: CY }], -inner + 0.06, y + 5.3, (BAR.z0 + BAR.z1) / 2, 5, 0.7, Math.PI / 2);
    // Taps where you order.
    for (let k = -1; k <= 1; k++) {
      cyl(p, chrome, BAR.x - 0.3, y + BAR.h + 0.06, ORDER.z + k * 0.25, 0.025, 0.03, 0.42, 8);
      sph(p, neon([AM, PK, LM][k + 1]), BAR.x - 0.3, y + BAR.h + 0.52, ORDER.z + k * 0.25, 0.045, 8);
    }
    floorRect(p, AM, ORDER.x - 0.5, ORDER.z - 0.6, ORDER.x + 0.5, ORDER.z + 0.6, y + 0.012, 0.035);
    // Stools.
    for (const zz of STOOLS) {
      cyl(p, chrome, STOOL_X, y, zz, 0.2, 0.24, 0.04, 12);
      cyl(p, chrome, STOOL_X, y + 0.04, zz, 0.035, 0.035, 0.68, 8);
      cyl(p, leather, STOOL_X, y + 0.72, zz, 0.2, 0.2, 0.08, 14);
      ring(p, neon(PK), STOOL_X, y + 0.3, zz, 0.16, 0.012, true, 16);
      benches.push({ x: C.x + STOOL_X, z: C.z + zz, top: y + 0.8, yaw: -Math.PI / 2, half: 0.05, depth: 0.2, backless: true });
    }
    // Lanterns over the bar.
    for (let zz = BAR.z0 + 1; zz < BAR.z1; zz += 2.5) lantern(p, BAR.x - 0.3, y + 3.2, zz, top, [PK, AM, CY][Math.round(zz) % 3 < 0 ? 0 : Math.round(zz) % 3], 0.22);
    // The dance floor: a grid of tiles the music lights.
    const nx = Math.round((DANCE.x1 - DANCE.x0) / DANCE.tile), nz = Math.round((DANCE.z1 - DANCE.z0) / DANCE.tile);
    const tg = keep(new THREE.BoxGeometry(DANCE.tile * 0.94, 0.04, DANCE.tile * 0.94));
    const tm = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }));
    tiles = new THREE.InstancedMesh(tg, tm, nx * nz);
    const mtx = new THREE.Matrix4();
    let i = 0;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const lx = DANCE.x0 + (a + 0.5) * DANCE.tile, lz = DANCE.z0 + (b + 0.5) * DANCE.tile;
      mtx.makeTranslation(C.x + lx, y + 0.01, C.z + lz);
      tiles.setMatrixAt(i, mtx);
      tiles.setColorAt(i, new THREE.Color("#120818"));
      tileCenters.push({ x: lx, z: lz });
      i++;
    }
    tiles.computeBoundingSphere();
    g.add(tiles);
    floorRect(p, CY, DANCE.x0 - 0.1, DANCE.z0 - 0.1, DANCE.x1 + 0.1, DANCE.z1 + 0.1, y + 0.04, 0.05);
    // Disco ball over the floor.
    const db = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.55, 1)), std("#d8dce6", 0.08, 1.0, { flatShading: true, emissive: new THREE.Color("#30303a"), emissiveIntensity: 0.8 }));
    disco.add(db);
    const sparkleGeo = keep(new THREE.BufferGeometry());
    const sr = rng(23);
    const spos: number[] = [];
    for (let k = 0; k < (low ? 60 : 140); k++) {
      const u = sr() * Math.PI * 2, v = Math.acos(2 * sr() - 1), rr = 4 + sr() * 7;
      spos.push(Math.sin(v) * Math.cos(u) * rr, -Math.abs(Math.cos(v)) * rr * 0.6, Math.sin(v) * Math.sin(u) * rr);
    }
    sparkleGeo.setAttribute("position", new THREE.Float32BufferAttribute(spos, 3));
    const sparkles = new THREE.Points(sparkleGeo, keep(new THREE.PointsMaterial({ size: 0.16, map: glow, color: "#e8f4ff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    disco.add(sparkles);
    disco.position.set(C.x + (DANCE.x0 + DANCE.x1) / 2, top - 1.1, C.z + (DANCE.z0 + DANCE.z1) / 2);
    tube(p, "#333338", (DANCE.x0 + DANCE.x1) / 2, top - 0.6, (DANCE.z0 + DANCE.z1) / 2, (DANCE.x0 + DANCE.x1) / 2, top, (DANCE.z0 + DANCE.z1) / 2, 0.02);
    g.add(disco);
    // The stage: black deck, neon edge, four steps, a truss of lights, an LED wall behind.
    const S = STAGE;
    bx(p, black, (S.x0 + S.x1) / 2, y, (S.z0 + S.z1) / 2, S.x1 - S.x0, S.h, S.z1 - S.z0);
    solidL((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2, S.x1 - S.x0, S.z1 - S.z0, y, y + S.h);
    ptube(pulseA, S.x0 - 0.02, y + S.h - 0.03, S.z0, S.x0 - 0.02, y + S.h - 0.03, S.z1, 0.05);
    ptube(pulseB, S.x0 - 0.02, y + 0.1, S.z0, S.x0 - 0.02, y + 0.1, S.z1, 0.04);
    for (let k = 0; k < 4; k++) {
      const sx = S.x0 - 0.3 - (3 - k) * 0.3;
      const hgt = (k + 1) * (S.h / 4);
      bx(p, graphite, sx + 0.15, y, (STAGE_STEPS.z0 + STAGE_STEPS.z1) / 2, 0.3 + (3 - k) * 0, hgt, STAGE_STEPS.z1 - STAGE_STEPS.z0);
      tube(p, CY, sx, y + hgt + 0.005, STAGE_STEPS.z0, sx, y + hgt + 0.005, STAGE_STEPS.z1, 0.025);
      solidL(sx + 0.15, (STAGE_STEPS.z0 + STAGE_STEPS.z1) / 2, 0.3, STAGE_STEPS.z1 - STAGE_STEPS.z0, y, y + hgt);
    }
    // LED wall behind the band.
    const bdTex = (() => {
      const { c, x } = canvas(512, 256);
      x.fillStyle = "#000"; x.fillRect(0, 0, 512, 256);
      for (let k = 0; k < 40; k++) {
        const w = 6 + (k % 5) * 3;
        x.fillStyle = `rgba(255,255,255,${0.25 + (k % 3) * 0.25})`;
        x.fillRect(k * 13, 0, w, 256);
      }
      const gr = x.createRadialGradient(256, 128, 10, 256, 128, 260);
      gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(0,0,0,0.6)");
      x.globalCompositeOperation = "multiply";
      x.fillStyle = gr; x.fillRect(0, 0, 512, 256);
      return keepTex(tex(c, false));
    })();
    backdrop = keep(new THREE.MeshBasicMaterial({ map: bdTex, color: PK, toneMapped: false }));
    panel(g, backdrop, inner - 0.06, y + S.h + 2.6, (S.z0 + S.z1) / 2, S.z1 - S.z0 - 1, 4.4, -Math.PI / 2);
    sign(g, [{ text: "LIVE TONIGHT", color: CY, size: 0.6 }, { text: "THE NIGHT SHIFT", color: PK, size: 1 }], inner - 0.08, top - 0.85, (S.z0 + S.z1) / 2, 7, 1.3, -Math.PI / 2);
    // Truss and beams.
    bx(p, graphite, (S.x0 + S.x1) / 2, top - 0.35, S.z0 + 0.3, S.x1 - S.x0, 0.22, 0.22);
    bx(p, graphite, (S.x0 + S.x1) / 2, top - 0.35, S.z1 - 0.3, S.x1 - S.x0, 0.22, 0.22);
    bx(p, graphite, S.x0 + 0.3, top - 0.35, (S.z0 + S.z1) / 2, 0.22, 0.22, S.z1 - S.z0);
    const beamGeo = keep(new THREE.ConeGeometry(1.4, top - y - S.h - 0.4, 18, 1, true));
    beamGeo.translate(0, -(top - y - S.h - 0.4) / 2, 0);
    for (let k = 0; k < 6; k++) {
      const m = keep(new THREE.MeshBasicMaterial({ color: k % 2 ? PK : CY, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      const beam = new THREE.Mesh(beamGeo, m);
      beam.position.set(C.x + S.x0 + 0.3, top - 0.45, C.z + S.z0 + 1.5 + k * 2.4);
      beam.userData.baseZ = beam.position.z;
      g.add(beam);
      beams.push(beam);
      sph(p, neon(WH), S.x0 + 0.3, top - 0.5, S.z0 + 1.5 + k * 2.4, 0.12, 8);
    }
    // Speaker stacks.
    for (const zz of [S.z0 - 0.7, S.z1 + 0.7]) {
      bx(p, black, S.x1 - 1.2, y, zz, 1.0, 2.6, 1.0);
      for (let k = 0; k < 3; k++) ring(p, neon(k === 1 ? PK : CY), S.x1 - 1.71, y + 0.5 + k * 0.8, zz, 0.3, 0.02, false, 24);
      solidL(S.x1 - 1.2, zz, 1.0, 1.0, y, y + 2.6);
    }
    // DJ booth on the north wall.
    bx(p, graphite, DJ.x, y, DJ.z, 2.8, 1.1, 0.9);
    bx(p, blackGloss, DJ.x, y + 1.1, DJ.z, 3.0, 0.05, 1.0);
    for (const dx of [-0.75, 0.75]) {
      cyl(p, black, DJ.x + dx, y + 1.15, DJ.z, 0.28, 0.28, 0.04, 20);
      ring(p, neon(CY), DJ.x + dx, y + 1.2, DJ.z, 0.26, 0.012, true, 24);
    }
    ptube(pulseA, DJ.x - 1.4, y + 0.55, DJ.z + 0.46, DJ.x + 1.4, y + 0.55, DJ.z + 0.46, 0.06);
    sign(g, [{ text: "DJ", color: CY }], DJ.x, y + 0.6, DJ.z + 0.47, 1.0, 0.5, 0);
    solidL(DJ.x, DJ.z, 2.8, 0.9, y, y + 1.15);
    // Booths along the south wall.
    for (const bxp of BOOTHS) {
      bx(p, leather, bxp, y, BOOTH_Z + 1.05, 2.6, 0.46, 0.7);
      bx(p, leather, bxp, y, BOOTH_Z + 1.5, 2.6, 1.15, 0.2);
      bx(p, blackGloss, bxp, y, BOOTH_Z - 0.2, 1.4, 0.74, 0.8);
      tube(p, PK, bxp - 1.3, y + 1.18, BOOTH_Z + 1.4, bxp + 1.3, y + 1.18, BOOTH_Z + 1.4, 0.03);
      solidL(bxp, BOOTH_Z - 0.2, 1.4, 0.8, y, y + 0.74);
      benches.push({ x: C.x + bxp, z: C.z + BOOTH_Z + 1.05, top: y + 0.46, yaw: Math.PI, half: 1.1, depth: 0.35, sitOffset: 0.1 });
      lantern(p, bxp, y + 2.4, BOOTH_Z - 0.2, top, [AM, PK, VI][(bxp + 12) % 3 | 0], 0.25);
    }
    // Mushrooms either end of the bar and by the booths.
    mushroom(p, -11.6, y, -11.6, 2.2, 0.9, PK);
    mushroom(p, -11.6, y, 6.4, 1.8, 0.7, CY);
    mushroom(p, 2.6, y, 11.6, 2.4, 1.0, VI);
    mushroom(p, 4.6, y, -11.4, 1.6, 0.6, LM);
    p.flush(g);
  }

  /* ================================================================== */
  /* Floor 3: Iron Temple                                                */
  /* ================================================================== */
  const gym: Record<string, GymGear> = {};
  const belts: THREE.Texture[] = [];
  {
    const F = floorByKey("gym");
    const y = F.y, top = F.y + F.h - SLAB;
    const g = floors.gym;
    const p = new Parts();
    bx(p, rubber, 0, y - 0.02, 0, inner * 2, 0.02, inner * 2);
    // Amber lane lines on the rubber, and the ceiling grid.
    for (let k = -10; k <= 10; k += 4) tube(p, AM, k, y + 0.005, -inner + 0.5, k, y + 0.005, inner - 0.5, 0.03);
    for (let k = -10; k <= 10; k += 5) tube(p, AM, -inner + 0.2, top - 0.04, k, inner - 0.2, top - 0.04, k, 0.035);
    // Mirror wall on the north side, edged in warm light.
    bx(p, mirror, 0, y + 0.3, -inner + 0.03, inner * 2 - 1, 2.6, 0.02);
    tube(p, WH, -inner + 0.5, y + 0.28, -inner + 0.06, inner - 0.5, y + 0.28, -inner + 0.06, 0.035);
    tube(p, WH, -inner + 0.5, y + 2.92, -inner + 0.06, inner - 0.5, y + 2.92, -inner + 0.06, 0.035);
    sign(g, [{ text: "IRON TEMPLE", color: AM }], 0, y + 3.8, -inner + 0.07, 9, 1.4, 0);
    sign(g, [{ text: "ONE MORE REP", color: OR }], inner - 0.07, y + 3.6, 7.4, 5, 0.8, -Math.PI / 2);
    sign(g, [{ text: "STAY HUNGRY", color: PK }], -inner + 0.07, y + 3.6, 7.4, 5, 0.8, Math.PI / 2);
    const plateM = plate;
    const barbell = (): THREE.Group => {
      const b = new THREE.Group();
      const bar = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.018, 0.018, 2.1, 8)), chrome);
      bar.rotation.z = Math.PI / 2;
      b.add(bar);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const pl = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.23 - k * 0.05, 0.23 - k * 0.05, 0.05, 20)), plateM);
          pl.rotation.z = Math.PI / 2;
          pl.position.x = s * (0.72 + k * 0.06);
          b.add(pl);
        }
        const rimG = new THREE.Mesh(keep(new THREE.TorusGeometry(0.23, 0.008, 6, 24)), neon(AM));
        rimG.rotation.y = Math.PI / 2;
        rimG.position.x = s * 0.75;
        b.add(rimG);
      }
      return b;
    };
    const dumbbell = (): THREE.Group => {
      const d = new THREE.Group();
      const h = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 6)), chrome);
      h.rotation.z = Math.PI / 2;
      d.add(h);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10)), plateM);
        w.rotation.z = Math.PI / 2;
        w.position.x = s * 0.14;
        d.add(w);
      }
      return d;
    };
    for (const st of GYM) {
      const at = W(st.x, st.z);
      if (st.lift === "squat") {
        // A rack: four posts, two J-hooks, safety bars, plates on pegs.
        for (const dx of [-0.65, 0.65]) for (const dz of [-0.4, 0.4]) bx(p, black, st.x + dx, y, st.z + dz, 0.09, 2.4, 0.09);
        for (const dx of [-0.65, 0.65]) {
          bx(p, black, st.x + dx, y + 2.35, st.z, 0.09, 0.09, 0.9);
          bx(p, chrome, st.x + dx, y + 0.7, st.z, 0.06, 0.06, 0.9);
          tube(p, AM, st.x + dx, y + 0.05, st.z - 0.45, st.x + dx, y + 2.3, st.z - 0.45, 0.025);
        }
        bx(p, black, st.x, y + 2.35, st.z - 0.4, 1.4, 0.09, 0.09);
        bx(p, black, st.x, y + 2.35, st.z + 0.4, 1.4, 0.09, 0.09);
        floorRect(p, AM, st.x - 1.0, st.z - 0.8, st.x + 1.0, st.z + 0.8, y + 0.01, 0.03);
        for (const dx of [-0.85, 0.85]) {
          solidL(st.x + dx, st.z - 0.4, 0.12, 0.12, y, y + 2.4);
          solidL(st.x + dx, st.z + 0.4, 0.12, 0.12, y, y + 2.4);
        }
        const bb = barbell();
        const rest = new THREE.Vector3(at.x, y + 1.45, at.z + 0.35);
        bb.position.copy(rest);
        g.add(bb);
        gym[st.id] = { objs: [bb], rest: [rest] };
      } else if (st.lift === "press") {
        bx(p, woodDark, st.x, y, st.z, 2.4, 0.04, 2.0);
        floorRect(p, OR, st.x - 1.2, st.z - 1.0, st.x + 1.2, st.z + 1.0, y + 0.045, 0.035);
        for (const dx of [-0.75, 0.75]) {
          bx(p, black, st.x + dx, y, st.z + 0.9, 0.1, 1.35, 0.1);
          solidL(st.x + dx, st.z + 0.9, 0.12, 0.12, y, y + 1.35);
        }
        const bb = barbell();
        const rest = new THREE.Vector3(at.x, y + 1.4, at.z + 0.9);
        bb.position.copy(rest);
        g.add(bb);
        gym[st.id] = { objs: [bb], rest: [rest] };
      } else if (st.lift === "curl") {
        const pair = [dumbbell(), dumbbell()];
        const rest = [new THREE.Vector3(at.x - 1.25, y + 0.95, at.z - 0.18), new THREE.Vector3(at.x - 1.25, y + 0.95, at.z + 0.18)];
        pair.forEach((d, k) => { d.position.copy(rest[k]); d.rotation.y = Math.PI / 2; g.add(d); });
        gym[st.id] = { objs: pair, rest };
      } else {
        // Treadmill: deck along x (you run toward +x, the windows), console at the far end.
        const beltTex = (() => {
          const { c, x } = canvas(64, 64);
          x.fillStyle = "#0b0b0d"; x.fillRect(0, 0, 64, 64);
          x.fillStyle = "#26262e"; for (let k = 0; k < 8; k++) x.fillRect(k * 8, 0, 2, 64);
          const t = keepTex(tex(c, true));
          t.repeat.set(4, 1);
          return t;
        })();
        belts.push(beltTex);
        bx(p, graphite, st.x, y, st.z, 2.0, 0.16, 0.9);
        const belt = new THREE.PlaneGeometry(1.8, 0.62);
        belt.rotateX(-Math.PI / 2);
        belt.translate(at.x, y + 0.17, at.z);
        p.add(keep(new THREE.MeshBasicMaterial({ map: beltTex })), belt);
        for (const dz of [-0.42, 0.42]) {
          bx(p, chrome, st.x + 0.9, y + 0.16, st.z + dz, 0.06, 1.1, 0.06);
          bx(p, chrome, st.x + 0.4, y + 1.0, st.z + dz, 1.0, 0.05, 0.05);
        }
        bx(p, black, st.x + 0.95, y + 1.18, st.z, 0.2, 0.4, 0.84);
        const screen = new THREE.PlaneGeometry(0.7, 0.3);
        screen.rotateY(-Math.PI / 2);
        screen.translate(at.x + 0.84, y + 1.4, at.z);
        p.add(neon("#13304a"), screen);
        tube(p, AM, st.x - 1.0, y + 0.08, st.z - 0.46, st.x + 1.0, y + 0.08, st.z - 0.46, 0.025);
        tube(p, AM, st.x - 1.0, y + 0.08, st.z + 0.46, st.x + 1.0, y + 0.08, st.z + 0.46, 0.025);
        solidL(st.x + 0.95, st.z, 0.25, 0.9, y, y + 1.4);
        gym[st.id] = { objs: [], rest: [] };
      }
    }
    // The dumbbell rack along the west wall.
    bx(p, black, -inner + 0.5, y, 0.2, 0.6, 0.8, 7.6);
    for (let k = 0; k < 12; k++) {
      const zz = -3.4 + k * 0.62;
      const d = 0.05 + (k % 6) * 0.008;
      for (const s of [-1, 1]) {
        const gg = new THREE.CylinderGeometry(d, d, 0.08, 10);
        gg.rotateZ(Math.PI / 2);
        gg.translate(C.x - inner + 0.5 + s * 0.14, y + 0.86, C.z + zz);
        p.add(plate, gg);
      }
    }
    tube(p, AM, -inner + 0.82, y + 0.4, -3.6, -inner + 0.82, y + 0.4, 4.0, 0.03);
    solidL(-inner + 0.5, 0.2, 0.6, 7.6, y, y + 0.9);
    // Weight benches, a cable tower, a row of kettlebells, plates on a tree: set dressing.
    for (const [bxp, bz] of [[-2.5, 1.5], [1.5, 1.5], [-2.5, 5.5]] as const) {
      bx(p, leatherBlack, bxp, y + 0.35, bz, 0.35, 0.1, 1.3);
      bx(p, chrome, bxp, y, bz - 0.5, 0.06, 0.35, 0.06);
      bx(p, chrome, bxp, y, bz + 0.5, 0.06, 0.35, 0.06);
      bx(p, black, bxp, y, bz - 0.7, 0.08, 1.2, 0.08);
      bx(p, black, bxp, y, bz - 0.7, 1.1, 0.06, 0.06);
      solidL(bxp, bz, 0.4, 1.3, y, y + 0.45);
    }
    for (let k = 0; k < 6; k++) {
      sph(p, plate, 2.0 + k * 0.5, y + 0.14, 10.8, 0.14 + k * 0.012, 10);
      ring(p, neon(OR), 2.0 + k * 0.5, y + 0.34 + k * 0.012, 10.8, 0.06, 0.012, false, 12);
    }
    bx(p, black, -6.5, y, 11.8, 1.6, 3.4, 0.8);
    tube(p, AM, -7.3, y + 0.1, 11.38, -7.3, y + 3.3, 11.38, 0.03);
    tube(p, AM, -5.7, y + 0.1, 11.38, -5.7, y + 3.3, 11.38, 0.03);
    solidL(-6.5, 11.8, 1.6, 0.8, y, y + 3.4);
    // The punching bag on a chain.
    tube(p, "#333338", BAG.x, y + 2.25, BAG.z, BAG.x, top, BAG.z, 0.02);
    cyl(p, leather, BAG.x, y + 0.9, BAG.z, 0.3, 0.3, 1.35, 16);
    ring(p, neon(PK), BAG.x, y + 1.6, BAG.z, 0.31, 0.015, true, 24);
    solidL(BAG.x, BAG.z, 0.6, 0.6, y, y + 2.2);
    // Mushrooms and lanterns: the warm corner.
    mushroom(p, -11.4, y, 11.4, 1.8, 0.7, AM);
    mushroom(p, 11.4, y, -11.4, 1.6, 0.6, OR);
    for (let k = -8; k <= 8; k += 4) lantern(p, k, y + 3.6, 2.5, top, AM, 0.2);
    p.flush(g);
  }

  /* ================================================================== */
  /* Floor 4: the game room                                              */
  /* ================================================================== */
  {
    const F = floorByKey("games");
    const y = F.y, top = F.y + F.h - SLAB;
    const g = floors.games;
    const p = new Parts();
    // Carpet: the arcade kind, black with neon squiggles.
    const cp = (() => {
      const { c, x } = canvas(256, 256);
      const r = rng(41);
      x.fillStyle = "#0a0712"; x.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 40; k++) {
        x.strokeStyle = ["#53f3ff", "#ff4fd8", "#7cff6b", "#ffb547"][k % 4];
        x.globalAlpha = 0.55;
        x.lineWidth = 3;
        x.beginPath();
        const sx = r() * 256, sy = r() * 256;
        x.moveTo(sx, sy);
        x.bezierCurveTo(sx + r() * 40 - 20, sy + r() * 40 - 20, sx + r() * 40 - 20, sy + r() * 40 - 20, sx + r() * 50 - 25, sy + r() * 50 - 25);
        x.stroke();
        if (k % 3 === 0) { x.beginPath(); x.arc(r() * 256, r() * 256, 4 + r() * 6, 0, Math.PI * 2); x.stroke(); }
      }
      x.globalAlpha = 1;
      return keepTex(tex(c, true));
    })();
    cp.repeat.set(7, 7);
    const fl = new THREE.PlaneGeometry(inner * 2, inner * 2);
    fl.rotateX(-Math.PI / 2);
    fl.translate(C.x, y + 0.005, C.z);
    p.add(keep(new THREE.MeshBasicMaterial({ map: cp, color: "#9a9ab0" })), fl);
    floorRect(p, LM, -inner + 0.1, -inner + 0.1, inner - 0.1, inner - 0.1, top - 0.05, 0.04);
    sign(g, [{ text: "GAME ROOM", color: LM }], 0, y + 3.5, -inner + 0.07, 8, 1.4, 0);
    // Pool tables, each under a row of three hanging lanterns.
    for (const t of POOL_TABLES) {
      bx(p, woodDark, t.x, y + 0.55, t.z, POOL.w + 0.3, 0.25, POOL.l + 0.3);
      const top2 = new THREE.BoxGeometry(POOL.w, 0.02, POOL.l);
      top2.translate(C.x + t.x, y + POOL.h, C.z + t.z);
      p.add(felt, top2);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) bx(p, woodDark, t.x + dx * (POOL.w / 2), y, t.z + dz * (POOL.l / 2), 0.16, 0.56, 0.16);
      floorRect(p, LM, t.x - POOL.w / 2 - 0.16, t.z - POOL.l / 2 - 0.16, t.x + POOL.w / 2 + 0.16, t.z + POOL.l / 2 + 0.16, y + POOL.h + 0.012, 0.02);
      const ballC = ["#f5d000", "#1a3fd6", "#d61a1a", "#6a1ad6", "#ff7a00", "#0e8a3a", "#7a1010", "#111111", "#f5d000", "#1a3fd6"];
      let k = 0;
      for (let row = 0; row < 4; row++) for (let col = 0; col <= row; col++) {
        if (k >= ballC.length) break;
        sph(p, std(ballC[k], 0.2, 0.1), t.x + (col - row / 2) * 0.06, y + POOL.h + 0.03, t.z - 0.6 - row * 0.052, 0.028, 8);
        k++;
      }
      sph(p, std("#f4f0e6", 0.2, 0.1), t.x, y + POOL.h + 0.03, t.z + 0.7, 0.028, 8);
      for (let k2 = -1; k2 <= 1; k2++) lantern(p, t.x, y + 2.0, t.z + k2 * 0.9, top, LM, 0.2);
      solidL(t.x, t.z, POOL.w + 0.3, POOL.l + 0.3, y, y + POOL.h + 0.05);
    }
    // Cue rack on the west wall.
    bx(p, woodDark, -inner + 0.06, y + 0.8, -1.7, 0.06, 1.8, 1.6);
    for (let k = 0; k < 6; k++) tube(p, "#c49a6c", -inner + 0.12, y + 0.4, -2.3 + k * 0.24, -inner + 0.12, y + 1.8, -2.3 + k * 0.24, 0.025);
    // Ping pong tables.
    for (const t of PONG_TABLES) {
      const top2 = new THREE.BoxGeometry(PONG.l, 0.04, PONG.w);
      top2.translate(C.x + t.x, y + PONG.h - 0.02, C.z + t.z);
      p.add(pongTop, top2);
      tube(p, WH, t.x - PONG.l / 2, y + PONG.h + 0.002, t.z, t.x + PONG.l / 2, y + PONG.h + 0.002, t.z, 0.012);
      floorRect(p, WH, t.x - PONG.l / 2, t.z - PONG.w / 2, t.x + PONG.l / 2, t.z + PONG.w / 2, y + PONG.h + 0.002, 0.02);
      bx(p, std("#e8e8ee", 0.6, 0, { transparent: true, opacity: 0.55 }), t.x, y + PONG.h, t.z, 0.01, 0.15, PONG.w + 0.2);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) bx(p, chrome, t.x + dx * (PONG.l / 2 - 0.2), y, t.z + dz * (PONG.w / 2 - 0.15), 0.05, PONG.h - 0.04, 0.05);
      floorRect(p, CY, t.x - PONG.l / 2 - 1.4, t.z - PONG.w / 2 - 0.5, t.x + PONG.l / 2 + 1.4, t.z + PONG.w / 2 + 0.5, y + 0.012, 0.035);
      solidL(t.x, t.z, PONG.l, PONG.w, y, y + PONG.h);
      lantern(p, t.x - 0.7, y + 2.6, t.z, top, CY, 0.24);
      lantern(p, t.x + 0.7, y + 2.6, t.z, top, PK, 0.24);
    }
    // The lounge: a long couch, a low table, a TV wall, two arcade cabinets.
    bx(p, leatherBlack, -1.2, y, 11.6, 5.0, 0.44, 0.9);
    bx(p, leatherBlack, -1.2, y, 12.2, 5.0, 1.0, 0.25);
    tube(p, LM, -3.7, y + 1.02, 12.15, 1.3, y + 1.02, 12.15, 0.03);
    benches.push({ x: C.x - 1.2, z: C.z + 11.6, top: y + 0.44, yaw: Math.PI, half: 2.2, depth: 0.45, sitOffset: 0.12 });
    bx(p, blackGloss, -1.2, y, 9.8, 2.4, 0.38, 1.0);
    solidL(-1.2, 9.8, 2.4, 1.0, y, y + 0.4);
    for (const [ax, c] of [[-10.6, PK], [-8.8, CY]] as const) {
      bx(p, black, ax, y, 11.9, 1.0, 1.9, 0.9);
      const scr = new THREE.PlaneGeometry(0.75, 0.6);
      scr.rotateX(-0.25);
      scr.translate(C.x + ax, y + 1.35, C.z + 11.43);
      scr.rotateY(0);
      p.add(neon(c === PK ? "#3a0a3a" : "#0a2a3a"), scr);
      tube(p, c, ax - 0.5, y + 1.9, 11.44, ax + 0.5, y + 1.9, 11.44, 0.05);
      tube(p, c, ax - 0.5, y, 11.44, ax - 0.5, y + 1.9, 11.44, 0.03);
      tube(p, c, ax + 0.5, y, 11.44, ax + 0.5, y + 1.9, 11.44, 0.03);
      solidL(ax, 11.9, 1.0, 0.9, y, y + 1.9);
    }
    // Dartboard on the east wall.
    const dart = new THREE.CircleGeometry(0.4, 24);
    dart.rotateY(-Math.PI / 2);
    dart.translate(C.x + inner - 0.05, y + 1.75, C.z + 9.5);
    p.add(std("#1a1a1a", 0.8), dart);
    ring(p, neon(PK), inner - 0.06, y + 1.75, 9.5, 0.4, 0.015, false, 32);
    ring(p, neon(LM), inner - 0.06, y + 1.75, 9.5, 0.22, 0.012, false, 24);
    sph(p, neon(PK), inner - 0.06, y + 1.75, 9.5, 0.03, 6);
    mushroom(p, -11.4, y, -11.4, 2.0, 0.8, LM);
    mushroom(p, 11.4, y, 11.4, 1.8, 0.7, PK);
    mushroom(p, 1.6, y, -11.6, 1.2, 0.45, CY);
    p.flush(g);
  }

  /* ================================================================== */
  /* The roof: the courts                                                */
  /* ================================================================== */
  const ballTex = keepTex(ballTexture());
  const ballMat = keep(new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.6, emissive: new THREE.Color("#4a1a06"), emissiveIntensity: 0.4 }));
  {
    const y = ROOF_Y;
    const g = floors.roof;
    const p = new Parts();
    bx(p, courtMat, 0, y - 0.02, 0, inner * 2, 0.02, inner * 2);
    const L = y + 0.012;
    // Main court lines.
    floorRect(p, CY, COURT.x0, COURT.z0, COURT.x1, COURT.z1, L, 0.07);
    tube(p, CY, 0, L, COURT.z0, 0, L, COURT.z1, 0.06);
    ring(p, neon(CY), 0, L, COURT_CZ, 1.8, 0.03);
    ring(p, neon(PK), 0, L, COURT_CZ, 0.6, 0.03);
    for (const [hx, s] of [[HOOP_E.x, 1], [HOOP_W.x, -1]] as const) {
      // The paint, the free throw circle, the three-point arc.
      const kx0 = s > 0 ? hx - 4.2 : hx - 1.6, kx1 = s > 0 ? hx + 1.6 : hx + 4.2;
      const pg = new THREE.PlaneGeometry(Math.abs(kx1 - kx0), 4.9);
      pg.rotateX(-Math.PI / 2);
      pg.translate(C.x + (kx0 + kx1) / 2, L - 0.004, C.z + COURT_CZ);
      p.add(paintMat, pg);
      floorRect(p, PK, Math.min(kx0, kx1), COURT_CZ - 2.45, Math.max(kx0, kx1), COURT_CZ + 2.45, L, 0.05);
      const ftx = s > 0 ? hx - 4.2 : hx + 4.2;
      floorArc(p, PK, ftx, COURT_CZ, 1.8, s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2, L, 0.05);
      floorArc(p, CY, hx, COURT_CZ, 6.4, s > 0 ? Math.PI * 0.55 : -Math.PI * 0.45, s > 0 ? Math.PI * 1.45 : Math.PI * 0.45, L, 0.06);
    }
    // Half court lines.
    const H = HALF_COURT;
    floorRect(p, OR, H.x0, H.z0, H.x1, H.z1, L, 0.06);
    floorRect(p, PK, HOOP_H.x - 2.45, HOOP_H.z - 4.2, HOOP_H.x + 2.45, H.z1, L, 0.05);
    floorArc(p, OR, HOOP_H.x, HOOP_H.z, 4.2, Math.PI * 1.05, Math.PI * 1.95, L, 0.06);
    // Hoops.
    const hoop = (hx: number, hz: number, dirX: number, dirZ: number) => {
      // Pole behind the baseline, an arm out to the backboard.
      const px = hx + dirX * 1.6, pz = hz + dirZ * 1.6;
      cyl(p, black, px, y, pz, 0.12, 0.14, RIM_Y + 1.1, 10);
      tube(p, "#2a2a32", px, y + RIM_Y + 0.6, pz, hx + dirX * 0.4, y + RIM_Y + 0.6, hz + dirZ * 0.4, 0.1);
      const bw = 1.8, bh = 1.05;
      const bgx = hx + dirX * 0.38, bgz = hz + dirZ * 0.38;
      const ry = Math.atan2(dirX, dirZ);
      bx(p, glassDark, bgx, y + RIM_Y - 0.15, bgz, dirX ? 0.04 : bw, bh, dirX ? bw : 0.04);
      // The board's neon edge and the square.
      const ox = dirX ? 0 : bw / 2, oz = dirX ? bw / 2 : 0;
      tube(p, CY, bgx - ox, y + RIM_Y - 0.15, bgz - oz, bgx + ox, y + RIM_Y - 0.15, bgz + oz, 0.03);
      tube(p, CY, bgx - ox, y + RIM_Y + 0.9, bgz - oz, bgx + ox, y + RIM_Y + 0.9, bgz + oz, 0.03);
      tube(p, CY, bgx - ox, y + RIM_Y - 0.15, bgz - oz, bgx - ox, y + RIM_Y + 0.9, bgz - oz, 0.03);
      tube(p, CY, bgx + ox, y + RIM_Y - 0.15, bgz + oz, bgx + ox, y + RIM_Y + 0.9, bgz + oz, 0.03);
      const sx = dirX ? 0 : 0.3, sz = dirX ? 0.3 : 0;
      tube(p, OR, bgx - dirX * 0.03 - sx, y + RIM_Y + 0.05, bgz - dirZ * 0.03 - sz, bgx - dirX * 0.03 + sx, y + RIM_Y + 0.05, bgz - dirZ * 0.03 + sz, 0.025);
      tube(p, OR, bgx - dirX * 0.03 - sx, y + RIM_Y + 0.5, bgz - dirZ * 0.03 - sz, bgx - dirX * 0.03 + sx, y + RIM_Y + 0.5, bgz - dirZ * 0.03 + sz, 0.025);
      ring(p, neon(OR), hx, y + RIM_Y, hz, RIM_R, 0.018, true, 28);
      // The net: a short open cone of white strands.
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        tube(p, "#e8e8f0", hx + Math.cos(a) * RIM_R, y + RIM_Y, hz + Math.sin(a) * RIM_R, hx + Math.cos(a + 0.4) * RIM_R * 0.6, y + RIM_Y - 0.42, hz + Math.sin(a + 0.4) * RIM_R * 0.6, 0.008);
      }
      halo(hx, y + RIM_Y, hz, OR, 1.6);
      solidL(px, pz, 0.3, 0.3, y, y + RIM_Y + 1.1);
      void ry;
    };
    hoop(HOOP_E.x, HOOP_E.z, 1, 0);
    hoop(HOOP_W.x, HOOP_W.z, -1, 0);
    hoop(HOOP_H.x, HOOP_H.z, 0, 1);
    // The cage: chain link on posts inside the parapet.
    const link = keepTex(chainLink());
    const cageM = keep(new THREE.MeshBasicMaterial({ map: link, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, color: "#6a7080" }));
    const cageH = CAGE;
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const t = link.clone();
      t.repeat.set(len / 0.18, cageH / 0.18);
      t.needsUpdate = true;
      keepTex(t);
      const m = keep(cageM.clone());
      m.map = t;
      const pg = keep(new THREE.PlaneGeometry(len, cageH));
      const mesh = new THREE.Mesh(pg, m);
      mesh.position.set(C.x + (x0 + x1) / 2, y + cageH / 2, C.z + (z0 + z1) / 2);
      mesh.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
      g.add(mesh);
    };
    const e = inner - 0.15;
    fence(-e, -e, e, -e); fence(e, -e, e, e); fence(e, e, -e, e); fence(-e, e, -e, -e);
    for (let k = -4; k <= 4; k++) {
      const v = (k / 4) * e;
      for (const [px, pz] of [[v, -e], [v, e], [-e, v], [e, v]] as const) cyl(p, black, px, y, pz, 0.05, 0.05, cageH, 6);
    }
    floorRect(p, CY, -e, -e, e, e, y + cageH, 0.06);
    floorRect(p, PK, -e, -e, e, e, y + PARAPET, 0.04);
    // Light poles in the corners, string lanterns over the courts.
    for (const [cx, cz] of [[-e + 0.3, -e + 0.3], [e - 0.3, -e + 0.3], [-e + 0.3, e - 0.3], [e - 0.3, e - 0.3]] as const) {
      cyl(p, black, cx, y, cz, 0.08, 0.1, 7.2, 8);
      bx(p, black, cx, y + 7.2, cz, 0.9, 0.3, 0.5);
      bx(p, neon(WH), cx, y + 7.12, cz, 0.8, 0.06, 0.4);
      halo(cx, y + 7.1, cz, WH, 5);
    }
    for (let k = 0; k < (low ? 9 : 16); k++) {
      const u = k / 15;
      const lx = -e + 0.5 + u * (2 * e - 1);
      lantern(p, lx, y + 6.2 - Math.sin(u * Math.PI) * 0.9, COURT_CZ + Math.sin(u * 8) * 2.5, y + 6.2 + 0.5, [PK, CY, AM, LM][k % 4], 0.18);
    }
    // Bleachers: three tiers facing the court.
    const BL = BLEACHERS;
    for (let k = 0; k < 3; k++) {
      const z0 = BL.z0 + k * 1.1;
      bx(p, graphite, (BL.x0 + BL.x1) / 2, y, z0 + 0.55 + (2 - k) * 0, BL.x1 - BL.x0, 0.45 * (k + 1), 1.1);
      tube(p, OR, BL.x0, y + 0.45 * (k + 1) + 0.005, z0, BL.x1, y + 0.45 * (k + 1) + 0.005, z0, 0.03);
      benches.push({ x: C.x + (BL.x0 + BL.x1) / 2, z: C.z + z0 + 0.4, top: y + 0.45 * (k + 1), yaw: Math.PI, half: (BL.x1 - BL.x0) / 2 - 0.4, depth: 0.4, backless: true });
      solidL((BL.x0 + BL.x1) / 2, z0 + 0.55, BL.x1 - BL.x0, 1.1, y, y + 0.45 * (k + 1));
    }
    // Scorer's table and the ball rack.
    bx(p, black, SCORER.x, y, SCORER.z, 2.6, 0.95, 0.7);
    tube(p, OR, SCORER.x - 1.3, y + 0.75, SCORER.z - 0.36, SCORER.x + 1.3, y + 0.75, SCORER.z - 0.36, 0.04);
    sign(g, [{ text: "3V3 · VIBE HOOPS", color: OR }], SCORER.x, y + 0.45, SCORER.z - 0.36, 2.4, 0.4, Math.PI);
    solidL(SCORER.x, SCORER.z, 2.6, 0.7, y, y + 0.95);
    bx(p, black, RACK.x, y, RACK.z, 1.6, 0.06, 0.5);
    for (const dx of [-0.75, 0.75]) bx(p, chrome, RACK.x + dx, y, RACK.z, 0.05, 0.9, 0.05);
    bx(p, chrome, RACK.x, y + 0.5, RACK.z, 1.6, 0.04, 0.04);
    bx(p, chrome, RACK.x, y + 0.85, RACK.z, 1.6, 0.04, 0.04);
    for (let k = 0; k < 6; k++) {
      const bg = new THREE.SphereGeometry(0.12, 14, 10);
      bg.translate(C.x + RACK.x - 0.6 + (k % 3) * 0.6, y + (k < 3 ? 0.62 : 0.97), C.z + RACK.z);
      p.add(ballMat, bg);
    }
    solidL(RACK.x, RACK.z, 1.6, 0.5, y, y + 0.9);
    floorRect(p, OR, RACK.x - 1.0, RACK.z - 0.9, RACK.x + 1.0, RACK.z - 0.4, y + 0.013, 0.03);
    // The elevator's headhouse.
    bx(p, black, (CORE.x0 + CORE.x1) / 2, y, (CORE.z0 + CORE.z1) / 2 - 0.05, CORE.x1 - CORE.x0, 3.2, CORE.z1 - CORE.z0 - 0.4);
    solidL((CORE.x0 + CORE.x1) / 2, (CORE.z0 + CORE.z1) / 2, CORE.x1 - CORE.x0, CORE.z1 - CORE.z0, y, y + 3.2);
    sign(g, [{ text: "ELEVATOR", color: CY }], 0, y + 2.85, CORE.z0 - 0.02, 2.6, 0.45, Math.PI);
    mushroom(p, -11.6, y, 0.0, 1.4, 0.55, OR);
    mushroom(p, 3.3, y, 12.2, 1.2, 0.5, PK);
    p.flush(g);
  }

  /* ---------------- the elevator doors, on every floor ---------------- */
  for (const f of FLOORS) {
    const g = floors[f.key];
    const p = new Parts();
    const y = f.y;
    if (f.key !== "roof") {
      const top = f.y + f.h - SLAB;
      // The core itself: black walls, with the door in its north face.
      bx(p, black, (CORE.x0 + CORE.x1) / 2, y, (CORE.z0 + CORE.z1) / 2, CORE.x1 - CORE.x0, top - y, CORE.z1 - CORE.z0);
      solidL((CORE.x0 + CORE.x1) / 2, (CORE.z0 + CORE.z1) / 2, CORE.x1 - CORE.x0, CORE.z1 - CORE.z0, y, top);
    }
    // Brushed doors with a light seam and a lit frame.
    bx(p, chrome, -0.62, y, CORE.z0 - 0.03, 1.22, 2.6, 0.05);
    bx(p, chrome, 0.62, y, CORE.z0 - 0.03, 1.22, 2.6, 0.05);
    tube(p, f.accent, 0, y + 0.02, CORE.z0 - 0.06, 0, y + 2.58, CORE.z0 - 0.06, 0.02);
    tube(p, f.accent, -1.35, y, CORE.z0 - 0.06, -1.35, y + 2.75, CORE.z0 - 0.06, 0.04);
    tube(p, f.accent, 1.35, y, CORE.z0 - 0.06, 1.35, y + 2.75, CORE.z0 - 0.06, 0.04);
    tube(p, f.accent, -1.35, y + 2.75, CORE.z0 - 0.06, 1.35, y + 2.75, CORE.z0 - 0.06, 0.04);
    // The floor number over the doors.
    sign(g, [{ text: f.label === "R" ? "ROOF" : `FLOOR ${f.label}`, color: f.accent }], 0, y + 3.15, CORE.z0 - 0.07, 1.8, 0.42, Math.PI);
    floorRect(p, f.accent, -1.2, CORE.z0 - 1.6, 1.2, CORE.z0 - 0.2, y + 0.013, 0.035);
    p.flush(g);
  }

  /* ================================================================== */
  /* The VR arena                                                        */
  /* ================================================================== */
  {
    const p = new Parts();
    const { x: hx, y: hy, z: hz, half, h } = HOLO;
    const lp = (lx: number, lz: number) => [lx - C.x + hx, lz - C.z + hz] as const;
    const fl = new THREE.PlaneGeometry(half * 2, half * 2);
    fl.rotateX(-Math.PI / 2);
    fl.translate(hx, hy, hz);
    p.add(keep(new THREE.MeshBasicMaterial({ color: "#020208" })), fl);
    const cl = new THREE.PlaneGeometry(half * 2, half * 2);
    cl.rotateX(Math.PI / 2);
    cl.translate(hx, hy + h, hz);
    p.add(keep(new THREE.MeshBasicMaterial({ color: "#020208" })), cl);
    for (const [wx, wz, ry] of [[0, -half, 0], [0, half, Math.PI], [-half, 0, Math.PI / 2], [half, 0, -Math.PI / 2]] as const) {
      const wg = new THREE.PlaneGeometry(half * 2, h);
      wg.rotateY(ry);
      wg.translate(hx + wx, hy + h / 2, hz + wz);
      p.add(keep(new THREE.MeshBasicMaterial({ color: "#04030c" })), wg);
    }
    p.flush(holo);
    // Grid lines, in one LineSegments per colour.
    const lines = (color: string, pts: number[]) => {
      const gg = keep(new THREE.BufferGeometry());
      gg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      const l = new THREE.LineSegments(gg, keep(new THREE.LineBasicMaterial({ color, toneMapped: false })));
      holo.add(l);
    };
    const floorPts: number[] = [];
    for (let k = -half; k <= half; k += 2) {
      floorPts.push(hx + k, hy + 0.01, hz - half, hx + k, hy + 0.01, hz + half);
      floorPts.push(hx - half, hy + 0.01, hz + k, hx + half, hy + 0.01, hz + k);
    }
    lines("#53f3ff", floorPts);
    const wallPts: number[] = [];
    for (let k = 0; k <= h; k += 2) {
      for (const s of [-1, 1]) {
        wallPts.push(hx - half, hy + k, hz + s * half * 0.999, hx + half, hy + k, hz + s * half * 0.999);
        wallPts.push(hx + s * half * 0.999, hy + k, hz - half, hx + s * half * 0.999, hy + k, hz + half);
      }
    }
    for (let k = -half; k <= half; k += 3) {
      for (const s of [-1, 1]) {
        wallPts.push(hx + k, hy, hz + s * half * 0.999, hx + k, hy + h, hz + s * half * 0.999);
        wallPts.push(hx + s * half * 0.999, hy, hz + k, hx + s * half * 0.999, hy + h, hz + k);
      }
    }
    lines("#ff4fd8", wallPts);
    void lp;
    // Collision: floor, walls and a lid.
    boxes.push({ minX: hx - half - 1, maxX: hx + half + 1, minZ: hz - half - 1, maxZ: hz + half + 1, base: hy - 1, height: hy });
    boxes.push({ minX: hx - half - 1, maxX: hx + half + 1, minZ: hz - half - 1, maxZ: hz + half + 1, base: hy + h, height: hy + h + 1 });
    boxes.push({ minX: hx - half - 1, maxX: hx - half, minZ: hz - half - 1, maxZ: hz + half + 1, base: hy - 1, height: hy + h + 1 });
    boxes.push({ minX: hx + half, maxX: hx + half + 1, minZ: hz - half - 1, maxZ: hz + half + 1, base: hy - 1, height: hy + h + 1 });
    boxes.push({ minX: hx - half - 1, maxX: hx + half + 1, minZ: hz - half - 1, maxZ: hz - half, base: hy - 1, height: hy + h + 1 });
    boxes.push({ minX: hx - half - 1, maxX: hx + half + 1, minZ: hz + half, maxZ: hz + half + 1, base: hy - 1, height: hy + h + 1 });
  }

  /* ---------------- halos: one Points per floor group ---------------- */
  const haloGroups = new Map<THREE.Group, typeof halos>();
  for (const h of halos) {
    const key = h.y >= ROOF_Y + PARAPET + 0.5 ? shell : floors[floorOf(h.y)];
    let l = haloGroups.get(key);
    if (!l) haloGroups.set(key, (l = []));
    l.push(h);
  }
  for (const [group, list] of haloGroups) {
    for (const big of [false, true]) {
      const sub = list.filter((h) => (h.s >= 2.5) === big);
      if (!sub.length) continue;
      const pos: number[] = [], col: number[] = [];
      const c = new THREE.Color();
      for (const h of sub) { pos.push(h.x, h.y, h.z); c.set(h.c); col.push(c.r, c.g, c.b); }
      const gg = keep(new THREE.BufferGeometry());
      gg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      gg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      gg.computeBoundingSphere();
      const pts = new THREE.Points(gg, keep(new THREE.PointsMaterial({
        size: big ? 4.2 : 1.4, map: glow, vertexColors: true, transparent: true, opacity: big ? 0.32 : 0.55,
        depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false,
      })));
      group.add(pts);
    }
  }

  /* ---------------- one coloured light per indoor floor ---------------- */
  const lightOf: Array<[FloorKey, string, number, number, number]> = [
    ["lobby", "#ff8ad8", 0, 5.4, -5.2],
    ["club", "#ff3fc8", 0, 5.5, -2],
    ["gym", "#ffb050", 0, 3.6, -2],
    ["games", "#6aff9a", 0, 3.6, -2],
  ];
  for (const [k, color, lx, dy, lz] of lightOf) {
    const l = new THREE.PointLight(color, 18, 22, 1.6);
    l.position.set(C.x + lx, floorByKey(k).y + dy, C.z + lz);
    floors[k].add(l);
  }

  return {
    shell, floors, holo, boxes, benches, textures,
    snowMaterials: [black],
    tiles, tileCenters, promo, tv, belts, pole: poleTex,
    beams, backdrop, disco, halo: haloRing, podRings, gym, ballMat, glow, clubNeon,
    dispose() {
      for (const g of [shell, holo, ...Object.values(floors)]) {
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh || (o as THREE.Points).isPoints) m.geometry?.dispose();
        });
      }
      for (const t of trash) t.dispose();
    },
  };
}

function floorOf(y: number): FloorKey {
  let k: FloorKey = "lobby";
  for (const f of FLOORS) if (y >= f.y - 0.4) k = f.key;
  return k;
}
