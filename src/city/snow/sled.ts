/**
 * The Penguin Point sled run.
 *
 * An ice tower in the gap between two palaces, and a banked ice chute that
 * spirals down round it and swoops along the south rim to the bridge
 * landing. Step up to the red sled at the foot of the tower and press E: a
 * tow rope pulls you to the top, then gravity does the rest.
 *
 * The ride is scripted along the curve rather than simulated, which is what
 * keeps it from flinging people into the sea at the first bank: speed comes
 * from the drop (with a little drag), position is the curve's, and the city's
 * own physics take over only once you are off the end.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { ISLE } from "./factions";

const G = 16;

export interface SledState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  /** True on the frame the run ends. */
  done: boolean;
}

export interface Sled {
  group: THREE.Group;
  /** Where to stand to start: within 3 m of this. */
  start: THREE.Vector3;
  near(p: THREE.Vector3): boolean;
  begin(): void;
  active(): boolean;
  step(dt: number): SledState;
  /** The last run's time, seconds, or null. */
  best(): number | null;
  dispose(): void;
}

export function createSled(o: { boxes: WorldBox[]; lowDetail: boolean }): Sled {
  const group = new THREE.Group();
  group.name = "sled-run";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const T = { x: ISLE.x + Math.cos((2 * Math.PI) / 3) * 34, z: ISLE.z + Math.sin((2 * Math.PI) / 3) * 34 };
  const Y = ISLE.top;
  const HIGH = 13;

  // ---- The course ---------------------------------------------------------------
  const pts: THREE.Vector3[] = [];
  const R = 4.6;
  const turns = 1.25;
  const N = 18;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = Math.PI / 2 + (1 - u) * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(T.x + Math.cos(a) * R, Y + HIGH - u * 5.5, T.z + Math.sin(a) * R));
  }
  const rel = (dx: number, dy: number, dz: number) => new THREE.Vector3(ISLE.x + dx, Y + dy, ISLE.z + dz);
  pts.push(rel(-6, 6.6, 39.5), rel(6, 5.4, 41.5), rel(17, 4.2, 39.5), rel(27, 3.1, 33), rel(33, 2, 23), rel(34, 1.2, 14), rel(31, 0.7, 9.5));
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const LEN = curve.getLength();
  const SAMPLES = 400;
  const spaced = curve.getSpacedPoints(SAMPLES);

  const iceMat = keep(new THREE.MeshStandardMaterial({ color: 0xbfe7ff, roughness: 0.15, metalness: 0.05, emissive: 0x3a86b8, emissiveIntensity: 0.2, side: THREE.DoubleSide }));
  const rimMat = keep(new THREE.MeshStandardMaterial({ color: 0xf6faff, roughness: 0.9 }));
  const woodMat = keep(new THREE.MeshStandardMaterial({ color: 0x7b5a3e, roughness: 0.9 }));
  for (const m of [iceMat, rimMat]) m.userData.noSnow = true;
  {
    // A U-shaped trough swept along the curve.
    const seg = 14;
    const W = 1.05;
    const pos: number[] = [];
    const idx: number[] = [];
    const rim: THREE.BufferGeometry[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const t = new THREE.Vector3();
    const side = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i <= SAMPLES; i++) {
      const p = spaced[i];
      curve.getTangentAt(i / SAMPLES, t);
      side.crossVectors(t, up).normalize();
      n.crossVectors(side, t).normalize();
      for (let k = 0; k <= seg; k++) {
        const th = -Math.PI * 0.62 + (k / seg) * Math.PI * 1.24;
        pos.push(p.x + side.x * Math.sin(th) * W - n.x * Math.cos(th) * W * 0.7 + n.x * 0.55, p.y + side.y * Math.sin(th) * W - n.y * Math.cos(th) * W * 0.7 + n.y * 0.55, p.z + side.z * Math.sin(th) * W - n.z * Math.cos(th) * W * 0.7 + n.z * 0.55);
      }
      if (i < SAMPLES) for (let k = 0; k < seg; k++) {
        const a = i * (seg + 1) + k;
        const b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      // Posts down to the ground every few metres, and a snowy lip.
      if (i % 10 === 0 && p.y - Y > 1.2) {
        const h = p.y - Y;
        const g = new THREE.CylinderGeometry(0.12, 0.16, h, 6);
        g.translate(p.x, Y + h / 2 - 0.1, p.z);
        rim.push(g);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const chute = new THREE.Mesh(keep(g), iceMat);
    chute.receiveShadow = true;
    chute.castShadow = !o.lowDetail;
    group.add(chute);
    for (const s of [-1, 1]) {
      const lip = spaced.map((p, i) => {
        curve.getTangentAt(i / SAMPLES, t);
        side.crossVectors(t, up).normalize();
        return p.clone().addScaledVector(side, s * W * 0.95).add(new THREE.Vector3(0, 0.62, 0));
      });
      rim.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), SAMPLES, 0.16, 5, false));
    }
    const merged = mergeGeos(rim);
    group.add(new THREE.Mesh(keep(merged), rimMat));
  }
  // The tower: four ice legs, a snow platform and a ladder.
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) {
      parts.push(new THREE.BoxGeometry(0.5, HIGH, 0.5).translate(T.x + dx, Y + HIGH / 2, T.z + dz));
    }
    for (let h = 2; h < HIGH; h += 3) {
      parts.push(new THREE.BoxGeometry(3.7, 0.25, 0.25).translate(T.x, Y + h, T.z - 1.6));
      parts.push(new THREE.BoxGeometry(3.7, 0.25, 0.25).translate(T.x, Y + h, T.z + 1.6));
    }
    const legs = new THREE.Mesh(keep(mergeGeos(parts)), iceMat);
    legs.castShadow = true;
    group.add(legs);
    const deck = new THREE.Mesh(keep(new THREE.BoxGeometry(5, 0.6, 5).translate(T.x, Y + HIGH + 0.2, T.z)), rimMat);
    deck.castShadow = true;
    group.add(deck);
    const flagPole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 3, 6).translate(T.x + 2.2, Y + HIGH + 2, T.z + 2.2)), woodMat);
    group.add(flagPole);
    const pennant = new THREE.Mesh(keep(new THREE.ConeGeometry(0.4, 1.4, 3).rotateZ(-Math.PI / 2).translate(T.x + 2.9, Y + HIGH + 3.1, T.z + 2.2)), keep(new THREE.MeshStandardMaterial({ color: 0xff3b4e, roughness: 0.6 })));
    group.add(pennant);
    o.boxes.push({ minX: T.x - 1.9, maxX: T.x + 1.9, minZ: T.z - 1.9, maxZ: T.z + 1.9, base: Y, height: Y + HIGH + 0.5 });
  }
  // The sled, parked at the foot until somebody rides it.
  const sledMesh = new THREE.Group();
  {
    const red = keep(new THREE.MeshStandardMaterial({ color: 0xd8283a, roughness: 0.5 }));
    const brass = keep(new THREE.MeshStandardMaterial({ color: 0xc9a54a, metalness: 0.7, roughness: 0.35 }));
    red.userData.noSnow = true;
    const body = new THREE.Mesh(keep(new THREE.BoxGeometry(0.75, 0.14, 1.5)), red);
    body.position.y = 0.32;
    sledMesh.add(body);
    const curl = new THREE.Mesh(keep(new THREE.TorusGeometry(0.22, 0.05, 6, 10, Math.PI)), brass);
    curl.rotation.y = Math.PI / 2;
    curl.position.set(0, 0.32, 0.75);
    sledMesh.add(curl);
    for (const s of [-1, 1]) {
      const run = new THREE.Mesh(keep(new THREE.BoxGeometry(0.06, 0.06, 1.6)), brass);
      run.position.set(s * 0.32, 0.12, 0);
      sledMesh.add(run);
      const strut = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.22, 0.05)), brass);
      strut.position.set(s * 0.32, 0.22, 0.4);
      sledMesh.add(strut);
      const s2 = strut.clone();
      s2.position.z = -0.4;
      sledMesh.add(s2);
    }
  }
  group.add(sledMesh);
  const start = new THREE.Vector3(T.x + 3.6, Y, T.z - 2.2);
  const park = () => {
    sledMesh.position.copy(start);
    sledMesh.rotation.set(0, -0.6, 0);
  };
  park();

  // ---- Riding -------------------------------------------------------------------
  let phase: "idle" | "up" | "down" = "idle";
  let t = 0;
  let s = 0;
  let v = 0;
  let runT = 0;
  let best: number | null = null;
  const out: SledState = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, done: false };
  const tan = new THREE.Vector3();
  const p = new THREE.Vector3();
  const top = curve.getPointAt(0);

  return {
    group,
    start,
    near: (q) => phase === "idle" && Math.hypot(q.x - start.x, q.z - start.z) < 3 && Math.abs(q.y - Y) < 1.5,
    begin() {
      if (phase !== "idle") return;
      phase = "up";
      t = 0;
    },
    active: () => phase !== "idle",
    step(dt) {
      out.done = false;
      if (phase === "up") {
        t += dt / 2.6;
        const k = Math.min(1, t);
        const e = k * k * (3 - 2 * k);
        out.x = THREE.MathUtils.lerp(start.x, top.x, e);
        out.z = THREE.MathUtils.lerp(start.z, top.z, e);
        out.y = THREE.MathUtils.lerp(Y, top.y + 0.35, e) + Math.sin(e * Math.PI) * 1.2;
        out.yaw = Math.atan2(top.x - start.x, top.z - start.z);
        out.vx = out.vy = out.vz = 0;
        sledMesh.position.set(out.x, out.y - 0.35, out.z);
        sledMesh.rotation.set(0, out.yaw, 0);
        if (k >= 1) {
          phase = "down";
          s = 0;
          v = 3;
          runT = 0;
        }
        return out;
      }
      // Down: speed from the drop, a little drag, never quite stopping.
      runT += dt;
      const u = Math.min(1, s / LEN);
      curve.getTangentAt(u, tan);
      const acc = -G * tan.y * 0.9 - 0.012 * v * v - 0.4;
      v = Math.max(5, Math.min(24, v + acc * dt));
      s += v * dt;
      const u2 = Math.min(1, s / LEN);
      curve.getPointAt(u2, p);
      curve.getTangentAt(u2, tan);
      out.x = p.x;
      out.y = p.y + 0.35;
      out.z = p.z;
      out.yaw = Math.atan2(tan.x, tan.z);
      out.vx = tan.x * v;
      out.vy = tan.y * v;
      out.vz = tan.z * v;
      sledMesh.position.set(p.x, p.y + 0.05, p.z);
      sledMesh.rotation.set(-Math.asin(THREE.MathUtils.clamp(tan.y, -1, 1)), out.yaw, 0, "YXZ");
      if (u2 >= 1) {
        phase = "idle";
        out.done = true;
        best = best === null ? runT : Math.min(best, runT);
        out.vx *= 0.5;
        out.vz *= 0.5;
        out.vy = 2;
        window.setTimeout(park, 1500);
      }
      return out;
    },
    best: () => best,
    dispose() {
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}

function mergeGeos(parts: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  const nrm: number[] = [];
  for (const g of parts) {
    const n = g.index ? g.toNonIndexed() : g;
    pos.push(...(n.attributes.position.array as Float32Array));
    nrm.push(...(n.attributes.normal.array as Float32Array));
    if (n !== g) n.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}
