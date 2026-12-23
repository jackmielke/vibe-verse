/**
 * Flipper: a magic portal on Vibe City's south beach that turns you into a
 * rider on a dolphin, an orca, a great white, a swordfish or a giant sea otter,
 * and then the whole sea round the city to swim, breach and flip in.
 *
 * Same contract as the Volt Roadster and the circus animals: `update` returns
 * where the rider's feet go (and which way the body faces, flips included),
 * `cameraShot` takes the camera, and City keeps your character on the saddle
 * in the `rest-ride` pose. The ride is Glowtide's (`src/glowtide/physics.ts`)
 * on the city's own sea; `layout.ts` holds every number.
 *
 * No real lights: the portal, the sparkles and the flash are additive.
 */
import * as THREE from "three";
import { buildCreature } from "@/glowtide/creature";
import { makeAudio, type TideAudio } from "@/glowtide/audio";
import { makeRider, step, SWIM_Y, type Input, type Rider } from "@/glowtide/physics";
import { buildBody, swimMaterial, greatWhite, swordfish, seaOtter, backAt, type BodySpec, type SwimUniforms } from "../sealife/bodies";
import { softDot } from "../softDot";
import {
  ANIMALS,
  animalOf,
  deeperHeading,
  DIVE,
  PORTAL_R,
  portalSpot,
  RING_R,
  RING_Y,
  swimmable,
  T_LEAP,
  T_RISE,
  T_SWIRL,
  T_TOTAL,
  trickName,
  type Animal,
  type AnimalKey,
} from "./layout";

export { ANIMALS, type AnimalKey } from "./layout";

export interface FlipperWorld {
  depth(x: number, z: number): number;
  surface(x: number, z: number, t: number): number;
  blocked(x: number, z: number, y: number): boolean;
}

export interface FlipperInput {
  steer: number;
  /** W / up / stick forward: boost on the water, front flip in the air. */
  fwd: boolean;
  /** S / down / Dive: dive on the water, back flip in the air. */
  back: boolean;
  boost: boolean;
  jump: boolean;
}

export interface FlipperUi {
  near: boolean;
  picking: boolean;
  phase: "idle" | "transform" | "ride";
  animal: AnimalKey | null;
  speed: number;
  meter: number;
  air: boolean;
  /** Metres over the water at the top of the last jump. */
  lastAir: number;
  bestAir: number;
  trick: { text: string; id: number } | null;
}

export type FlipperEvent =
  | { type: "open" }
  | { type: "transform"; animal: AnimalKey }
  | { type: "splash"; power: number }
  | { type: "trick"; text: string; clean: boolean }
  | { type: "leave" };

export interface FlipperShot { eye: THREE.Vector3; look: THREE.Vector3; fov: number; first?: boolean }

export interface Flipper {
  group: THREE.Group;
  /** Where somebody standing at the portal's foot is (for the map and ?spawn). */
  entrance: THREE.Vector3;
  /** Faces the portal from the beach. */
  spawnYaw: number;
  ui(player: THREE.Vector3): FlipperUi;
  picking(): boolean;
  open(): void;
  close(): void;
  choose(k: AnimalKey, player: THREE.Vector3): void;
  /** Transforming or riding: Flipper owns the player. */
  riding(): boolean;
  /** What to tell other players while riding: the animal and its orientation. */
  localSea(): { k: AnimalKey; q: [number, number, number, number] } | null;
  /** Draw other players' animals under their ghosts (`mp.seaPeers()`). */
  syncRemote(dt: number, list: Array<{ id: string; x: number; y: number; z: number; k: string; q: [number, number, number, number] }>): void;
  leave(): void;
  update(dt: number, o: { player: THREE.Vector3; t: number; input: FlipperInput; muted: boolean }): { pos: THREE.Vector3; quat: THREE.Quaternion; yaw: number } | null;
  /** Set once, the frame you climb off: where to stand (in the water). */
  exitPoint(): THREE.Vector3 | null;
  events(): FlipperEvent[];
  /** `first`: from the saddle. The transform keeps its own camera. */
  cameraShot(aspect: number, first?: boolean): FlipperShot | null;
  dev: Record<string, unknown>;
  dispose(): void;
}

interface Body {
  group: THREE.Group;
  saddle: THREE.Object3D;
  update(t: number, speed: number, glow: number): void;
  dispose(): void;
}

const SEALIFE: Partial<Record<AnimalKey, { spec: () => BodySpec; scale: number; seatT: number; vertical: boolean }>> = {
  shark: { spec: greatWhite, scale: 1.3, seatT: 0.27, vertical: false },
  swordfish: { spec: swordfish, scale: 1.2, seatT: 0.43, vertical: false },
  otter: { spec: seaOtter, scale: 1, seatT: 0.32, vertical: true },
};

function makeBodyFor(a: Animal, night: () => boolean): Body {
  if (a.key === "orca" || a.key === "dolphin") {
    const c = buildCreature(a.key);
    const glowMat = (c.group.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    return {
      group: c.group,
      saddle: c.saddle,
      update(t, speed, glow) {
        c.update(t, 0.5 + Math.min(1, speed / 30), (night() ? 0.6 : 0.12) + glow * 6);
        glowMat.emissive.setScalar(glow * 0.8);
      },
      dispose: () => c.dispose(),
    };
  }
  const s = SEALIFE[a.key]!;
  const spec = s.spec();
  const geo = buildBody(spec);
  const { material, uniforms } = swimMaterial({ vertical: s.vertical });
  const mat = material as THREE.MeshLambertMaterial;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.scale.setScalar(s.scale);
  const group = new THREE.Group();
  group.add(mesh);
  const saddle = new THREE.Object3D();
  const b = backAt(spec, s.seatT);
  saddle.position.set(0, b.y * s.scale * 0.92, b.z * s.scale);
  group.add(saddle);
  const u = uniforms as SwimUniforms;
  let phase = 0;
  let last = 0;
  return {
    group,
    saddle,
    update(t, speed, glow) {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      phase += dt * (5 + speed * 0.18) * (a.key === "otter" ? 0.7 : 1);
      u.uPhase.value = phase;
      u.uAmp.value = (a.key === "otter" ? 0.06 : 0.08) * spec.L * 0.25;
      mat.emissive.setScalar(glow * 0.9);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const easeOutBack = (u: number) => 1 + 2.4 * Math.pow(u - 1, 3) + 1.4 * Math.pow(u - 1, 2);
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function buildFlipper(o: { world: FlipperWorld; lowDetail: boolean; night: () => boolean }): Flipper {
  const { world } = o;
  const group = new THREE.Group();
  group.name = "flipper";
  const spot = portalSpot(world.depth);
  const footY = 0.05;
  const C = new THREE.Vector3(spot.x, footY + RING_Y, spot.z);
  const entrance = new THREE.Vector3(spot.x, 0.6, spot.z - 9);
  const dot = softDot();

  // ---- The portal ----------------------------------------------------------
  const portal = new THREE.Group();
  portal.position.copy(C);
  group.add(portal);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.6, 1.9), toneMapped: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(RING_R, 0.22, 12, 72), ringMat);
  portal.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(RING_R + 0.42, 0.06, 6, 72), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.6, 1.8), toneMapped: false }));
  portal.add(ring2);
  const swirlU = { uTime: { value: 0 }, uPow: { value: 1 } };
  const swirl = new THREE.Mesh(
    new THREE.CircleGeometry(RING_R - 0.05, 64),
    new THREE.ShaderMaterial({
      uniforms: swirlU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `
        uniform float uTime; uniform float uPow; varying vec2 vUv;
        void main(){
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float s = sin(a * 5.0 + r * 9.0 - uTime * 3.2) * 0.5 + 0.5;
          float s2 = sin(a * 3.0 - r * 14.0 + uTime * 2.1) * 0.5 + 0.5;
          vec3 c1 = vec3(0.1, 0.75, 1.0);
          vec3 c2 = vec3(0.85, 0.25, 1.0);
          vec3 col = mix(c1, c2, s2) * (0.35 + 0.65 * s);
          col += vec3(0.9, 1.0, 1.0) * pow(1.0 - r, 3.0) * 0.8;
          float edge = smoothstep(1.0, 0.82, r);
          gl_FragColor = vec4(col * edge * 0.75 * uPow, 1.0);
        }`,
    }),
  );
  swirl.renderOrder = 4;
  portal.add(swirl);
  // Two standing stones and a shell of rock at the foot.
  {
    const stone = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.85, flatShading: true });
    for (const side of [-1, 1]) {
      const g = new THREE.DodecahedronGeometry(1, 0);
      const m = new THREE.Mesh(g, stone);
      m.scale.set(0.9, 2.2, 0.8);
      m.position.set(side * (RING_R + 0.5), footY - RING_Y + 1.2, 0);
      m.rotation.set(0.1 * side, 0.6 * side, 0.15 * side);
      portal.add(m);
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(RING_R * 0.9, RING_R * 1.15, 0.6, 9), stone);
    base.position.y = footY - RING_Y + 0.05;
    portal.add(base);
  }
  // Motes drifting round the ring.
  const MOTES = 90;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MOTES * 3);
  const moteSeed = Array.from({ length: MOTES }, () => [Math.random() * Math.PI * 2, RING_R * (0.6 + Math.random() * 0.8), Math.random() * 2 - 1, 0.3 + Math.random() * 0.8]);
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ size: 0.28, map: dot ?? undefined, color: new THREE.Color(0.7, 1.4, 1.8), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  motes.frustumCulled = false;
  portal.add(motes);

  // ---- The animal, the seat, the effects ----------------------------------
  const holder = new THREE.Group();
  const tilt = new THREE.Group();
  holder.add(tilt);
  holder.visible = false;
  group.add(holder);
  const seat = new THREE.Object3D();
  let body: Body | null = null;
  let animal: Animal = ANIMALS[0];

  // Splashes and sparkles: one CPU particle pool.
  const P = o.lowDetail ? 260 : 520;
  const pPos = new Float32Array(P * 3);
  const pCol = new Float32Array(P * 3);
  const pVel = new Float32Array(P * 3);
  const pLife = new Float32Array(P);
  const pGrav = new Float32Array(P);
  let pNext = 0;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.5, map: dot ?? undefined, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  parts.frustumCulled = false;
  group.add(parts);
  for (let i = 0; i < P; i++) pPos[i * 3 + 1] = -999;
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, life: number, grav: number) => {
    const i = pNext;
    pNext = (pNext + 1) % P;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    pVel[i * 3] = vx; pVel[i * 3 + 1] = vy; pVel[i * 3 + 2] = vz;
    pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
    pLife[i] = life;
    pGrav[i] = grav;
  };
  const SPRAY = new THREE.Color(0.75, 0.85, 0.95);
  const splash = (x: number, y: number, z: number, power: number) => {
    const n = Math.min(160, 30 + power * 7);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * (2 + power * 0.25);
      emit(x + Math.cos(a) * 0.8, y + 0.2, z + Math.sin(a) * 0.8, Math.cos(a) * sp, 3 + Math.random() * (3 + power * 0.45), Math.sin(a) * sp, SPRAY, 0.9 + Math.random() * 0.8, -14);
    }
  };
  const sparkle = (center: THREE.Vector3, n: number, color: THREE.Color, inward: boolean) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI - Math.PI / 2;
      const r = inward ? 5 + Math.random() * 3 : 0.3;
      const dx = Math.cos(a) * Math.cos(e);
      const dy = Math.sin(e);
      const dz = Math.sin(a) * Math.cos(e);
      const sp = inward ? -r * 1.2 : 6 + Math.random() * 8;
      emit(center.x + dx * r, center.y + dy * r, center.z + dz * r, dx * sp, dy * sp, dz * sp, color, inward ? 0.8 : 0.7 + Math.random() * 0.5, 0);
    }
  };
  // The flash at the moment of change.
  const flashMat = new THREE.SpriteMaterial({ map: dot ?? undefined, color: new THREE.Color(2, 2.2, 2.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
  const flash = new THREE.Sprite(flashMat);
  flash.scale.setScalar(1);
  group.add(flash);

  // ---- State ----------------------------------------------------------------
  let picking = false;
  let armed = true; // must step out of the ring before it opens again
  let phase: "idle" | "transform" | "ride" = "idle";
  let tt = 0; // transform clock
  const start = new THREE.Vector3();
  let rider: Rider | null = null;
  let jumpHeld = false;
  let wasAir = false;
  const airHeld = { fwd: false, back: false };
  let apex = 0;
  let lastAir = 0;
  let bestAir = Number(localStorage.getItem("city.flipper.bestAir") || 0) || 0;
  let trick: { text: string; id: number } | null = null;
  let trickT = 0;
  let bumpCool = 0;
  let exitAt: THREE.Vector3 | null = null;
  let evs: FlipperEvent[] = [];
  let audio: TideAudio | null = null;
  let seaT = 0;
  let slow = 1;
  let cine: "chase" | "breach" = "chase";
  const outPos = new THREE.Vector3();
  const outQuat = new THREE.Quaternion();
  const camEye = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;
  let lastDt = 1 / 60;
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const sideSign = { v: 1 };

  const setAnimal = (k: AnimalKey) => {
    animal = animalOf(k);
    if (body) {
      tilt.remove(body.group);
      body.dispose();
    }
    body = makeBodyFor(animal, o.night);
    tilt.add(body.group);
    body.saddle.add(seat);
    seat.position.set(0, -0.3, 0);
  };

  const riderPose = () => {
    holder.updateMatrixWorld(true);
    seat.getWorldPosition(outPos);
    seat.getWorldQuaternion(outQuat);
    const e = new THREE.Euler().setFromQuaternion(outQuat, "YXZ");
    return { pos: outPos, quat: outQuat, yaw: e.y };
  };

  const poseRider = (r: Rider) => {
    holder.position.set(r.x, r.y + animal.float, r.z);
    holder.rotation.set(0, r.h + r.spin, 0);
    const pitch = Math.atan2(r.vy, Math.max(8, r.speed)) * (r.air || r.rising ? 0.9 : 0.6);
    tilt.rotation.set(-pitch + r.flip, 0, r.roll, "YXZ");
  };

  const finishLeave = () => {
    if (phase === "idle") return;
    const p = riderPose().pos.clone();
    const d = world.depth(p.x, p.z);
    p.y = d > 0.5 ? world.surface(p.x, p.z, seaT) - 0.2 : Math.max(p.y, 0.2);
    exitAt = p;
    splash(p.x, world.surface(p.x, p.z, seaT), p.z, 8);
    sparkle(p, 50, new THREE.Color(animal.color).multiplyScalar(1.6), false);
    holder.visible = false;
    phase = "idle";
    rider = null;
    slow = 1;
    cine = "chase";
    audio?.dispose();
    audio = null;
    evs.push({ type: "leave" });
  };

  // ---- Other players' animals --------------------------------------------
  // A rider sends which animal and its orientation; their ghost is drawn on
  // the seat (posed rest-ride) at the position they already broadcast, so the
  // animal goes under it: seat offset turned by the animal's quaternion.
  const remotes = new Map<string, { k: string; body: Body; root: THREE.Group; seat: THREE.Vector3; last: THREE.Vector3; speed: number; seen: boolean }>();
  const rq = new THREE.Quaternion();
  const rv = new THREE.Vector3();
  const dropRemote = (id: string) => {
    const e = remotes.get(id);
    if (!e) return;
    group.remove(e.root);
    e.body.dispose();
    remotes.delete(id);
  };

  const api: Flipper = {
    group,
    entrance,
    spawnYaw: Math.PI, // the camera sits behind you, looking out to sea (+z)
    ui(player) {
      const near = phase === "idle" && Math.hypot(player.x - C.x, player.z - C.z) < 12;
      return {
        near,
        picking,
        phase,
        animal: phase === "idle" ? null : animal.key,
        speed: rider ? Math.round(rider.speed * 2.237) : 0,
        meter: rider ? rider.meter : 0,
        air: !!rider?.air,
        lastAir: Math.round(lastAir * 10) / 10,
        bestAir: Math.round(bestAir * 10) / 10,
        trick,
      };
    },
    picking: () => picking,
    open() {
      if (phase !== "idle" || picking) return;
      picking = true;
      armed = false;
      evs.push({ type: "open" });
    },
    close() {
      picking = false;
    },
    choose(k, player) {
      picking = false;
      armed = false;
      setAnimal(k);
      phase = "transform";
      tt = 0;
      start.copy(player);
      camInit = false;
      if (!audio) {
        audio = makeAudio();
        audio.resume();
      }
      audio.call();
      evs.push({ type: "transform", animal: k });
    },
    riding: () => phase !== "idle",
    localSea() {
      if (phase !== "ride" || !rider) return null;
      tilt.getWorldQuaternion(outQuat);
      const r3 = (n: number) => Math.round(n * 1000) / 1000;
      return { k: animal.key, q: [r3(outQuat.x), r3(outQuat.y), r3(outQuat.z), r3(outQuat.w)] };
    },
    syncRemote(dt, list) {
      for (const e of remotes.values()) e.seen = false;
      const t = performance.now() * 0.001;
      for (const p of list) {
        if (!ANIMALS.some((a) => a.key === p.k)) continue;
        let e = remotes.get(p.id);
        if (e && e.k !== p.k) { dropRemote(p.id); e = undefined; }
        if (!e) {
          const a = animalOf(p.k);
          const b = makeBodyFor(a, o.night);
          const root = new THREE.Group();
          root.add(b.group);
          const st = new THREE.Object3D();
          b.saddle.add(st);
          st.position.set(0, -0.3, 0);
          root.updateMatrixWorld(true);
          const seatOff = st.getWorldPosition(new THREE.Vector3());
          b.saddle.remove(st);
          group.add(root);
          e = { k: p.k, body: b, root, seat: seatOff, last: new THREE.Vector3(p.x, p.y, p.z), speed: 0, seen: true };
          remotes.set(p.id, e);
        }
        e.seen = true;
        rq.set(p.q[0], p.q[1], p.q[2], p.q[3]);
        if (rq.lengthSq() < 0.5) rq.identity();
        rq.normalize();
        e.root.quaternion.slerp(rq, Math.min(1, dt * 12));
        rv.copy(e.seat).applyQuaternion(e.root.quaternion);
        e.root.position.set(p.x - rv.x, p.y - rv.y, p.z - rv.z);
        const moved = Math.hypot(p.x - e.last.x, p.z - e.last.z) / Math.max(dt, 1e-3);
        e.speed += (Math.min(60, moved) - e.speed) * Math.min(1, dt * 3);
        e.last.set(p.x, p.y, p.z);
        e.body.update(t, e.speed, 0);
      }
      for (const [id, e] of remotes) if (!e.seen) dropRemote(id);
    },
    leave() {
      if (phase === "ride" && rider && !rider.air) finishLeave();
      else if (phase === "ride") finishLeave();
    },
    update(dt, u) {
      lastDt = dt;
      seaT = u.t;
      const t = performance.now() * 0.001;
      swirlU.uTime.value = t;
      ring.rotation.z = t * 0.3;
      ring2.rotation.z = -t * 0.5;
      // Motes.
      for (let i = 0; i < MOTES; i++) {
        const s = moteSeed[i];
        const a = s[0] + t * s[3];
        motePos[i * 3] = Math.cos(a) * s[1];
        motePos[i * 3 + 1] = Math.sin(a) * s[1];
        motePos[i * 3 + 2] = s[2] * 0.8 + Math.sin(t * 1.3 + i) * 0.2;
      }
      moteGeo.attributes.position.needsUpdate = true;
      bumpCool = Math.max(0, bumpCool - dt);
      if (trick && (trickT -= dt) <= 0) trick = null;

      // Walk into the ring and the picker opens.
      const flat = Math.hypot(u.player.x - C.x, u.player.z - C.z);
      if (phase === "idle") {
        if (flat > PORTAL_R + 1.5) armed = true;
        if (armed && !picking && flat < PORTAL_R && u.player.y < C.y + 2) api.open();
      }
      swirlU.uPow.value += ((picking || phase === "transform" ? 2.2 : 1) - swirlU.uPow.value) * Math.min(1, dt * 3);

      // Particles.
      for (let i = 0; i < P; i++) {
        if (pLife[i] <= 0) continue;
        pLife[i] -= dt;
        if (pLife[i] <= 0) { pPos[i * 3 + 1] = -999; continue; }
        pVel[i * 3 + 1] += pGrav[i] * dt;
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      }
      pGeo.attributes.position.needsUpdate = true;
      pGeo.attributes.color.needsUpdate = true;
      flashMat.opacity = Math.max(0, flashMat.opacity - dt * 2.2);
      flash.scale.setScalar(4 + (1 - flashMat.opacity) * 18);

      if (audio) audio.setMuted(u.muted);
      if (phase === "idle") return null;

      if (phase === "transform") {
        tt += dt;
        const col = new THREE.Color(animal.color).multiplyScalar(1.8);
        const feetC = tmp.set(C.x, C.y - 0.95, C.z);
        if (tt < T_RISE) {
          const k = easeInOut(tt / T_RISE);
          outPos.lerpVectors(start, feetC, k);
          outPos.y += Math.sin(k * Math.PI) * 0.8;
          const yaw = Math.PI * 2 * k * k;
          outQuat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
          if (Math.random() < 0.6) sparkle(outPos, 3, col, true);
          return { pos: outPos, quat: outQuat, yaw };
        }
        if (tt < T_RISE + T_SWIRL) {
          const k = (tt - T_RISE) / T_SWIRL;
          if (!holder.visible) {
            holder.visible = true;
            flashMat.opacity = 1;
            flash.position.copy(C);
            sparkle(C, 120, col, false);
            audio?.splash(10);
          }
          const sc = Math.max(0.02, easeOutBack(Math.min(1, k * 1.4)));
          body!.group.scale.setScalar(sc);
          holder.rotation.set(0, Math.sin(k * Math.PI) * 0.4, 0);
          tilt.rotation.set(-0.15 * k, 0, 0);
          holder.updateMatrixWorld(true);
          const sad = body!.saddle.getWorldPosition(tmp2).sub(holder.position);
          holder.position.copy(feetC).sub(sad).add(tmp.set(0, Math.sin(t * 6) * 0.08, 0));
          body!.update(t, 20, (1 - k) * 1.2);
          if (Math.random() < 0.5) sparkle(C, 4, col, true);
          return riderPose();
        }
        if (tt < T_TOTAL) {
          const k = (tt - T_RISE - T_SWIRL) / T_LEAP;
          body!.group.scale.setScalar(1);
          const startH = C.y - 1.2;
          const endY = world.surface(spot.x, spot.landZ, seaT) + SWIM_Y;
          const z = C.z + (spot.landZ - C.z) * k;
          const y = startH + (endY - startH) * k + 7 * k * (1 - k);
          const dy = endY - startH + 7 * (1 - 2 * k);
          const dz = spot.landZ - C.z;
          holder.position.set(C.x, y, z);
          holder.rotation.set(0, 0, 0);
          tilt.rotation.set(-Math.atan2(dy, dz), 0, 0, "YXZ");
          body!.update(t, 30, 0);
          if (Math.random() < 0.4) sparkle(holder.position, 2, col, false);
          return riderPose();
        }
        // Splashdown: the ride begins.
        phase = "ride";
        rider = makeRider(animal, spot.x, spot.landZ, 0);
        rider.speed = animal.cruise * 1.1;
        rider.y = world.surface(spot.x, spot.landZ, seaT) + SWIM_Y;
        rider.vy = -4;
        splash(spot.x, rider.y + 0.4, spot.landZ, 14);
        audio?.splash(14);
        evs.push({ type: "splash", power: 14 });
      }

      // ---- Riding -------------------------------------------------------
      const r = rider!;
      const rdt = Math.min(0.05, dt) * slow;
      const inAir = r.air;
      if (inAir && !wasAir) { airHeld.fwd = u.input.fwd; airHeld.back = u.input.back; apex = r.y; }
      if (!u.input.fwd) airHeld.fwd = false;
      if (!u.input.back) airHeld.back = false;
      wasAir = inAir;
      const fwd = u.input.fwd && !airHeld.fwd;
      const back = u.input.back && !airHeld.back;
      const inp: Input = {
        // Glowtide's physics turns left for a positive steer (its page flips
        // the keys too); our input is right-positive, like every city vehicle.
        steer: -u.input.steer,
        pitch: inAir ? (fwd ? 1 : 0) - (back ? 1 : 0) : 0,
        boost: !inAir && (u.input.boost || u.input.fwd),
        dive: !inAir && u.input.back,
        jump: u.input.jump && !jumpHeld,
      };
      jumpHeld = u.input.jump;
      const ox = r.x, oz = r.z;
      const bed = -world.depth(r.x, r.z);
      const ev = step(r, inp, rdt, seaT, animal, world.surface, Math.min(DIVE, Math.max(1, -bed - 2)));
      if (r.air) apex = Math.max(apex, r.y);
      // Keep off the sand, the islands and anything built in the water.
      if (!swimmable(r.x, r.z, r.y, world.depth, world.blocked)) {
        r.x = ox;
        r.z = oz;
        const want = deeperHeading(ox, oz, r.h, world.depth);
        r.h += wrapA(want - r.h) * 0.35;
        r.speed *= 0.82;
        if (bumpCool <= 0) {
          bumpCool = 0.6;
          splash(r.x + Math.sin(r.h) * animal.length * 0.4, r.y + 0.3, r.z + Math.cos(r.h) * animal.length * 0.4, 4);
        }
      }
      const floor = -world.depth(r.x, r.z) + 0.9;
      if (r.y < floor) { r.y = floor; if (r.vy < 0) r.vy = 0; }

      for (const e of ev) {
        const surf = world.surface(r.x, r.z, seaT);
        if (e.k === "breach" || e.k === "hop") {
          const p = e.k === "breach" ? e.power : 6;
          splash(r.x, surf, r.z, p);
          audio?.splash(p);
          if (e.k === "breach" && e.power > 14) {
            cine = "breach";
            sideSign.v = Math.random() < 0.5 ? -1 : 1;
          }
        } else if (e.k === "land") {
          const h = apex - (surf + SWIM_Y);
          lastAir = Math.max(0, h);
          if (lastAir > bestAir) {
            bestAir = lastAir;
            try { localStorage.setItem("city.flipper.bestAir", String(bestAir)); } catch { /* private mode */ }
          }
          splash(r.x, surf, r.z, e.clean ? 9 : 14);
          audio?.splash(e.clean ? 8 : 14);
          const name = trickName(e.spins, e.flips);
          if (name || lastAir > 6) {
            const text = e.clean ? `${name ?? "Big air"} · ${lastAir.toFixed(1)} m` : `Belly flop!${name ? ` (${name})` : ""}`;
            trick = { text, id: (trick?.id ?? 0) + 1 };
            trickT = 2.6;
            evs.push({ type: "trick", text, clean: e.clean });
            if (e.clean && name) audio?.ring(e.spins + e.flips + 3, "air");
          }
          cine = "chase";
        } else if (e.k === "dive") {
          splash(r.x, surf, r.z, 3);
        }
      }
      // Slow motion at the top of a big breach, on this ride only.
      const wantSlow = cine === "breach" && r.air && Math.abs(r.vy) < 6 ? 0.4 : 1;
      slow += (wantSlow - slow) * Math.min(1, dt * 5);
      // Spray off the nose at speed on the surface.
      const surfNow = world.surface(r.x, r.z, seaT);
      if (!r.air && r.y > surfNow - 1.2 && Math.random() < (r.boosting ? 0.9 : 0.4)) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const fx = Math.sin(r.h), fz = Math.cos(r.h);
        emit(r.x + fx * animal.length * 0.35 + fz * side * 0.6, surfNow + 0.1, r.z + fz * animal.length * 0.35 - fx * side * 0.6, fz * side * 3 + fx * 2, 2 + Math.random() * 3, -fx * side * 3 + fz * 2, SPRAY, 0.6, -12);
      }
      poseRider(r);
      body!.update(t, r.speed, 0);
      audio?.tick(r.speed, r.y < surfNow - 1.4, r.air, r.boosting);
      return riderPose();
    },
    exitPoint() {
      const e = exitAt;
      exitAt = null;
      return e;
    },
    events() {
      const e = evs;
      evs = [];
      return e;
    },
    cameraShot(aspect, first) {
      if (phase === "idle") return null;
      const narrow = aspect < 0.8 ? 1.35 : 1;
      if (phase === "transform") {
        // A slow orbit round the ring, then follow the leap from the side.
        const k = Math.min(1, tt / T_TOTAL);
        if (tt < T_RISE + T_SWIRL) {
          const a = -0.9 + k * 1.4;
          camEye.set(C.x + Math.sin(a) * 11 * narrow, C.y + 1.5, C.z - Math.cos(a) * 11 * narrow);
          camLook.copy(C).add(tmp.set(0, -0.6, 0));
        } else {
          const p = holder.position;
          camEye.set(C.x - 15 * narrow, C.y + 3, (C.z + p.z) / 2 - 2);
          camLook.copy(p);
        }
        camInit = false;
        return { eye: camEye, look: camLook, fov: 55 };
      }
      const r = rider!;
      const fx = Math.sin(r.h), fz = Math.cos(r.h);
      const p = holder.position;
      if (first) {
        // Your own eyes on the saddle, over the animal's head; level, not rolling with the flips.
        seat.getWorldPosition(camEye);
        // A little back and up, so the head and the fin stay in the picture.
        camEye.set(camEye.x - fx * 0.9, camEye.y + 1.9, camEye.z - fz * 0.9);
        camLook.set(camEye.x + fx * 10, camEye.y - 3.4 + 8 * Math.max(-1, Math.min(1, r.vy / Math.max(6, r.speed))), camEye.z + fz * 10);
        camInit = false;
        return { eye: camEye, look: camLook, fov: r.boosting ? 76 : 70, first: true };
      }
      let eye: THREE.Vector3;
      let look: THREE.Vector3;
      if (cine === "breach" && r.air) {
        // Locked off, low and to the side, looking up at the arc.
        const s = sideSign.v;
        eye = tmp.set(p.x + fz * 18 * s * narrow - fx * 4, Math.max(1.2, world.surface(p.x, p.z, seaT) + 1.5), p.z - fx * 18 * s * narrow - fz * 4);
        look = tmp2.set(p.x, p.y + 0.5, p.z);
        camEye.lerp(eye, camInit ? 0.15 : 1);
      } else {
        const back = (5.5 + animal.length * 0.6) * narrow;
        eye = tmp.set(p.x - fx * back, Math.max(p.y, 0) + 2.2 + animal.length * 0.12, p.z - fz * back);
        const surf = world.surface(eye.x, eye.z, seaT);
        eye.y = Math.max(eye.y, surf + 1.2);
        look = tmp2.set(p.x + fx * 5, p.y + 1.4, p.z + fz * 5);
        camEye.lerp(eye, camInit ? 1 - Math.exp(-lastDt * 11) : 1);
        // Never trail by more than a couple of metres, whatever the frame rate.
        const lag = camEye.distanceTo(eye);
        if (lag > 2.5) camEye.lerp(eye, 1 - 2.5 / lag);
      }
      camLook.lerp(look, camInit ? 0.3 : 1);
      camInit = true;
      return { eye: camEye, look: camLook, fov: r.boosting ? 66 : 60 };
    },
    dev: {
      portal: C,
      spot,
      depth: (x: number, z: number) => world.depth(x, z),
      snapCam: () => { camInit = false; },
      remotes: () => [...remotes.entries()].map(([id, e]) => ({ id, k: e.k, p: e.root.position.toArray() })),
      state: () => ({ phase, picking, animal: animal.key, rider: rider ? { ...rider } : null, tt, bestAir, lastAir }),
    },
    dispose() {
      for (const id of [...remotes.keys()]) dropRemote(id);
      body?.dispose();
      audio?.dispose();
      group.traverse((ob) => {
        const m = ob as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      dot?.dispose();
    },
  };
  return api;
}

let portraitCache: Partial<Record<AnimalKey, string>> | null = null;

/**
 * A picture of each animal for the picker, drawn once per visit on a small
 * renderer of its own that is thrown away straight after (one short-lived
 * WebGL context, never two at once).
 */
export function animalPortraits(size = 256): Partial<Record<AnimalKey, string>> {
  if (portraitCache) return portraitCache;
  const out: Partial<Record<AnimalKey, string>> = {};
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdff4ff, 0x203040, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    for (const a of ANIMALS) {
      const b = makeBodyFor(a, () => false);
      b.update(1.3, 10, 0);
      const g = b.group;
      g.rotation.set(0.12, -1.05, 0);
      scene.add(g);
      const box = new THREE.Box3().setFromObject(g);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() * 0.5;
      cam.position.set(c.x + r * 0.35, c.y + r * 0.55, c.z + r * 2.2);
      cam.lookAt(c);
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, cam);
      out[a.key] = renderer.domElement.toDataURL("image/png");
      scene.remove(g);
      b.dispose();
    }
  } catch {
    /* no WebGL: the cards fall back to the emoji */
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  portraitCache = out;
  return out;
}
