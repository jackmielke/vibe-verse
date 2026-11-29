/**
 * The Vibe Gate Bridge, Penguin Point, The Rock and the Vibe Ferry.
 *
 * A suspension bridge in international orange runs west from the end of the
 * z = -140 street, over the bay, to Penguin Point: a snowy island where the
 * penguins keep their snow palaces (src/city/snow). The Rock, the old prison,
 * stands on its own island out in the bay to the north (./prison.ts), and the
 * Vibe Ferry (./ferry.ts) loops the city pier, The Rock and Penguin Point.
 *
 * Everything you stand on is ordinary collision (`WorldBox`), so the bridge
 * is walked, driven and jumped off like any street. The ramps up to the deck
 * are runs of thin steps (0.15 m, under the 0.4 m a walker or a car steps up
 * on its own) drawn as one smooth slope, the trick the marina ramp uses.
 *
 * Geometry is merged per material, so the whole thing is a handful of draw
 * calls however many suspender cables it has.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { beam, merge, signTexture } from "../landmarks/common";
import { buildDock, buildIslet } from "./islet";
import { buildPrison, PRISON_X, PRISON_Z } from "./prison";
import { buildFerry, type Ferry } from "./ferry";

export { PRISON_X, PRISON_Z };
export const PENGUIN_TOP = 4.2;
export const PENGUIN_R = 46;

/** Street the bridge leaves from, and where it lands. */
export const BRIDGE_Z = -140;
const SHORE_X = -176; // end of the city street
const DECK_Y = 11;
const RAMP_END = -236; // top of the city-side approach
const TOWER_E = -262;
const TOWER_W = -402;
const DECK_END = -428; // start of the island-side descent
export const ROCK_X = -492;
export const ROCK_Z = BRIDGE_Z + 6;
const ROCK_TOP = 4.2;
const ROCK_R = 46;
const DECK_W = 12;
const TOWER_H = 62;

export interface Bay {
  group: THREE.Group;
  /** Where "take me to the bridge" or "the rock" goes. */
  spots: { bridge: THREE.Vector3; rock: THREE.Vector3; penguins: THREE.Vector3; pier: THREE.Vector3 };
  ferry: Ferry;
  setDay(day: boolean): void;
  update(dt: number): void;
  dispose(): void;
}

export function buildBay(opts: { boxes: WorldBox[]; lowDetail?: boolean }): Bay {
  const { boxes } = opts;
  const group = new THREE.Group();
  group.name = "vibe-gate-bay";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const orange = keep(new THREE.MeshStandardMaterial({ color: 0xc0362c, roughness: 0.55, metalness: 0.2 }));
  const asphalt = keep(new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.9 }));
  const concrete = keep(new THREE.MeshStandardMaterial({ color: 0x9ea3a8, roughness: 0.9 }));
  const paint = keep(new THREE.MeshBasicMaterial({ color: 0xf2e9c9 }));
  const lampMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffc77a, emissiveIntensity: 0 }));

  // ---- Collision helpers ----------------------------------------------------
  const zs = BRIDGE_Z - DECK_W / 2;
  const ze = BRIDGE_Z + DECK_W / 2;
  /** Thin steps from (xLow, yLow) to (xHigh, yHigh), x may run either way. */
  const stepRamp = (xLow: number, yLow: number, xHigh: number, yHigh: number) => {
    const n = Math.max(2, Math.ceil((yHigh - yLow) / 0.15));
    for (let i = 1; i <= n; i++) {
      const top = yLow + ((yHigh - yLow) * i) / n;
      const xa = xLow + ((xHigh - xLow) * (i - 1)) / n;
      // Each step runs from its own start all the way to the high end, so
      // they overlap and there is never a slot between two of them.
      boxes.push({ minX: Math.min(xa, xHigh), maxX: Math.max(xa, xHigh), minZ: zs, maxZ: ze, base: top - 1.2, height: top });
    }
  };
  /** Thin steps along x at a 4 m wide strip centred on `z` (the ferry pier). */
  const stepRampZ = (xHigh: number, xLow: number, z: number, yLow: number, yHigh: number) => {
    const n = Math.max(2, Math.ceil((yHigh - yLow) / 0.15));
    for (let i = 1; i <= n; i++) {
      const top = yLow + ((yHigh - yLow) * i) / n;
      const xa = xLow + ((xHigh - xLow) * (i - 1)) / n;
      boxes.push({ minX: Math.min(xa, xHigh), maxX: Math.max(xa, xHigh), minZ: z - 2, maxZ: z + 2, base: top - 1.2, height: top });
    }
  };
  stepRamp(SHORE_X, 0.14, RAMP_END, DECK_Y);
  boxes.push({ minX: DECK_END, maxX: RAMP_END, minZ: zs, maxZ: ze, base: DECK_Y - 1.2, height: DECK_Y });
  stepRamp(ROCK_X + ROCK_R - 8, ROCK_TOP, DECK_END, DECK_Y);
  // Kerb walls the length of the bridge, so a car stays on it.
  for (const z of [zs - 0.3, ze]) {
    boxes.push({ minX: DECK_END - 2, maxX: RAMP_END + 2, minZ: z, maxZ: z + 0.3, base: DECK_Y - 1, height: DECK_Y + 1.1 });
  }

  // ---- Deck and ramps (drawn) -------------------------------------------------
  const deckParts: THREE.BufferGeometry[] = [];
  const slab = (x0: number, y0: number, x1: number, y1: number) => {
    const run = x1 - x0;
    const len = Math.hypot(run, y1 - y0);
    const g = new THREE.BoxGeometry(len, 0.9, DECK_W);
    g.rotateZ(Math.atan2(y1 - y0, run));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2 - 0.45, BRIDGE_Z);
    deckParts.push(g);
  };
  slab(SHORE_X, 0.14, RAMP_END, DECK_Y);
  slab(RAMP_END, DECK_Y, DECK_END, DECK_Y);
  slab(DECK_END, DECK_Y, ROCK_X + ROCK_R - 8, ROCK_TOP);
  const deck = new THREE.Mesh(keep(merge(deckParts)), asphalt);
  deck.receiveShadow = true;
  group.add(deck);

  // Lane paint on the level span.
  {
    const parts: THREE.BufferGeometry[] = [];
    for (let x = RAMP_END - 2; x > DECK_END + 2; x -= 6) {
      const g = new THREE.PlaneGeometry(3, 0.18);
      g.rotateX(-Math.PI / 2);
      g.translate(x, DECK_Y + 0.02, BRIDGE_Z);
      parts.push(g);
    }
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(RAMP_END - DECK_END, 0.15);
      g.rotateX(-Math.PI / 2);
      g.translate((RAMP_END + DECK_END) / 2, DECK_Y + 0.02, BRIDGE_Z + s * (DECK_W / 2 - 0.8));
      parts.push(g);
    }
    group.add(new THREE.Mesh(keep(merge(parts)), paint));
  }

  // ---- Steel: towers, truss, rails, cables, suspenders -----------------------
  const steel: THREE.BufferGeometry[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Stiffening truss under the level deck and along its edges.
  for (const s of [-1, 1]) {
    const z = BRIDGE_Z + s * (DECK_W / 2 + 0.1);
    const g = new THREE.BoxGeometry(DECK_END - RAMP_END, 1.6, 0.4);
    g.translate((RAMP_END + DECK_END) / 2, DECK_Y - 1.6, z);
    steel.push(g);
    const rail = new THREE.BoxGeometry(Math.abs(DECK_END - RAMP_END), 0.12, 0.12);
    rail.translate((RAMP_END + DECK_END) / 2, DECK_Y + 1.05, z);
    steel.push(rail);
  }
  for (let x = RAMP_END; x >= DECK_END; x -= 8) {
    for (const s of [-1, 1]) {
      const z = BRIDGE_Z + s * (DECK_W / 2 + 0.1);
      steel.push(beam(V(x, DECK_Y - 2.4, z), V(x - 4, DECK_Y - 0.8, z), 0.12));
      steel.push(beam(V(x - 4, DECK_Y - 0.8, z), V(x - 8, DECK_Y - 2.4, z), 0.12));
      steel.push(beam(V(x, DECK_Y, z), V(x, DECK_Y + 1.05, z), 0.06));
    }
  }
  // Towers: two stepped legs each side of the deck, Art Deco portals between.
  const towerBoxes: Array<[number, number, number, number, number, number]> = [];
  for (const tx of [TOWER_E, TOWER_W]) {
    for (const s of [-1, 1]) {
      const z = BRIDGE_Z + s * (DECK_W / 2 + 1.6);
      const stages: Array<[number, number, number]> = [
        [-6, 22, 3.2],
        [22, 44, 2.7],
        [44, TOWER_H, 2.2],
      ];
      for (const [y0, y1, w] of stages) {
        const g = new THREE.BoxGeometry(w, y1 - y0, w * 1.25);
        g.translate(tx, (y0 + y1) / 2, z);
        steel.push(g);
      }
      towerBoxes.push([tx - 1.6, tx + 1.6, z - 2, z + 2, -6, TOWER_H]);
    }
    for (const y of [DECK_Y + 13, 36, 50, TOWER_H - 2]) {
      const g = new THREE.BoxGeometry(2, y > 40 ? 2.6 : 3.4, DECK_W + 3.2);
      g.translate(tx, y, BRIDGE_Z);
      steel.push(g);
    }
    // The pier the tower stands on.
    const pier = new THREE.CylinderGeometry(6.5, 7.5, 12, 18);
    pier.scale(1, 1, 2.2);
    pier.translate(tx, -4.5, BRIDGE_Z);
    steel.push(pier);
  }
  for (const [x0, x1, z0, z1, y0, y1] of towerBoxes) boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: y0, height: y1 });

  // Main cables: a sag between the towers, a straight run to each anchorage.
  const cableTop = TOWER_H - 1.2;
  const sagLow = DECK_Y + 3;
  const cableY = (x: number) => {
    if (x <= TOWER_E && x >= TOWER_W) {
      const t = (x - TOWER_E) / (TOWER_W - TOWER_E);
      return sagLow + (cableTop - sagLow) * Math.pow(2 * t - 1, 2);
    }
    if (x > TOWER_E) return cableTop + ((sagLow - 2 - cableTop) * (x - TOWER_E)) / (RAMP_END + 6 - TOWER_E);
    return cableTop + ((sagLow - 2 - cableTop) * (TOWER_W - x)) / (TOWER_W - (DECK_END - 6));
  };
  const cables: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const z = BRIDGE_Z + s * (DECK_W / 2 + 1.6);
    const pts: THREE.Vector3[] = [];
    for (let x = RAMP_END + 6; x >= DECK_END - 6; x -= 4) pts.push(V(x, cableY(x), z));
    const curve = new THREE.CatmullRomCurve3(pts);
    cables.push(new THREE.TubeGeometry(curve, 90, 0.42, 6, false));
    // Suspenders every 5 m.
    for (let x = RAMP_END + 2; x >= DECK_END - 2; x -= 5) {
      const top = cableY(x);
      if (top - DECK_Y < 1.4) continue;
      cables.push(beam(V(x, DECK_Y + 0.2, z - s * 0.4), V(x, top, z), 0.07, 4));
    }
  }
  const steelMesh = new THREE.Mesh(keep(merge([...steel, ...cables])), orange);
  steelMesh.castShadow = !opts.lowDetail;
  group.add(steelMesh);

  // The city-side abutment and the approach columns.
  {
    const parts: THREE.BufferGeometry[] = [];
    for (let x = RAMP_END + 4; x < SHORE_X - 10; x += 12) {
      const top = ((SHORE_X - x) / (SHORE_X - RAMP_END)) * DECK_Y - 0.9;
      for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(1.4, top + 6, 1.4);
        g.translate(x, (top - 6) / 2, BRIDGE_Z + s * (DECK_W / 2 - 1.5));
        parts.push(g);
      }
    }
    group.add(new THREE.Mesh(keep(merge(parts)), concrete));
  }

  // Deck lamps, both sides, every 20 m.
  const lampParts: THREE.BufferGeometry[] = [];
  const postParts: THREE.BufferGeometry[] = [];
  for (let x = RAMP_END - 6; x > DECK_END; x -= 20) {
    for (const s of [-1, 1]) {
      const z = BRIDGE_Z + s * (DECK_W / 2 - 0.3);
      const p = new THREE.CylinderGeometry(0.07, 0.09, 5, 6);
      p.translate(x, DECK_Y + 2.5, z);
      postParts.push(p);
      const h = new THREE.BoxGeometry(0.9, 0.25, 0.4);
      h.translate(x, DECK_Y + 5, z - s * 0.4);
      lampParts.push(h);
    }
  }
  group.add(new THREE.Mesh(keep(merge(postParts)), orange));
  group.add(new THREE.Mesh(keep(merge(lampParts)), lampMat));

  // A sign over the city-side approach.
  {
    const t = keep(signTexture([{ text: "VIBE GATE BRIDGE", size: 92, color: "#ffe9c2" }, { text: "TO PENGUIN POINT  ➜", size: 54, color: "#ffffff" }], "#7a1d17", 1024, 256, "#ffe9c2"));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15 }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(10, 2.5)), m);
    sign.position.set(SHORE_X - 4, 6.2, BRIDGE_Z);
    sign.rotation.y = Math.PI / 2;
    group.add(sign);
    const back = new THREE.Mesh(sign.geometry, m);
    back.position.set(SHORE_X - 4.05, 6.2, BRIDGE_Z);
    back.rotation.y = -Math.PI / 2;
    group.add(back);
    const g = new THREE.BoxGeometry(0.3, 7.5, 0.3);
    const posts = merge([g.clone().translate(SHORE_X - 4, 3.75, BRIDGE_Z - 5.6), g.clone().translate(SHORE_X - 4, 3.75, BRIDGE_Z + 5.6)]);
    g.dispose();
    group.add(new THREE.Mesh(keep(posts), orange));
  }

  // ---- Penguin Point ----------------------------------------------------------------
  // Where the bridge lands: a snowy island, home of the penguins and their
  // three snow palaces (src/city/snow/factions.ts builds those). The old
  // prison that used to stand here moved out into the bay (./prison.ts).
  const rockMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 1, flatShading: true }));
  const snowTop = keep(new THREE.MeshStandardMaterial({ color: 0xf3f7fc, roughness: 0.95 }));
  snowTop.userData.noSnow = true;
  buildIslet({ group, boxes, keep, x: ROCK_X, z: ROCK_Z, top: ROCK_TOP, r: ROCK_R, cliff: rockMat, cap: snowTop });
  {
    // Drifts round the rim, ice spires and a couple of igloos in the gaps
    // between the palaces, so the island reads as snow from the bridge.
    const ice = keep(new THREE.MeshStandardMaterial({ color: 0xb9e3ff, roughness: 0.25, metalness: 0.05, emissive: 0x2a6f9a, emissiveIntensity: 0.18, flatShading: true }));
    ice.userData.noSnow = true;
    const drift: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.sin(i * 3.1) * 0.08;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.22) continue; // the bridge landing
      if (Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2))) < 0.12) continue; // north dock
      const r = ROCK_R - 2.2;
      const g = new THREE.SphereGeometry(2.2 + (i % 3) * 0.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(1.6, 0.55, 1);
      g.rotateY(-a);
      g.translate(ROCK_X + Math.cos(a) * r, ROCK_TOP, ROCK_Z + Math.sin(a) * r);
      drift.push(g);
    }
    const igloo = (x: number, z: number, face: number) => {
      const d = new THREE.SphereGeometry(2.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      d.translate(x, ROCK_TOP, z);
      drift.push(d);
      const t = new THREE.CylinderGeometry(0.9, 0.9, 1.8, 10, 1, false, 0, Math.PI);
      t.rotateZ(Math.PI / 2);
      t.rotateY(face);
      t.translate(x + Math.sin(face) * 2.2, ROCK_TOP + 0, z + Math.cos(face) * 2.2);
      drift.push(t);
      boxes.push({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.8, maxZ: z + 1.8, base: ROCK_TOP, height: ROCK_TOP + 2 });
    };
    igloo(ROCK_X - 22, ROCK_Z - 34, 0.6);
    igloo(ROCK_X - 38, ROCK_Z - 16, 1.2);
    const dm = new THREE.Mesh(keep(merge(drift)), snowTop);
    dm.receiveShadow = true;
    dm.castShadow = !opts.lowDetail;
    group.add(dm);
    const spires: THREE.BufferGeometry[] = [];
    const spire = (x: number, z: number, h: number, tilt: number) => {
      const g = new THREE.ConeGeometry(0.7 + h * 0.06, h, 5);
      g.rotateZ(tilt);
      g.translate(x, ROCK_TOP + h / 2 - 0.3, z);
      spires.push(g);
    };
    for (const [dx, dz, h, t] of [[-38, 14, 6, 0.1], [-36, 18, 3.5, -0.2], [-35, 10, 4, 0.25], [34, -24, 5, -0.12], [37, -20, 3, 0.3], [-8, 40, 4.5, 0.15], [-4, 42, 2.8, -0.3]] as const) spire(ROCK_X + dx, ROCK_Z + dz, h, t);
    const sm = new THREE.Mesh(keep(merge(spires)), ice);
    sm.castShadow = !opts.lowDetail;
    group.add(sm);
    // A sign at the landing.
    const st = keep(signTexture([{ text: "PENGUIN POINT", size: 104, color: "#16324f" }, { text: "PENGUIN FACTIONS  ·  SLED RUN", size: 44, color: "#2b6fa8" }], "#eef6ff", 1024, 256, "#16324f"));
    const sgm = keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.7, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.12 }));
    sgm.userData.noSnow = true;
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 2.25)), sgm);
    const sx = ROCK_X + ROCK_R - 5;
    sign.position.set(sx, ROCK_TOP + 4.2, ROCK_Z + DECK_W / 2 + 2.2);
    sign.rotation.y = Math.PI / 2;
    group.add(sign);
    const back = new THREE.Mesh(sign.geometry, sgm);
    back.position.set(sx - 0.05, ROCK_TOP + 4.2, ROCK_Z + DECK_W / 2 + 2.2);
    back.rotation.y = -Math.PI / 2;
    group.add(back);
    const post = new THREE.BoxGeometry(0.25, 5.4, 0.25);
    group.add(new THREE.Mesh(keep(merge([post.clone().translate(sx, ROCK_TOP + 2.7, ROCK_Z + DECK_W / 2 + 2.2 - 4.3), post.clone().translate(sx, ROCK_TOP + 2.7, ROCK_Z + DECK_W / 2 + 2.2 + 4.3)])), concrete));
    post.dispose();
  }
  const wood = keep(new THREE.MeshStandardMaterial({ color: 0x8a6b4c, roughness: 0.95 }));
  const penguinDock = buildDock({ group, boxes, keep, x: ROCK_X + 6, z: ROCK_Z, top: ROCK_TOP, r: ROCK_R, side: -1, wood, stone: concrete });

  // ---- The Rock, out on its own --------------------------------------------------------
  const prison = buildPrison({ group, boxes, keep, concrete, wood });

  // ---- City pier and the Vibe Ferry ------------------------------------------------------
  const PIER_Z = BRIDGE_Z - 36;
  const PIER_X0 = SHORE_X - 14;
  const PIER_X1 = SHORE_X - 62;
  {
    const g = new THREE.BoxGeometry(PIER_X0 - PIER_X1, 0.4, 4);
    g.translate((PIER_X0 + PIER_X1) / 2, 1.3, PIER_Z);
    const piles: THREE.BufferGeometry[] = [g];
    for (let x = PIER_X1 + 1; x < PIER_X0; x += 4) for (const s of [-1, 1]) piles.push(new THREE.CylinderGeometry(0.18, 0.18, 3, 6).translate(x, -0.2, PIER_Z + s * 1.8));
    // A ticket booth and a sign at the shore end.
    piles.push(new THREE.BoxGeometry(2.2, 2.6, 2.2).translate(PIER_X0 - 2, 2.8, PIER_Z - 2.9));
    const pm = new THREE.Mesh(keep(merge(piles)), wood);
    pm.castShadow = !opts.lowDetail;
    group.add(pm);
    boxes.push({ minX: PIER_X1, maxX: PIER_X0, minZ: PIER_Z - 2, maxZ: PIER_Z + 2, base: 0.9, height: 1.5 });
    // From the sand up onto the pier: a short run of thin steps.
    stepRampZ(PIER_X0, PIER_X0 + 14, PIER_Z, 0.5, 1.5);
    const st = keep(signTexture([{ text: "VIBE FERRY", size: 100, color: "#ffffff" }, { text: "THE ROCK  ·  PENGUIN POINT", size: 44, color: "#d7ecff" }], "#1f6fb5", 1024, 256, "#ffffff"));
    const sm = keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.15 }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 1.5)), sm);
    sign.position.set(PIER_X0 + 1, 4.6, PIER_Z);
    sign.rotation.y = Math.PI / 2;
    const back = new THREE.Mesh(sign.geometry, sm);
    back.position.set(PIER_X0 + 0.95, 4.6, PIER_Z);
    back.rotation.y = -Math.PI / 2;
    group.add(sign, back);
    const post = new THREE.BoxGeometry(0.2, 4.4, 0.2);
    group.add(new THREE.Mesh(keep(merge([post.clone().translate(PIER_X0 + 1, 2.2, PIER_Z - 2.9), post.clone().translate(PIER_X0 + 1, 2.2, PIER_Z + 2.9)])), orange));
    post.dispose();
  }
  const ferry = buildFerry({
    boxes,
    keep,
    stops: [
      { name: "Vibe City pier", end: new THREE.Vector3(PIER_X1, 1.5, PIER_Z), out: new THREE.Vector3(-1, 0, 0) },
      { name: "The Rock", end: prison.dock.end, out: prison.dock.out },
      { name: "Penguin Point", end: penguinDock.end, out: penguinDock.out },
    ],
  });
  group.add(ferry.group);

  let day = true;
  let t = 0;
  return {
    group,
    spots: {
      bridge: new THREE.Vector3((TOWER_E + TOWER_W) / 2, DECK_Y + 0.2, BRIDGE_Z),
      rock: prison.spot,
      penguins: new THREE.Vector3(ROCK_X + 30, ROCK_TOP + 0.2, ROCK_Z),
      pier: new THREE.Vector3(PIER_X0 - 6, 1.7, PIER_Z),
    },
    ferry,
    setDay(d) {
      day = d;
      lampMat.emissiveIntensity = d ? 0 : 2.2;
      prison.setDay(d);
      ferry.setDay(d);
    },
    update(dt) {
      t += dt;
      prison.update(dt, t);
      ferry.update(dt);
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };
}
