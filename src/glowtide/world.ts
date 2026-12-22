/**
 * Glowtide: the Neon Abyss. A black glassy sea that lights up where you
 * swim (the wake is a list of points the ocean shader glows around), an
 * aurora sky with a giant low moon, jellyfish under the water and drifting
 * in the air, neon mantas gliding past, sea stacks crowned with crystals and
 * the rings of light the course runs through.
 *
 * Budget: no shadows, three lights (hemisphere, moon, one glow that follows
 * you), everything numerous is instanced, everything that glows is additive.
 */
import * as THREE from "three";
import { bigSwell, WAVE_GLSL, waveH, type Ring, type Spark, type RingKind } from "./course";

export const TRAIL_N = 48;
const MOON_DIR = new THREE.Vector3(-0.42, 0.1, 0.9).normalize();
export const FOG_COLOR = new THREE.Color("#03061a");

const SKY_GLSL = /* glsl */ `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 aurora(vec3 d, float t) {
  float a = atan(d.x, d.z);
  float e = d.y;
  vec3 c = vec3(0.0);
  // Two curtains, teal-green under violet, rippling on their own clocks.
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float base = 0.12 + 0.1 * fk + 0.05 * sin(a * (2.0 + fk) + t * 0.06 + fk * 2.0) + 0.025 * sin(a * 7.0 - t * 0.13);
    float str = smoothstep(-0.2, 0.7, sin(a * (1.3 + fk * 0.7) + t * 0.03 + fk * 4.0));
    float rays = 0.55 + 0.45 * sin(a * 140.0 + 6.0 * sin(a * 11.0 + t * 0.35) + fk * 3.0);
    float up = e - base;
    float curtain = smoothstep(-0.015, 0.01, up) * exp(-max(up, 0.0) * (7.0 - fk * 2.0));
    vec3 lo = mix(vec3(0.1, 1.0, 0.6), vec3(1.0, 0.25, 0.85), fk);
    vec3 hi = mix(vec3(0.35, 0.2, 1.0), vec3(0.2, 0.6, 1.0), fk);
    c += mix(lo, hi, clamp(up * 5.0, 0.0, 1.0)) * curtain * rays * str * (0.3 - fk * 0.08);
  }
  return c;
}
vec3 skyColor(vec3 d, float t, vec3 moonDir, bool stars) {
  float e = d.y;
  vec3 col = mix(vec3(0.012, 0.024, 0.07), vec3(0.002, 0.003, 0.015), smoothstep(0.0, 0.5, e));
  col += aurora(d, t) * smoothstep(-0.02, 0.06, e);
  float m = dot(d, moonDir);
  // A huge moon low on the sea. Surreal on purpose.
  float disc = smoothstep(0.9975, 0.9979, m);
  vec2 mp = vec2(dot(d, normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)))), d.y - moonDir.y) * 60.0;
  float crater = 0.75 + 0.25 * hash12(floor(mp * 1.5)) * smoothstep(0.3, 0.9, sin(mp.x * 1.7) * sin(mp.y * 2.1) + 0.6);
  col = mix(col, vec3(0.78, 0.86, 1.0) * crater * 0.95, disc);
  col += vec3(0.3, 0.5, 1.0) * pow(max(m, 0.0), 400.0) * 0.25 + vec3(0.15, 0.25, 0.6) * pow(max(m, 0.0), 16.0) * 0.06;
  if (stars && e > 0.0) {
    vec3 g = d * 700.0;
    vec3 q = floor(g);
    float h = hash13(q);
    float pt = smoothstep(0.32, 0.0, length(fract(g) - 0.5));
    float s = step(0.993, h) * pt * (0.6 + 0.4 * sin(t * 2.0 + h * 90.0)) * 0.8;
    col += vec3(0.8, 0.9, 1.0) * s * smoothstep(0.02, 0.2, e) * (1.0 - disc);
  }
  return col;
}
`;

export interface World {
  group: THREE.Group;
  /** x, z, age (s), strength. */
  trail: THREE.Vector4[];
  update(o: {
    t: number;
    dt: number;
    cam: THREE.Camera;
    player: THREE.Vector3;
    heading: number;
    speed: number;
    rings: Ring[];
    sparks: Spark[];
    boost: number;
    /** Speed streaks only make sense on a camera that moves with you. */
    streaks: boolean;
  }): void;
  flashRing(ring: Ring): void;
  splash(x: number, y: number, z: number, n: number, power: number, color?: THREE.Color): void;
  wake(x: number, y: number, z: number, h: number, speed: number, dt: number): void;
  dispose(): void;
}

const RING_COLOR: Record<RingKind, THREE.Color> = {
  surface: new THREE.Color("#2ff3ff"),
  air: new THREE.Color("#ff4fd8"),
  deep: new THREE.Color("#ffc94a"),
};

export function buildWorld(opts: { phone: boolean }): World {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };

  // ---- Light ----------------------------------------------------------------
  const hemi = new THREE.HemisphereLight("#3a6fff", "#05040c", 0.55);
  const moon = new THREE.DirectionalLight("#b8d4ff", 1.1);
  moon.position.copy(MOON_DIR).multiplyScalar(100);
  group.add(hemi, moon, moon.target);

  // ---- Sky --------------------------------------------------------------------
  const skyU = { uTime: { value: 0 }, uMoon: { value: MOON_DIR.clone() } };
  const skyMat = keep(new THREE.ShaderMaterial({
    uniforms: skyU,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uMoon;
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d, uTime, uMoon, true);
        // Below the horizon the fog takes over.
        c = mix(c, vec3(${FOG_COLOR.r.toFixed(3)}, ${FOG_COLOR.g.toFixed(3)}, ${FOG_COLOR.b.toFixed(3)}), smoothstep(0.03, -0.05, d.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(3000, 48, 24)), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  // ---- Ocean ---------------------------------------------------------------------
  const trail: THREE.Vector4[] = Array.from({ length: TRAIL_N }, () => new THREE.Vector4(0, 0, 0, 0));
  const oceanU = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uMoon: { value: MOON_DIR.clone() },
    uTrail: { value: trail },
    uFog: { value: FOG_COLOR.clone() },
    uFogD: { value: 0.0021 },
    uBig: { value: 0 },
  };
  const oceanMat = keep(new THREE.ShaderMaterial({
    uniforms: oceanU,
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying float vDist;
      ${WAVE_GLSL}
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y = waveH(wp.xz, uTime);
        vWorld = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCam; uniform vec3 uMoon;
      uniform vec4 uTrail[${TRAIL_N}];
      uniform vec3 uFog; uniform float uFogD;
      varying vec3 vWorld;
      varying float vDist;
      ${WAVE_GLSL}
      ${SKY_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        float h0 = waveH(p, uTime);
        float hx = waveH(p + vec2(0.5, 0.0), uTime);
        float hz = waveH(p + vec2(0.0, 0.5), uTime);
        // Fine ripples on top of the swell, for the moon to glitter on.
        float rx = sin(p.x * 1.9 + uTime * 2.3) * sin(p.y * 1.3 - uTime * 1.7) + sin(p.x * 3.7 - p.y * 2.9 + uTime * 3.1) * 0.5;
        float rz = cos(p.y * 2.1 - uTime * 2.0) * sin(p.x * 1.1 + uTime * 1.4) + cos(p.x * 2.6 + p.y * 3.3 - uTime * 2.7) * 0.5;
        float far = smoothstep(260.0, 40.0, vDist);
        vec3 n = normalize(vec3((h0 - hx) * 2.0 + rx * 0.06 * far, 1.0, (h0 - hz) * 2.0 + rz * 0.06 * far));
        vec3 V = normalize(uCam - vWorld);
        float ndv = max(dot(n, V), 0.0);
        float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, n);
        R.y = abs(R.y);
        vec3 refl = skyColor(normalize(R), uTime, uMoon, false);
        float m = max(dot(R, uMoon), 0.0);
        vec3 col = vec3(0.001, 0.005, 0.016) + refl * fres * 1.1;
        col += vec3(0.75, 0.88, 1.0) * (pow(m, 1400.0) * 2.2 + pow(m, 90.0) * 0.06);

        // The wake: every trail point glows, spreading and fading with age.
        float glow = 0.0;
        float young = 0.0;
        for (int i = 0; i < ${TRAIL_N}; i++) {
          vec4 tr = uTrail[i];
          if (tr.w <= 0.0) continue;
          vec2 d = p - tr.xy;
          float rad = 1.0 + tr.z * 2.4;
          float g = tr.w * exp(-dot(d, d) / (rad * rad));
          glow += g;
          young += g * exp(-tr.z * 2.0);
        }
        glow = min(glow, 2.2);
        vec3 wakeC = mix(vec3(0.55, 0.25, 1.0), vec3(0.15, 1.0, 0.95), clamp(young / max(glow, 0.001) * 1.6, 0.0, 1.0));
        col += wakeC * glow * 0.7;

        // Plankton: specks everywhere, flaring in the wake.
        vec2 cell = floor(p * 1.4);
        float hs = hash12(cell);
        vec2 sub = fract(p * 1.4) - 0.5;
        float dotm = smoothstep(0.18, 0.0, length(sub)) * step(0.982, hs);
        float tw = 0.5 + 0.5 * sin(uTime * 2.6 + hs * 70.0);
        col += vec3(0.25, 0.95, 1.0) * dotm * (0.3 * tw * far + glow * 2.2);

        float f = 1.0 - exp(-uFogD * uFogD * vDist * vDist);
        col = mix(col, uFog, f);
        float alpha = mix(0.74, 0.97, fres) + glow * 0.1;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }`,
  }));
  const seg = opts.phone ? 140 : 220;
  const ocean = new THREE.Mesh(keep(new THREE.PlaneGeometry(1400, 1400, seg, seg)), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.frustumCulled = false;
  ocean.renderOrder = 1;
  group.add(ocean);

  // ---- Jellyfish -------------------------------------------------------------------
  const jellyGeo = keep((() => {
    const bell = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
    bell.scale(1, 0.75, 1);
    const parts: THREE.BufferGeometry[] = [bell];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const c = new THREE.CylinderGeometry(0.05, 0.015, 2.6 + (k % 3) * 0.6, 4, 1, true).toNonIndexed();
      c.translate(Math.cos(a) * 0.55, -1.4 - (k % 3) * 0.3, Math.sin(a) * 0.55);
      parts.push(c);
    }
    const pos: number[] = [];
    for (const g of parts) { pos.push(...(g.attributes.position.array as Float32Array)); g.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  })());
  const jellyMat = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const JELLY_TILE = 420;
  const makeJellies = (n: number, air: boolean, seed: number) => {
    const mesh = new THREE.InstancedMesh(jellyGeo, jellyMat, n);
    mesh.frustumCulled = false;
    mesh.renderOrder = air ? 3 : 0;
    const items: { x: number; y: number; z: number; s: number; ph: number }[] = [];
    let s = seed;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const palette = air
      ? ["#ff5cf0", "#7a7bff", "#2ff3ff", "#ffb86b"]
      : ["#2ff3ff", "#39ffb0", "#8a6bff", "#ff5cf0"];
    for (let i = 0; i < n; i++) {
      items.push({ x: r() * JELLY_TILE, y: air ? 6 + r() * 38 : -2.5 - r() * 11, z: r() * JELLY_TILE, s: air ? 1.2 + r() * 3.4 : 0.6 + r() * 1.6, ph: r() * 10 });
      mesh.setColorAt(i, new THREE.Color(palette[i % palette.length]).multiplyScalar(air ? 0.8 : 1));
    }
    group.add(mesh);
    return { mesh, items, air };
  };
  const jellies = [makeJellies(opts.phone ? 70 : 120, false, 11), makeJellies(opts.phone ? 26 : 44, true, 29)];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const wrapT = (a: number, c: number) => c + ((((a - c) % JELLY_TILE) + JELLY_TILE * 1.5) % JELLY_TILE) - JELLY_TILE / 2;

  // ---- Mantas ------------------------------------------------------------------------
  const mantaGeo = keep((() => {
    const s = new THREE.Shape();
    s.moveTo(0, 2.6);
    s.quadraticCurveTo(1.6, 2.1, 4.2, -0.4);
    s.quadraticCurveTo(2.0, -0.6, 0.6, -1.6);
    s.lineTo(0.08, -6.5);
    s.lineTo(-0.08, -6.5);
    s.lineTo(-0.6, -1.6);
    s.quadraticCurveTo(-2.0, -0.6, -4.2, -0.4);
    s.quadraticCurveTo(-1.6, 2.1, 0, 2.6);
    const g = new THREE.ShapeGeometry(s, 10);
    g.rotateX(-Math.PI / 2);
    g.scale(1, 1, -1);
    return g;
  })());
  const mantaU = { uTime: { value: 0 } };
  const mantaMat = keep(new THREE.ShaderMaterial({
    uniforms: mantaU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      varying vec3 vP;
      void main() {
        vec3 p = position;
        float ph = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
        p.y += sin(uTime * 2.1 + ph - abs(p.x) * 0.35) * pow(abs(p.x) / 4.2, 1.5) * 1.3;
        p.y += sin(uTime * 3.0 + ph + p.z * 0.8) * 0.15 * step(p.z, -1.5);
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vP;
      void main() {
        float span = abs(vP.x) / 4.2;
        float edge = smoothstep(0.78, 1.0, span) + smoothstep(0.6, 1.0, vP.z / 2.6) * 0.6;
        float stripes = smoothstep(0.92, 1.0, sin(vP.z * 3.5 - uTime * 4.0 + span * 3.0) * 0.5 + 0.5) * smoothstep(1.0, 0.2, span);
        float spine = smoothstep(0.25, 0.0, abs(vP.x)) * 0.7;
        vec3 c = vec3(0.04, 0.08, 0.2) + vec3(0.2, 0.95, 1.0) * edge + vec3(0.7, 0.35, 1.0) * (stripes * 0.9 + spine);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  const MANTAS = opts.phone ? 6 : 9;
  const mantaMesh = new THREE.InstancedMesh(mantaGeo, mantaMat, MANTAS);
  mantaMesh.frustumCulled = false;
  mantaMesh.renderOrder = 3;
  group.add(mantaMesh);
  const mantas = Array.from({ length: MANTAS }, (_, i) => ({ x: 0, y: 0, z: 0, h: 0, sp: 0, bank: 0, s: 1, alive: false, i }));

  // ---- Sea stacks with crystal crowns, and bone arches ----------------------------------------
  const stackGeo = keep((() => {
    const g = new THREE.CylinderGeometry(0.28, 1, 1, 8, 8);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + 0.18 * Math.sin(x * 5 + y * 9) + 0.12 * Math.sin(z * 7 - y * 13);
      p.setXYZ(i, x * n, y, z * n);
    }
    g.computeVertexNormals();
    return g;
  })());
  const stackMat = keep(new THREE.MeshStandardMaterial({ color: "#0b1226", roughness: 0.85, metalness: 0.1, emissive: "#071233", emissiveIntensity: 0.6 }));
  const crystalGeo = keep(new THREE.OctahedronGeometry(1, 0));
  crystalGeo.scale(0.5, 2.2, 0.5);
  const crystalMat = keep(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  const SLOTS = 12;
  const STACKS_PER = 2;
  const CRYST_PER = 5;
  const stacks = new THREE.InstancedMesh(stackGeo, stackMat, SLOTS * STACKS_PER);
  const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, SLOTS * STACKS_PER * CRYST_PER);
  stacks.frustumCulled = false;
  crystals.frustumCulled = false;
  crystals.renderOrder = 3;
  group.add(stacks, crystals);
  const archGeo = keep(new THREE.TorusGeometry(26, 1.3, 8, 40, Math.PI));
  const archMat = keep(new THREE.MeshStandardMaterial({ color: "#7d8bb8", roughness: 0.6, emissive: "#3b56d9", emissiveIntensity: 0.22 }));
  const ribGeo = keep(new THREE.TorusGeometry(19, 0.55, 6, 28, Math.PI));
  const arches = Array.from({ length: 3 }, () => {
    const g = new THREE.Group();
    const main = new THREE.Mesh(archGeo, archMat);
    g.add(main);
    for (const dz of [-9, 9]) {
      const rib = new THREE.Mesh(ribGeo, archMat);
      rib.position.z = dz;
      g.add(rib);
    }
    g.visible = false;
    group.add(g);
    return { g, ring: -1 };
  });
  const stackSlot = new Array<number>(SLOTS).fill(-1);
  const hashI = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const placeStacks = (rings: Ring[]) => {
    for (const ring of rings) {
      const slot = ring.i % SLOTS;
      if (stackSlot[slot] === ring.i) continue;
      stackSlot[slot] = ring.i;
      for (let k = 0; k < STACKS_PER; k++) {
        const side = k === 0 ? -1 : 1;
        const lat = side * (26 + hashI(ring.i, k) * 60);
        const along = (hashI(ring.i, k + 5) - 0.5) * 40;
        const x = ring.x + ring.nz * lat + ring.nx * along;
        const z = ring.z - ring.nx * lat + ring.nz * along;
        const hgt = 22 + hashI(ring.i, k + 9) * 70;
        const w = 4 + hashI(ring.i, k + 2) * 6;
        const id = slot * STACKS_PER + k;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hashI(ring.i, k + 3) * 6.28);
        m4.compose(v.set(x, -12, z), q, sc.set(w, hgt + 12, w));
        stacks.setMatrixAt(id, m4);
        for (let c = 0; c < CRYST_PER; c++) {
          const a = hashI(ring.i, k * 10 + c) * 6.28;
          const top = c < 3;
          const cy = top ? hgt - 1 + hashI(ring.i, c + 40) * 3 : 0.5;
          const cr = top ? w * 0.25 : w * 0.95;
          const cs = top ? 1.5 + hashI(ring.i, c + 60) * 2.5 : 0.8 + hashI(ring.i, c + 70) * 1.4;
          q.setFromEuler(new THREE.Euler((hashI(ring.i, c + 80) - 0.5) * 0.9, a, (hashI(ring.i, c + 90) - 0.5) * 0.9));
          m4.compose(v.set(x + Math.cos(a) * cr, cy, z + Math.sin(a) * cr), q, sc.set(cs, cs, cs));
          crystals.setMatrixAt(id * CRYST_PER + c, m4);
          crystals.setColorAt(id * CRYST_PER + c, new THREE.Color(hashI(ring.i, c) > 0.5 ? "#2ff3ff" : "#b36bff"));
        }
      }
      stacks.instanceMatrix.needsUpdate = true;
      crystals.instanceMatrix.needsUpdate = true;
      if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
      if (ring.i % 9 === 5) {
        const a = arches[(ring.i / 9 | 0) % arches.length];
        a.ring = ring.i;
        a.g.visible = true;
        a.g.position.set(ring.x - ring.nx * 30, -3, ring.z - ring.nz * 30);
        a.g.rotation.set(0, Math.atan2(ring.nx, ring.nz) + Math.PI / 2, 0);
      }
    }
  };
  // Hide everything until first placement.
  m4.makeScale(0, 0, 0);
  for (let i = 0; i < SLOTS * STACKS_PER; i++) stacks.setMatrixAt(i, m4);
  for (let i = 0; i < SLOTS * STACKS_PER * CRYST_PER; i++) crystals.setMatrixAt(i, m4);

  // ---- Rings ---------------------------------------------------------------------------------
  const ringGeo = keep(new THREE.TorusGeometry(1, 0.06, 8, 64));
  const haloGeo = keep(new THREE.TorusGeometry(1, 0.22, 8, 48));
  const discGeo = keep(new THREE.CircleGeometry(1, 40));
  const POOL = 7;
  const ringPool = Array.from({ length: POOL }, () => {
    const g = new THREE.Group();
    const core = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    const disc = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    keep(core); keep(halo); keep(disc);
    const a = new THREE.Mesh(ringGeo, core);
    const b = new THREE.Mesh(haloGeo, halo);
    const c = new THREE.Mesh(discGeo, disc);
    g.add(a, b, c);
    g.visible = false;
    group.add(g);
    return { g, core, halo, disc, meshes: [a, b, c] };
  });
  const flashes: { ring: Ring; f: number }[] = [];

  // ---- Sparks (plankton orbs) ------------------------------------------------------------------
  const sparkGeo = keep(new THREE.IcosahedronGeometry(0.42, 1));
  const sparkMat = keep(new THREE.MeshBasicMaterial({ color: "#9ffcff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const SPARK_MAX = 40;
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_MAX);
  sparkMesh.frustumCulled = false;
  sparkMesh.renderOrder = 3;
  group.add(sparkMesh);

  // ---- Spray -----------------------------------------------------------------------------------
  const SPRAY = opts.phone ? 500 : 900;
  const sprayPos = new Float32Array(SPRAY * 3);
  const sprayCol = new Float32Array(SPRAY * 3);
  const sprayVel = new Float32Array(SPRAY * 3);
  const sprayLife = new Float32Array(SPRAY);
  const sprayGeo = keep(new THREE.BufferGeometry());
  sprayGeo.setAttribute("position", new THREE.BufferAttribute(sprayPos, 3));
  sprayGeo.setAttribute("color", new THREE.BufferAttribute(sprayCol, 3));
  const dotTex = keep((() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })());
  const sprayMat = keep(new THREE.PointsMaterial({ size: 0.32, map: dotTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  const spray = new THREE.Points(sprayGeo, sprayMat);
  spray.frustumCulled = false;
  spray.renderOrder = 4;
  group.add(spray);
  let sprayHead = 0;
  const WAKE_C = new THREE.Color("#5ff8ff").multiplyScalar(0.55);
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, c: THREE.Color) => {
    const i = sprayHead;
    sprayHead = (sprayHead + 1) % SPRAY;
    sprayPos[i * 3] = x; sprayPos[i * 3 + 1] = y; sprayPos[i * 3 + 2] = z;
    sprayVel[i * 3] = vx; sprayVel[i * 3 + 1] = vy; sprayVel[i * 3 + 2] = vz;
    sprayLife[i] = life;
    sprayCol[i * 3] = c.r; sprayCol[i * 3 + 1] = c.g; sprayCol[i * 3 + 2] = c.b;
  };
  for (let i = 0; i < SPRAY; i++) sprayPos[i * 3 + 1] = -999;

  // ---- Speed streaks ---------------------------------------------------------------------------------
  const STREAKS = 70;
  const streakPos = new Float32Array(STREAKS * 6);
  const streakGeo = keep(new THREE.BufferGeometry());
  streakGeo.setAttribute("position", new THREE.BufferAttribute(streakPos, 3));
  const streakMat = keep(new THREE.LineBasicMaterial({ color: "#a8f6ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  const streaks = new THREE.LineSegments(streakGeo, streakMat);
  streaks.frustumCulled = false;
  streaks.renderOrder = 5;
  group.add(streaks);
  const streakSeed = Array.from({ length: STREAKS }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]);

  // ---- A glow that follows you ---------------------------------------------------------------------
  const glow = new THREE.PointLight("#3ff6ff", 6, 22, 1.6);
  group.add(glow);

  let trailT = 0;

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upv = new THREE.Vector3();

  return {
    group,
    trail,
    flashRing(ring) { flashes.push({ ring, f: 1 }); if (flashes.length > 2) flashes.shift(); },
    splash(x, y, z, n, power, color) {
      const c = color ?? WAKE_C;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * power * 0.35;
        emit(x + Math.cos(a) * 1.2, y, z + Math.sin(a) * 1.2, Math.cos(a) * r, power * (0.4 + Math.random() * 0.7), Math.sin(a) * r, 0.9 + Math.random() * 0.9, c);
      }
    },
    wake(x, y, z, h, speed, dt) {
      trailT += dt;
      if (trailT > 0.07) {
        trailT = 0;
        for (let i = TRAIL_N - 1; i > 0; i--) trail[i].copy(trail[i - 1]);
        trail[0].set(x, z, 0, 0.9);
      }
      const n = Math.min(6, Math.round(speed * dt * 4));
      for (let k = 0; k < n; k++) {
        const s = (Math.random() - 0.5) * 2;
        emit(x + Math.cos(h) * s, y + 0.2, z - Math.sin(h) * s, Math.cos(h) * s * 2, 1.5 + Math.random() * 3, -Math.sin(h) * s * 2, 0.6 + Math.random() * 0.5, WAKE_C);
      }
    },
    update(o) {
      const { t, dt, cam, player } = o;
      skyU.uTime.value = t;
      oceanU.uTime.value = t;
      oceanU.uCam.value.copy(cam.position);
      sky.position.copy(cam.position);
      ocean.position.set(Math.round(cam.position.x / 8) * 8, 0, Math.round(cam.position.z / 8) * 8);
      for (const tr of trail) {
        if (tr.w <= 0) continue;
        tr.z += dt;
        tr.w = Math.max(0, 0.9 * (1 - tr.z / 3.2));
      }
      glow.position.set(player.x, player.y + 1.5, player.z);
      glow.intensity = 5 + 6 * o.boost;

      // Jellies drift and pulse around wherever you are.
      for (const j of jellies) {
        for (let i = 0; i < j.items.length; i++) {
          const it = j.items[i];
          const pulse = Math.sin(t * 1.8 + it.ph);
          const x = wrapT(it.x + Math.sin(t * 0.1 + it.ph) * 4, player.x);
          const z = wrapT(it.z + Math.cos(t * 0.08 + it.ph) * 4, player.z);
          const y = it.y + Math.sin(t * 0.5 + it.ph) * (j.air ? 2 : 0.6) + Math.max(0, pulse) * 0.3;
          q.setFromEuler(new THREE.Euler(Math.sin(t * 0.3 + it.ph) * 0.2, 0, Math.cos(t * 0.27 + it.ph) * 0.2));
          m4.compose(v.set(x, y, z), q, sc.set(it.s * (1 + 0.12 * pulse), it.s * (1 - 0.18 * pulse), it.s * (1 + 0.12 * pulse)));
          j.mesh.setMatrixAt(i, m4);
        }
        j.mesh.instanceMatrix.needsUpdate = true;
      }

      // Mantas glide past in the sky and just under the surface.
      mantaU.uTime.value = t;
      const ph = o.heading;
      const fx = Math.sin(ph), fz = Math.cos(ph);
      for (const m of mantas) {
        const dx = m.x - player.x, dz = m.z - player.z;
        const along = dx * fx + dz * fz;
        if (!m.alive || along < -90 || along > 520 || Math.abs(dx * fz - dz * fx) > 260) {
          m.alive = true;
          const lat = (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 70);
          const ahead = 260 + Math.random() * 220;
          m.x = player.x + fx * ahead + fz * lat;
          m.z = player.z + fz * ahead - fx * lat;
          m.y = Math.random() < 0.25 ? 3 + Math.random() * 3 : 9 + Math.random() * 40;
          m.h = ph + Math.PI + (Math.random() - 0.5) * 0.6;
          m.sp = 9 + Math.random() * 8;
          m.s = 1.4 + Math.random() * 1.8;
        }
        // They come toward you and sweep overhead.
        m.h += Math.sin(t * 0.3 + m.i) * 0.05 * dt;
        m.x += Math.sin(m.h) * m.sp * dt;
        m.z += Math.cos(m.h) * m.sp * dt;
        m.bank = Math.sin(t * 0.4 + m.i * 2) * 0.35;
        const yy = m.y + Math.sin(t * 0.6 + m.i) * 1.5;
        q.setFromEuler(new THREE.Euler(Math.sin(t * 0.5 + m.i) * 0.12, m.h, m.bank, "YXZ"));
        m4.compose(v.set(m.x, yy, m.z), q, sc.set(m.s, m.s, m.s));
        mantaMesh.setMatrixAt(m.i, m4);
      }
      mantaMesh.instanceMatrix.needsUpdate = true;

      // Stacks and arches along the course.
      oceanU.uBig.value = bigSwell();
      placeStacks(o.rings);
      for (const a of arches) if (a.ring >= 0 && !o.rings.some((r) => r.i === a.ring) && o.rings[0] && a.ring < o.rings[0].i - 2) { a.g.visible = false; a.ring = -1; }

      // Rings: the next few, colour by kind; the ones just passed burst outward and fade.
      for (const f of flashes) f.f -= dt * 1.8;
      while (flashes.length && flashes[0].f <= 0) flashes.shift();
      let k = 0;
      const show = (ring: Ring, burst: number | null) => {
        if (k >= POOL) return;
        const s = ringPool[k++];
        s.g.visible = true;
        s.g.position.set(ring.x, ring.y, ring.z);
        s.g.rotation.set(0, Math.atan2(ring.nx, ring.nz), 0);
        const col = RING_COLOR[ring.kind];
        const pulse = 0.75 + 0.25 * Math.sin(t * 5 + ring.i);
        const lead = burst === null && ring === o.rings[0] ? 1.4 : 1;
        const fade = burst === null ? 1 : burst;
        s.core.color.copy(col).multiplyScalar(1.6 * pulse * lead * fade * (burst === null ? 1 : 2));
        s.halo.color.copy(col).multiplyScalar(0.9 * lead * fade);
        s.disc.color.copy(col).multiplyScalar(fade);
        s.disc.opacity = lead > 1 ? 0.09 : 0.04;
        s.g.scale.setScalar(ring.r * (burst === null ? 1 : 1 + (1 - burst) * 1.8));
        for (const mm of s.meshes) mm.renderOrder = ring.kind === "deep" ? 0 : 3;
      };
      for (const f of flashes) show(f.ring, Math.max(0, f.f));
      for (const r of o.rings) show(r, null);
      for (; k < POOL; k++) ringPool[k].g.visible = false;

      // Sparks.
      const ns = Math.min(SPARK_MAX, o.sparks.length);
      for (let i = 0; i < ns; i++) {
        const s = o.sparks[i];
        const b = 1 + 0.25 * Math.sin(t * 6 + i);
        m4.compose(v.set(s.x, s.y + Math.sin(t * 2 + i) * 0.25, s.z), q.identity(), sc.set(b, b, b));
        sparkMesh.setMatrixAt(i, m4);
      }
      sparkMesh.count = ns;
      sparkMesh.instanceMatrix.needsUpdate = true;

      // Spray.
      for (let i = 0; i < SPRAY; i++) {
        if (sprayLife[i] <= 0) continue;
        sprayLife[i] -= dt;
        if (sprayLife[i] <= 0) { sprayPos[i * 3 + 1] = -999; continue; }
        sprayVel[i * 3 + 1] -= 14 * dt;
        sprayPos[i * 3] += sprayVel[i * 3] * dt;
        sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
        sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
        const fade = Math.min(1, sprayLife[i] * 1.5);
        sprayCol[i * 3] *= 0.985 + 0.015 * fade;
        sprayCol[i * 3 + 1] *= 0.99 + 0.01 * fade;
        if (sprayPos[i * 3 + 1] < waveH(sprayPos[i * 3], sprayPos[i * 3 + 2], t) - 0.5) sprayLife[i] = 0;
      }
      (sprayGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (sprayGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // Streaks rush past the lens when boosting.
      cam.getWorldDirection(fwd);
      right.set(1, 0, 0).applyQuaternion(cam.quaternion);
      upv.set(0, 1, 0).applyQuaternion(cam.quaternion);
      streakMat.opacity += ((o.boost > 0 && o.streaks ? 0.28 : 0) - streakMat.opacity) * (1 - Math.exp(-5 * dt));
      streaks.visible = streakMat.opacity > 0.01;
      if (streaks.visible) {
        for (let i = 0; i < STREAKS; i++) {
          const sd = streakSeed[i];
          sd[2] -= dt * (1.8 + o.speed * 0.05);
          if (sd[2] < 0) { sd[2] += 1; sd[0] = Math.random() * 2 - 1; sd[1] = Math.random() * 2 - 1; }
          const d = 4 + sd[2] * 40;
          const spread = 3 + d * 0.5;
          const bx = cam.position.x + fwd.x * d + right.x * sd[0] * spread + upv.x * sd[1] * spread * 0.6;
          const by = cam.position.y + fwd.y * d + right.y * sd[0] * spread + upv.y * sd[1] * spread * 0.6;
          const bz = cam.position.z + fwd.z * d + right.z * sd[0] * spread + upv.z * sd[1] * spread * 0.6;
          const len = 3 + o.speed * 0.12;
          streakPos.set([bx, by, bz, bx - fwd.x * len, by - fwd.y * len, bz - fwd.z * len], i * 6);
        }
        (streakGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
      for (const j of jellies) j.mesh.dispose();
      mantaMesh.dispose();
      stacks.dispose();
      crystals.dispose();
      sparkMesh.dispose();
    },
  };
}
