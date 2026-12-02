/**
 * Sea life around Vibe City: whales, sharks and dolphins in the bay and the
 * open ocean.
 *
 * Two kinds of animal, because real ones come in two kinds of luck:
 *
 *  - **Residents.** One blue whale and one whale shark are always out there,
 *    each on its own long loop (see `waters.ts`). Their position is a pure
 *    function of the wall clock, so everybody in the world sees the blue whale
 *    in the same place at the same moment, and it is somewhere specific you
 *    can go looking for. The blue whale breathes four times and dives for
 *    about two minutes, fluke in the air; the whale shark feeds at the surface
 *    with its fins out and dips now and then.
 *  - **Encounters.** Dolphins, humpbacks and great whites turn up near you,
 *    rarely, roughly as often as you would be lucky to see them off a real
 *    coast: a pod of dolphins every few minutes of being by the water, a
 *    humpback (that might breach) less often, a great white rarer still. They
 *    arrive somewhere in front of you, swim past, and leave. One at a time.
 *
 * Cost: one draw call per animal (the dolphin pod is one instanced mesh), a
 * soft silhouette under the surface for the big ones, and a small pool of
 * spray sprites for spouts and splashes. Nothing here casts shadows, nothing
 * adds a light (a light would change every shader's key; see glitchGuard), and
 * a body fully under the water is hidden while the camera is above it, since
 * the sea is opaque there anyway.
 */
import * as THREE from "three";
import { seaSurfaceAt, waterDepthAt } from "@/city/ocean";
import { softDot } from "@/city/softDot";
import { buildBody, swimMaterial, blueWhale, humpback, whaleShark, greatWhite, dolphin, type BodySpec, type SwimUniforms } from "./bodies";
import { BLUE_ROUTE, SHARK_ROUTE, openWater } from "./waters";
import { routeCurve } from "./route";

export type SeaKind = "blue" | "whaleShark" | "dolphins" | "humpback" | "greatWhite";
export type EncounterKind = "dolphins" | "humpback" | "greatWhite";

export interface SeaLifeFrame {
  player: THREE.Vector3;
  camera: THREE.Camera;
  /** Camera depth below the sea surface (<= 0 above). */
  camDepth: number;
  /** The player is in the water. */
  swimming: boolean;
}

export interface SeaLife {
  group: THREE.Group;
  update(dt: number, f: SeaLifeFrame): void;
  /** Glitch Guard tier key. */
  setQuality(tier: string): void;
  /** Materials, for the caustic patch. */
  materials(): THREE.Material[];
  /** Dev and harness hooks. */
  debug: {
    spawn(kind: EncounterKind, near?: { x: number; y: number; z: number }): boolean;
    state(): Record<string, unknown>;
    /** Shift the residents' clock by `sec` (for photographing a dive). */
    seek(sec: number): void;
    where(kind: "blue" | "whaleShark"): [number, number, number];
    /**
     * Freeze the residents' clock at second `c` of the blue whale's 180 s
     * breathing cycle (null lets it run again). A blow at `c` fires once.
     */
    hold(c: number | null): void;
    /** Make the current humpback breach now, or `k` (0..1) of the way through one. */
    breach(k?: number): void;
    /** Where the current encounter is, or null. */
    encounter(): [number, number] | null;
  };
  dispose(): void;
}

/** Average seconds between encounters while one is possible. Rare, on purpose. */
const MEAN_GAP: Record<EncounterKind, number> = { dolphins: 260, humpback: 540, greatWhite: 900 };
/** Water each needs, in metres. */
const MIN_DEPTH: Record<EncounterKind, number> = { dolphins: 5, humpback: 11, greatWhite: 6 };
const SPEED: Record<EncounterKind, number> = { dolphins: 7, humpback: 2.6, greatWhite: 2.0 };
const LIFE: Record<EncounterKind, number> = { dolphins: 75, humpback: 130, greatWhite: 95 };

const LOG_KEY = "city.seaLog";

export const SIGHTING: Record<SeaKind, [string, string]> = {
  blue: ["🐋 The blue whale is up!", "The biggest animal that has ever lived. Watch for the spout."],
  whaleShark: ["🦈 The whale shark is feeding", "A gentle giant. It only eats plankton."],
  dolphins: ["🐬 Dolphins!", "A pod is racing past."],
  humpback: ["🐋 A humpback whale!", "Keep watching, they sometimes breach."],
  greatWhite: ["🦈 A great white fin!", "Just passing through. It is more curious than hungry."],
};

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;

interface Body {
  mesh: THREE.Mesh;
  u: SwimUniforms;
  spec: BodySpec;
  halfH: number;
  shadow: THREE.Mesh | null;
  shadowMat: THREE.MeshBasicMaterial | null;
}

interface Pose {
  x: number;
  z: number;
  heading: number;
  /** Centre height relative to the local sea surface. */
  y: number;
  pitch: number;
  roll: number;
}

interface Encounter {
  kind: EncounterKind;
  x: number;
  z: number;
  heading: number;
  turn: number;
  age: number;
  life: number;
  seed: number;
  seen: boolean;
  /** Humpback: when its breach starts (age), or null. */
  breachAt: number | null;
  /** Great white: seconds left circling the swimmer. */
  circle: number;
  circled: boolean;
  /** Dolphins: per-dolphin leap state, to splash once per re-entry. */
  wasAir: boolean[];
  prevC: number;
}

export function createSeaLife(opts: { onSighting?: (kind: SeaKind, firstEver: boolean) => void; force?: string | null } = {}): SeaLife {
  const group = new THREE.Group();
  group.name = "sealife";
  const trash: Array<{ dispose(): void }> = [];
  const mats: THREE.Material[] = [];
  const dot = softDot();
  if (dot) trash.push(dot);
  let quality = "high";

  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  trash.push(shadowGeo);

  const makeBody = (spec: BodySpec, vertical: boolean, spots = 0, spotScale?: [number, number]): Body => {
    const geo = buildBody(spec);
    const { material, uniforms } = swimMaterial({ vertical, spots, spotScale });
    trash.push(geo, material);
    mats.push(material);
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.order = "YXZ";
    mesh.visible = false;
    group.add(mesh);
    let maxR = 0;
    for (let i = 0; i <= 40; i++) maxR = Math.max(maxR, spec.radius(i / 40));
    const halfH = maxR * spec.L * spec.hy;
    let shadow: THREE.Mesh | null = null;
    let shadowMat: THREE.MeshBasicMaterial | null = null;
    if (spec.L >= 4) {
      shadowMat = new THREE.MeshBasicMaterial({ color: 0x03141c, map: dot ?? undefined, transparent: true, opacity: 0, depthWrite: false });
      trash.push(shadowMat);
      shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.order = "YXZ";
      shadow.scale.set(maxR * spec.L * spec.wx * 3.2, 1, spec.L * 1.15);
      shadow.renderOrder = 2;
      shadow.visible = false;
      group.add(shadow);
    }
    return { mesh, u: uniforms, spec, halfH, shadow, shadowMat };
  };

  // ---- Spray: spouts and splashes ---------------------------------------
  interface Puff { s: THREE.Sprite; m: THREE.SpriteMaterial; vx: number; vy: number; vz: number; age: number; life: number; size0: number; size1: number; alpha: number; }
  const POOL = 48;
  const puffs: Puff[] = [];
  for (let i = 0; i < POOL; i++) {
    const m = new THREE.SpriteMaterial({ map: dot ?? undefined, color: 0xeef6f8, transparent: true, opacity: 0, depthWrite: false });
    trash.push(m);
    const s = new THREE.Sprite(m);
    s.visible = false;
    group.add(s);
    puffs.push({ s, m, vx: 0, vy: 0, vz: 0, age: 0, life: 0, size0: 1, size1: 1, alpha: 0 });
  }
  let nextPuff = 0;
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size0: number, size1: number, alpha: number) => {
    const p = puffs[nextPuff];
    nextPuff = (nextPuff + 1) % POOL;
    p.s.position.set(x, y, z);
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0; p.life = life; p.size0 = size0; p.size1 = size1; p.alpha = alpha;
    p.s.visible = true;
  };
  const budget = () => (quality === "lowest" ? 0.5 : 1);
  /** A whale's blow: a column of mist that rises, spreads and drifts. */
  const spout = (x: number, y: number, z: number, height: number, bushy: number) => {
    const n = Math.round(8 * budget());
    for (let i = 0; i < n; i++) {
      const k = i / n;
      const v = Math.sqrt(2 * 9.8 * height) * (0.55 + 0.45 * k);
      emit(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * bushy, v, (Math.random() - 0.5) * bushy, 2.4 + Math.random() * 0.8, 0.9 + bushy * 0.4, 2.8 + bushy * 1.8, 0.9);
    }
  };
  const splash = (x: number, y: number, z: number, size: number) => {
    const n = Math.round(Math.min(16, 4 + size * 1.5) * budget());
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const out = size * (0.6 + Math.random() * 0.8);
      emit(x, y + 0.2, z, Math.cos(a) * out, size * (1.5 + Math.random() * 1.6), Math.sin(a) * out, 1.4 + Math.random() * 0.6, size * 0.4, size * 1.3, 0.85);
    }
  };
  const updatePuffs = (dt: number) => {
    for (const p of puffs) {
      if (!p.s.visible) continue;
      p.age += dt;
      if (p.age >= p.life) { p.s.visible = false; p.m.opacity = 0; continue; }
      const k = p.age / p.life;
      p.vy -= 9.8 * 0.55 * dt;
      const drag = Math.exp(-1.4 * dt);
      p.vx *= drag; p.vz *= drag; p.vy *= Math.exp(-0.6 * dt);
      p.s.position.x += p.vx * dt + 0.6 * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      const sz = lerp(p.size0, p.size1, Math.sqrt(k));
      p.s.scale.set(sz, sz, 1);
      p.m.opacity = p.alpha * (1 - k) * Math.min(1, p.age * 8);
    }
  };

  // ---- The residents ------------------------------------------------------
  const blue = makeBody(blueWhale(), true, 0.22, [2, 4]);
  const shark = makeBody(whaleShark(), false, 1, [3.2, 2.6]);
  const blueRoute = routeCurve(BLUE_ROUTE);
  const sharkRoute = routeCurve(SHARK_ROUTE);
  const BLUE_SPEED = 3.0;
  const SHARK_SPEED = 1.3;
  let clockShift = 0;
  let held: number | null = null;
  const seenResident = { blue: false, whaleShark: false };
  let prevBlueC = -1;

  /** Blue whale breathing cycle: four blows at the surface, a fluke-up dive, two minutes down. */
  const BLUE_P = 180;
  const BREATHS = [4, 17, 30, 43];
  const bluePose = (wall: number, x: number, z: number): { y: number; pitch: number } => {
    const c = ((wall % BLUE_P) + BLUE_P) % BLUE_P;
    const D = Math.min(13, Math.max(4, waterDepthAt(x, z) - blue.halfH - 2));
    let bump = 0;
    for (const b of BREATHS) bump = Math.max(bump, Math.sin(Math.PI * THREE.MathUtils.clamp((c - b + 1) / 6, 0, 1)));
    const surface = -(blue.halfH - 0.5) - 0.35 + bump * 0.5;
    if (c < 54) return { y: surface, pitch: bump * 0.02 };
    if (c < 64) {
      const k = (c - 54) / 10;
      return { y: lerp(surface, -D, k * k), pitch: -0.62 * Math.sin(Math.PI * Math.min(1, k * 1.35)) };
    }
    if (c < 170) return { y: -D, pitch: 0 };
    const k = (c - 170) / 10;
    return { y: lerp(-D, surface, smooth(0, 1, k)), pitch: 0.16 * Math.sin(Math.PI * k) };
  };
  /** Whale shark: mostly at the surface, fins out, a dip every two minutes. */
  const SHARK_P = 120;
  const sharkPose = (wall: number, x: number, z: number) => {
    const c = ((wall % SHARK_P) + SHARK_P) % SHARK_P;
    const D = Math.min(4, Math.max(1.5, waterDepthAt(x, z) - shark.halfH - 1));
    const surface = -(shark.halfH - 0.28);
    const dip = smooth(84, 92, c) * (1 - smooth(110, 118, c));
    const dy = 0.4 * (smooth(84, 92, c) - smooth(84, 92, c - 0.5));
    return { y: lerp(surface, -D, dip), pitch: -dy };
  };

  // ---- Encounters ------------------------------------------------------------
  const hump = makeBody(humpback(), true);
  const white = makeBody(greatWhite(), false);
  const POD_MAX = 8;
  const dolphinGeo = buildBody(dolphin());
  const phases = new Float32Array(POD_MAX);
  for (let i = 0; i < POD_MAX; i++) phases[i] = Math.random() * Math.PI * 2;
  dolphinGeo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));
  const dolphinMat = swimMaterial({ vertical: true, instanced: true });
  trash.push(dolphinGeo, dolphinMat.material);
  mats.push(dolphinMat.material);
  const pod = new THREE.InstancedMesh(dolphinGeo, dolphinMat.material, POD_MAX);
  pod.frustumCulled = false;
  pod.visible = false;
  pod.count = 0;
  group.add(pod);
  dolphinMat.uniforms.uAmp.value = 0.12;
  dolphinMat.uniforms.uWave.value = 3;

  let enc: Encounter | null = null;
  let cooldown = 45;
  let podSize = 6;
  const podOffsets: Array<[number, number, number, number]> = [];

  const start = (kind: EncounterKind, around: THREE.Vector3, fwd: THREE.Vector3, close = false): boolean => {
    const need = MIN_DEPTH[kind];
    for (let i = 0; i < 40; i++) {
      const spread = close ? Math.PI : Math.PI / 2.6;
      const a = Math.atan2(fwd.x, fwd.z) + (Math.random() - 0.5) * 2 * spread;
      const dist = close ? 30 + Math.random() * 25 : 110 + Math.random() * 170 + Math.max(0, around.y - 20) * 0.6;
      const x = around.x + Math.sin(a) * dist;
      const z = around.z + Math.cos(a) * dist;
      if (!openWater(x, z, need)) continue;
      // Swim across the view rather than straight at the camera.
      const across = a + (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() - 0.5) * 0.8);
      enc = {
        kind, x, z, heading: across, turn: 0, age: 0, life: LIFE[kind], seed: Math.random() * 100, seen: false,
        breachAt: kind === "humpback" && Math.random() < 0.75 ? 14 + Math.random() * 40 : null,
        circle: 0, circled: false, wasAir: new Array(POD_MAX).fill(false), prevC: 0,
      };
      if (kind === "dolphins") {
        podSize = quality === "lowest" ? 4 : 5 + Math.floor(Math.random() * 4);
        podOffsets.length = 0;
        for (let d = 0; d < podSize; d++) {
          podOffsets.push([(d - (podSize - 1) / 2) * 2.6 + (Math.random() - 0.5) * 1.5, Math.abs(d - (podSize - 1) / 2) * 2.2 + Math.random() * 3, 2 + Math.random() * 0.7, Math.random()]);
        }
      }
      return true;
    }
    return false;
  };

  /** Wander, and turn away from shallows and islands before reaching them. */
  const steer = (e: Encounter, dt: number) => {
    const need = MIN_DEPTH[e.kind];
    const ahead = 28 + SPEED[e.kind] * 3;
    const ok = (h: number) => openWater(e.x + Math.sin(h) * ahead, e.z + Math.cos(h) * ahead, need);
    let want = e.heading + (Math.sin(e.age * 0.13 + e.seed) * 0.25 + Math.sin(e.age * 0.047 + e.seed * 2) * 0.2) * dt;
    if (!ok(e.heading)) {
      for (const d of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2, Math.PI]) {
        if (ok(e.heading + d)) { want = e.heading + Math.sign(d) * 0.9 * dt; break; }
      }
    }
    e.heading = want;
  };

  const tmpV = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, "YXZ");
  const m = new THREE.Matrix4();
  const one = new THREE.Vector3(1, 1, 1);
  const fwd = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const pm = new THREE.Matrix4();
  const seaLog = (): Record<string, number> => {
    try { return JSON.parse(localStorage.getItem(LOG_KEY) || "{}") || {}; } catch { return {}; }
  };
  const sighted = (kind: SeaKind) => {
    const log = seaLog();
    const first = !log[kind];
    log[kind] = (log[kind] || 0) + 1;
    try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* private mode */ }
    opts.onSighting?.(kind, first);
  };
  /** Somebody can see it: on screen, near enough, and some of it out of the water (or both under). */
  const canSee = (x: number, y: number, z: number, above: boolean, f: SeaLifeFrame) => {
    const cam = f.camera.position;
    const d = Math.hypot(x - cam.x, z - cam.z);
    const under = f.camDepth > 0;
    if (under ? d > 36 : d > 260 || !above) return false;
    return frustum.containsPoint(tmpV.set(x, y, z));
  };

  const place = (b: Body, p: Pose, t: number, f: SeaLifeFrame, visibleNow: boolean) => {
    const surf = seaSurfaceAt(p.x, p.z, t);
    const y = surf + p.y;
    b.mesh.position.set(p.x, y, p.z);
    b.mesh.rotation.set(-p.pitch, p.heading, p.roll);
    // How high does any part reach? Centre plus the body, plus the tail when pitched nose-down.
    const reach = y + b.halfH * 1.9 + Math.abs(Math.sin(p.pitch)) * b.spec.L * 0.5;
    const camUnder = f.camDepth > 0;
    const dCam = Math.hypot(p.x - f.camera.position.x, p.z - f.camera.position.z);
    const out = reach > surf - 0.3;
    b.mesh.visible = visibleNow && dCam < 1500 && (camUnder ? dCam < 70 : out);
    if (b.shadow && b.shadowMat) {
      const below = surf - (y + b.halfH);
      const a = visibleNow && !camUnder && dCam < 600 && quality !== "lowest" ? 0.42 * (1 - smooth(0.5, 9, below)) : 0;
      b.shadowMat.opacity = a;
      b.shadow.visible = a > 0.01;
      if (b.shadow.visible) {
        b.shadow.position.set(p.x, surf + 0.04, p.z);
        b.shadow.rotation.set(0, p.heading, 0);
      }
    }
    return { surf, y, above: reach > surf + 0.1 };
  };

  const swimPhase = (b: Body, dt: number, rate: number, amp: number) => {
    b.u.uPhase.value += dt * rate;
    b.u.uAmp.value = amp;
  };

  const update = (dt: number, f: SeaLifeFrame) => {
    const t = performance.now() * 0.001;
    const wall = held ?? Date.now() * 0.001 + clockShift;
    f.camera.updateMatrixWorld();
    pm.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    f.camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1);
    fwd.normalize();

    // Blue whale.
    {
      const u = (wall * BLUE_SPEED) / blueRoute.length;
      const [x, z] = blueRoute.at(u);
      const pose = bluePose(wall, x, z);
      const r = place(blue, { x, z, heading: blueRoute.heading(u), y: pose.y, pitch: pose.pitch, roll: 0 }, t, f, true);
      swimPhase(blue, dt, 0.9, 0.55);
      const c = ((wall % BLUE_P) + BLUE_P) % BLUE_P;
      if (prevBlueC >= 0 && c > prevBlueC) {
        for (const b of BREATHS) {
          if (prevBlueC < b && c >= b && Math.hypot(x - f.camera.position.x, z - f.camera.position.z) < 900) {
            const h = blueRoute.heading(u);
            spout(x + Math.sin(h) * 6.5, r.surf + 0.4, z + Math.cos(h) * 6.5, 9, 0.5);
          }
        }
        if (prevBlueC < 58 && c >= 58) splash(x - Math.sin(blueRoute.heading(u)) * 9, r.surf, z - Math.cos(blueRoute.heading(u)) * 9, 2.2);
      }
      prevBlueC = c;
      if (!seenResident.blue && canSee(x, r.y + blue.halfH, z, r.above, f)) {
        seenResident.blue = true;
        sighted("blue");
      }
    }
    // Whale shark.
    {
      const u = (wall * SHARK_SPEED) / sharkRoute.length + 0.37;
      const [x, z] = sharkRoute.at(u);
      const pose = sharkPose(wall, x, z);
      const r = place(shark, { x, z, heading: sharkRoute.heading(u), y: pose.y, pitch: pose.pitch, roll: 0 }, t, f, true);
      swimPhase(shark, dt, 1.4, 0.45);
      if (!seenResident.whaleShark && canSee(x, r.y + shark.halfH, z, r.above, f)) {
        seenResident.whaleShark = true;
        sighted("whaleShark");
      }
    }

    // Encounters: roll for one, or run the one there is.
    if (!enc) {
      cooldown -= dt;
      hump.mesh.visible = false;
      if (hump.shadow) hump.shadow.visible = false;
      white.mesh.visible = false;
      if (white.shadow) white.shadow.visible = false;
      pod.visible = false;
      if (cooldown <= 0) {
        for (const kind of ["greatWhite", "humpback", "dolphins"] as EncounterKind[]) {
          let gap = MEAN_GAP[kind];
          // A swimmer is likelier to meet a shark than somebody on the pier is to see one.
          if (kind === "greatWhite" && f.swimming) gap *= 0.6;
          if (Math.random() < dt / gap) {
            if (start(kind, f.player, fwd, kind === "greatWhite" && f.swimming && f.camDepth > 0)) break;
          }
        }
      }
    }
    if (enc) runEncounter(enc, dt, t, f);
    updatePuffs(dt);
  };

  const finish = () => {
    enc = null;
    cooldown = 60;
  };

  const runEncounter = (e: Encounter, dt: number, t: number, f: SeaLifeFrame) => {
    e.age += dt;
    const leaving = e.age > e.life;
    const dPlayer = Math.hypot(e.x - f.player.x, e.z - f.player.z);
    if ((leaving && (dPlayer > 420 || e.age > e.life + 40)) || dPlayer > 900) {
      finish();
      return;
    }
    const fade = leaving ? smooth(0, 25, e.age - e.life) : 0;

    if (e.kind === "greatWhite") {
      // Curious about a swimmer: one slow circle, then away.
      const swimmer = f.swimming && f.camDepth > -1;
      if (!e.circled && !leaving && swimmer && dPlayer < 60) { e.circle = 22; e.circled = true; }
      let yRel = -(white.halfH * 0.55 + 0.32);
      if (e.circle > 0) {
        e.circle -= dt;
        const want = Math.atan2(f.player.x - e.x, f.player.z - e.z) + (dPlayer > 12 ? 1.1 : 1.57);
        let dh = ((want - e.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.heading += THREE.MathUtils.clamp(dh, -0.8 * dt, 0.8 * dt);
        yRel = Math.max(-5, Math.min(yRel, f.player.y - seaSurfaceAt(e.x, e.z, t)));
      } else steer(e, dt);
      yRel -= fade * 6;
      e.x += Math.sin(e.heading) * SPEED.greatWhite * dt;
      e.z += Math.cos(e.heading) * SPEED.greatWhite * dt;
      const r = place(white, { x: e.x, z: e.z, heading: e.heading, y: yRel, pitch: -fade * 0.15, roll: 0 }, t, f, true);
      swimPhase(white, dt, 3.2, 0.28);
      if (!e.seen && canSee(e.x, r.y + white.halfH, e.z, r.above, f)) { e.seen = true; sighted("greatWhite"); }
      return;
    }

    if (e.kind === "humpback") {
      steer(e, dt);
      const L = hump.spec.L;
      let y = 0;
      let pitch = 0;
      let roll = 0;
      let spd = SPEED.humpback;
      const c = (e.age + 50) % 60;
      const D = Math.min(9, Math.max(3, waterDepthAt(e.x, e.z) - hump.halfH - 2));
      let bump = 0;
      for (const b of [3, 14, 25]) bump = Math.max(bump, Math.sin(Math.PI * THREE.MathUtils.clamp((c - b + 1) / 5, 0, 1)));
      const surface = -(hump.halfH - 0.2) - 0.35 + bump * 0.45;
      if (c < 34) y = surface;
      else if (c < 42) { const k = (c - 34) / 8; y = lerp(surface, -D, k * k); pitch = -0.75 * Math.sin(Math.PI * Math.min(1, k * 1.35)); }
      else if (c < 56) y = -D;
      else { const k = (c - 56) / 4; y = lerp(-D, surface, smooth(0, 1, k)); pitch = 0.2 * Math.sin(Math.PI * k); }
      const bt = e.breachAt !== null ? e.age - e.breachAt : -1;
      if (bt >= 0 && bt < 8) {
        // The breach: up out of the sea nearly vertical, a twist, and down on its side.
        const k = bt / 8;
        spd = SPEED.humpback * 1.8;
        if (k < 0.18) { const q = k / 0.18; y = lerp(-6, -L * 0.2, q); pitch = lerp(0.3, 1.25, q); }
        else if (k < 0.42) { const q = (k - 0.18) / 0.24; y = lerp(-L * 0.2, L * 0.22, Math.sin((q * Math.PI) / 2)); pitch = 1.25; roll = q * 1.2; }
        else if (k < 0.62) { const q = (k - 0.42) / 0.2; y = lerp(L * 0.22, -1.5, q * q); pitch = lerp(1.25, 0.15, q); roll = lerp(1.2, 1.7, q); }
        else { const q = (k - 0.62) / 0.38; y = lerp(-1.5, -4, q); pitch = lerp(0.15, 0, q); roll = lerp(1.7, 0, smooth(0, 1, q)); }
        const prevK = (bt - dt) / 8;
        if (prevK < 0.58 && k >= 0.58) {
          const surf = seaSurfaceAt(e.x, e.z, t);
          splash(e.x, surf, e.z, 4.5);
          splash(e.x + Math.sin(e.heading) * 4, surf, e.z + Math.cos(e.heading) * 4, 3.5);
        }
        if (prevK < 0.1 && k >= 0.1) splash(e.x, seaSurfaceAt(e.x, e.z, t), e.z, 2.5);
      } else if (bt >= 8) {
        // Sometimes once more, as they do.
        e.breachAt = Math.random() < 0.35 ? e.age + 18 + Math.random() * 20 : null;
      }
      y -= fade * 8;
      e.x += Math.sin(e.heading) * spd * dt;
      e.z += Math.cos(e.heading) * spd * dt;
      const r = place(hump, { x: e.x, z: e.z, heading: e.heading, y, pitch, roll }, t, f, true);
      swimPhase(hump, dt, 1.3, 0.45);
      if (!leaving && c > e.prevC) {
        for (const b of [3, 14, 25]) if (e.prevC < b && c >= b) spout(e.x + Math.sin(e.heading) * 3.5, r.surf + 0.3, e.z + Math.cos(e.heading) * 3.5, 4.5, 1.3);
        if (e.prevC < 37 && c >= 37) splash(e.x - Math.sin(e.heading) * 5, r.surf, e.z - Math.cos(e.heading) * 5, 1.5);
      }
      e.prevC = c;
      if (!e.seen && canSee(e.x, r.y + hump.halfH, e.z, r.above, f)) { e.seen = true; sighted("humpback"); }
      return;
    }

    // Dolphins: the pod as one swimmer, each dolphin leaping on its own clock.
    steer(e, dt);
    const spd = SPEED.dolphins * (leaving ? 1.3 : 1);
    e.x += Math.sin(e.heading) * spd * dt;
    e.z += Math.cos(e.heading) * spd * dt;
    dolphinMat.uniforms.uPhase.value += dt * 7;
    const sh = Math.sin(e.heading);
    const ch = Math.cos(e.heading);
    const cam = f.camera.position;
    const camUnder = f.camDepth > 0;
    let anyAbove = false;
    for (let i = 0; i < podSize; i++) {
      const [lat, back, period, ph] = podOffsets[i];
      const wob = Math.sin(e.age * 0.7 + i * 1.7) * 0.8;
      const x = e.x + ch * (lat + wob) - sh * back;
      const z = e.z - sh * (lat + wob) - ch * back;
      const T = period;
      const cyc = e.age / T + ph;
      const ci = Math.floor(cyc);
      const c = cyc - ci;
      // Not every surfacing is a leap: a hash per cycle decides.
      const leap = Math.sin(ci * 12.9898 + i * 78.233) * 43758.5453;
      const leaps = !leaving && leap - Math.floor(leap) < 0.72;
      const air = 0.4;
      const yAt = (cc: number) => {
        if (cc < air) {
          const k = cc / air;
          return leaps ? -0.25 + 1.7 * 4 * k * (1 - k) : -0.15 + 0.12 * Math.sin(Math.PI * k);
        }
        return -0.25 - 0.9 * Math.sin(Math.PI * ((cc - air) / (1 - air)));
      };
      const y = yAt(c) - fade * 4;
      const dy = (yAt(Math.min(0.999, c + 0.01)) - yAt(c)) / (0.01 * T);
      const pitch = Math.atan2(dy, spd);
      const surf = seaSurfaceAt(x, z, t);
      const inAir = y > 0.15;
      if (e.wasAir[i] && !inAir && quality !== "lowest" && Math.hypot(x - cam.x, z - cam.z) < 300) splash(x, surf, z, 0.7);
      e.wasAir[i] = inAir;
      if (y > -0.4) anyAbove = true;
      eul.set(-pitch, e.heading, Math.sin(e.age * 2 + i) * 0.08);
      q.setFromEuler(eul);
      m.compose(tmpV.set(x, surf + y, z), q, one);
      pod.setMatrixAt(i, m);
    }
    pod.count = podSize;
    pod.instanceMatrix.needsUpdate = true;
    const dCam = Math.hypot(e.x - cam.x, e.z - cam.z);
    pod.visible = dCam < 1200 && (camUnder ? dCam < 70 : anyAbove);
    if (!e.seen && canSee(e.x, seaSurfaceAt(e.x, e.z, t), e.z, anyAbove, f)) { e.seen = true; sighted("dolphins"); }
  };

  // ?sealife=dolphins|humpback|greatWhite brings one in shortly after load.
  let pendingForce: EncounterKind | null = null;
  if (opts.force === "dolphins" || opts.force === "humpback" || opts.force === "greatWhite") pendingForce = opts.force;

  return {
    group,
    update(dt, f) {
      if (pendingForce && !enc) {
        f.camera.getWorldDirection(fwd);
        fwd.y = 0;
        fwd.normalize();
        if (start(pendingForce, f.player, fwd)) pendingForce = null;
      }
      update(Math.min(dt, 0.1), f);
    },
    setQuality(tier) {
      quality = tier;
    },
    materials: () => mats,
    debug: {
      spawn(kind, near) {
        enc = null;
        const p = new THREE.Vector3(near?.x ?? 0, near?.y ?? 0, near?.z ?? 0);
        return start(kind, p, new THREE.Vector3(0, 0, 1)) || start(kind, p, new THREE.Vector3(0, 0, -1));
      },
      state: () => ({
        encounter: enc ? { kind: enc.kind, x: Math.round(enc.x), z: Math.round(enc.z), age: Math.round(enc.age), seen: enc.seen, breachAt: enc.breachAt } : null,
        cooldown: Math.round(cooldown),
        blue: blue.mesh.position.toArray().map((v) => Math.round(v * 10) / 10),
        blueVisible: blue.mesh.visible,
        whaleShark: shark.mesh.position.toArray().map((v) => Math.round(v * 10) / 10),
        whaleSharkVisible: shark.mesh.visible,
        log: seaLog(),
        puffs: puffs.filter((p) => p.s.visible).length,
      }),
      seek(sec) {
        clockShift += sec;
        prevBlueC = -1;
      },
      hold(c) {
        if (c === null) { held = null; prevBlueC = -1; return; }
        const wall = Date.now() * 0.001;
        held = wall - (wall % BLUE_P) + c;
        prevBlueC = c - 0.3;
      },
      breach(k = 0) {
        if (enc && enc.kind === "humpback") enc.breachAt = enc.age - k * 8;
      },
      encounter: () => (enc ? [enc.x, enc.z] : null),
      where(kind) {
        const b = kind === "blue" ? blue : shark;
        return b.mesh.position.toArray() as [number, number, number];
      },
    },
    dispose() {
      group.removeFromParent();
      for (const t of trash) t.dispose();
    },
  };
}
