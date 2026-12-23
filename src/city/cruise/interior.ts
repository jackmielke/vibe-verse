/**
 * The World, inside: four rooms on the main deck, down the middle of the
 * superstructure (Jack, Dec 23 2026: "go inside the world yacht ... I just
 * like being able to get into places").
 *
 *    The Galley   the residents' kitchen: steel, copper pans, a range that glows
 *    The Atrium   the concierge, the crest's globe turning on its plinth, palms
 *    The Cove     the chill-out lounge: low sofas, a record deck, the aquarium wall
 *    The Spa      the hot pool, treatment beds, a steam room behind glass
 *
 * Every number is in `layout.ts` (INSIDE, ROOMS, FIXTURES); the walls and
 * furniture you bump into are `shipBoxes()`, and this file draws the same
 * boxes. Nothing here is a real light: lamps are emissive, and the rooms are
 * lifted by a warm emissive floor on their material so they read lit by day
 * and by night. The whole inside hides when you are far from the ship.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FIXTURES, INSIDE, MAIN, ROOMS, SHIP, SUPER, roomCentre, wx, wz, type RoomId } from "./layout";

const tmp = new THREE.Color();
function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  ng.deleteAttribute("uv");
  if (!ng.attributes.normal) ng.computeVertexNormals();
  tmp.set(hex);
  const n = ng.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmp.r;
    arr[i * 3 + 1] = tmp.g;
    arr[i * 3 + 2] = tmp.b;
  }
  ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return ng;
}
/** A box in ship coordinates (x along the ship, z across). */
function sbox(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate(wx((x0 + x1) / 2), (y0 + y1) / 2, wz((z0 + z1) / 2));
  return g;
}
function at<G extends THREE.BufferGeometry>(g: G, x: number, y: number, z: number): G {
  g.translate(wx(x), y, wz(z));
  return g;
}

function signTexture(text: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#121d36";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#d4ad55";
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = "#f1d58e";
  ctx.font = "600 54px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), 256, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface CruiseInterior {
  group: THREE.Group;
  update(dt: number, player: THREE.Vector3, nightK: number): void;
  dispose(): void;
}

const FLOOR: Record<RoomId, number> = { galley: 0xd9dcdf, atrium: 0xefe6d4, cove: 0x1b2d45, spa: 0xb89a74 };
const WALL: Record<RoomId, number> = { galley: 0xf1f3f3, atrium: 0xf3ead8, cove: 0x1d4553, spa: 0x9fb8a4 };
const BAND: Record<RoomId, number> = { galley: 0xa9b1b8, atrium: 0x5a3a22, cove: 0x10303b, spa: 0x6f5a40 };
const CEIL: Record<RoomId, number> = { galley: 0xf7f7f5, atrium: 0xf8f3e8, cove: 0x0d1c2a, spa: 0xe8e0cf };

export function buildCruiseInterior(opts: { lowDetail?: boolean } = {}): CruiseInterior {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "the-world-inside";
  const inside = new THREE.Group();
  group.add(inside);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const roomMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2c2620 }));
  const glowMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffd08a, emissiveIntensity: 1.1, roughness: 0.5 }));
  const goldMat = keep(new THREE.MeshStandardMaterial({ color: 0xd4ad55, roughness: 0.28, metalness: 0.9, emissive: 0x4a360c, emissiveIntensity: 0.6 }));
  const waterMat = keep(new THREE.MeshStandardMaterial({ color: 0x3fd0e0, emissive: 0x1a8fa8, emissiveIntensity: 0.7, roughness: 0.05, transparent: true, opacity: 0.8, depthWrite: false }));
  const tankMat = keep(new THREE.MeshStandardMaterial({ color: 0x2f7fb8, emissive: 0x1d6aa8, emissiveIntensity: 0.9, roughness: 0.05, transparent: true, opacity: 0.78, depthWrite: false }));
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a2c1c, emissive: 0xffc77a, emissiveIntensity: 0.55, roughness: 0.6 }));

  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number) => parts.push(paint(g, hex));
  const glows: THREE.BufferGeometry[] = [];
  const glow = (g: THREE.BufferGeometry) => glows.push(paint(g, 0xffffff));
  const golds: THREE.BufferGeometry[] = [];
  const gold = (g: THREE.BufferGeometry) => golds.push(paint(g, 0xffffff));
  const waters: THREE.BufferGeometry[] = [];
  const tanks: THREE.BufferGeometry[] = [];
  const glasses: THREE.BufferGeometry[] = [];

  const ceil = MAIN + INSIDE.h;
  const F = MAIN + 0.03;
  const hz = INSIDE.hz;
  const w = INSIDE.wall / 2;

  // ---- Floors, ceilings, walls, lamps: room by room.
  for (const r of ROOMS) {
    const c = roomCentre(r);
    if (r.id === "galley") {
      // Chequered tiles.
      for (let x = r.x0; x < r.x1 - 0.01; x += 1) for (let z = -hz; z < hz - 0.01; z += 1) {
        const dark = (Math.floor(x - r.x0) + Math.floor(z + hz)) % 2 === 0;
        add(sbox(x, Math.min(r.x1, x + 1), MAIN, F, z, Math.min(hz, z + 1)), dark ? 0xc4c8cc : 0xeef0f1);
      }
    } else add(sbox(r.x0, r.x1, MAIN, F, -hz, hz), FLOOR[r.id]);
    // The ceiling, and a recessed lamp strip down each side of it.
    add(sbox(r.x0, r.x1, ceil - 0.1, ceil, -hz, hz), CEIL[r.id]);
    for (const s of [1, -1]) glow(sbox(r.x0 + 1.2, r.x1 - 1.2, ceil - 0.13, ceil - 0.1, s * 5.6, s * 6.1));
    // The outer walls' inside faces, a band low down, with the doors left open.
    for (const s of [1, -1]) {
      for (const [a, b] of [[r.x0, c - INSIDE.side], [c + INSIDE.side, r.x1]]) {
        add(sbox(a, b, MAIN, ceil, s * hz, s * (hz + 0.2)), WALL[r.id]);
        add(sbox(a, b, MAIN, MAIN + 1.05, s * (hz - 0.03), s * hz), BAND[r.id]);
      }
      // A gold frame round the door, and the lintel over it.
      gold(sbox(c - INSIDE.side - 0.12, c - INSIDE.side, MAIN, MAIN + 2.7, s * (hz - 0.05), s * (hz + 0.2)));
      gold(sbox(c + INSIDE.side, c + INSIDE.side + 0.12, MAIN, MAIN + 2.7, s * (hz - 0.05), s * (hz + 0.2)));
      add(sbox(c - INSIDE.side, c + INSIDE.side, MAIN + 2.7, ceil, s * hz, s * (hz + 0.2)), WALL[r.id]);
    }
  }
  // The end walls.
  add(sbox(INSIDE.x0 - 0.2, INSIDE.x0, MAIN, ceil, -hz, hz), WALL.galley);
  add(sbox(INSIDE.x1, INSIDE.x1 + 0.2, MAIN, ceil, -hz, hz), WALL.spa);
  // The walls between rooms, each face in its own room's colour, with gold doorways.
  for (let i = 1; i < ROOMS.length; i++) {
    const x = ROOMS[i].x0;
    for (const s of [1, -1]) {
      add(sbox(x - w, x, MAIN, ceil, s * INSIDE.door, s * hz), WALL[ROOMS[i - 1].id]);
      add(sbox(x, x + w, MAIN, ceil, s * INSIDE.door, s * hz), WALL[ROOMS[i].id]);
      gold(sbox(x - w - 0.02, x + w + 0.02, MAIN, MAIN + 2.7, s * INSIDE.door, s * (INSIDE.door + 0.12)));
    }
    add(sbox(x - w, x + w, MAIN + 2.7, ceil, -INSIDE.door, INSIDE.door), WALL[ROOMS[i].id]);
  }

  // ---- The furniture: the same boxes `shipBoxes` makes solid, dressed by kind.
  for (const f of FIXTURES) {
    const top = MAIN + f.h;
    const cx = (f.x0 + f.x1) / 2;
    const cz = (f.z0 + f.z1) / 2;
    switch (f.kind) {
      case "counter":
      case "island":
        add(sbox(f.x0, f.x1, MAIN, top - 0.06, f.z0, f.z1), 0xb8bec4);
        add(sbox(f.x0 - 0.04, f.x1 + 0.04, top - 0.06, top, f.z0 - 0.04, f.z1 + 0.04), f.kind === "island" ? 0xa8774a : 0xdfe3e6);
        if (f.kind === "island") {
          // A stockpot and a pan on each island, and copper pans hanging over it.
          add(at(new THREE.CylinderGeometry(0.28, 0.28, 0.4, 12), cx - 0.8, top + 0.2, cz), 0x9aa2aa);
          add(at(new THREE.CylinderGeometry(0.22, 0.2, 0.08, 12), cx + 0.8, top + 0.04, cz), 0x2b2f33);
          add(sbox(f.x0 + 0.2, f.x1 - 0.2, ceil - 1.05, ceil - 1.0, cz - 0.03, cz + 0.03), 0x8a9096);
          for (let k = 0; k < 4; k++) {
            const px = f.x0 + 0.6 + k * ((f.x1 - f.x0 - 1.2) / 3);
            add(at(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 4), px, ceil - 1.2, cz), 0x8a9096);
            add(at(new THREE.CylinderGeometry(0.2 + (k % 2) * 0.06, 0.2 + (k % 2) * 0.06, 0.05, 14).rotateX(Math.PI / 2), px, ceil - 1.6, cz), 0xb87333);
          }
        }
        break;
      case "range":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0x2b2f33);
        for (let k = 0; k < 4; k++) glow(at(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), f.x0 + 0.7 + k * 1.3, top + 0.01, cz));
        // The hood over it.
        add(sbox(f.x0, f.x1, ceil - 0.9, ceil - 0.1, f.z0, f.z1 + 0.5), 0xc9cfd4);
        break;
      case "fridge":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0xd2d7db);
        for (const z of [cz - 1, cz + 1]) add(sbox(f.x1, f.x1 + 0.06, MAIN + 0.9, MAIN + 1.8, z - 0.04, z + 0.04), 0x6c737a);
        add(sbox(f.x1 - 0.01, f.x1 + 0.01, MAIN + 0.05, top - 0.05, cz - 0.02, cz + 0.02), 0x6c737a);
        break;
      case "desk":
        add(sbox(f.x0, f.x1, MAIN, top - 0.08, f.z0, f.z1), 0x5a3a22);
        gold(sbox(f.x0 - 0.05, f.x1 + 0.05, top - 0.08, top, f.z0 - 0.05, f.z1 + 0.05));
        gold(at(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), cx + 1.5, top, cz));
        // The key wall behind the desk.
        add(sbox(f.x0, f.x1, MAIN + 1.2, MAIN + 2.6, hz - 0.08, hz - 0.02), 0x5a3a22);
        for (let k = 0; k < 10; k++) gold(sbox(f.x0 + 0.4 + k * 0.52, f.x0 + 0.5 + k * 0.52, MAIN + 1.7, MAIN + 1.85, hz - 0.12, hz - 0.08));
        break;
      case "plinth":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0xf2f0ea);
        gold(sbox(f.x0 - 0.04, f.x1 + 0.04, top - 0.06, top, f.z0 - 0.04, f.z1 + 0.04));
        break;
      case "planter":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0x3b2a1e);
        add(at(new THREE.CylinderGeometry(0.06, 0.09, 1.6, 6), cx, top + 0.8, cz), 0x7a5a3a);
        for (let k = 0; k < 6; k++) {
          const leaf = new THREE.ConeGeometry(0.18, 1.4, 4);
          leaf.rotateZ(Math.PI / 2.6);
          leaf.rotateY((k / 6) * Math.PI * 2);
          add(at(leaf, cx, top + 1.55, cz), 0x2f7a3c);
        }
        break;
      case "aquarium":
        add(sbox(f.x0, f.x1, MAIN, MAIN + 0.5, f.z0, f.z1), 0x0d1c2a);
        add(sbox(f.x0, f.x1, top - 0.25, top, f.z0, f.z1), 0x0d1c2a);
        tanks.push(paint(sbox(f.x0 + 0.05, f.x1 - 0.05, MAIN + 0.5, top - 0.25, f.z0 + 0.05, f.z1 - 0.02), 0xffffff));
        // Sand, rocks and a little sunken treasure chest.
        add(sbox(f.x0 + 0.05, f.x1 - 0.05, MAIN + 0.5, MAIN + 0.62, f.z0 + 0.06, f.z1 - 0.06), 0xd9c38f);
        for (let k = 0; k < 5; k++) add(at(new THREE.DodecahedronGeometry(0.16 + (k % 3) * 0.06), f.x0 + 1 + k * ((f.x1 - f.x0 - 2) / 4), MAIN + 0.7, cz), 0x6a6f7a);
        gold(sbox(cx - 0.18, cx + 0.18, MAIN + 0.62, MAIN + 0.86, cz - 0.12, cz + 0.12));
        break;
      case "sofa": {
        const towardWall = cz > 0 ? 1 : -1;
        const col = cx < 8 ? 0xc0704a : 0xd8a13c;
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), col);
        add(sbox(f.x0, f.x1, MAIN, MAIN + 1.0, towardWall > 0 ? f.z1 - 0.3 : f.z0, towardWall > 0 ? f.z1 : f.z0 + 0.3), col);
        for (const x of [f.x0 + 1, f.x1 - 1]) add(at(new THREE.BoxGeometry(0.5, 0.4, 0.15), x, top + 0.25, towardWall > 0 ? f.z1 - 0.4 : f.z0 + 0.4), 0xf2e6d0);
        break;
      }
      case "table":
        add(sbox(f.x0, f.x1, top - 0.06, top, f.z0, f.z1), 0x5a3a22);
        add(sbox(cx - 0.15, cx + 0.15, MAIN, top - 0.06, cz - 0.15, cz + 0.15), 0x3b2a1e);
        glow(at(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 8), cx, top + 0.06, cz));
        break;
      case "decks":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0x15171b);
        for (const z of [f.z0 + 0.8, f.z1 - 0.8]) add(at(new THREE.CylinderGeometry(0.35, 0.35, 0.03, 20), cx, top + 0.02, z), 0x0a0a0c);
        glow(sbox(f.x0 - 0.01, f.x0, MAIN + 0.2, MAIN + 0.26, f.z0, f.z1));
        // Records on the wall behind.
        for (let k = 0; k < 6; k++) add(at(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 16).rotateZ(Math.PI / 2), f.x1 + 0.4, MAIN + 1.6 + (k % 2) * 0.7, f.z0 + 0.4 + Math.floor(k / 2) * 1.0), [0xd84a6a, 0x3fa7d6, 0xf0c03a][k % 3]);
        break;
      case "tub":
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0xe6e1d6);
        waters.push(paint(sbox(f.x0 + 0.3, f.x1 - 0.3, top - 0.08, top - 0.05, f.z0 + 0.3, f.z1 - 0.3), 0xffffff));
        for (let k = 0; k < 6; k++) glow(at(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), f.x0 + 0.15, top + 0.05, f.z0 + 0.5 + k * ((f.z1 - f.z0 - 1) / 5)));
        break;
      case "bed":
        add(sbox(f.x0, f.x1, MAIN, top - 0.15, f.z0, f.z1), 0x9a8b74);
        add(sbox(f.x0 - 0.02, f.x1 + 0.02, top - 0.15, top, f.z0 - 0.02, f.z1 + 0.02), 0xfafaf7);
        add(at(new THREE.CylinderGeometry(0.12, 0.12, (f.z1 - f.z0) * 0.6, 10).rotateX(Math.PI / 2), f.x0 + 0.3, top + 0.1, cz), 0xd9e6e2);
        break;
      case "steam":
        glasses.push(paint(sbox(f.x0, f.x1, MAIN, top - 0.1, f.z0, f.z1), 0xffffff));
        add(sbox(f.x0 + 0.3, f.x1 - 0.3, MAIN, MAIN + 0.45, f.z0 + 0.2, f.z0 + 1.0), 0xa8774a);
        add(sbox(f.x1 - 1.0, f.x1 - 0.2, MAIN, MAIN + 0.9, f.z0 + 0.2, f.z1 - 0.2), 0xa8774a);
        break;
      default:
        add(sbox(f.x0, f.x1, MAIN, top, f.z0, f.z1), 0x999999);
    }
  }

  // ---- The Atrium's chandelier, and a rug under it.
  {
    const r = ROOMS.find((q) => q.id === "atrium")!;
    const c = roomCentre(r);
    gold(at(new THREE.TorusGeometry(1.6, 0.05, 6, 32).rotateX(Math.PI / 2), c, ceil - 0.9, 0));
    gold(at(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 4), c, ceil - 0.5, 0));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      glow(at(new THREE.SphereGeometry(0.11, 8, 6), c + Math.cos(a) * 1.6, ceil - 0.8, Math.sin(a) * 1.6));
    }
    add(at(new THREE.CircleGeometry(4.2, 40).rotateX(-Math.PI / 2), c, F + 0.01, 0), 0x7b2d34);
    gold(at(new THREE.RingGeometry(3.7, 3.9, 40).rotateX(-Math.PI / 2), c, F + 0.02, 0));
  }
  // ---- The Cove: a round rug and stars in the ceiling.
  {
    const r = ROOMS.find((q) => q.id === "cove")!;
    const c = roomCentre(r);
    add(at(new THREE.CircleGeometry(5, 40).rotateX(-Math.PI / 2), c, F + 0.01, 0), 0x2e4f6e);
    if (!low) {
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 60; k++) glow(at(new THREE.BoxGeometry(0.05, 0.02, 0.05), r.x0 + 0.5 + rnd() * (r.x1 - r.x0 - 1), ceil - 0.11, -hz + 0.5 + rnd() * (hz * 2 - 1)));
    }
  }

  // ---- The Spa's end wall: cedar slats with a warm glow behind them, and a
  // stone basin of pebbles along the foot.
  {
    const x = INSIDE.x1 - 0.05;
    glow(sbox(x - 0.06, x, MAIN + 0.4, ceil - 0.4, -4.4, hz - 1));
    for (let z = -4.3; z < hz - 1.2; z += 0.45) add(sbox(x - 0.22, x - 0.07, MAIN + 0.3, ceil - 0.3, z, z + 0.22), 0x9a6a3e);
    add(sbox(x - 1.0, x - 0.1, MAIN, MAIN + 0.3, -4.4, hz - 1), 0x5e6a66);
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < (low ? 20 : 60); k++) add(at(new THREE.SphereGeometry(0.07 + rnd() * 0.06, 6, 4), x - 0.2 - rnd() * 0.7, MAIN + 0.32, -4.2 + rnd() * (hz + 2.8)), rnd() > 0.5 ? 0xe6e2da : 0x8c918f);
  }

  // ---- The doors from the promenade: a warm lit doorway in the facade, a
  // gold frame and the room's name over it.
  const signs: THREE.Mesh[] = [];
  const doorParts: THREE.BufferGeometry[] = [];
  const doorGolds: THREE.BufferGeometry[] = [];
  for (const r of ROOMS) {
    const c = roomCentre(r);
    const tex = keep(signTexture(r.name));
    const mat = keep(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.4 }));
    for (const s of [1, -1]) {
      const z = s * (SUPER.hz + 0.06);
      const d = new THREE.PlaneGeometry(INSIDE.side * 2, 2.7);
      if (s < 0) d.rotateY(Math.PI);
      doorParts.push(at(d, c, MAIN + 1.35, z));
      doorGolds.push(sbox(c - INSIDE.side - 0.14, c - INSIDE.side, MAIN, MAIN + 2.84, z - s * 0.06, z + s * 0.08));
      doorGolds.push(sbox(c + INSIDE.side, c + INSIDE.side + 0.14, MAIN, MAIN + 2.84, z - s * 0.06, z + s * 0.08));
      doorGolds.push(sbox(c - INSIDE.side - 0.14, c + INSIDE.side + 0.14, MAIN + 2.7, MAIN + 2.84, z - s * 0.06, z + s * 0.08));
      const sg = keep(new THREE.PlaneGeometry(2.8, 0.7));
      const sign = new THREE.Mesh(sg, mat);
      sign.position.set(wx(c), MAIN + 3.2, wz(s * (SUPER.hz + 0.08)));
      if (s < 0) sign.rotation.y = Math.PI;
      signs.push(sign);
      group.add(sign);
    }
  }
  const doors = new THREE.Mesh(keep(mergeGeometries(doorParts, false)!), doorMat);
  doorParts.forEach((g) => g.dispose());
  group.add(doors);
  const doorGold = new THREE.Mesh(keep(mergeGeometries(doorGolds, false)!), goldMat);
  doorGolds.forEach((g) => g.dispose());
  group.add(doorGold);

  // ---- Merge and add.
  const merged = (list: THREE.BufferGeometry[], mat: THREE.Material, order = 0) => {
    if (!list.length) return null;
    const g = keep(mergeGeometries(list, false)!);
    list.forEach((p) => p.dispose());
    const m = new THREE.Mesh(g, mat);
    m.renderOrder = order;
    inside.add(m);
    return m;
  };
  merged(parts, roomMat);
  merged(glows, glowMat);
  merged(golds, goldMat);
  merged(waters, waterMat, 2);
  merged(tanks, tankMat, 2);
  merged(glasses, glassMat, 3);

  // ---- The globe: the crest, cast from the residents' old house keys.
  const globe = new THREE.Group();
  {
    const plinth = FIXTURES.find((f) => f.kind === "plinth")!;
    globe.position.set(wx((plinth.x0 + plinth.x1) / 2), MAIN + plinth.h + 1.1, wz((plinth.z0 + plinth.z1) / 2));
    for (let k = 0; k < 4; k++) {
      const g = keep(new THREE.TorusGeometry(0.9, 0.035, 6, 40));
      const m = new THREE.Mesh(g, goldMat);
      m.rotation.y = (k / 4) * Math.PI;
      globe.add(m);
    }
    for (const y of [-0.5, 0, 0.5]) {
      const rr = Math.sqrt(0.81 - y * y);
      const g = keep(new THREE.TorusGeometry(rr, 0.03, 6, 40));
      const m = new THREE.Mesh(g, goldMat);
      m.rotation.x = Math.PI / 2;
      m.position.y = y;
      globe.add(m);
    }
    const star = new THREE.Mesh(keep(new THREE.OctahedronGeometry(0.18)), glowMat);
    star.position.y = 1.15;
    globe.add(star);
    const stem = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6)), goldMat);
    stem.position.y = -1.05;
    globe.add(stem);
  }
  inside.add(globe);

  // ---- Fish in the Cove's tank.
  const fishGeo = keep(new THREE.ConeGeometry(0.09, 0.32, 5).rotateZ(-Math.PI / 2));
  const fishMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x332211, emissiveIntensity: 0.6, roughness: 0.5 }));
  const tanksList = FIXTURES.filter((f) => f.kind === "aquarium");
  const FISH = low ? 12 : 28;
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
  const fishData = Array.from({ length: FISH }, (_, i) => {
    const t = tanksList[i % tanksList.length];
    return { t, ph: i * 1.7, sp: 0.25 + ((i * 37) % 10) / 30, y: MAIN + 0.9 + ((i * 53) % 20) / 10, dz: ((i * 29) % 10) / 10 };
  });
  const palette = [0xff8a3c, 0xffd23c, 0x9b5cff, 0x3cc8ff, 0xff4f7a];
  fishData.forEach((_, i) => fish.setColorAt(i, tmp.set(palette[i % palette.length])));
  fish.frustumCulled = false;
  inside.add(fish);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s1 = new THREE.Vector3(1, 1, 1);
  const pv = new THREE.Vector3();

  let clock = 0;
  const update = (dt: number, player: THREE.Vector3, nightK: number) => {
    clock += dt;
    const near = Math.hypot(player.x - SHIP.x, player.z - SHIP.z) < 150 && player.y < MAIN + 22 && player.y > MAIN - 8;
    inside.visible = near;
    doorMat.emissiveIntensity = 0.45 + nightK * 0.9;
    if (!near) return;
    globe.rotation.y += dt * 0.25;
    for (let i = 0; i < FISH; i++) {
      const f = fishData[i];
      const span = f.t.x1 - f.t.x0 - 0.8;
      const u = (Math.sin(clock * f.sp + f.ph) + 1) / 2;
      const dir = Math.cos(clock * f.sp + f.ph) >= 0 ? 1 : -1;
      pv.set(wx(f.t.x0 + 0.4 + u * span), f.y + Math.sin(clock * 1.3 + f.ph) * 0.1, wz(f.t.z0 + 0.25 + f.dz * 0.3));
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, dir > 0 ? 0 : Math.PI);
      m4.compose(pv, q, s1);
      fish.setMatrixAt(i, m4);
    }
    fish.instanceMatrix.needsUpdate = true;
  };
  update(0, new THREE.Vector3(SHIP.x, MAIN, SHIP.z), 0);

  return {
    group,
    update,
    dispose() {
      trash.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
}
