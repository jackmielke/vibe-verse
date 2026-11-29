/**
 * Display smoke: the white trails the Vibe Angels draw across the sky.
 *
 * One instanced pool of camera-facing soft quads, shared by every jet, with a
 * per-instance alpha patched into `MeshBasicMaterial` (so it keeps every
 * chunk the city's logarithmic depth buffer needs; a hand-written shader that
 * forgets them silently never draws). A puff grows from a couple of metres to
 * ten and fades over its life, which at 50 m/s leaves a trail about a
 * kilometre long when the pool is not on a phone.
 */
import * as THREE from "three";
import { softDot } from "../softDot";

export interface SmokePool {
  mesh: THREE.InstancedMesh;
  emit(x: number, y: number, z: number, color?: THREE.Color): void;
  update(dt: number, camera: THREE.Camera): void;
  live(): number;
  dispose(): void;
}

const WHITE = new THREE.Color(0xffffff);

export function createSmoke(count: number, life: number): SmokePool {
  const geo = new THREE.PlaneGeometry(1, 1);
  const tex = softDot();
  const mat = new THREE.MeshBasicMaterial({
    map: tex ?? undefined,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlpha = aAlpha;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAlpha;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );");
  };
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = "city/jet-smoke";
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  alpha.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAlpha", alpha);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const pz = new Float32Array(count);
  const age = new Float32Array(count).fill(life + 1);
  let next = 0;
  let alive = 0;

  const m = new THREE.Matrix4();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zero);

  return {
    mesh,
    emit(x, y, z, color = WHITE) {
      const i = next;
      next = (next + 1) % count;
      px[i] = x;
      py[i] = y;
      pz[i] = z;
      age[i] = 0;
      mesh.setColorAt(i, color);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    update(dt, camera) {
      const q = camera.quaternion;
      alive = 0;
      for (let i = 0; i < count; i++) {
        if (age[i] > life) continue;
        age[i] += dt;
        const a = age[i];
        if (a > life) {
          mesh.setMatrixAt(i, zero);
          alpha.setX(i, 0);
          continue;
        }
        alive++;
        const u = a / life;
        // A slow drift up and with the breeze.
        py[i] += dt * 0.6;
        px[i] += dt * 0.8;
        const size = 3.4 + 8 * Math.sqrt(u);
        p.set(px[i], py[i], pz[i]);
        s.set(size, size, size);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        alpha.setX(i, 0.62 * Math.min(1, a * 6) * Math.pow(1 - u, 1.3));
      }
      mesh.instanceMatrix.needsUpdate = true;
      alpha.needsUpdate = true;
    },
    live: () => alive,
    dispose() {
      geo.dispose();
      mat.dispose();
      tex?.dispose();
      mesh.dispose();
    },
  };
}
