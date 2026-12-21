/**
 * Snowline: what the skis leave behind. Carved tracks (a ring of quads laid
 * on the snow), spray (a pool of points), and falling snow round the camera.
 * All fixed-size buffers: nothing grows however long you ski.
 */
import * as THREE from "three";
import { heightAt } from "./layout";
import { radialTexture } from "./scene";

export interface Fx {
  group: THREE.Group;
  /** Lay a track segment under one ski (0 or 1) from its last point to (x, z). */
  track(ski: 0 | 1, x: number, z: number, width: number, depth: number): void;
  breakTrack(): void;
  spray(x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, spread: number): void;
  update(dt: number, cam: THREE.Vector3, snowing: number, wind: number): void;
  clearTracks(): void;
  dispose(): void;
}

export function buildFx(phone: boolean): Fx {
  const group = new THREE.Group();

  // ---- Tracks --------------------------------------------------------------
  const QUADS = phone ? 1400 : 3200;
  const tPos = new Float32Array(QUADS * 4 * 3);
  const tAlpha = new Float32Array(QUADS * 4);
  const tIdx = new Uint32Array(QUADS * 6);
  for (let i = 0; i < QUADS; i++) {
    const v = i * 4;
    tIdx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
  }
  const tGeo = new THREE.BufferGeometry();
  const tPosAttr = new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage);
  const tAlphaAttr = new THREE.BufferAttribute(tAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  tGeo.setAttribute("position", tPosAttr);
  tGeo.setAttribute("aAlpha", tAlphaAttr);
  tGeo.setIndex(new THREE.BufferAttribute(tIdx, 1));
  tGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 800), 5000);
  const tMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color("#a9bfdc") } }]),
    vertexShader: /* glsl */ `
      attribute float aAlpha; varying float vA;
      #include <fog_pars_vertex>
      void main() {
        vA = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, vA);
        #include <fog_fragment>
      }`,
  });
  const tracks = new THREE.Mesh(tGeo, tMat);
  tracks.frustumCulled = false;
  tracks.renderOrder = 1;
  group.add(tracks);
  let head = 0;
  const last: ({ x: number; z: number } | null)[] = [null, null];
  let dirtyFrom = Infinity, dirtyTo = -1;

  const track = (ski: 0 | 1, x: number, z: number, width: number, depth: number) => {
    const l = last[ski];
    if (!l) { last[ski] = { x, z }; return; }
    const dx = x - l.x, dz = z - l.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.45) return;
    if (d > 6) { last[ski] = { x, z }; return; }
    const px = (-dz / d) * width, pz = (dx / d) * width;
    const i = head;
    head = (head + 1) % QUADS;
    const y0 = heightAt(l.x, l.z) + 0.02, y1 = heightAt(x, z) + 0.02;
    tPos.set([
      l.x + px, y0, l.z + pz, l.x - px, y0, l.z - pz,
      x + px, y1, z + pz, x - px, y1, z - pz,
    ], i * 12);
    const a = 0.22 + depth * 0.4;
    tAlpha.set([a, a, a, a], i * 4);
    last[ski] = { x, z };
    dirtyFrom = Math.min(dirtyFrom, i);
    dirtyTo = Math.max(dirtyTo, i);
  };
  const breakTrack = () => { last[0] = null; last[1] = null; };

  // ---- Spray -----------------------------------------------------------------
  const P = phone ? 300 : 700;
  const sPos = new Float32Array(P * 3);
  const sVel = new Float32Array(P * 3);
  const sLife = new Float32Array(P);
  const sGeo = new THREE.BufferGeometry();
  const sPosAttr = new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage);
  sGeo.setAttribute("position", sPosAttr);
  const dot = radialTexture();
  const sMat = new THREE.PointsMaterial({ map: dot, size: 0.38, color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
  const spray = new THREE.Points(sGeo, sMat);
  spray.frustumCulled = false;
  group.add(spray);
  for (let i = 0; i < P; i++) sPos[i * 3 + 1] = -9999;
  let sp = 0;
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, spread: number) => {
    for (let k = 0; k < n; k++) {
      const i = sp;
      sp = (sp + 1) % P;
      sPos[i * 3] = x + (Math.random() - 0.5) * 0.4;
      sPos[i * 3 + 1] = y + Math.random() * 0.2;
      sPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      sVel[i * 3] = vx + (Math.random() - 0.5) * spread;
      sVel[i * 3 + 1] = vy + Math.random() * spread * 0.8;
      sVel[i * 3 + 2] = vz + (Math.random() - 0.5) * spread;
      sLife[i] = 0.5 + Math.random() * 0.7;
    }
  };

  // ---- Falling snow -------------------------------------------------------------
  const F = phone ? 700 : 1800;
  const BOX = 50;
  const fPos = new Float32Array(F * 3);
  for (let i = 0; i < F * 3; i++) fPos[i] = (Math.random() - 0.5) * BOX * 2;
  const fGeo = new THREE.BufferGeometry();
  const fAttr = new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage);
  fGeo.setAttribute("position", fAttr);
  const fMat = new THREE.PointsMaterial({ map: dot, size: 0.22, color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false });
  const flakes = new THREE.Points(fGeo, fMat);
  flakes.frustumCulled = false;
  group.add(flakes);

  const update = (dt: number, cam: THREE.Vector3, snowing: number, wind: number) => {
    if (dirtyTo >= 0) {
      tPosAttr.clearUpdateRanges?.();
      tPosAttr.needsUpdate = true;
      tAlphaAttr.needsUpdate = true;
      dirtyFrom = Infinity; dirtyTo = -1;
    }
    for (let i = 0; i < P; i++) {
      if (sLife[i] <= 0) continue;
      sLife[i] -= dt;
      sVel[i * 3 + 1] -= 6 * dt;
      const k = Math.exp(-2.2 * dt);
      sVel[i * 3] *= k; sVel[i * 3 + 2] *= k;
      sPos[i * 3] += sVel[i * 3] * dt;
      sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt;
      sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
      if (sLife[i] <= 0) sPos[i * 3 + 1] = -9999;
    }
    sPosAttr.needsUpdate = true;
    flakes.visible = snowing > 0;
    if (snowing > 0) {
      fMat.opacity = 0.85 * snowing;
      for (let i = 0; i < F; i++) {
        const j = i * 3;
        fPos[j + 1] -= (1.6 + (i % 7) * 0.12) * dt;
        fPos[j] += Math.sin(i * 1.3 + fPos[j + 1] * 0.3) * 0.4 * dt + wind * dt;
        // Keep the box round the camera.
        for (let a = 0; a < 3; a++) {
          const c = a === 0 ? cam.x : a === 1 ? cam.y : cam.z;
          if (fPos[j + a] < c - BOX) fPos[j + a] += BOX * 2;
          else if (fPos[j + a] > c + BOX) fPos[j + a] -= BOX * 2;
        }
      }
      fAttr.needsUpdate = true;
    }
  };

  return {
    group, track, breakTrack, spray: emit, update,
    clearTracks() {
      tAlpha.fill(0);
      tAlphaAttr.needsUpdate = true;
      breakTrack();
    },
    dispose() {
      tGeo.dispose(); tMat.dispose(); sGeo.dispose(); sMat.dispose(); fGeo.dispose(); fMat.dispose(); dot.dispose();
    },
  };
}
