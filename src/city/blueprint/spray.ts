/**
 * The Pour's water, thrown about: droplets off a lily pad's bow, the burst
 * when it lands, foam left on the stream behind it, and the churn at the foot
 * of every drop. Two pools on the graphics card: a drop or a patch is written
 * once, when it is born, and its flight is worked out from its age.
 */
import * as THREE from "three";
import type { V3 } from "./layout";
import type { Look } from "./draw";

export interface Spray {
  group: THREE.Group;
  /** One drop: where, how fast, how big (metres), how long it lives. */
  drop(p: V3, v: V3, size: number, life: number): void;
  /** A crown of drops, 0 (a footstep) to 1 (the sea). */
  burst(p: V3, power: number): void;
  /** Foam left lying on the water, tilted with it (rise per metre toward `yaw`). */
  foam(p: V3, yaw: number, slope: number, size: number): void;
  update(t: number, shown: boolean): void;
  dispose(): void;
}

const TAIL = `#include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export function buildSpray(look: Look, low: boolean): Spray {
  const group = new THREE.Group();
  group.name = "blueprint-spray-pool";
  const ND = low ? 320 : 900, NF = low ? 30 : 60;
  const uNow = { value: 0 };

  const dyn = (n: number, k: number, fill = 0) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k).fill(fill), k);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  };
  const pool = (n: number, at: THREE.InstancedBufferAttribute, go: THREE.InstancedBufferAttribute, born: THREE.InstancedBufferAttribute) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("at", at).setAttribute("go", go).setAttribute("born", born);
    g.instanceCount = n;
    return g;
  };
  const dAt = dyn(ND, 4), dGo = dyn(ND, 3), dBorn = dyn(ND, 2, -99);
  const fAt = dyn(NF, 4), fGo = dyn(NF, 3), fBorn = dyn(NF, 2, -99);

  const drops = new THREE.Mesh(
    pool(ND, dAt, dGo, dBorn),
    new THREE.ShaderMaterial({
      uniforms: { ...look.u, uNow },
      // A drop is drawn out along the way it is going, like it is on film.
      vertexShader: `attribute vec4 at; attribute vec3 go; attribute vec2 born; uniform float uNow; varying vec2 vQ; varying float vK, vBig;
        void main() { float t = uNow - born.x; vK = t / born.y; vQ = position.xy; vBig = step(0.16, at.w);
          if (t < 0.0 || vK > 1.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); return; }
          // Drops fall; mist (anything big) hangs and spreads.
          float g = mix(9.8, 1.2, vBig); vec3 p = at.xyz + go * t - vec3(0.0, 0.5 * g * t * t, 0.0), v = go - vec3(0.0, g * t, 0.0);
          vec4 c = viewMatrix * modelMatrix * vec4(p, 1.0); vec2 d = (viewMatrix * vec4(v, 0.0)).xy; float s = length(d);
          vec2 u = s > 0.01 ? d / s : vec2(0.0, 1.0); float r = at.w * mix(1.0 - 0.5 * vK, 0.6 + 1.3 * vK, vBig);
          c.xy += u * position.y * r * (1.0 + min(2.2, s * 0.16) * (1.0 - vBig)) + vec2(u.y, -u.x) * position.x * r;
          gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform vec3 uHaze, uSunCol, uZenith; varying vec2 vQ; varying float vK, vBig;
        void main() { float d = length(vQ); if (d > 1.0) discard; float a = mix(smoothstep(1.0, 0.25, d) * (1.0 - vK * vK) * 0.9, pow(1.0 - d, 1.5) * (1.0 - vK) * min(1.0, vK * 8.0) * 0.34, vBig);
          gl_FragColor = vec4(uHaze * 0.7 + uZenith * 0.2 + uSunCol * (0.25 + 0.5 * smoothstep(0.5, 0.0, length(vQ - vec2(0.2, 0.3)))), a);
          ${TAIL} }`,
      transparent: true, depthWrite: false,
    }),
  );
  const foams = new THREE.Mesh(
    pool(NF, fAt, fGo, fBorn),
    new THREE.ShaderMaterial({
      uniforms: { ...look.u, uNow },
      // go: the yaw it lies along, and how steeply the water falls that way.
      vertexShader: `attribute vec4 at; attribute vec3 go; attribute vec2 born; uniform float uNow; varying vec2 vQ; varying float vK, vS;
        void main() { float t = uNow - born.x; vK = t / born.y; vQ = position.xy; vS = fract(at.x * 3.7 + at.z * 1.9);
          if (t < 0.0 || vK > 1.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); return; }
          float r = at.w * (0.7 + 0.9 * vK); vec2 f = vec2(sin(go.x), cos(go.x));
          vec2 q = f * position.y * r * 1.5 + vec2(f.y, -f.x) * position.x * r;
          vec3 p = at.xyz + vec3(q.x, dot(q, f) * go.y, q.y);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 uHaze, uSunCol, uZenith; varying vec2 vQ; varying float vK, vS;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), k.x), mix(h(i + vec2(0.0, 1.0)), h(i + 1.0), k.x), k.y); }
        void main() { float d = length(vQ); float w = n(vQ * 4.0 + vS * 50.0) * 0.6 + n(vQ * 9.0 + vS * 90.0) * 0.4;
          float a = smoothstep(1.0, 0.3, d) * smoothstep(0.28 + 0.4 * vK, 0.62 + 0.3 * vK, w) * (1.0 - vK) * 0.8; if (a < 0.01) discard;
          gl_FragColor = vec4(uHaze * 0.7 + uZenith * 0.15 + uSunCol * 0.3, a);
          ${TAIL} }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  for (const [m, name, order] of [[foams, "blueprint-foam", 3], [drops, "blueprint-drops", 4]] as const) {
    m.name = name;
    m.renderOrder = order;
    m.frustumCulled = false;
    m.userData.alwaysDraw = true;
    group.add(m);
  }
  let nd = 0, nf = 0, last = -99, dirtyD = false, dirtyF = false;
  const drop = (p: V3, v: V3, size: number, life: number) => {
    const i = nd++ % ND;
    dAt.setXYZW(i, p[0], p[1], p[2], size);
    dGo.setXYZ(i, v[0], v[1], v[2]);
    dBorn.setXY(i, uNow.value, life);
    last = Math.max(last, uNow.value + life);
    dirtyD = true;
  };
  return {
    group,
    drop,
    burst(p, power) {
      const n = Math.round((low ? 0.45 : 1) * (6 + power * 210));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, q = Math.random(), out = (0.6 + 3.6 * q) * (0.45 + power), r = 0.25 + power * 1.1;
        drop([p[0] + Math.cos(a) * r, p[1] + 0.05, p[2] + Math.sin(a) * r], [Math.cos(a) * out, (1.6 + 5.4 * (1 - q * 0.6) * Math.random()) * (0.5 + power), Math.sin(a) * out], 0.035 + Math.random() * 0.08 * (0.6 + power), 0.6 + Math.random() * (0.4 + power * 0.7));
      }
      if (power < 0.2) return;
      for (let i = 0; i < 6 + power * 12; i++) {
        const a = Math.random() * Math.PI * 2, o = (0.5 + Math.random() * 2) * power;
        drop([p[0] + Math.cos(a) * 0.6, p[1] + 0.3, p[2] + Math.sin(a) * 0.6], [Math.cos(a) * o, 0.8 + Math.random() * 2.2 * power, Math.sin(a) * o], 0.5 + Math.random() * 0.9 * power, 0.7 + Math.random() * 0.7);
      }
    },
    foam(p, yaw, slope, size) {
      const i = nf++ % NF;
      fAt.setXYZW(i, p[0], p[1], p[2], size);
      fGo.setXYZ(i, yaw, slope, 0);
      fBorn.setXY(i, uNow.value, 1.7);
      last = Math.max(last, uNow.value + 1.7);
      dirtyF = true;
    },
    update(t, shown) {
      uNow.value = t;
      group.visible = shown && t < last;
      if (dirtyD) for (const a of [dAt, dGo, dBorn]) a.needsUpdate = true;
      if (dirtyF) for (const a of [fAt, fGo, fBorn]) a.needsUpdate = true;
      dirtyD = dirtyF = false;
    },
    dispose() {
      for (const m of [drops, foams]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
  };
}
