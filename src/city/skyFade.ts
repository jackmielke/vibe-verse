/**
 * A slow crossfade between two skies.
 *
 * `applyMode` in City.tsx rebuilds the whole atmosphere from scratch in one
 * call, which is right for a button press and wrong for the San Francisco
 * clock (src/city/sfClock.ts): a sunset that arrives in one frame is a cut,
 * not a sunset. So a timed change captures every continuous handle before
 * the pass and after it, puts the "before" back, and walks from one to the
 * other over a minute or two.
 *
 * Only continuous things are faded: colours, intensities, the fog's reach,
 * the sun's direction and the sea's palette. On/off things (stars, clouds)
 * flip at the midpoint, when the light is halfway and the cut is hidden in
 * it. Anything else that calls `applyMode` without a fade (the weather, a
 * surfacing swimmer) cancels the fade and its own state wins.
 *
 * The light count never changes, so nothing recompiles.
 */
import * as THREE from "three";
import type { OceanPalette } from "./ocean";

export interface FadeHandles {
  scene: THREE.Scene;
  fog: THREE.Fog;
  ambient: THREE.AmbientLight;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  plazaGlow: THREE.PointLight;
  moon: THREE.Mesh;
  moonMat: THREE.MeshBasicMaterial;
  stars: THREE.Object3D;
  clouds: THREE.Object3D;
  skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSun: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunPower: { value: number };
  };
  /** City.tsx's fog base, which the camera code widens every frame. */
  getFogBase(): { near: number; far: number };
  setFogBase(near: number, far: number): void;
  getOcean(): OceanPalette;
  setOcean(p: OceanPalette): void;
}

interface Snap {
  bg: THREE.Color;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
  ambColor: THREE.Color;
  ambI: number;
  hemiColor: THREE.Color;
  hemiGround: THREE.Color;
  hemiI: number;
  sunColor: THREE.Color;
  sunI: number;
  sunPos: THREE.Vector3;
  glowI: number;
  moonPos: THREE.Vector3;
  moonScale: number;
  moonColor: THREE.Color;
  zenith: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  skySun: THREE.Vector3;
  skySunColor: THREE.Color;
  skySunPower: number;
  ocean: { shallow: THREE.Color; deep: THREE.Color; foam: THREE.Color; cityGlow: THREE.Color; sunStrength: number };
  stars: boolean;
  clouds: boolean;
}

export interface SkyFade {
  /** Capture the sky as it stands now (call before the pass). */
  capture(): Snap;
  /** Start walking from `from` to whatever the pass just set, over `seconds`. */
  begin(from: Snap, seconds: number): void;
  cancel(): void;
  active(): boolean;
  /** 0 to 1 through the current fade, 1 when none. */
  progress(): number;
  /**
   * Advance on the wall clock, not the frame's dt (which the city clamps, so
   * a slow device would stretch a 90 s fade to several minutes). `hold` skips
   * the write (underwater owns the atmosphere).
   */
  update(hold?: boolean): void;
}

const ease = (t: number) => t * t * (3 - 2 * t);

export function createSkyFade(h: FadeHandles): SkyFade {
  const capture = (): Snap => {
    const base = h.getFogBase();
    const o = h.getOcean();
    return {
      bg: (h.scene.background as THREE.Color).clone(),
      fogColor: h.fog.color.clone(),
      fogNear: base.near,
      fogFar: base.far,
      ambColor: h.ambient.color.clone(),
      ambI: h.ambient.intensity,
      hemiColor: h.hemi.color.clone(),
      hemiGround: h.hemi.groundColor.clone(),
      hemiI: h.hemi.intensity,
      sunColor: h.sun.color.clone(),
      sunI: h.sun.intensity,
      sunPos: h.sun.position.clone(),
      glowI: h.plazaGlow.intensity,
      moonPos: h.moon.position.clone(),
      moonScale: h.moon.scale.x,
      moonColor: h.moonMat.color.clone(),
      zenith: h.skyUniforms.uZenith.value.clone(),
      horizon: h.skyUniforms.uHorizon.value.clone(),
      ground: h.skyUniforms.uGround.value.clone(),
      skySun: h.skyUniforms.uSun.value.clone(),
      skySunColor: h.skyUniforms.uSunColor.value.clone(),
      skySunPower: h.skyUniforms.uSunPower.value,
      ocean: {
        shallow: new THREE.Color(o.shallow),
        deep: new THREE.Color(o.deep),
        foam: new THREE.Color(o.foam),
        cityGlow: new THREE.Color(o.cityGlow),
        sunStrength: o.sunStrength,
      },
      stars: h.stars.visible,
      clouds: h.clouds.visible,
    };
  };

  const tmp = new THREE.Color();
  const lerpN = (a: number, b: number, k: number) => a + (b - a) * k;
  const hex = (a: THREE.Color, b: THREE.Color, k: number) => "#" + tmp.copy(a).lerp(b, k).getHexString();

  const write = (a: Snap, b: Snap, k: number) => {
    (h.scene.background as THREE.Color).copy(a.bg).lerp(b.bg, k);
    h.fog.color.copy(a.fogColor).lerp(b.fogColor, k);
    h.setFogBase(lerpN(a.fogNear, b.fogNear, k), lerpN(a.fogFar, b.fogFar, k));
    h.ambient.color.copy(a.ambColor).lerp(b.ambColor, k);
    h.ambient.intensity = lerpN(a.ambI, b.ambI, k);
    h.hemi.color.copy(a.hemiColor).lerp(b.hemiColor, k);
    h.hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, k);
    h.hemi.intensity = lerpN(a.hemiI, b.hemiI, k);
    h.sun.color.copy(a.sunColor).lerp(b.sunColor, k);
    h.sun.intensity = lerpN(a.sunI, b.sunI, k);
    // The light keeps its distance; only its angle swings.
    const len = lerpN(a.sunPos.length(), b.sunPos.length(), k);
    h.sun.position.copy(a.sunPos).lerp(b.sunPos, k).setLength(len);
    h.plazaGlow.intensity = lerpN(a.glowI, b.glowI, k);
    const mlen = lerpN(a.moonPos.length(), b.moonPos.length(), k);
    h.moon.position.copy(a.moonPos).lerp(b.moonPos, k).setLength(mlen);
    h.moon.scale.setScalar(lerpN(a.moonScale, b.moonScale, k));
    h.moonMat.color.copy(a.moonColor).lerp(b.moonColor, k);
    const u = h.skyUniforms;
    u.uZenith.value.copy(a.zenith).lerp(b.zenith, k);
    u.uHorizon.value.copy(a.horizon).lerp(b.horizon, k);
    u.uGround.value.copy(a.ground).lerp(b.ground, k);
    u.uSun.value.copy(a.skySun).lerp(b.skySun, k).normalize();
    u.uSunColor.value.copy(a.skySunColor).lerp(b.skySunColor, k);
    u.uSunPower.value = lerpN(a.skySunPower, b.skySunPower, k);
    h.setOcean({
      shallow: hex(a.ocean.shallow, b.ocean.shallow, k),
      deep: hex(a.ocean.deep, b.ocean.deep, k),
      foam: hex(a.ocean.foam, b.ocean.foam, k),
      cityGlow: hex(a.ocean.cityGlow, b.ocean.cityGlow, k),
      sunStrength: lerpN(a.ocean.sunStrength, b.ocean.sunStrength, k),
    });
    h.stars.visible = k < 0.5 ? a.stars : b.stars;
    h.clouds.visible = k < 0.5 ? a.clouds : b.clouds;
  };

  let from: Snap | null = null;
  let to: Snap | null = null;
  let t = 0;
  let dur = 1;
  let last = 0;

  return {
    capture,
    begin(a, seconds) {
      to = capture();
      from = a;
      t = 0;
      last = performance.now();
      dur = Math.max(0.1, seconds);
      write(from, to, 0);
    },
    cancel() {
      from = to = null;
    },
    active: () => !!from,
    progress: () => (from ? t : 1),
    update(hold) {
      if (!from || !to) return;
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      // A long gap (a tab in the background) jumps ahead, it does not stall.
      t = Math.min(1, t + Math.min(dt, 5) / dur);
      if (!hold) write(from, to, ease(t));
      if (t >= 1) from = to = null;
    },
  };
}
