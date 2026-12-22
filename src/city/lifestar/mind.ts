/**
 * The mind in the Cradle.
 *
 * A net of points and threads round a glowing core. It wakes in steps, one
 * for every spark you bring (`sparks`, 0 to 1), and once it is born it has a
 * face: two eyes and a smile that turn to whoever is nearest. Three draw
 * calls asleep, six awake, all of it arithmetic in the shaders.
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

  // The core: a soft ball of light with a skin that moves.
  const uBorn = { value: 0 };
  const core = new THREE.Mesh(
    keep(new THREE.IcosahedronGeometry(1, low ? 12 : 24)),
    keep(new THREE.ShaderMaterial({
      uniforms: { ...shared, uBorn },
      vertexShader: `uniform float uTime, uBorn; varying vec3 vN, vV, vO; void main() { vO = position;
          float w = sin(position.x * 5.0 + uTime * 1.3) * sin(position.y * 6.0 - uTime) * sin(position.z * 5.0 + uTime * 0.7);
          vec3 p = position * (1.0 + w * mix(0.09, 0.02, uBorn)); vec4 wp = modelMatrix * vec4(p, 1.0);
          vN = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform float uTime, uWake, uSurge, uBorn; uniform vec3 uColor; varying vec3 vN, vV, vO;
        void main() { float f = abs(dot(normalize(vN), normalize(vV)));
          float sw = sin(vO.y * 7.0 + sin(vO.x * 4.0 + uTime * 0.6) * 2.0 + uTime * 0.5) * sin(vO.z * 5.0 - uTime * 0.4);
          vec3 deep = uColor * uColor * 0.55;
          vec3 c = mix(deep, uColor * 1.05, 0.45 + 0.4 * sw * (1.0 - uBorn * 0.75) + 0.25 * vO.y);
          c = mix(c, vec3(1.0), 0.42 * pow(f, 3.0) * uBorn);
          c += uColor * pow(1.0 - f, 2.5) * 1.5;
          c *= 0.35 + 0.65 * uWake + 0.25 * uBorn; c += vec3(1.0, 0.97, 0.9) * uSurge * 2.0;
          gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
    })),
  );
  core.name = "mind-core";
  group.add(core);

  // The halo, always facing you.
  const halo = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1, 1)),
    keep(new THREE.ShaderMaterial({
      uniforms: { ...shared, uBorn }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * 46.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime, uWake, uSurge, uBorn; uniform vec3 uColor; varying vec2 vQ;
        void main() { float r = length(vQ); if (r > 1.0) discard; float a = atan(vQ.y, vQ.x);
          float ray = 0.75 + 0.25 * sin(a * 9.0 + uTime * 0.3) * sin(a * 5.0 - uTime * 0.2);
          float k = pow(1.0 - r, 2.6) * (0.1 + 0.3 * uWake + 0.12 * uBorn) * ray + uSurge * pow(1.0 - r, 1.2) * 1.4;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), uSurge * 0.6) * k, 1.0); ${TAIL} }`,
    })),
  );
  halo.name = "mind-halo";
  halo.renderOrder = 3;
  halo.frustumCulled = false;
  group.add(halo);

  // The face. It faces +z in its own frame and turns to look at people.
  const face = new THREE.Group();
  face.name = "mind-face";
  const ink = keep(new THREE.MeshBasicMaterial({ color: 0x0b1c33, fog: false }));
  const white = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
  const pink = keep(new THREE.MeshBasicMaterial({ color: 0xff9ac4, fog: false, transparent: true, opacity: 0.55, depthWrite: false }));
  const eyeG = keep(new THREE.SphereGeometry(0.17, 24, 18));
  const dot = keep(new THREE.SphereGeometry(0.052, 12, 8));
  const eyes: THREE.Group[] = [];
  const onSkin = (o: THREE.Object3D, yaw: number, pitch: number, r = 1.0) => {
    o.position.set(Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r);
    o.lookAt(o.position.clone().multiplyScalar(2));
  };
  for (const s of [-1, 1]) {
    const e = new THREE.Group();
    const b = new THREE.Mesh(eyeG, ink);
    b.scale.set(0.85, 1.35, 0.32);
    const h1 = new THREE.Mesh(dot, white);
    h1.position.set(0.05, 0.1, 0.05);
    const h2 = new THREE.Mesh(dot, white);
    h2.scale.setScalar(0.5);
    h2.position.set(-0.05, -0.08, 0.05);
    e.add(b, h1, h2);
    onSkin(e, s * 0.36, 0.1);
    eyes.push(e);
    const cheek = new THREE.Mesh(keep(new THREE.CircleGeometry(0.12, 20)), pink);
    onSkin(cheek, s * 0.62, -0.18, 1.035);
    face.add(e, cheek);
  }
  const mouth = new THREE.Mesh(keep(new THREE.TorusGeometry(0.13, 0.026, 8, 24, Math.PI)), ink);
  onSkin(mouth, 0, -0.14, 1.015);
  mouth.rotateZ(Math.PI);
  face.add(mouth);
  face.visible = false;
  group.add(face);

  const want = new THREE.Quaternion();
  const m4 = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let blink = 3;
  let wake = 0;
  return {
    group,
    update(dt, t, o) {
      uTime.value = t % 1000;
      wake += (o.sparks - wake) * Math.min(1, dt * 1.6);
      uWake.value = wake;
      uSurge.value = o.surge;
      uBorn.value = o.born;
      uColor.value.lerp(o.color, Math.min(1, dt * 1.5));
      const beat = 1 + 0.035 * Math.sin(t * (1.2 + o.born * 0.5));
      const r = (2.1 + wake * 1.0 + o.born * 1.7 + o.surge * 0.8) * beat;
      core.scale.setScalar(r);
      face.scale.setScalar(r);
      face.visible = o.born > 0.25;
      if (face.visible) {
        v.copy(o.look).sub(group.position);
        if (v.lengthSq() > 1) {
          m4.lookAt(v, new THREE.Vector3(), up);
          want.setFromRotationMatrix(m4);
          face.quaternion.slerp(want, Math.min(1, dt * 2.2));
        }
        blink -= dt;
        if (blink < -0.16) blink = 2 + Math.random() * 4;
        const open = Math.min(1, Math.max(0, (o.born - 0.25) / 0.5)) * (blink < 0 ? 0.08 : 1);
        for (const e of eyes) e.scale.y = Math.max(0.06, open);
        mouth.scale.y = o.talking ? 0.4 + 0.7 * Math.abs(Math.sin(t * 9)) : 0.62;
      }
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
