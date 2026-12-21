/**
 * Snowline: the sky and the light, in four moods. A gradient dome with a sun
 * glow, a hemisphere light and one shadowing sun. Night has stars and no
 * real lights: the piste lamps are emissive globes with halos (see scene.ts).
 */
import * as THREE from "three";

export type SkyKey = "bluebird" | "golden" | "powder" | "night";

export interface SkyLook {
  key: SkyKey;
  name: string;
  emoji: string;
  top: string;
  horizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sunDir: [number, number, number];
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  /** Tint over the snow's base colour, for the warm or the blue hours. */
  snow: string;
  glow: number;
  snowing: number;
  stars: boolean;
  lamps: number;
  exposure: number;
}

export const SKIES: Record<SkyKey, SkyLook> = {
  bluebird: {
    key: "bluebird", name: "Bluebird", emoji: "☀️",
    top: "#2d6fd6", horizon: "#cfe6ff", fog: "#d9ecff", fogNear: 260, fogFar: 2600,
    sunDir: [-0.45, 0.62, -0.64], sun: "#fff6e8", sunI: 3.3, hemiSky: "#9fc4ff", hemiGround: "#e6eeff", hemiI: 0.62,
    snow: "#ffffff", glow: 0.55, snowing: 0, stars: false, lamps: 0, exposure: 1.05,
  },
  golden: {
    key: "golden", name: "Golden hour", emoji: "🌅",
    top: "#3b4f9a", horizon: "#ffb98a", fog: "#f3c2a6", fogNear: 220, fogFar: 2300,
    sunDir: [-0.3, 0.2, 0.93], sun: "#ffc58a", sunI: 2.6, hemiSky: "#aab4ee", hemiGround: "#ffd9bd", hemiI: 0.55,
    snow: "#fff0e4", glow: 1.1, snowing: 0, stars: false, lamps: 0.35, exposure: 1.0,
  },
  powder: {
    key: "powder", name: "Powder day", emoji: "🌨️",
    top: "#8a97a8", horizon: "#d4dbe3", fog: "#d0d7df", fogNear: 60, fogFar: 900,
    sunDir: [-0.3, 0.8, -0.5], sun: "#eef2f7", sunI: 0.9, hemiSky: "#e3e9f0", hemiGround: "#dfe4ea", hemiI: 1.45,
    snow: "#f4f7fb", glow: 0.1, snowing: 1, stars: false, lamps: 0, exposure: 1.0,
  },
  night: {
    key: "night", name: "Night skiing", emoji: "🌙",
    top: "#050a1c", horizon: "#1b2b55", fog: "#121d3c", fogNear: 120, fogFar: 1500,
    sunDir: [0.35, 0.7, -0.6], sun: "#a9c4ff", sunI: 0.75, hemiSky: "#4d5d85", hemiGround: "#3a4566", hemiI: 0.8,
    snow: "#e2e9ff", glow: 0.25, snowing: 0.25, stars: true, lamps: 1, exposure: 1.15,
  },
};

export interface Sky {
  dome: THREE.Mesh;
  stars: THREE.Points;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  apply(look: SkyLook, scene: THREE.Scene, renderer: THREE.WebGLRenderer): void;
  follow(at: THREE.Vector3): void;
  dispose(): void;
}

export function buildSky(shadowSize: number): Sky {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlow: { value: 0.5 },
  };
  const domeMat = new THREE.ShaderMaterial({
    uniforms,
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
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uGlow;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
        float d = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        col += uSun * (pow(d, 600.0) * 3.0 + pow(d, 12.0) * 0.35 * uGlow + pow(d, 3.0) * 0.12 * uGlow);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  // Stars, for the night.
  const N = 1500;
  const sp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const y = Math.abs(u) * 0.95 + 0.05;
    const r = Math.sqrt(1 - y * y);
    sp[i * 3] = Math.cos(th) * r * 4500;
    sp[i * 3 + 1] = y * 4500;
    sp[i * 3 + 2] = Math.sin(th) * r * 4500;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: "#ffffff", size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
  stars.frustumCulled = false;

  const hemi = new THREE.HemisphereLight("#ffffff", "#ffffff", 1);
  const sun = new THREE.DirectionalLight("#ffffff", 2);
  sun.castShadow = shadowSize > 0;
  if (shadowSize > 0) {
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    const c = sun.shadow.camera;
    c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.near = 1; c.far = 400;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
  }
  const sunDir = new THREE.Vector3(0, 1, 0);

  return {
    dome, stars, hemi, sun,
    apply(look, scene, renderer) {
      uniforms.uTop.value.set(look.top);
      uniforms.uHorizon.value.set(look.horizon);
      uniforms.uSun.value.set(look.sun);
      uniforms.uGlow.value = look.glow;
      sunDir.set(...look.sunDir).normalize();
      uniforms.uSunDir.value.copy(sunDir);
      hemi.color.set(look.hemiSky);
      hemi.groundColor.set(look.hemiGround);
      hemi.intensity = look.hemiI;
      sun.color.set(look.sun);
      sun.intensity = look.sunI;
      stars.visible = look.stars;
      scene.fog = new THREE.Fog(look.fog, look.fogNear, look.fogFar);
      scene.background = new THREE.Color(look.fog);
      renderer.toneMappingExposure = look.exposure;
    },
    follow(at) {
      dome.position.copy(at);
      stars.position.copy(at);
      sun.position.copy(at).addScaledVector(sunDir, 200);
      sun.target.position.copy(at);
      sun.target.updateMatrixWorld();
    },
    dispose() {
      dome.geometry.dispose(); domeMat.dispose();
      sg.dispose(); (stars.material as THREE.Material).dispose();
      sun.shadow.map?.dispose();
    },
  };
}
