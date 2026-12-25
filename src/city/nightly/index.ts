/**
 * The Nightly Show in Vibe City: the beam that marks tonight's spot from
 * anywhere in the city, and the fireworks. What and when is
 * `schedule.ts` (pure); this file only draws it and makes it go bang.
 *
 * The fireworks are one `THREE.Points` whose every star is placed by the
 * vertex shader from the finale clock, so a frame costs nothing on the CPU,
 * a late arrival sees exactly the sky everybody else sees, and seeking the
 * clock is the same as waiting. No real lights (it would recompile the city),
 * additive points only.
 */
import * as THREE from "three";
import { calmSounds } from "@/lib/worldSound";
import { finalePlan, forceOffset, nightClock, SHOWS, type Burst, type NightClock, type ShowKind } from "./schedule";

export interface ShowSpot {
  /** Where the fireworks go up from (ground under them). */
  fx: number;
  fy: number;
  fz: number;
  /** Within this many metres of (fx, fz) counts as being at the show. */
  r: number;
}

export interface NightlyShow {
  group: THREE.Group;
  /** Call every frame. */
  update(nowMs: number, me: THREE.Vector3): NightClock;
  clock(nowMs?: number): NightClock;
  at(me: THREE.Vector3, c?: NightClock): boolean;
  /** Shift this visitor's clock (`?nightly`), and pick the kind. */
  seek(what: string | null, kind?: ShowKind | null): void;
  debug(): unknown;
  dispose(): void;
}

const STARS: Record<Burst["kind"], { drag: number; grav: number; life: number; size: number }> = {
  peony: { drag: 1.5, grav: 5, life: 2.6, size: 3.1 },
  willow: { drag: 0.7, grav: 3.2, life: 4.6, size: 2.6 },
  ring: { drag: 1.4, grav: 4, life: 2.4, size: 3.1 },
  crackle: { drag: 1.9, grav: 6, life: 2.0, size: 2.2 },
};
const RISE = 1.2;
const TRAIL = 6;

const VERT = /* glsl */ `
uniform float uT;
uniform float uPx;
attribute vec4 aBurst;   // t0, x, y, z of the burst
attribute vec3 aVel;
attribute vec4 aMisc;    // drag, gravity, life, kind (0 star, 1 shell, 2 crackle)
attribute float aSize;
attribute vec3 aCol;
varying vec3 vCol;
varying float vA;
void main() {
  float age = uT - aBurst.x;
  vec3 p = aBurst.yzw;
  float a = 0.0;
  if (aMisc.w > 0.5 && aMisc.w < 1.5) {
    // The shell climbing to its burst; aVel.x is this trail point's lag, aVel.y the climb.
    float u = clamp((age + ${RISE.toFixed(2)} - aVel.x) / ${RISE.toFixed(2)}, 0.0, 1.0);
    float e = 1.0 - (1.0 - u) * (1.0 - u);
    p.y -= aVel.y * (1.0 - e);
    a = (age < 0.0 && age > -${RISE.toFixed(2)} + aVel.x) ? (1.0 - aVel.x * 5.0) * 0.8 : 0.0;
  } else if (age >= 0.0 && age < aMisc.z) {
    float k = aMisc.x;
    float f = (1.0 - exp(-k * age)) / k;
    p += aVel * f;
    p.y -= aMisc.y * (age / k - f / k);
    float life = age / aMisc.z;
    a = (1.0 - life * life) * min(1.0, age * 12.0);
    if (aMisc.w > 1.5) a *= step(0.35, fract(sin(dot(aVel.xz, vec2(12.9898, 78.233)) + age * 23.0) * 43758.5453));
  }
  vA = a;
  vCol = aCol;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = a > 0.001 ? clamp(aSize * uPx / max(1.0, -mv.z), 1.5, 64.0) : 0.0;
}
`;

const FRAG = /* glsl */ `
varying vec3 vCol;
varying float vA;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.0, d);
  float core = smoothstep(0.18, 0.0, d);
  gl_FragColor = vec4(mix(vCol, vec3(1.0), core * 0.7) * vA * a, 1.0);
}
`;

const BEAM_VERT = /* glsl */ `
varying float vY;
void main() {
  vY = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOn;
varying float vY;
void main() {
  float a = pow(1.0 - vY, 1.6) * uOn;
  gl_FragColor = vec4(uColor * a, 1.0);
}
`;

const BEAM_COLOR: Record<ShowKind, number> = { concert: 0xff7ad9, launch: 0xffc266, bureau: 0x7dff9a };

export function createNightlyShow(opts: {
  spots: Record<ShowKind, ShowSpot>;
  lowDetail?: boolean;
  muted?: () => boolean;
  force?: string | null;
  forceKind?: ShowKind | null;
}): NightlyShow {
  const group = new THREE.Group();
  group.name = "nightly-show";
  const low = !!opts.lowDetail;
  let forceKind: ShowKind | null = opts.forceKind ?? null;
  let offset = opts.force !== undefined && opts.force !== null ? forceOffset(Date.now(), opts.force, forceKind) : 0;

  // ---- The beam ---------------------------------------------------------------
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: { uColor: { value: new THREE.Color(0xffffff) }, uOn: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.CylinderGeometry(2.2, 3.2, 420, 16, 1, true);
  beamGeo.translate(0, 210, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.frustumCulled = false;
  beam.renderOrder = 4;
  beam.visible = false;
  beam.userData.alwaysDraw = true;
  group.add(beam);

  // ---- The fireworks ----------------------------------------------------------
  const fwMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uT: { value: -1 }, uPx: { value: 600 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  let fw: THREE.Points | null = null;
  let planFor = 0;
  let plan: Burst[] = [];
  const perBurst = low ? 40 : 80;

  const build = (c: NightClock) => {
    if (fw) {
      fw.geometry.dispose();
      group.remove(fw);
      fw = null;
    }
    planFor = c.id;
    plan = finalePlan(c.id, c.def);
    const spot = opts.spots[c.kind];
    const n = plan.length * (perBurst + TRAIL);
    const burst = new Float32Array(n * 4);
    const vel = new Float32Array(n * 3);
    const misc = new Float32Array(n * 4);
    const size = new Float32Array(n);
    const col = new Float32Array(n * 3);
    const ca = new THREE.Color();
    const cb = new THREE.Color();
    let i = 0;
    let seed = (c.id / 1000) | 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (const b of plan) {
      const s = STARS[b.kind];
      ca.setHex(b.color);
      cb.setHex(b.color2);
      const ox = spot.fx + b.x;
      const oy = spot.fy + b.h;
      const oz = spot.fz + b.z;
      for (let j = 0; j < perBurst; j++, i++) {
        burst.set([b.at, ox, oy, oz], i * 4);
        let vx: number, vy: number, vz: number;
        if (b.kind === "ring") {
          const th = (j / perBurst) * Math.PI * 2;
          vx = Math.cos(th) * b.speed;
          vy = Math.sin(th) * b.speed * 0.35;
          vz = Math.sin(th) * b.speed;
        } else {
          // Even spread on a sphere (Fibonacci), a little jitter.
          const u = 1 - (2 * (j + 0.5)) / perBurst;
          const th = j * 2.39996 + rand() * 0.2;
          const k = Math.sqrt(1 - u * u);
          const sp = b.speed * (0.88 + rand() * 0.24);
          vx = k * Math.cos(th) * sp;
          vy = u * sp + 1.5;
          vz = k * Math.sin(th) * sp;
        }
        vel.set([vx, vy, vz], i * 3);
        misc.set([s.drag, s.grav, s.life * (0.85 + rand() * 0.3), b.kind === "crackle" ? 2 : 0], i * 4);
        size[i] = s.size * (low ? 1.25 : 1);
        const cc = j % 3 === 0 ? cb : ca;
        col.set([cc.r, cc.g, cc.b], i * 3);
      }
      // The shell going up: a few points lagging behind each other.
      for (let j = 0; j < TRAIL; j++, i++) {
        burst.set([b.at, ox, oy, oz], i * 4);
        vel.set([j * 0.035, b.h, 0], i * 3);
        misc.set([1, 0, 0, 1], i * 4);
        size[i] = 1.8 - j * 0.2;
        col.set([1, 0.85, 0.6], i * 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aBurst", new THREE.BufferAttribute(burst, 4));
    g.setAttribute("aVel", new THREE.BufferAttribute(vel, 3));
    g.setAttribute("aMisc", new THREE.BufferAttribute(misc, 4));
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    g.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    fw = new THREE.Points(g, fwMat);
    fw.frustumCulled = false;
    fw.renderOrder = 5;
    group.add(fw);
  };

  // ---- Sound: a thump and a crackle for each burst, near the show only ---------
  let ac: AudioContext | null = null;
  let noise: AudioBuffer | null = null;
  const bang = (dist: number, kind: Burst["kind"]) => {
    if (opts.muted?.()) return;
    const reach = calmSounds() ? 380 : 700;
    if (dist > reach) return;
    try {
      if (!ac) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ac = new Ctx();
        const len = Math.floor(ac.sampleRate * 1.5);
        noise = ac.createBuffer(1, len, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let k = 0; k < len; k++) d[k] = Math.random() * 2 - 1;
      }
      if (ac.state === "suspended") void ac.resume();
      const vol = 0.32 * Math.min(1, 90 / Math.max(40, dist)) * (1 - dist / reach);
      // Sound takes its time: a burst 340 m off is heard a second later.
      const when = ac.currentTime + dist / 340;
      const src = ac.createBufferSource();
      src.buffer = noise;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 180 + 400 * Math.min(1, 80 / dist);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(vol, when + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.2);
      src.connect(lp).connect(g).connect(ac.destination);
      src.start(when);
      src.stop(when + 1.3);
      if (kind === "crackle" || kind === "willow") {
        const c = ac.createBufferSource();
        c.buffer = noise;
        const hp = ac.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 3000;
        const cg = ac.createGain();
        cg.gain.setValueAtTime(0, when + 0.3);
        for (let k = 0; k < 14; k++) {
          const tt = when + 0.3 + k * 0.08 + Math.random() * 0.05;
          cg.gain.setValueAtTime(vol * 0.5 * Math.random(), tt);
          cg.gain.setValueAtTime(0, tt + 0.015);
        }
        c.connect(hp).connect(cg).connect(ac.destination);
        c.start(when + 0.3);
        c.stop(when + 1.6);
      }
    } catch {
      /* no audio here */
    }
  };

  let lastFinaleT = -1e9;
  let lastClock: NightClock | null = null;
  const clock = (nowMs = Date.now()) => nightClock(nowMs, offset, forceKind);
  const at = (me: THREE.Vector3, c: NightClock = clock()) => {
    const s = opts.spots[c.kind];
    return Math.hypot(me.x - s.fx, me.z - s.fz) < s.r && Math.abs(me.y - s.fy) < 60;
  };
  const tmp = new THREE.Vector3();

  return {
    group,
    clock,
    at,
    update(nowMs, me) {
      const c = clock(nowMs);
      lastClock = c;
      const spot = opts.spots[c.kind];
      // The beam stands while the call is out and the show is on; it fades as
      // you get close, so it never fills the screen of somebody standing in it.
      const live = c.phase === "call" || c.phase === "show";
      const d = Math.hypot(me.x - spot.fx, me.z - spot.fz);
      const on = live ? Math.min(0.24, 0.24 * Math.max(0, (d - 30) / 120)) : 0;
      beam.visible = on > 0.002;
      if (beam.visible) {
        beam.position.set(spot.fx, spot.fy, spot.fz);
        beamMat.uniforms.uOn.value = on;
        (beamMat.uniforms.uColor.value as THREE.Color).setHex(BEAM_COLOR[c.kind]);
      }
      // Fireworks: built when the show is close, drawn only through the finale.
      const near = c.phase === "show" || (c.phase === "call" && c.untilStart < 120);
      if (near && planFor !== c.id) build(c);
      const span = c.def.finale[1] - c.def.finale[0];
      const showing = c.phase === "show" && c.finaleT > -RISE - 0.1 && c.finaleT < span + 6;
      if (fw) {
        fw.visible = showing;
        fwMat.uniforms.uT.value = c.finaleT;
        // Point size in pixels for a star one metre wide at one metre.
        const h = typeof window !== "undefined" ? window.innerHeight : 800;
        fwMat.uniforms.uPx.value = h * 0.9;
      }
      if (showing) {
        // One bang per burst that went off since last frame (not a pile of
        // them after a long hitch or a seek).
        if (c.finaleT - lastFinaleT < 1.5) {
          for (const b of plan) {
            if (b.at > lastFinaleT && b.at <= c.finaleT) {
              tmp.set(spot.fx + b.x, spot.fy + b.h, spot.fz + b.z);
              bang(tmp.distanceTo(me), b.kind);
            }
          }
        }
      }
      lastFinaleT = c.finaleT;
      return c;
    },
    seek(what, kind) {
      if (kind !== undefined) forceKind = kind;
      offset = what === null ? 0 : forceOffset(Date.now(), what, forceKind);
    },
    debug() {
      const c = lastClock ?? clock();
      return {
        kind: c.kind,
        phase: c.phase,
        t: Math.round(c.t * 10) / 10,
        finaleT: Math.round(c.finaleT * 10) / 10,
        bursts: plan.length,
        points: fw ? fw.geometry.getAttribute("aSize").count : 0,
        beam: beam.visible,
        fireworks: !!fw?.visible,
        offset,
        start: new Date(c.id).toISOString(),
        title: SHOWS[c.kind].title,
      };
    },
    dispose() {
      fw?.geometry.dispose();
      fwMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      void ac?.close();
      ac = null;
      group.removeFromParent();
    },
  };
}
