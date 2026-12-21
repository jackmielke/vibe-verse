/**
 * Hypernova, Vibe Park's coaster: the track, its supports, the station and the
 * train. `track.ts` is the maths; this is the steel.
 *
 * Budget: the rails and spine are one merged mesh, the ties, the columns and
 * the footings are three instanced meshes, the station is one merged mesh,
 * and the five cars are a mesh each (they are the only things that move).
 * No real lights: the LED strip under the spine and the station's bulbs glow
 * by colour alone, brighter at night.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { CARS, CAR_GAP, GY, HEART, PARK_AT, STATION, STOP_X, onIsland, parkClock, toLocal } from "./layout";
import { buildTrack, headIndex, lapClock, poseAt, speedAt, type Pose, type Track } from "./track";

const tmpColor = new THREE.Color();
export function paint(g: THREE.BufferGeometry, hex: number) {
  const o = g.index ? g.toNonIndexed() : g;
  if (o !== g) g.dispose();
  if (o.getAttribute("uv")) o.deleteAttribute("uv");
  if (!o.getAttribute("normal")) o.computeVertexNormals();
  tmpColor.set(hex);
  const n = o.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = tmpColor.r;
    arr[i * 3 + 1] = tmpColor.g;
    arr[i * 3 + 2] = tmpColor.b;
  }
  o.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return o;
}
export function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, hex: number) {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
}

/** A round tube through points (closed when `closed`). */
function tube(pts: THREE.Vector3[], r: number, seg: number, closed: boolean) {
  const n = pts.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const tan = new THREE.Vector3();
  const u = new THREE.Vector3(0, 1, 0);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const nx = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    const pv = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)];
    tan.copy(nx).sub(pv).normalize();
    u.addScaledVector(tan, -u.dot(tan));
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0).addScaledVector(tan, -tan.x);
    u.normalize();
    a.copy(u);
    b.crossVectors(tan, a);
    for (let k = 0; k < seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      pos.push(pts[i].x + (a.x * Math.cos(th) + b.x * Math.sin(th)) * r, pts[i].y + (a.y * Math.cos(th) + b.y * Math.sin(th)) * r, pts[i].z + (a.z * Math.cos(th) + b.z * Math.sin(th)) * r);
    }
  }
  const rings = closed ? n : n - 1;
  for (let i = 0; i < rings; i++) {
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
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return null;
  const grad = g.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, "#1a0638");
  grad.addColorStop(1, "#2b0a5c");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = "#ff4fd8";
  g.lineWidth = 10;
  g.strokeRect(10, 10, 1004, 236);
  g.shadowColor = "#7df9ff";
  g.shadowBlur = 28;
  g.fillStyle = "#e8fdff";
  g.font = "italic 900 132px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("HYPERNOVA", 512, 118);
  g.shadowBlur = 10;
  g.shadowColor = "#ff4fd8";
  g.fillStyle = "#ffb3f0";
  g.font = "bold 34px sans-serif";
  g.fillText("54 M DROP  ·  LOOP  ·  ZERO-G ROLL  ·  HELIX", 512, 212);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface CoasterParts {
  group: THREE.Group;
  boxes: WorldBox[];
  track: Track;
  /** Seconds into the lap now. */
  tau(): number;
  /** Place the train for the wall clock; returns the head's index. */
  place(): number;
  /** The rider's seat (front car, front row, left): eye position, forward and up, world. */
  /** Seat `slot` of the front car (0 front left, 1 front right, 2 and 3 the row behind). */
  seat(head: number, out: { eye: THREE.Vector3; fwd: THREE.Vector3; up: THREE.Vector3; hip: THREE.Vector3 }, slot?: number): void;
  /** Hide the dummy rider in your own seat (POV) or show it. */
  showSeatDummy(v: boolean, slot?: number): void;
  speed(head: number): number;
  setNight(k: number): void;
  dispose(): void;
}

const wall = () => parkClock.now();

export function buildHypernova(opts: { low: boolean }): CoasterParts {
  const low = opts.low;
  const tr = buildTrack();
  const group = new THREE.Group();
  group.name = "hypernova";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const paintMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 }));
  const steelMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.45 }));
  const glowMat = keep(new THREE.MeshBasicMaterial({ color: 0x7a3cff }));

  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const U = new THREE.Vector3();
  const S = new THREE.Vector3();
  const C = new THREE.Vector3();
  const frame = (i: number) => {
    P.fromArray(tr.heart, i * 3);
    T.fromArray(tr.tan, i * 3);
    U.fromArray(tr.up, i * 3);
    S.crossVectors(T, U).normalize();
    C.copy(P).addScaledVector(U, -HEART);
  };

  // ---- Rails, spine, LED strip -------------------------------------------
  const step = low ? 3 : 2;
  const railA: THREE.Vector3[] = [];
  const railB: THREE.Vector3[] = [];
  const spine: THREE.Vector3[] = [];
  const led: THREE.Vector3[] = [];
  for (let i = 0; i < tr.n; i += step) {
    frame(i);
    railA.push(C.clone().addScaledVector(S, 0.62));
    railB.push(C.clone().addScaledVector(S, -0.62));
    spine.push(C.clone().addScaledVector(U, -0.62));
    led.push(C.clone().addScaledVector(U, -0.98));
  }
  const seg = low ? 5 : 8;
  const trackGeo = mergeGeometries(
    [paint(tube(railA, 0.11, seg, true), 0xeef2f8), paint(tube(railB, 0.11, seg, true), 0xeef2f8), paint(tube(spine, 0.36, low ? 6 : 10, true), 0x6b2bd6)],
    false,
  )!;
  const trackMesh = new THREE.Mesh(trackGeo, steelMat);
  trackMesh.castShadow = true;
  trackMesh.frustumCulled = false;
  group.add(trackMesh);
  const ledMesh = new THREE.Mesh(keep(tube(led, 0.09, 4, true)), glowMat);
  ledMesh.frustumCulled = false;
  group.add(ledMesh);

  // Ties: a crossbar between the rails and a web down to the spine.
  const tieGeo = keep(
    mergeGeometries([new THREE.BoxGeometry(1.42, 0.1, 0.14), new THREE.BoxGeometry(0.1, 0.62, 0.12).translate(0, -0.31, 0), new THREE.BoxGeometry(0.9, 0.08, 0.12).translate(0, -0.6, 0)].map((g) => g.toNonIndexed()), false)!,
  );
  const tieMat = keep(new THREE.MeshStandardMaterial({ color: 0x8e96a8, roughness: 0.45, metalness: 0.5 }));
  const tieEvery = Math.max(2, Math.round(1.25 / tr.ds));
  const ties = new THREE.InstancedMesh(tieGeo, tieMat, Math.ceil(tr.n / tieEvery));
  const m4 = new THREE.Matrix4();
  const back = new THREE.Vector3();
  let tc = 0;
  for (let i = 0; i < tr.n; i += tieEvery) {
    frame(i);
    back.copy(T).negate();
    m4.makeBasis(S, U, back).setPosition(C.x, C.y - 0.0, C.z);
    ties.setMatrixAt(tc++, m4);
  }
  ties.count = tc;
  ties.frustumCulled = false;
  group.add(ties);

  // The lift's chain and its catwalk, with a handrail.
  const kit: THREE.BufferGeometry[] = [];
  const liftRail: THREE.Vector3[] = [];
  for (let i = tr.iLiftA; i <= tr.iCrest; i += step) {
    frame(i);
    const g = new THREE.BoxGeometry(0.22, 0.08, tr.ds * step + 0.02);
    m4.makeBasis(S, U, back.copy(T).negate()).setPosition(C.x + U.x * 0.04, C.y + U.y * 0.04, C.z + U.z * 0.04);
    kit.push(paint(g.applyMatrix4(m4), 0x2a2d33));
    const w = new THREE.BoxGeometry(0.9, 0.06, tr.ds * step + 0.05);
    m4.makeBasis(S, U, back).setPosition(C.x + S.x * 1.45 - U.x * 0.2, C.y + S.y * 1.45 - U.y * 0.2, C.z + S.z * 1.45 - U.z * 0.2);
    kit.push(paint(w.applyMatrix4(m4), 0x9aa3b2));
    liftRail.push(C.clone().addScaledVector(S, 1.85).addScaledVector(U, 0.75));
  }
  if (liftRail.length > 2) kit.push(paint(tube(liftRail, 0.04, 4, false), 0xffd23f));

  // ---- Supports ------------------------------------------------------------
  // Columns rise from the lawn (or the water) to the spine; tall ones are an A
  // frame. None in the loop (it carries itself on four legs) or mid-roll.
  const cols: Array<[THREE.Vector3, THREE.Vector3, number]> = [];
  const groundAt = (x: number, z: number) => {
    const [lx, lz] = toLocal(x, z);
    return onIsland(lx, lz, 0.5) ? GY : -2.5;
  };
  const colStep = Math.round(7.5 / tr.ds);
  const top = new THREE.Vector3();
  for (let i = 0; i < tr.n; i += colStep) {
    if (tr.kind[i] & 6) continue;
    frame(i);
    if (U.y < 0.35) continue;
    top.copy(C).addScaledVector(U, -0.62);
    const g = groundAt(top.x, top.z);
    const h = top.y - g;
    if (h < 1.6) continue;
    // Not inside the station's roof.
    const [lx, lz] = toLocal(top.x, top.z);
    if (lz < STATION.platZ1 + 2 && lz > -64 && lx > STATION.x0 - 2 && lx < STATION.x1 + 2) continue;
    const r = h > 30 ? 0.62 : h > 14 ? 0.5 : 0.4;
    if (h > 16) {
      const sx = -T.z;
      const sz = T.x;
      const sl = Math.hypot(sx, sz) || 1;
      const spread = Math.min(7, h * 0.14);
      for (const s of [-1, 1]) cols.push([new THREE.Vector3(top.x + (sx / sl) * spread * s, g, top.z + (sz / sl) * spread * s), top.clone(), r]);
    } else cols.push([new THREE.Vector3(top.x, g, top.z), top.clone(), r]);
  }
  // The loop's four legs and the roll's two portals.
  for (const k of [0.04, 0.96]) {
    const i = Math.round(tr.loop[0] + (tr.loop[1] - tr.loop[0]) * k);
    frame(i);
    top.copy(C).addScaledVector(U, -0.62);
    for (const s of [-1, 1]) cols.push([new THREE.Vector3(top.x + s * 4, GY, top.z), top.clone(), 0.45]);
  }
  for (const i of [tr.roll[0] - 4, tr.roll[1] + 4]) {
    frame(i);
    top.copy(C).addScaledVector(U, -0.62);
    for (const s of [-1, 1]) cols.push([new THREE.Vector3(top.x, groundAt(top.x, top.z), top.z + s * 5), top.clone(), 0.45]);
  }
  const colGeo = keep(new THREE.CylinderGeometry(1, 1, 1, low ? 6 : 10).translate(0, 0.5, 0));
  const colMat = keep(new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 0.45, metalness: 0.35 }));
  const colMesh = new THREE.InstancedMesh(colGeo, colMat, Math.max(1, cols.length));
  const footGeo = keep(new THREE.CylinderGeometry(1, 1.15, 1, 8).translate(0, 0.5, 0));
  const footMat = keep(new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.9 }));
  const footMesh = new THREE.InstancedMesh(footGeo, footMat, Math.max(1, cols.length));
  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const scl = new THREE.Vector3();
  cols.forEach(([a, b, r], i) => {
    dir.copy(b).sub(a);
    const L = dir.length();
    q.setFromUnitVectors(yAxis, dir.normalize());
    scl.set(r, L, r);
    m4.compose(a, q, scl);
    colMesh.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(a.x, a.y - 0.4, a.z), new THREE.Quaternion(), scl.set(r * 2.1, 0.8, r * 2.1));
    footMesh.setMatrixAt(i, m4);
    // Columns on the lawn are solid.
    if (a.y >= GY - 0.1) boxes.push({ minX: a.x - r, maxX: a.x + r, minZ: a.z - r, maxZ: a.z + r, base: GY - 0.5, height: Math.min(b.y, GY + 6) });
  });
  colMesh.count = footMesh.count = cols.length;
  colMesh.castShadow = true;
  colMesh.frustumCulled = footMesh.frustumCulled = false;
  group.add(colMesh, footMesh);

  // ---- The station -----------------------------------------------------------
  const [ox, oz] = PARK_AT;
  const sx0 = ox + STATION.x0 - 2;
  const sx1 = ox + STATION.x1 + 2;
  const zT = oz + STATION.z;
  const pz0 = oz + STATION.platZ0;
  const pz1 = oz + STATION.platZ1;
  const st: THREE.BufferGeometry[] = [];
  st.push(boxAt(sx1 - sx0, 0.9, pz1 - pz0, (sx0 + sx1) / 2, GY + 0.45, (pz0 + pz1) / 2, 0xd8dbe2));
  boxes.push({ minX: sx0, maxX: sx1, minZ: pz0, maxZ: pz1, base: GY, height: GY + 0.9 });
  // A step down on the track side, and the far side's service walk.
  st.push(boxAt(sx1 - sx0, 0.9, 1.2, (sx0 + sx1) / 2, GY + 0.45, zT + 2.2, 0xc3c7cf));
  boxes.push({ minX: sx0, maxX: sx1, minZ: zT + 1.6, maxZ: zT + 2.8, base: GY, height: GY + 0.9 });
  // Air gates along the platform edge, one per row.
  for (let k = 0; k < CARS; k++) {
    const cx = ox + STOP_X - k * CAR_GAP;
    for (const gx of [cx + 0.5, cx - 0.62]) {
      st.push(boxAt(0.12, 1.1, 0.12, gx - 0.55, GY + 1.45, pz1 - 0.2, 0x9aa3b2));
      st.push(boxAt(0.12, 1.1, 0.12, gx + 0.55, GY + 1.45, pz1 - 0.2, 0x9aa3b2));
      st.push(boxAt(1.0, 0.08, 0.08, gx, GY + 1.9, pz1 - 0.2, 0xffd23f));
    }
  }
  // Posts and a roof over track and platform.
  for (const x of [sx0 + 0.5, (sx0 + sx1) / 2, sx1 - 0.5]) {
    for (const z of [pz0 + 0.4, zT + 2.6]) {
      st.push(boxAt(0.4, 6.2, 0.4, x, GY + 3.1, z, 0x2b2f3a));
      boxes.push({ minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, base: GY, height: GY + 6.2 });
    }
  }
  st.push(boxAt(sx1 - sx0 + 3, 0.5, pz1 - pz0 + 9, (sx0 + sx1) / 2, GY + 6.45, (pz0 + zT + 2.6) / 2 - 0.5, 0x1d1f29));
  st.push(boxAt(sx1 - sx0 + 3.2, 0.22, pz1 - pz0 + 9.2, (sx0 + sx1) / 2, GY + 6.8, (pz0 + zT + 2.6) / 2 - 0.5, 0x6b2bd6));
  // Queue rails along the path side.
  for (let x = sx0 + 1; x < sx1 - 1; x += 2.4) st.push(boxAt(0.08, 1.0, 0.08, x, GY + 1.4, pz0 + 0.15, 0xd0d4dc));
  st.push(boxAt(sx1 - sx0 - 8, 0.07, 0.07, (sx0 + sx1) / 2 + 3, GY + 1.9, pz0 + 0.15, 0xd0d4dc));
  boxes.push({ minX: sx0 + 6, maxX: sx1, minZ: pz0, maxZ: pz0 + 0.3, base: GY, height: GY + 1.95 });
  const station = new THREE.Mesh(mergeGeometries([...st, ...kit], false)!, paintMat);
  station.castShadow = true;
  station.receiveShadow = true;
  group.add(station);
  for (const g of [...st, ...kit]) g.dispose();

  // The sign: on the roof's path side, and its twin on the far side.
  const signMap = signTexture();
  if (signMap) keep(signMap);
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signMap ?? undefined, color: signMap ? 0xffffff : 0x6b2bd6, toneMapped: false }));
  const signGeo = keep(new THREE.PlaneGeometry(16, 4));
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set((sx0 + sx1) / 2, GY + 9.2, pz0 - 0.9);
  sign.rotation.y = Math.PI;
  group.add(sign);
  const sign2 = new THREE.Mesh(signGeo, signMat);
  sign2.position.set((sx0 + sx1) / 2, GY + 9.2, zT + 3.4);
  group.add(sign2);
  const signPosts: THREE.BufferGeometry[] = [];
  for (const x of [-6, 6]) {
    signPosts.push(boxAt(0.25, 2.4, 0.25, (sx0 + sx1) / 2 + x, GY + 8.2, pz0 - 0.9, 0x2b2f3a));
    signPosts.push(boxAt(0.25, 2.4, 0.25, (sx0 + sx1) / 2 + x, GY + 8.2, zT + 3.4, 0x2b2f3a));
  }
  const postMesh = new THREE.Mesh(mergeGeometries(signPosts, false)!, paintMat);
  group.add(postMesh);
  for (const g of signPosts) g.dispose();

  // Bulbs round the roof edge: Points, no lights.
  const bulbPos: number[] = [];
  const bulbCol: number[] = [];
  const BULBS = [0xff4fd8, 0x7df9ff, 0xfff1b8, 0xb68cff];
  const rx0 = sx0 - 1.5;
  const rx1 = sx1 + 1.5;
  const rz0 = pz0 - 0.4;
  const rz1 = zT + 6.6;
  let bi = 0;
  const addBulb = (x: number, z: number) => {
    bulbPos.push(x, GY + 6.95, z);
    tmpColor.set(BULBS[bi++ % BULBS.length]);
    bulbCol.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };
  for (let x = rx0; x <= rx1; x += 1.2) {
    addBulb(x, rz0);
    addBulb(x, rz1);
  }
  for (let z = rz0; z <= rz1; z += 1.2) {
    addBulb(rx0, z);
    addBulb(rx1, z);
  }
  const bulbGeo = keep(new THREE.BufferGeometry());
  bulbGeo.setAttribute("position", new THREE.Float32BufferAttribute(bulbPos, 3));
  bulbGeo.setAttribute("color", new THREE.Float32BufferAttribute(bulbCol, 3));
  const bulbMat = keep(new THREE.PointsMaterial({ size: 0.42, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }));
  const bulbs = new THREE.Points(bulbGeo, bulbMat);
  bulbs.frustumCulled = false;
  group.add(bulbs);

  // ---- The train ---------------------------------------------------------------
  // Car frame: x to the right, y up, z backwards; origin on the rails' centre.
  const ROWS = [-0.5, 0.62];
  const SHIRTS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff924c, 0xf15bb5, 0x00bbf9, 0xfee440, 0x9b5de5];
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const dummy = (x: number, z: number, out: THREE.BufferGeometry[]) => {
    const shirt = SHIRTS[Math.floor(rnd() * SHIRTS.length)];
    const skin = SKIN[Math.floor(rnd() * SKIN.length)];
    out.push(boxAt(0.42, 0.55, 0.26, x, 1.08, z + 0.05, shirt));
    out.push(paint(new THREE.SphereGeometry(0.15, 8, 6).translate(x, 1.55, z + 0.02), skin));
    const hands = rnd() < 0.6;
    for (const s of [-1, 1]) {
      const arm = new THREE.BoxGeometry(0.09, 0.62, 0.09);
      if (hands) arm.rotateZ(s * -0.32).translate(x + s * 0.3, 1.62, z + 0.04);
      else arm.rotateX(-1.1).translate(x + s * 0.22, 1.05, z - 0.25);
      out.push(paint(arm, hands ? skin : shirt));
    }
  };
  const carBody = (front: boolean, hex: number) => {
    const g: THREE.BufferGeometry[] = [];
    // Bogie wrapping the rails, and the chassis.
    g.push(boxAt(1.5, 0.22, 2.1, 0, 0.0, 0, 0x22252c));
    g.push(boxAt(1.62, 0.3, 2.5, 0, 0.34, 0, hex));
    // Low side walls and the floor tub.
    for (const s of [-1, 1]) g.push(boxAt(0.12, 0.42, 2.4, s * 0.8, 0.66, 0, hex));
    for (const z of ROWS) {
      for (const sx of [-0.36, 0.36]) {
        g.push(boxAt(0.5, 0.14, 0.5, sx, 0.6, z + 0.12, 0x1b1d24));
        g.push(boxAt(0.5, 0.82, 0.14, sx, 1.02, z + 0.4, 0x1b1d24));
        g.push(boxAt(0.3, 0.22, 0.12, sx, 1.52, z + 0.4, 0x1b1d24));
      }
      // The lap bar.
      g.push(boxAt(1.2, 0.1, 0.1, 0, 0.95, z - 0.18, 0xffd23f));
      g.push(boxAt(0.1, 0.36, 0.1, 0, 0.78, z - 0.12, 0xffd23f));
    }
    if (front) {
      const cone = new THREE.ConeGeometry(0.8, 1.3, low ? 8 : 14, 1).rotateX(-Math.PI / 2).scale(1, 0.36, 1).translate(0, 0.42, -1.85);
      g.push(paint(cone, hex));
      g.push(boxAt(1.2, 0.05, 0.3, 0, 0.72, -1.25, 0x7df9ff));
    } else g.push(boxAt(0.3, 0.16, 0.5, 0, 0.1, -1.35, 0x22252c));
    return g;
  };
  const CAR_COLS = [0xff2fb4, 0x6b2bd6, 0x1fb5ff, 0x6b2bd6, 0xff2fb4];
  const cars: THREE.Mesh[] = [];
  const carGeos: THREE.BufferGeometry[] = [];
  // The front car's four seats keep their riders apart from the car, one mesh
  // each, so a seat can be emptied for you or for a friend riding with you.
  const SLOTS: Array<[number, number]> = [[-0.36, ROWS[0]], [0.36, ROWS[0]], [-0.36, ROWS[1]], [0.36, ROWS[1]]];
  const seatDummies: THREE.Mesh[] = [];
  for (let k = 0; k < CARS; k++) {
    const g = carBody(k === 0, CAR_COLS[k % CAR_COLS.length]);
    const mine: THREE.BufferGeometry[][] = SLOTS.map(() => []);
    for (const z of ROWS) {
      for (const sx of [-0.36, 0.36]) {
        const slot = k === 0 ? SLOTS.findIndex(([x, zz]) => x === sx && zz === z) : -1;
        if (slot >= 0) dummy(sx, z, mine[slot]);
        else if (rnd() < 0.72) dummy(sx, z, g);
      }
    }
    const geo = mergeGeometries(g, false)!;
    for (const x of g) x.dispose();
    carGeos.push(geo);
    const m = new THREE.Mesh(geo, paintMat);
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.castShadow = true;
    for (const parts of mine) {
      if (!parts.length) continue;
      const dg = mergeGeometries(parts, false)!;
      for (const x of parts) x.dispose();
      carGeos.push(dg);
      const d = new THREE.Mesh(dg, paintMat);
      m.add(d);
      seatDummies.push(d);
    }
    group.add(m);
    cars.push(m);
  }

  // ---- Per frame -----------------------------------------------------------------
  const pose: Pose = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, ux: 0, uy: 1, uz: 0 };
  const side = new THREE.Vector3();
  const upV = new THREE.Vector3();
  const bk = new THREE.Vector3();
  const carMatrix = (idx: number, m: THREE.Matrix4) => {
    poseAt(tr, idx, pose);
    upV.set(pose.ux, pose.uy, pose.uz);
    bk.set(-pose.tx, -pose.ty, -pose.tz);
    side.crossVectors(upV, bk);
    return m.makeBasis(side, upV, bk).setPosition(pose.x - pose.ux * HEART, pose.y - pose.uy * HEART, pose.z - pose.uz * HEART);
  };
  const place = () => {
    const head = headIndex(tr, lapClock(tr, wall()).tau);
    for (let k = 0; k < CARS; k++) {
      // The car's middle sits CAR_GAP behind the one ahead.
      carMatrix(head - (k * CAR_GAP) / tr.ds, cars[k].matrix);
      cars[k].matrixWorldNeedsUpdate = true;
    }
    return head;
  };
  place();
  const local = new THREE.Vector3();
  const mtx = new THREE.Matrix4();
  const nightCol = new THREE.Color();

  return {
    group,
    boxes,
    track: tr,
    tau: () => lapClock(tr, wall()).tau,
    place,
    seat(head, out, slot = 0) {
      carMatrix(head, mtx);
      const [sx, sz] = SLOTS[Math.max(0, Math.min(SLOTS.length - 1, slot))];
      out.eye.copy(local.set(sx, 1.68, sz + 0.02)).applyMatrix4(mtx);
      out.hip.copy(local.set(sx, 0.62, sz + 0.1)).applyMatrix4(mtx);
      const e = mtx.elements;
      out.up.set(e[4], e[5], e[6]).normalize();
      out.fwd.set(-e[8], -e[9], -e[10]).normalize();
    },
    showSeatDummy(v, slot = 0) {
      const d = seatDummies[slot];
      if (d) d.visible = v;
    },
    speed: (head) => speedAt(tr, head),
    setNight(k) {
      nightCol.setHex(0x5a2bd0).lerp(tmpColor.setHex(0xf0a8ff), k);
      glowMat.color.copy(nightCol);
      bulbMat.opacity = 0.55 + 0.45 * k;
      bulbMat.size = 0.34 + 0.3 * k;
    },
    dispose() {
      for (const g of carGeos) g.dispose();
      trackGeo.dispose();
      station.geometry.dispose();
      postMesh.geometry.dispose();
      colMesh.dispose();
      footMesh.dispose();
      ties.dispose();
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
