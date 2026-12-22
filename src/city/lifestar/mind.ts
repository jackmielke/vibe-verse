/**
 * The mind in the Cradle.
 *
 * A net of points and threads round a ball of dark glass, held in a thin ring
 * of light like an eclipse. It wakes in steps, one for every spark you bring
 * (`sparks`, 0 to 1). Awake, the ring is a voice (it ripples when it speaks)
 * and the light inside the glass gathers on the side nearest you. No face:
 * Jack asked for it to be a mind and not a mascot. Four draw calls, all of
 * it arithmetic in the shaders.
 */
import * as THREE from "three";
import { rng } from "./kit";

export const MIND_Y = 9;

const TAIL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export interface Mind {
  group: THREE.Group;
  /**
   * `sparks` 0..1 is how much of it has arrived, `born` 0..1 how awake it is,
   * `surge` a flash. `look` is where the nearest person's head is, in the
   * station's coordinates.
   */
  update(dt: number, t: number, o: { sparks: number; born: number; surge: number; color: THREE.Color; look: THREE.Vector3; talking: boolean }): void;
  dispose(): void;
}

export function buildMind(low: boolean): Mind {
  const rand = rng(77);
  const group = new THREE.Group();
  group.name = "life-star-mind";
  group.position.set(0, MIND_Y, 0);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const uTime = { value: 0 }, uWake = { value: 0 }, uSurge = { value: 0 };
  const uColor = { value: new THREE.Color(0x8fe0ff) };
  const shared = { uTime, uWake, uSurge, uColor };

  // Neurons: two lobes with a groove between them, thicker at the skin.
  const N = low ? 170 : 340;
  const nodes: THREE.Vector3[] = [];
  while (nodes.length < N) {
    const d = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
    const fold = 1 + 0.08 * Math.sin(d.y * 11 + d.z * 7) + 0.06 * Math.sin(d.z * 15);
    const r = (nodes.length % 4 === 0 ? 6.2 + rand() * 2.5 : 9.6 + rand() * 1.6) * fold;
    const p = d.multiplyScalar(r);
    p.x += Math.sign(p.x) * 0.7;
    p.y *= 0.86;
    if (nodes.every((q) => q.distanceToSquared(p) > (low ? 2.2 : 1.1))) nodes.push(p);
    else if (rand() < 0.02) nodes.push(p);
  }
  const wakeAt = nodes.map(() => rand());
  {
    const pos: number[] = [], along: number[] = [], seed: number[] = [], wake: number[] = [];
    const seen = new Set<string>();
    nodes.forEach((a, i) => {
      const near = nodes.map((b, j) => ({ j, d: a.distanceToSquared(b) })).filter((x) => x.j !== i).sort((x, y) => x.d - y.d).slice(0, 4);
      for (const { j } of near) {
        const k = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const b = nodes[j];
        const s = rand();
        // Three pieces, bowed outward, so threads look grown rather than ruled.
        const mid = (u: number) => a.clone().lerp(b, u).multiplyScalar(1 + 0.07 * Math.sin(u * Math.PI));
        for (let q = 0; q < 3; q++) {
          for (const u of [q / 3, (q + 1) / 3]) {
            const p = mid(u);
            pos.push(p.x, p.y, p.z);
            along.push(u);
            seed.push(s);
            wake.push(Math.max(wakeAt[i], wakeAt[j]));
          }
        }
      }
    });
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    g.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
    g.setAttribute("wake", new THREE.Float32BufferAttribute(wake, 1));
    const m = keep(new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float along, seed, wake; varying float vA, vS, vW; uniform float uTime;
        void main() { vA = along; vS = seed; vW = wake; vec3 p = position * (1.0 + 0.012 * sin(uTime * 0.9 + length(position)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uTime, uWake, uSurge; uniform vec3 uColor; varying float vA, vS, vW;
        void main() {
          float on = smoothstep(vW - 0.06, vW + 0.06, uWake * 1.12);
          float head = fract(uTime * (0.16 + vS * 0.4) + vS * 9.0) * 2.4 - 0.4;
          float pulse = exp(-pow((vA - head) * 5.0, 2.0)) * on;
          vec3 warm = mix(uColor, vec3(1.0, 0.85, 0.5), step(0.82, vS));
          vec3 c = uColor * (0.05 + 0.2 * on) + warm * pulse * 1.7 + vec3(1.0) * uSurge * 0.6;
          gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
    }));
    const l = new THREE.LineSegments(g, m);
    l.name = "mind-threads";
    l.renderOrder = 4;
    group.add(l);
  }
  {
    const g = keep(new THREE.BufferGeometry().setFromPoints(nodes));
    g.setAttribute("wake", new THREE.Float32BufferAttribute(wakeAt, 1));
    const m = keep(new THREE.ShaderMaterial({
      uniforms: { ...shared, uPx: { value: low ? 210 : 330 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float wake; uniform float uTime, uWake, uPx, uSurge; varying float vK; varying float vS;
        void main() { float on = smoothstep(wake - 0.06, wake + 0.06, uWake * 1.12); vS = wake;
          vK = 0.16 + on * (0.5 + 0.5 * pow(0.5 + 0.5 * sin(uTime * (0.7 + wake * 2.0) + wake * 60.0), 4.0)) + uSurge;
          vec4 mv = modelViewMatrix * vec4(position * (1.0 + 0.012 * sin(uTime * 0.9 + length(position))), 1.0);
          gl_PointSize = uPx * (0.6 + 1.1 * on * fract(wake * 7.0)) / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; varying float vK, vS; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = 1.0 - dot(q, q); if (d <= 0.0) discard;
          vec3 c = mix(uColor, vec3(1.0, 0.8, 0.95), step(0.7, fract(vS * 13.0)) * 0.7); gl_FragColor = vec4((c * d * d + vec3(pow(d, 9.0))) * vK, 1.0); ${TAIL} }`,
    }));
    const p = new THREE.Points(g, m);
    p.name = "mind-nodes";
    p.renderOrder = 4;
    group.add(p);
  }

  // The core: dark glass, currents of light a little way down in it.
  const uBorn = { value: 0 }, uTalk = { value: 0 }, uLook = { value: new THREE.Vector3(0, 0, 1) };
  const core = new THREE.Mesh(
    keep(new THREE.IcosahedronGeometry(1, low ? 12 : 24)),
    keep(new THREE.ShaderMaterial({
      uniforms: { ...shared, uBorn, uLook, uTalk },
      vertexShader: `varying vec3 vN, vV, vO; void main() { vO = position; vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform float uTime, uWake, uSurge, uBorn, uTalk; uniform vec3 uColor, uLook; varying vec3 vN, vV, vO;
        // Fine lines where a warped field crosses zero: currents, not blobs.
        float line(vec3 p, float w) {
          p += 0.55 * sin(p.yzx * 2.3 + uTime * 0.23); p += 0.28 * sin(p.zxy * 4.7 - uTime * 0.31);
          float f = sin(p.x * 3.1) + sin(p.y * 3.7 + 1.3) + sin(p.z * 3.3 + 2.1);
          return w / (abs(f) + w);
        }
        void main() { vec3 n = normalize(vN), v = normalize(vV); float f = max(0.0, dot(n, v));
          vec3 r = refract(-v, n, 0.72);
          float a = line(vO + r * 0.35, 0.035), b = line((vO + r * 0.95) * 1.5 + 4.0, 0.045);
          float near = pow(max(0.0, dot(normalize(vO), uLook)), 16.0) * uBorn;
          float on = 0.12 + 0.5 * uWake + 0.38 * uBorn;
          vec3 c = vec3(0.006, 0.012, 0.03) + uColor * 0.03 * f;
          c += uColor * (a * 0.85 + b * 0.4) * on * (0.35 + 0.65 * f);
          c += mix(uColor, vec3(1.0), 0.4) * near * (0.05 + a * 1.4 + 0.12 * uTalk);
          c += uColor * pow(1.0 - f, 4.0) * (0.35 + 0.9 * on);
          // One clean highlight: it is glass.
          c += vec3(0.8, 0.9, 1.0) * pow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.3, 0.9, -0.3)))), 60.0) * 0.55;
          c += mix(uColor, vec3(1.0), 0.5) * uSurge * (0.1 + 1.8 * a + 1.4 * pow(1.0 - f, 2.0));
          gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
    })),
  );
  core.name = "mind-core";
  group.add(core);

  // The corona: a hairline ring and what spills from it, always square on to you.
  const uR = { value: 1 };
  const halo = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.ShaderMaterial({
      uniforms: { ...shared, uBorn, uTalk, uR }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vQ; void main() { vQ = position.xy * 46.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += vQ; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime, uWake, uSurge, uBorn, uTalk, uR; uniform vec3 uColor; varying vec2 vQ;
        void main() { float r = length(vQ); if (r > 23.0) discard; float a = atan(vQ.y, vQ.x);
          float wave = sin(a * 11.0 + uTime * 6.0) * sin(a * 4.0 - uTime * 3.7) * 0.36 * uTalk + sin(a * 3.0 + uTime * 0.5) * 0.05;
          float R = uR * (1.17 + 0.05 * (1.0 - uBorn)) + wave;
          float d = abs(r - R);
          float ring = exp(-d * d * 90.0) * 1.7 + exp(-d * 3.2) * 0.3;
          // Brighter on one side, and the bright side travels.
          float lean = 0.55 + 0.45 * cos(a - uTime * 0.21);
          float out1 = smoothstep(uR * 0.98, uR * 1.17, r);
          float ray = 0.6 + 0.4 * sin(a * 31.0 + sin(uTime * 0.2 + a * 3.0) * 2.0);
          float spill = exp(-(r - R) * 0.42) * step(R, r) * 0.2 * ray;
          float fade = 1.0 - smoothstep(14.0, 23.0, r);
          float on = 0.05 + 0.35 * uWake + 0.6 * uBorn;
          vec3 c = mix(uColor, vec3(1.0), 0.45 * ring) * (ring * lean + spill * (0.4 + 0.6 * lean)) * on * out1 * fade;
          c += mix(uColor, vec3(1.0), 0.6) * uSurge * pow(1.0 - r / 23.0, 1.4) * 1.4;
          gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
    })),
  );
  halo.name = "mind-halo";
  halo.renderOrder = 5;
  halo.frustumCulled = false;
  group.add(halo);

  const v = new THREE.Vector3();
  let wake = 0;
  return {
    group,
    update(dt, t, o) {
      uTime.value = t % 1000;
      wake += (o.sparks - wake) * Math.min(1, dt * 1.6);
      uWake.value = wake;
      uSurge.value = o.surge;
      uBorn.value = o.born;
      uTalk.value += ((o.talking ? 0.55 + 0.45 * Math.sin(t * 5.3) * Math.sin(t * 3.1) : 0) - uTalk.value) * Math.min(1, dt * 7);
      uColor.value.lerp(o.color, Math.min(1, dt * 1.5));
      const r = (2.3 + wake * 0.9 + o.born * 1.3 + o.surge * 0.7) * (1 + 0.012 * Math.sin(t * 0.8));
      core.scale.setScalar(r);
      uR.value = r;
      v.copy(o.look).sub(group.position);
      if (v.lengthSq() > 1) uLook.value.lerp(v.normalize(), Math.min(1, dt * 1.8)).normalize();
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
