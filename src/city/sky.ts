/**
 * Vibe City's four skies: Day, Sunset, Night and Aurora.
 *
 * The world has always had one switch, day or night, and `applyMode` in
 * City.tsx owns every handle that crossing touches (sky dome, fog, three
 * lights, the sun disk, the facades, the sea). A look is layered on top of
 * that the same way the weather is: `applyMode` resets everything to plain
 * day or plain night, then calls `apply(look)`, then the weather tints the
 * result. So a look never has to remember what it changed; the next pass
 * rebuilds from scratch.
 *
 *  - Sunset is a day look. The sun drops to six degrees over the sea, the
 *    light goes amber, the horizon burns orange into a violet zenith, and the
 *    shadows run the length of a block.
 *  - Aurora is a night look. Layered curtains of green and violet light
 *    hang over the north sky and fold slowly, the night picks up a little of
 *    their colour, and the sea reflects them. They are a volume marched per
 *    pixel (src/city/aurora.ts) and follow the camera like the sky dome, so
 *    they stay in the sky and are never somewhere you can fly into.
 *
 * Pure presentation: nothing here touches collision or gameplay.
 */
import * as THREE from "three";
import { createAurora } from "./aurora";

export type SkyLook = "day" | "sunset" | "night" | "aurora";

export const SKY_LOOKS: Array<{ look: SkyLook; label: string; emoji: string; day: boolean }> = [
  { look: "day", label: "Day", emoji: "☀️", day: true },
  { look: "sunset", label: "Sunset", emoji: "🌅", day: true },
  { look: "night", label: "Night", emoji: "🌙", day: false },
  { look: "aurora", label: "Aurora", emoji: "🌌", day: false },
];

export const isDayLook = (l: SkyLook) => l === "day" || l === "sunset";

/** The look a given day/night flag should show, keeping a compatible choice. */
export function lookFor(day: boolean, wanted: SkyLook): SkyLook {
  if (isDayLook(wanted) === day) return wanted;
  return day ? "day" : "night";
}

export function parseLook(v: unknown): SkyLook | null {
  return v === "day" || v === "sunset" || v === "night" || v === "aurora" ? v : null;
}

export interface SkyTargets {
  scene: THREE.Scene;
  /** The sea's colours, so the water goes copper at sunset. */
  setOcean?: (p: { shallow: string; deep: string; foam: string; cityGlow: string; sunStrength: number }) => void;
  fog: THREE.Fog;
  ambient: THREE.AmbientLight;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  moon: THREE.Mesh;
  moonMat: THREE.MeshBasicMaterial;
  /** Renders the aurora's reflection panorama for the sea. */
  renderer?: THREE.WebGLRenderer;
  /** The sea samples the aurora along its reflected ray. */
  setOceanAurora?: (tex: THREE.Texture | null, amount: number) => void;
  /** Glitch Guard tier key at start. */
  quality?: string;
  skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSun: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunPower: { value: number };
  };
}

export interface CitySky {
  group: THREE.Group;
  /** Call at the end of the day/night pass, before the weather. `dawn` lights a Sunset look from the east. */
  apply(look: SkyLook, dawn?: boolean): void;
  /** True when the current Sunset look is a sunrise. */
  dawn(): boolean;
  get(): SkyLook;
  update(dt: number, camera: THREE.Vector3): void;
  /** Follow a Glitch Guard tier (the aurora's step count). */
  setQuality(tier: string): void;
  /** Skip the fade, for screenshots. */
  snap(): void;
  dispose(): void;
}

// Where City.tsx puts the light and the disk for ordinary day and night.
const SUN_POS = new THREE.Vector3(300, 210, -170);
const MOON_POS = new THREE.Vector3(620, 430, -900);
// Sunset: over the Pacific, which is west (-x) past the marina, six degrees up.
// The shadows then run east down the avenues.
const SUNSET_DIR = new THREE.Vector3(-1, 0, 0.32).normalize().setY(0.105).normalize();
// Sunrise (src/city/sfClock.ts): the same low sun, mirrored to the east-southeast.
const DAWN_DIR = new THREE.Vector3(1, 0, 0.32).normalize().setY(0.105).normalize();

export function createCitySky(t: SkyTargets): CitySky {
  const group = new THREE.Group();
  group.name = "city-sky";
  let look: SkyLook = "night";
  let dawn = false;
  let lowSun = SUNSET_DIR;

  // ---- Aurora ------------------------------------------------------------
  // A ray-marched volume, not planes: see src/city/aurora.ts.
  const aurora = createAurora();
  aurora.setQuality(t.quality ?? "high");
  group.add(aurora.mesh);

  // ---- Sunset glow on the sea horizon ----------------------------------------
  // The sky dome's scatter term is broad and weak by design; a sunset also
  // wants a hot band right along the water under the disk.
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(128, 32, 0, 128, 32, 128);
    grad.addColorStop(0, "rgba(255,190,110,1)");
    grad.addColorStop(0.35, "rgba(255,120,70,0.55)");
    grad.addColorStop(1, "rgba(255,80,60,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 64);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  })();
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    toneMapped: false,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2200, 420), glowMat);
  glow.visible = false;
  glow.renderOrder = -950;
  glow.frustumCulled = false;
  group.add(glow);

  const apply = (next: SkyLook, atDawn = false) => {
    look = next;
    dawn = look === "sunset" && atDawn;
    // Only a Sunset look moves the low sun, so a glow fading out after the
    // switch to day stays where it was.
    if (look === "sunset") lowSun = dawn ? DAWN_DIR : SUNSET_DIR;
    const { skyUniforms: u } = t;
    if (look === "sunset") {
      // A sunrise is the same golden hour, a little cooler and pinker.
      u.uZenith.value.set(dawn ? "#47538f" : "#34407a");
      u.uHorizon.value.set(dawn ? "#ffae8a" : "#ff9b62");
      u.uGround.value.set("#5a3f52");
      u.uSunColor.value.set(dawn ? "#ffc68e" : "#ffb066");
      u.uSunPower.value = 1.7;
      u.uSun.value.copy(lowSun);
      t.fog.color.set("#f0a47e");
      t.fog.near = 150;
      t.fog.far = 950;
      t.ambient.color.set(0xffd0b0);
      t.ambient.intensity = 0.5;
      t.hemi.color.set(0xffc49c);
      t.hemi.groundColor.set(0x5b4763);
      t.hemi.intensity = 1.55;
      t.sun.color.set(0xffa25a);
      t.sun.intensity = 3.0;
      // The light keeps its distance from the district; only its angle moves.
      t.sun.position.copy(lowSun).multiplyScalar(SUN_POS.length());
      t.moon.position.copy(lowSun).multiplyScalar(MOON_POS.length());
      t.moon.scale.setScalar(1.25);
      t.moonMat.color.set(dawn ? 0xffbe70 : 0xffa848);
      t.setOcean?.({ shallow: "#4d7f8c", deep: "#1b2442", foam: "#ffe0c8", cityGlow: "#000000", sunStrength: 1.6 });
    } else {
      u.uSun.value.copy(SUN_POS).normalize();
      t.sun.position.copy(SUN_POS);
      t.moon.position.copy(MOON_POS);
      t.moon.scale.setScalar(1);
    }
    if (look === "aurora") {
      u.uZenith.value.set("#03101a");
      u.uHorizon.value.set("#072019");
      t.fog.color.set("#06150f");
      t.hemi.color.set(0x2f6a5a);
      t.hemi.intensity = 1.5;
      t.ambient.color.set(0x88bbaa);
      t.setOcean?.({ shallow: "#0c2a2c", deep: "#010a0a", foam: "#a8e8cf", cityGlow: "#12402e", sunStrength: 0.25 });
    }
  };

  let time = 0;
  let strength = 0;
  // The horizon glow fades rather than popping, so a sunset arriving on the
  // San Francisco clock (or leaving it) eases in with the rest of the sky.
  let glowAmt = 0;
  return {
    group,
    apply,
    get: () => look,
    dawn: () => dawn,
    update(dt, cam) {
      time += dt;
      // Slow, so the lights creep in when the night's aurora arrives on the
      // San Francisco clock rather than switching on.
      strength += ((look === "aurora" ? 1 : 0) - strength) * Math.min(1, dt * 0.12);
      aurora.update(dt, cam, strength, t.renderer);
      t.setOceanAurora?.(strength > 0.002 ? aurora.reflection : null, strength * 0.95);
      glowAmt += ((look === "sunset" ? 1 : 0) - glowAmt) * Math.min(1, dt / 25);
      glowMat.opacity = glowAmt;
      glow.visible = glowAmt > 0.01;
      if (glow.visible) {
        glow.position.set(cam.x + lowSun.x * 2000, 40 + lowSun.y * 2000 * 0.5, cam.z + lowSun.z * 2000);
        glow.lookAt(cam.x, glow.position.y, cam.z);
      }
    },
    setQuality: (tier) => aurora.setQuality(tier),
    snap() {
      strength = look === "aurora" ? 1 : 0;
      glowAmt = look === "sunset" ? 1 : 0;
    },
    dispose() {
      aurora.dispose();
      glow.geometry.dispose();
      glowMat.dispose();
      glowTex.dispose();
    },
  };
}
