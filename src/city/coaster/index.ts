/**
 * Vibe Coaster: a steel roller coaster on its own deck beside Vibe Pier.
 *
 * `track.ts` is the track and the clock. A four-car train runs the lap on the
 * wall clock, stops in the station for a few seconds, and E there puts you in
 * the second car for one lap: chain lift, the drop, a vertical loop, the
 * camelback and back. Riding is the pier's scheme: `ride()` returns where to
 * stand each frame and City moves you.
 *
 * Budget: no real lights, the structure is a few merged meshes, ties and
 * supports are instanced, and the cars are the only thing that moves.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import {
  BOARD,
  CARS,
  CAR_GAP,
  DECK,
  DECK_BOX,
  DWELL,
  SPAWN,
  WAKE_R,
  buildTrack,
  headIndex,
  lapClock,
  nearBoard,
  onDeck,
  poseAt,
  type Pose,
} from "./track";

export interface CoasterHost {
  say(text: string, emoji: string): void;
  sound?(k: "chime"): void;
}

export interface CoasterUi {
  near: boolean;
  riding: boolean;
  /** Seconds until the train is in the station, 0 when it is boarding now. */
  wait: number;
  boarding: boolean;
}

export interface CoasterRideState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  done: boolean;
}

export interface Coaster {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  act(p: THREE.Vector3): boolean;
  canAct(p: THREE.Vector3): boolean;
  riding(): boolean;
  ride(dt: number): CoasterRideState | null;
  hopOff(force?: boolean): THREE.Vector3 | null;
  ui(): CoasterUi;
  update(dt: number, player: THREE.Vector3): void;
  debug(): { tau: number; lapTime: number; riding: boolean; head: number };
  board(): void;
  dispose(): void;
}

const tmpColor = new THREE.Color();
function paint(g: THREE.BufferGeometry, hex: number) {
  tmpColor.set(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}
const strip = (g: THREE.BufferGeometry) => {
  const o = g.toNonIndexed();
  o.deleteAttribute("uv");
  return o;
};
function boxG(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  return paint(strip(new THREE.BoxGeometry(w, h, d).translate(x, y, z)), hex);
}

/** A tube along points, offset by side/up from each sample's frame. */
function tube(pts: THREE.Vector3[], r: number, seg: number) {
  const n = pts.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const tan = new THREE.Vector3();
  const ref = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const u = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tan.copy(pts[(i + 1) % n]).sub(pts[(i + n - 1) % n]).normalize();
    if (i === 0) u.copy(ref).addScaledVector(tan, -ref.dot(tan)).normalize();
    else u.addScaledVector(tan, -u.dot(tan)).normalize();
    a.copy(u);
    b.crossVectors(tan, a);
    for (let k = 0; k < seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      pos.push(pts[i].x + (a.x * Math.cos(th) + b.x * Math.sin(th)) * r, pts[i].y + (a.y * Math.cos(th) + b.y * Math.sin(th)) * r, pts[i].z + (a.z * Math.cos(th) + b.z * Math.sin(th)) * r);
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < seg; k++) {
      const k2 = (k + 1) % seg;
      idx.push(i * seg + k, j * seg + k, j * seg + k2, i * seg + k, j * seg + k2, i * seg + k2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function signTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#1d3557";
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#ffd166";
  g.lineWidth = 6;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = "#ffd166";
  g.font = "bold 58px sans-serif";
  g.textAlign = "center";
  g.fillText("VIBE COASTER", 256, 68);
  g.fillStyle = "#f1faee";
  g.font = "24px sans-serif";
  g.fillText("loop · drop · hold on", 256, 106);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildCoaster(host: CoasterHost, opts: { lowDetail?: boolean } = {}): Coaster {
  const low = !!opts.lowDetail;
  const tr = buildTrack();
  const group = new THREE.Group();
  group.name = "vibe-coaster";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const { x0, x1, z0, z1 } = DECK_BOX;
  const woodMat = keep(new THREE.MeshStandardMaterial({ color: 0xcdb08a, roughness: 0.9 }));
  const paintMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));

  // ---- Deck, pilings and railings ----------------------------------------
  boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base: DECK - 0.4, height: DECK });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.32, z1 - z0).translate((x0 + x1) / 2, DECK - 0.16, (z0 + z1) / 2), woodMat);
  deck.receiveShadow = true;
  group.add(deck);

  const parts: THREE.BufferGeometry[] = [];
  for (let x = x0 + 3; x < x1; x += 9) {
    for (const z of [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4]) {
      parts.push(paint(strip(new THREE.CylinderGeometry(0.28, 0.32, DECK + 7, low ? 5 : 7).translate(x, (DECK - 7) / 2 - 0.3, z)), 0x5a4430));
    }
  }
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 2.4));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      parts.push(boxG(0.14, 1.05, 0.14, ax + (bx - ax) * t, DECK + 0.52, az + (bz - az) * t, 0xf5f1e8));
    }
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    parts.push(boxG(Math.abs(bx - ax) + 0.08, 0.07, Math.abs(bz - az) + 0.08, cx, DECK + 1.05, cz, 0xf5f1e8));
    boxes.push({ minX: Math.min(ax, bx) - 0.12, maxX: Math.max(ax, bx) + 0.12, minZ: Math.min(az, bz) - 0.12, maxZ: Math.max(az, bz) + 0.12, base: DECK, height: DECK + 1.05 });
  };
  rail(x0, z0 + 0.12, x1, z0 + 0.12);
  rail(x1 - 0.12, z0, x1 - 0.12, z1);
  rail(x0 + 0.12, z0, x0 + 0.12, z1);
  // The south edge: the pier head's rail covers x -352 to -300 (with its gap).
  rail(x0, z1 - 0.12, -352, z1 - 0.12);
  rail(-300, z1 - 0.12, x1, z1 - 0.12);

  // ---- Track --------------------------------------------------------------
  const step = 2;
  const centre: THREE.Vector3[] = [];
  const railA: THREE.Vector3[] = [];
  const railB: THREE.Vector3[] = [];
  const spine: THREE.Vector3[] = [];
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const U = new THREE.Vector3();
  const S = new THREE.Vector3();
  const frame = (i: number) => {
    P.fromArray(tr.pos, i * 3);
    T.fromArray(tr.tan, i * 3);
    U.fromArray(tr.up, i * 3);
    S.crossVectors(T, U).normalize();
  };
  for (let i = 0; i < tr.n; i += step) {
    frame(i);
    centre.push(P.clone());
    railA.push(P.clone().addScaledVector(S, 0.6));
    railB.push(P.clone().addScaledVector(S, -0.6));
    spine.push(P.clone().addScaledVector(U, -0.85));
  }
  const seg = low ? 4 : 6;
  const trackParts = [
    paint(tube(railA, 0.09, seg), 0xe63946),
    paint(tube(railB, 0.09, seg), 0xe63946),
    paint(tube(spine, 0.14, seg), 0xf1faee),
  ];
  const trackMesh = new THREE.Mesh(mergeGeometries(trackParts, false), paintMat);
  trackMesh.castShadow = true;
  trackMesh.frustumCulled = false;
  group.add(trackMesh);
  for (const g of trackParts) g.dispose();

  // Ties, and the spokes joining the rails to the spine.
  const tieGeo = keep(new THREE.BoxGeometry(1.4, 0.08, 0.2));
  const tieMat = keep(new THREE.MeshStandardMaterial({ color: 0x9aa7b5, roughness: 0.6, metalness: 0.4 }));
  const tieStep = 6;
  const ties = new THREE.InstancedMesh(tieGeo, tieMat, Math.ceil(tr.n / tieStep));
  const m4 = new THREE.Matrix4();
  const dummy = new THREE.Object3D();
  let tc = 0;
  for (let i = 0; i < tr.n; i += tieStep) {
    frame(i);
    m4.makeBasis(S, U, T.clone().negate());
    dummy.matrix.copy(m4).setPosition(P.x, P.y, P.z);
    ties.setMatrixAt(tc++, dummy.matrix);
  }
  ties.count = tc;
  ties.frustumCulled = false;
  group.add(ties);

  // Supports: columns from the track to the deck, skipping the loop.
  const colGeo = keep(new THREE.CylinderGeometry(0.2, 0.26, 1, 6));
  const colMat = keep(new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.6, metalness: 0.3 }));
  const cols: Array<[number, number, number]> = [];
  for (let i = 0; i < tr.n; i += Math.round(9 / tr.ds)) {
    if (i >= tr.iLoopA && i <= tr.iLoopB) continue;
    frame(i);
    const top = P.y - 0.95;
    if (top - DECK > 2.2) cols.push([P.x, top, P.z]);
  }
  // Four legs under the loop's ring.
  for (const k of [0.25, 0.75]) {
    const i = Math.round(tr.iLoopA + (tr.iLoopB - tr.iLoopA) * k);
    frame(i);
    cols.push([P.x, 3, P.z + 1.5]);
  }
  const colMesh = new THREE.InstancedMesh(colGeo, colMat, Math.max(1, cols.length));
  cols.forEach(([x, top, z], i) => {
    const h = top - DECK;
    dummy.position.set(x, DECK + h / 2, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    colMesh.setMatrixAt(i, dummy.matrix);
  });
  colMesh.count = cols.length;
  colMesh.frustumCulled = false;
  group.add(colMesh);

  // ---- Station ------------------------------------------------------------
  const sx0 = -328;
  const sx1 = -296;
  const platform = (zA: number, zB: number) => {
    parts.push(boxG(sx1 - sx0, 0.9, zB - zA, (sx0 + sx1) / 2, DECK + 0.45, (zA + zB) / 2, 0xd9d2c3));
    boxes.push({ minX: sx0, maxX: sx1, minZ: zA, maxZ: zB, base: DECK, height: DECK + 0.9 });
  };
  platform(-99.6, -95.4);
  for (const x of [sx0 + 1, sx1 - 1]) for (const z of [-106, -98.5]) parts.push(boxG(0.3, 6, 0.3, x, DECK + 3, z, 0x1d3557));
  parts.push(boxG(sx1 - sx0 + 2, 0.5, 9, (sx0 + sx1) / 2, DECK + 6.2, -102.2, 0xe63946));
  parts.push(boxG(sx1 - sx0 + 2, 0.2, 9.4, (sx0 + sx1) / 2, DECK + 6.55, -102.2, 0xf1faee));
  // Queue rail along the platform's front.
  parts.push(boxG(sx1 - sx0, 0.08, 0.08, (sx0 + sx1) / 2, DECK + 1.9, -95.6, 0xf1faee));
  const structure = new THREE.Mesh(mergeGeometries(parts, false), paintMat);
  structure.castShadow = true;
  group.add(structure);
  for (const g of parts) g.dispose();
  const signMap = signTexture();
  if (signMap) keep(signMap);
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signMap ?? undefined, color: signMap ? 0xffffff : 0x1d3557 }));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), signMat);
  sign.position.set((sx0 + sx1) / 2, DECK + 8.6, -97.6);
  keep(sign.geometry);
  group.add(sign);
  const signBack = new THREE.Mesh(sign.geometry, signMat);
  signBack.position.set(sign.position.x, sign.position.y, -106.8);
  signBack.rotation.y = Math.PI;
  group.add(signBack);
  for (const x of [sx0 + 2, sx1 - 2]) {
    const post = boxG(0.2, 2.4, 0.2, x, DECK + 7.4, -97.6, 0x1d3557);
    const m = new THREE.Mesh(post, paintMat);
    group.add(m);
    keep(post);
  }

  // ---- The train ----------------------------------------------------------
  const CAR_COLS = [0xffd166, 0xef476f, 0x06d6a0, 0x118ab2];
  const carGeos: THREE.BufferGeometry[] = [];
  const mkCar = (hex: number) => {
    const gs = [
      boxG(1.9, 0.5, 2.6, 0, 0.25, 0, hex),
      boxG(1.9, 0.7, 0.5, 0, 0.85, 1.05, hex),
      boxG(0.1, 0.5, 2.0, 0.95, 0.75, -0.1, hex),
      boxG(0.1, 0.5, 2.0, -0.95, 0.75, -0.1, hex),
      boxG(1.5, 0.5, 0.6, 0, 0.75, 0.5, 0x222b3a),
      boxG(0.1, 0.1, 1.3, 0, 1.0, -0.6, 0xdddddd),
    ];
    const g = mergeGeometries(gs, false)!;
    for (const x of gs) x.dispose();
    carGeos.push(g);
    return g;
  };
  const cars: THREE.Mesh[] = [];
  for (let i = 0; i < CARS; i++) {
    const m = new THREE.Mesh(mkCar(CAR_COLS[i % CAR_COLS.length]), paintMat);
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.castShadow = true;
    group.add(m);
    cars.push(m);
  }

  // ---- State --------------------------------------------------------------
  const pose: Pose = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, ux: 0, uy: 1, uz: 0 };
  const side = new THREE.Vector3();
  const upV = new THREE.Vector3();
  const back = new THREE.Vector3();
  const wall = () => Date.now() / 1000;
  let riding: { endLap: number; said: boolean } | null = null;
  let near = false;
  let lastYaw = 0;
  let awake = false;
  let ui: CoasterUi = { near: false, riding: false, wait: 0, boarding: false };

  const placeCars = (tau: number) => {
    const head = headIndex(tr, tau);
    for (let i = 0; i < CARS; i++) {
      poseAt(tr, head - (i * CAR_GAP) / tr.ds, pose);
      upV.set(pose.ux, pose.uy, pose.uz);
      back.set(-pose.tx, -pose.ty, -pose.tz);
      side.crossVectors(upV, back);
      cars[i].matrix.makeBasis(side, upV, back).setPosition(pose.x + pose.ux * 0.45, pose.y + pose.uy * 0.45, pose.z + pose.uz * 0.45);
      cars[i].matrixWorldNeedsUpdate = true;
    }
    return head;
  };

  const status = () => {
    const { tau } = lapClock(tr, wall());
    const boarding = tau < DWELL - 0.5;
    return { tau, boarding, wait: boarding ? 0 : Math.ceil(tr.lapTime - tau) };
  };

  const seat = (done: boolean): CoasterRideState => {
    const { tau } = lapClock(tr, wall());
    const head = headIndex(tr, tau);
    poseAt(tr, head - CAR_GAP / tr.ds, pose);
    const hl = Math.hypot(pose.tx, pose.tz);
    if (hl > 0.35) lastYaw = Math.atan2(-pose.tx, -pose.tz);
    return { x: pose.x + pose.ux * 0.55, y: pose.y + pose.uy * 0.5 - 0.7, z: pose.z + pose.uz * 0.55, yaw: lastYaw, done };
  };

  const stationDrop = () => new THREE.Vector3(BOARD.x + 1, DECK + 0.95, BOARD.z + 0.5);

  const doBoard = () => {
    const s = status();
    if (!s.boarding) {
      host.say(`Next train in ${s.wait} s`, "🎢");
      return;
    }
    const { lap } = lapClock(tr, wall());
    riding = { endLap: lap + 1, said: false };
    host.sound?.("chime");
    host.say("Hands up! Here we go.", "🎢");
  };

  placeCars(DWELL);

  return {
    group,
    boxes,
    snowMaterials: [woodMat],
    spawn: new THREE.Vector3(SPAWN.x, DECK + 0.5, SPAWN.z),
    spawnYaw: SPAWN.yaw,
    entrance: new THREE.Vector3(-325, 0.5, -90),
    act(p) {
      if (riding) {
        const d = this.hopOff();
        return !!d;
      }
      if (!nearBoard(p.x, p.z)) return false;
      doBoard();
      return true;
    },
    canAct: (p) => !!riding || nearBoard(p.x, p.z),
    riding: () => !!riding,
    ride() {
      if (!riding) return null;
      const { lap } = lapClock(tr, wall());
      const { tau } = lapClock(tr, wall());
      if (!riding.said && tau > tr.tau[tr.iCrest]) {
        riding.said = true;
        host.say("Hold on!", "😱");
      }
      if (lap >= riding.endLap && tau >= 0) {
        riding = null;
        host.say("Wasn't that something? Ride it again!", "🎢");
        const d = stationDrop();
        return { x: d.x, y: d.y, z: d.z, yaw: Math.PI, done: true };
      }
      return seat(false);
    },
    hopOff(force) {
      if (!riding) return null;
      // Only in the station: nobody steps off at the top of the loop.
      if (!force && !status().boarding) {
        host.say("Stay seated until the train stops.", "🎢");
        return null;
      }
      riding = null;
      return stationDrop();
    },
    ui: () => ui,
    update(dt, player) {
      void dt;
      const d = Math.hypot(player.x - (DECK_BOX.x0 + DECK_BOX.x1) / 2, player.z - (DECK_BOX.z0 + DECK_BOX.z1) / 2);
      const wake = d < WAKE_R || !!riding;
      if (!wake) {
        awake = false;
        near = false;
        ui = { near: false, riding: false, wait: 0, boarding: false };
        return;
      }
      awake = true;
      placeCars(lapClock(tr, wall()).tau);
      near = (onDeck(player.x, player.z) || nearBoard(player.x, player.z)) && nearBoard(player.x, player.z);
      const s = status();
      const next: CoasterUi = { near, riding: !!riding, wait: s.wait, boarding: s.boarding };
      if (next.near !== ui.near || next.riding !== ui.riding || next.wait !== ui.wait || next.boarding !== ui.boarding) ui = next;
    },
    debug: () => ({ tau: lapClock(tr, wall()).tau, lapTime: tr.lapTime, riding: !!riding, head: awake ? headIndex(tr, lapClock(tr, wall()).tau) : -1 }),
    board() {
      doBoard();
    },
    dispose() {
      for (const g of carGeos) g.dispose();
      trackMesh.geometry.dispose();
      structure.geometry.dispose();
      deck.geometry.dispose();
      colMesh.dispose();
      ties.dispose();
      for (const m of [paintMat]) m.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
