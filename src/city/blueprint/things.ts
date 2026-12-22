/**
 * Everything on Planet Blueprint that moves: the six builds once they are
 * home, the lily pad, the raft, the mist, the lamps' halos, the box in your
 * hands, and the petals. Each is one instanced draw at most.
 */
import * as THREE from "three";
import { rng } from "@/city/lifestar/kit";
import {
  BUILDS,
  CENTER,
  CHANNEL,
  DEPTH,
  LOTUS,
  POUR,
  RAFT,
  RAFT_R,
  SWING_S,
  openH,
  outYaw,
  ownerSpot,
  polar,
  rhoIn,
  slideOn,
  spot,
  thetaAt,
  vinePoint,
  yLine,
  type BuildId,
  type V3,
} from "./layout";
import { Geo, IN, K, type Frame, type Look } from "./draw";
import type { Spray } from "./spray";

const TAU = Math.PI * 2;

export interface ThingState {
  home: Record<BuildId, number>;
  carrying: BuildId | null;
  /** The player, planet coordinates. */
  me: THREE.Vector3;
  slide: { p: V3; yaw: number; pitch: number; roll: number; caught: boolean[] } | null;
  swing: { p: V3; a: number } | null;
  petals: number;
  inside: boolean;
  near: number;
  cam: THREE.Vector3;
}
export interface Things {
  group: THREE.Group;
  /** A stair lights up under your foot. */
  tread(p: V3): void;
  update(dt: number, t: number, s: ThingState): void;
  dispose(): void;
}

const SOFT_VERT = /* glsl */ `
  attribute vec4 at; varying vec2 vQ; varying float vS; varying float vD;
  uniform float uTime, uDrift;
  void main() {
    vQ = position.xy * 2.0; vS = fract(at.x * 0.137 + at.z * 0.071);
    vec3 c = at.xyz;
    float a = uTime * uDrift * (0.6 + vS);
    c.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * c.xz; c.y += sin(uTime * 0.13 + vS * 20.0) * 2.0 * step(0.0001, uDrift);
    vec4 v = viewMatrix * modelMatrix * vec4(c, 1.0); vD = -v.z;
    v.xy += position.xy * at.w; gl_Position = projectionMatrix * v;
  }`;

export function buildThings(look: Look, low: boolean, lamps: V3[], halos: V3[], spray: Spray): Things {
  const rand = rng(55);
  const group = new THREE.Group();
  group.name = "blueprint-things";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
  const I: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const inst = (g: Geo, n: number, name: string) => {
    const m = new THREE.InstancedMesh(keep(g.geometry()), look.solid, n);
    m.name = name;
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) => {
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, "YXZ")), S.set(sx, sy, sz));
    m.setMatrixAt(i, M);
  };

  // ---- Forty pinwheels ---------------------------------------------------------------------
  const wheelG = new Geo(), stickG = new Geo();
  [0xffd166, 0xff6b5e, 0x4cc9f0, 0xfff3d6].forEach((c, k) => {
    const a = (k * TAU) / 4, r = (q: number, l: number): V3 => [Math.cos(a + q) * l, Math.sin(a + q) * l, 0];
    const o = { kind: K.plain, color: c, where: IN.open };
    wheelG.quad([0, 0, 0.12], r(0, 0.55), r(0.5, 0.92), r(1.05, 0.5), o, undefined, [0, 0, 1]);
    wheelG.quad([0, 0, 0.14], r(0.5, 0.92), [r(0.75, 0.4)[0], r(0.75, 0.4)[1], 0.26], [0, 0, 0.15], { ...o, color: 0xffffff }, undefined, [0.3, 0.3, 0.9]);
  });
  wheelG.mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.Matrix4().setPosition(0, 0, 0.16), { kind: K.plain, color: 0x7a2f28 });
  stickG.rod([0, 0, 0], [0, 2.3, 0], 0.045, 0.035, 5, { kind: K.plain, color: 0xe9dfc3 });
  const NW = 40;
  const wheels = inst(wheelG, NW, "blueprint-pinwheels"), sticks = inst(stickG, NW, "blueprint-sticks");
  const wheelAt = Array.from({ length: NW }, (_, i) => {
    const s = 0.06 + (i / NW) * 0.88, d = 13 + ((i * 7) % 10);
    const p = spot(0, s, d);
    return { p, yaw: outYaw(thetaAt(0, s)) + (rand() - 0.5) * 0.7, v: 1.4 + rand() * 2.4 };
  });

  // ---- Paper birds -----------------------------------------------------------------------------
  const birdG = new Geo();
  {
    const o = { kind: K.plain, color: 0xffffff }, o2 = { kind: K.plain, color: 0xdfe6ee };
    birdG.quad([0, 0, 0.9], [0.12, 0.05, 0], [0, 0.02, -0.8], [-0.12, 0.05, 0], o, undefined, [0, 1, 0]);
    birdG.quad([0, 0, 0.9], [0.1, -0.12, 0], [0, 0.02, -0.8], [0, 0.05, 0], o2);
    birdG.quad([0, 0.02, 0.35], [1.15, 0.5, -0.1], [0.55, 0.22, -0.35], [0, 0.02, -0.4], o, undefined, [-0.35, 0.93, 0]);
    birdG.quad([0, 0.02, 0.35], [-1.15, 0.5, -0.1], [-0.55, 0.22, -0.35], [0, 0.02, -0.4], o2, undefined, [0.35, 0.93, 0]);
    birdG.quad([0, 0, 0.85], [0.05, 0.34, 1.05], [0, 0.3, 1.32], [-0.05, 0.34, 1.05], o);
  }
  const NB = low ? 26 : 54;
  const birds = inst(birdG, NB, "blueprint-paper-birds");
  const birdOf = Array.from({ length: NB }, () => ({ a: rand() * 0.9 + Math.floor(rand() * 3) * 2.1, r: 100 + rand() * 18, y: -20 + rand() * 80, v: 0.055 + rand() * 0.018, f: 5 + rand() * 4, q: rand() * TAU }));

  // ---- Every lantern at once -------------------------------------------------------------------
  const lanG = new Geo();
  lanG.mesh(new THREE.SphereGeometry(0.5, 12, 9).scale(1, 1.15, 1) as THREE.BufferGeometry, new THREE.Matrix4(), { kind: K.glow, color: 0xffffff, gain: 1.25 });
  for (const y of [-0.6, 0.6]) lanG.rod([0, y - 0.07, 0], [0, y + 0.07, 0], 0.22, 0.22, 8, { kind: K.plain, color: 0x4a2a18, warm: 0.5 });
  lanG.rod([0, 0.62, 0], [0, 2.4, 0], 0.015, 0.015, 3, { kind: K.plain, color: 0x2a2320 });
  const NL = low ? 60 : 110;
  const lanterns = inst(lanG, NL, "blueprint-lanterns");
  const lanAt = Array.from({ length: NL }, (_, i) => {
    const s = 0.06 + (i / NL) * 0.87, d = 8.5 + ((i * 5) % 9) * 1.5, p = spot(1, s, d);
    const h = Math.min(openH(s) * 0.62, 5 + ((i * 3) % 5) * 1.3);
    lanterns.setColorAt(i, C.set([0xff7a3c, 0xffa94d, 0xff5a4a, 0xffc46b][i % 4]));
    return { p: [p[0], yLine(s) + h, p[2]] as V3, q: rand() * TAU };
  });

  // ---- The Edge Swing ------------------------------------------------------------------------------
  const swing = new THREE.Group();
  swing.name = "blueprint-swing";
  const swingL = openH(SWING_S) - 4;
  {
    const g = new Geo();
    const wood = { kind: K.plain, color: 0x9a6b3c, where: IN.open }, rope = { kind: K.bark, color: 0x5d7a34, where: IN.open };
    g.box(I, 0, -swingL - 0.12, 0, 1.7, 0.12, 0.62, wood);
    for (const x of [-0.75, 0.75]) g.rod([x, -swingL, 0], [x, 0.2, 0], 0.055, 0.075, 5, rope);
    const m = new THREE.Mesh(keep(g.geometry()), look.solid);
    m.frustumCulled = false;
    swing.add(m);
    const th = thetaAt(POUR, SWING_S), p = polar(th, rhoIn(SWING_S) + DEPTH - 3.6, yLine(SWING_S) + 1.3 + swingL);
    swing.position.set(...p);
    swing.rotation.y = outYaw(th);
    group.add(swing);
  }

  // ---- Fish made of light -------------------------------------------------------------------------
  const fishG = new Geo();
  fishG.mesh(new THREE.SphereGeometry(0.3, 10, 7).scale(0.45, 0.75, 1.5) as THREE.BufferGeometry, new THREE.Matrix4(), { kind: K.glow, color: 0xffffff, gain: 1.5 });
  fishG.quad([0, 0, -0.35], [0, 0.34, -0.85], [0, 0, -0.68], [0, -0.34, -0.85], { kind: K.glow, color: 0xffffff, gain: 1.2 });
  const NF = low ? 18 : 34;
  const fish = inst(fishG, NF, "blueprint-fish");
  const fishOf = Array.from({ length: NF }, (_, i) => {
    fish.setColorAt(i, C.set([0x7de8ff, 0xffd98a, 0xb79bff, 0x9dffb0][i % 4]));
    return { k: rand(), v: 0.016 + rand() * 0.012, side: (rand() - 0.5) * 2, q: rand() * TAU };
  });

  // ---- Lotus lights, the lily pad and the raft --------------------------------------------------------
  const lotusG = new Geo();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU, r = (q: number, l: number, y: number): V3 => [Math.cos(a + q) * l, y, Math.sin(a + q) * l];
    lotusG.quad([0, 0.05, 0], r(-0.28, 0.26, 0.16), r(0, 0.46, 0.36), r(0.28, 0.26, 0.16), { kind: K.glow, color: k % 2 ? 0xffc2dc : 0xffe6f0, gain: 1.15 });
  }
  lotusG.mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.Matrix4().setPosition(0, 0.2, 0), { kind: K.glow, color: 0xffe08a, gain: 2 });
  const lotus = inst(lotusG, LOTUS.length, "blueprint-lotus");
  const padG = new Geo();
  // The notch is at the back: from the rider's own eyes the whole leaf is ahead.
  padG.grid(36, 3, (u, v) => {
    const a = Math.PI + 0.16 + u * (TAU - 0.32), r = v * 1.15 * (1 + 0.04 * Math.sin(a * 5));
    return [Math.sin(a) * r, 0.06 + (v > 0.7 ? (v - 0.7) * 0.75 : 0), Math.cos(a) * r];
  }, { kind: K.grass, color: 0x4f9a3a }, () => [0, 0], () => [0, 1, 0]);
  for (let k = 0; k < 9; k++) {
    const a = Math.PI + 0.3 + (k / 8) * (TAU - 0.6);
    padG.rod([0, 0.075, 0], [Math.sin(a) * 1.05, 0.12, Math.cos(a) * 1.05], 0.025, 0.012, 3, { kind: K.plain, color: 0xa8d468 });
  }
  const pads = inst(padG, 11, "blueprint-lily-pads");
  const raftG = new Geo();
  for (let k = -6; k <= 6; k++) {
    const w = 2 * Math.sqrt(Math.max(0, RAFT_R * RAFT_R - (k * 0.74) ** 2));
    raftG.box(I, 0, -0.32, k * 0.74, w, 0.3, 0.68, { kind: K.plain, color: k % 2 ? 0x8a6238 : 0x7a5530 });
  }
  for (const x of [-2.4, 2.4]) raftG.box(I, x, -0.7, 0, 1.1, 0.4, 7.4, { kind: K.plain, color: 0x2f6b9c });
  raftG.rod([0, -0.2, 0], [0, 2.2, 0], 0.14, 0.1, 7, { kind: K.bark, color: 0x4c6a2a });
  raftG.box(I, 0, 1.7, 0.16, 0.34, 0.46, 0.34, { kind: K.glow, color: 0xffb35c, gain: 2 });
  {
    // The raft's own vine, up round the front of the planet.
    const n = low ? 40 : 90, pt = (u: number): V3 => {
      const p = vinePoint(u, RAFT);
      return [p[0] - RAFT[0], p[1] - RAFT[1] - 0.6 + (u < 0.02 ? 0.6 : 0), p[2] - RAFT[2]];
    };
    for (let k = 0; k < n; k++) raftG.rod(pt(k / n), pt((k + 1) / n), 0.16, 0.16, 5, { kind: K.bark, color: 0x55762f });
  }
  const raft = new THREE.Mesh(keep(raftG.geometry()), look.solid);
  raft.name = "blueprint-raft";
  raft.position.set(RAFT[0] - CENTER[0], RAFT[1] - CENTER[1], RAFT[2] - CENTER[2]);
  group.add(raft);

  // ---- The box in your hands, and the light over where it goes ----------------------------------------
  const boxG = new Geo();
  boxG.box(I, 0, 0, 0, 0.62, 0.42, 0.5, { kind: K.plain, color: 0xc79a5f, warm: 0.6 });
  boxG.box(I, 0, 0.14, 0, 0.64, 0.1, 0.52, { kind: K.plain, color: 0xffc928, warm: 0.6 });
  boxG.mesh(new THREE.OctahedronGeometry(0.2), new THREE.Matrix4().setPosition(0, 0.72, 0), { kind: K.glow, color: 0xffffff, gain: 1.8 });
  const box = inst(boxG, 1, "blueprint-carried");
  const beam = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(0.5, 1.5, 24, 20, 1, true).translate(0, 12, 0)),
    keep(new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color() }, uTime: look.u.uTime },
      vertexShader: `varying float vY; varying vec3 vN, vV; void main() { vY = position.y / 24.0; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uTime; varying float vY; varying vec3 vN, vV; void main() { float e = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uCol * e * pow(1.0 - vY, 1.6) * (0.2 + 0.06 * sin(uTime * 3.0 - vY * 14.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    })),
  );
  beam.visible = false;
  beam.renderOrder = 5;
  group.add(beam);

  // ---- A tread that sings -------------------------------------------------------------------------------
  const treadG = new Geo();
  treadG.quad([-1.6, 0, 0.3], [1.6, 0, 0.3], [1.6, 0, -0.3], [-1.6, 0, -0.3], { kind: K.glow, color: 0xffffff, gain: 1 }, undefined, [0, 1, 0]);
  const NT = 10;
  const treads = inst(treadG, NT, "blueprint-treads");
  const treadOf = Array.from({ length: NT }, () => ({ p: [0, 0, 0] as V3, yaw: 0, k: 0 }));
  let treadI = 0;
  for (let i = 0; i < NT; i++) treads.setColorAt(i, C.set(0));

  // ---- Water off the end, mist and halos --------------------------------------------------------------------
  const lip = slideOn(1), before = slideOn(0.985);
  const dir = new THREE.Vector3(lip[0] - before[0], 0, lip[2] - before[2]).normalize();
  const fallH = lip[1] + CENTER[1];
  const fallT = Math.sqrt((2 * fallH) / 9.5);
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const fallG = keep(new THREE.PlaneGeometry(1, 1, 6, low ? 20 : 40));
  {
    const p = fallG.getAttribute("position"), uv = fallG.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i) - 0.5, v = 1 - uv.getY(i), t = v * fallT, w = 3 + v * 6;
      const x = 3.4 * t + Math.abs(u) * -0.8;
      p.setXYZ(i, lip[0] + dir.x * x + side.x * u * w, lip[1] - 4.75 * t * t - 0.05, lip[2] + dir.z * x + side.z * u * w);
    }
    fallG.computeBoundingSphere();
  }
  const fallM = keep(new THREE.ShaderMaterial({
    uniforms: { ...look.u },
    vertexShader: `varying vec2 vQ; void main() { vQ = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uHaze, uSunCol, uZenith; varying vec2 vQ;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), k.x), mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), k.x), k.y); }
      void main() { float v = 1.0 - vQ.y; float d = sqrt(v) * 9.0 - uTime * 1.9;
        float s = n(vec2(vQ.x * 16.0, d * 1.3)) * 0.6 + n(vec2(vQ.x * 38.0, d * 3.0)) * 0.4;
        float e = smoothstep(0.0, 0.25, vQ.x) * smoothstep(1.0, 0.75, vQ.x);
        float a = e * smoothstep(0.25 + v * 0.3, 0.75 + v * 0.15, s + 0.35 * (1.0 - v)) * (0.85 - 0.45 * v);
        gl_FragColor = vec4((uHaze * 0.6 + uZenith * 0.25 + uSunCol * 0.28) * (0.75 + 0.4 * s), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  const fall = new THREE.Mesh(fallG, fallM);
  fall.name = "blueprint-waterfall";
  fall.renderOrder = 3;
  group.add(fall);

  const quadG = (pts: Array<[number, number, number, number]>) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("at", new THREE.InstancedBufferAttribute(new Float32Array(pts.flat()), 4));
    g.instanceCount = pts.length;
    return keep(g);
  };
  const soft = (pts: Array<[number, number, number, number]>, drift: number, frag: string, add: boolean, name: string, extra: Record<string, THREE.IUniform> = {}) => {
    const m = new THREE.Mesh(quadG(pts), keep(new THREE.ShaderMaterial({
      uniforms: { ...look.u, uDrift: { value: drift }, ...extra },
      vertexShader: SOFT_VERT,
      fragmentShader: `uniform float uTime, uNight, uCozy; uniform vec3 uHaze, uSunCol, uZenith; varying vec2 vQ; varying float vS, vD; ${frag}`,
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    })));
    m.name = name;
    m.frustumCulled = false;
    m.renderOrder = add ? 5 : 4;
    group.add(m);
    return m;
  };
  const mistPts: Array<[number, number, number, number]> = [];
  for (let i = 0; i < (low ? 9 : 20); i++) {
    const a = rand() * TAU, y = -78 + rand() * 60, r = Math.sqrt(Math.max(0, 90 * 90 - y * y)) + 14 + rand() * 26;
    mistPts.push([Math.cos(a) * r, y, Math.sin(a) * r, 34 + rand() * 40]);
  }
  const MIST = `float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), k.x), mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), k.x), k.y); }
    void main() { vec2 q = vQ * vec2(1.0, 1.7); float e = smoothstep(1.0, 0.15, length(q)); vec2 p = vQ * 2.2 + vS * 40.0 + vec2(uTime * 0.03, 0.0);
      float f = n(p) * 0.6 + n(p * 2.3 + 3.0) * 0.4; float a = e * smoothstep(0.35, 0.95, f) * 0.34 * smoothstep(12.0, 45.0, vD);
      if (a < 0.004) discard;
      gl_FragColor = vec4(uHaze * 0.85 + uSunCol * 0.12, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  soft(mistPts, 0.006, MIST, false, "blueprint-mist");
  const base = [lip[0] + dir.x * 3.4 * fallT, -CENTER[1] + 2, lip[2] + dir.z * 3.4 * fallT];
  soft([0, 1, 2, 3, 4].map((k) => [base[0] + Math.sin(k * 2) * 4, base[1] + (k % 2) * 3, base[2] + Math.cos(k * 2) * 4, 15 + k * 3]), 0, MIST.replace("0.34", "0.7"), false, "blueprint-spray");
  const HALO = `void main() { float d = length(vQ); float a = pow(max(0.0, 1.0 - d), 2.6); gl_FragColor = vec4(vec3(1.0, 0.52, 0.18) * a * (0.12 + 0.42 * uNight + 0.12 * uCozy) * (0.92 + 0.08 * sin(uTime * 2.0 + vS * 30.0)) * smoothstep(0.6, 3.0, vD), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  const haloOut = soft(lamps.map((l) => [l[0], l[1], l[2], 3.4]), 0, HALO, true, "blueprint-halos");
  const haloIn = soft(halos.map((l) => [l[0], l[1], l[2], 4]), 0, HALO.replace("0.12 + 0.42 * uNight", "0.30"), true, "blueprint-halos-in");

  // Petals, once the tree has flowered: round and round the whole planet.
  const petPts: Array<[number, number, number, number]> = [];
  for (let i = 0; i < (low ? 260 : 800); i++) {
    const y = -40 + rand() * 150, r = (y > 90 ? 12 : Math.sqrt(Math.max(400, 90 * 90 - y * y)) + 3) + rand() * rand() * 40, a = rand() * TAU;
    petPts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.5 + rand() * 0.5]);
  }
  const uPet = { value: 0 };
  const petals = soft(petPts, 0.035, `uniform float uPet; void main() { vec2 q = vQ; float s = sin(uTime * (1.0 + vS) + vS * 60.0); q.x /= 0.35 + 0.65 * abs(s); float d = length(q * vec2(1.0, 0.75)); if (d > 0.8 || vS > uPet) discard;
      gl_FragColor = vec4(mix(vec3(1.0, 0.62, 0.70), vec3(1.0, 0.86, 0.88), 0.5 + 0.5 * s) * (0.35 + 0.65 * (1.0 - uNight)) * (0.5 + uSunCol * 0.45), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, false, "blueprint-petals", { uPet });

  const padSpots = [0, 1, 2].map((k) => {
    const p = spot(POUR, 0.944 - k * 0.0001, CHANNEL[0] + 1.8);
    const a = thetaAt(POUR, 0.944);
    return [p[0] - Math.sin(a) * (k * 2.5) + (k === 1 ? 0.5 : 0) * Math.cos(a), yLine(0.944) + 0.52, p[2] + Math.cos(a) * (k * 2.5)] as V3;
  });

  const moored = [0.5, 0.71, 0.3].flatMap((s0) =>
    [0, 1].map((k): V3 => {
      const s = s0 + (k ? -0.008 : 0.007), p = spot(POUR, s, k ? CHANNEL[1] - 0.95 : CHANNEL[0] + 0.95);
      return [p[0], yLine(s) - 0.04, p[2]];
    }),
  );
  const feet = [0.09, 0.32, 0.53, 0.73].map((s) => {
    const p = spot(POUR, s, (CHANNEL[0] + CHANNEL[1]) / 2), a = thetaAt(POUR, s);
    return [p[0], yLine(s), p[2], Math.cos(a), Math.sin(a)];
  });
  let churn = 0;

  return {
    group,
    tread(p) {
      const t = treadOf[treadI++ % NT];
      t.p = [p[0], p[1] + 0.07, p[2]];
      t.yaw = Math.atan2(p[0], p[2]) + Math.PI / 2;
      t.k = 1;
    },
    update(dt, t, s) {
      const near = s.near < 330;
      const on = (m: THREE.Object3D, k: number, far = near) => (m.visible = k > 0.01 && far);
      if (on(wheels, s.home.wheels)) {
        sticks.visible = true;
        wheelAt.forEach((w, i) => {
          const k = Math.max(0, Math.min(1, s.home.wheels * 1.6 - (i / NW) * 0.6)), y = w.p[1];
          place(sticks, i, w.p[0], y, w.p[2], 0, w.yaw, 0, k);
          place(wheels, i, w.p[0] + Math.sin(w.yaw) * 0.08 * k, y + 2.25 * k, w.p[2] + Math.cos(w.yaw) * 0.08 * k, 0, w.yaw, t * w.v * (1 + 0.5 * Math.sin(t * 0.3 + i)), k);
        });
        wheels.instanceMatrix.needsUpdate = sticks.instanceMatrix.needsUpdate = true;
      } else sticks.visible = false;
      if (on(birds, s.home.birds, s.near < 900)) {
        birdOf.forEach((b, i) => {
          const a = b.a - t * b.v, r = b.r + Math.sin(t * 0.2 + b.q) * 5, y = b.y + Math.sin(t * 0.31 + b.q * 2) * 7;
          const rise = s.home.birds;
          place(birds, i, Math.cos(a) * r * (0.7 + 0.3 * rise), y * rise, Math.sin(a) * r * (0.7 + 0.3 * rise), -0.08 * Math.cos(t * 0.31 + b.q * 2), Math.atan2(Math.sin(a), -Math.cos(a)), 0.3, 1.9 * rise, 1.9 * rise * (Math.sin(t * b.f + b.q) * 0.9 + 0.35), 1.9 * rise);
        });
        birds.instanceMatrix.needsUpdate = true;
      }
      if (on(lanterns, s.home.lanterns)) {
        lanAt.forEach((l, i) => {
          const k = Math.max(0, Math.min(1, s.home.lanterns * 2.2 - (i / NL) * 1.2));
          place(lanterns, i, l.p[0], l.p[1] + 0.06 * Math.sin(t + l.q), l.p[2], 0.05 * Math.sin(t * 0.8 + l.q), l.q, 0.05 * Math.cos(t * 0.7 + l.q), k * 0.85);
        });
        lanterns.instanceMatrix.needsUpdate = true;
      }
      if (on(swing, s.home.swing)) {
        swing.children[0].rotation.x = s.swing ? -s.swing.a : 0.05 * Math.sin(t * 0.9);
        swing.scale.setScalar(Math.max(0.01, s.home.swing));
      }
      if (on(fish, s.home.fish)) {
        fishOf.forEach((f, i) => {
          f.k = (f.k - f.v * dt + 1) % 1;
          const k = 0.02 + f.k * 0.95, p = slideOn(k, f.side + Math.sin(t * 1.3 + f.q) * 0.3), q = slideOn(k - 0.004, f.side + Math.sin(t * 1.3 + f.q) * 0.3);
          const hop = Math.max(0, Math.sin(t * 0.8 + f.q * 3) - 0.86) * 7;
          place(fish, i, p[0], p[1] - 0.05 + hop, p[2], -Math.cos(t * 0.8 + f.q * 3) * (hop > 0 ? 0.9 : 0) - 0.3, Math.atan2(q[0] - p[0], q[2] - p[2]) + Math.sin(t * 7 + f.q) * 0.2, 0, s.home.fish * 0.95);
        });
        fish.instanceMatrix.needsUpdate = true;
      }
      if ((lotus.visible = near)) {
        LOTUS.forEach((l, i) => {
          const p = slideOn(l.k, l.side);
          place(lotus, i, p[0], p[1] + l.up + 0.04 + 0.04 * Math.sin(t * 1.4 + i), p[2], 0, t * 0.3 + i, 0, s.slide?.caught[i] ? 0.0001 : 0.95);
        });
        lotus.instanceMatrix.needsUpdate = true;
        padSpots.forEach((p, i) => place(pads, i, p[0], p[1] + 0.03 * Math.sin(t + i), p[2], 0, i * 1.7 + t * 0.05, 0, 0.8));
        // And two waiting at the side of every landing, tugging at their stalks.
        moored.forEach((p, i) => place(pads, 3 + i, p[0], p[1] + 0.04 * Math.sin(t * 2.3 + i), p[2], 0.05 * Math.sin(t * 3.1 + i), i * 2.3 + 0.14 * Math.sin(t * 1.7 + i * 2), 0.05 * Math.cos(t * 2.7 + i), 0.62));
        if (s.slide) place(pads, 9, s.slide.p[0], s.slide.p[1], s.slide.p[2], s.slide.pitch, s.slide.yaw, s.slide.roll, 1.15);
        else place(pads, 9, 0, -500, 0, 0, 0, 0, 0.001);
        place(pads, 10, 0, -500, 0, 0, 0, 0, 0.001);
        // The foot of each drop never stops churning.
        churn += dt * (s.near < 150 ? (low ? 14 : 40) : 0);
        for (; churn > 1; churn--) {
          const f = feet[Math.floor(Math.random() * feet.length)], a = Math.random() * TAU, q = (Math.random() - 0.5) * 3;
          spray.drop([f[0] + f[3] * q, f[1] + 0.1, f[2] + f[4] * q], [Math.cos(a) * 0.9, 1.2 + Math.random() * 1.9, Math.sin(a) * 0.9], 0.03 + Math.random() * 0.05, 0.5 + Math.random() * 0.4);
        }
        pads.instanceMatrix.needsUpdate = true;
      }
      pads.visible = near;
      raft.position.y = RAFT[1] - CENTER[1] + 0.12 * Math.sin(t * 0.8);
      box.visible = s.carrying !== null;
      beam.visible = s.carrying !== null;
      if (s.carrying) {
        const b = BUILDS.find((x) => x.id === s.carrying)!;
        place(box, 0, s.me.x, s.me.y + 2.25 + 0.08 * Math.sin(t * 2.4), s.me.z, 0, t * 0.8, 0, 0.95);
        box.instanceMatrix.needsUpdate = true;
        beam.position.set(...ownerSpot(b));
        (beam.material as THREE.ShaderMaterial).uniforms.uCol.value.set(b.color);
      }
      if ((treads.visible = treadOf.some((x) => x.k > 0))) {
        treadOf.forEach((x, i) => {
          x.k = Math.max(0, x.k - dt * 1.1);
          place(treads, i, x.p[0], x.p[1], x.p[2], 0, x.yaw, 0, x.k > 0 ? 1 : 0.0001);
          treads.setColorAt(i, C.setHSL((i * 0.13) % 1, 0.8, 0.6).multiplyScalar(x.k * x.k * 1.4));
        });
        treads.instanceMatrix.needsUpdate = true;
        if (treads.instanceColor) treads.instanceColor.needsUpdate = true;
      }
      haloOut.visible = s.near < 500;
      haloIn.visible = s.inside;
      uPet.value = s.petals;
      petals.visible = s.petals > 0.01;
    },
    dispose: () => trash.forEach((x) => x.dispose()),
  };
}
