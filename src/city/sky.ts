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
  /** Call at the end of the day/night pass, before the weather. */
  apply(look: SkyLook): void;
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

export function createCitySky(t: SkyTargets): CitySky {
  const group = new THREE.Group();
  group.name = "city-sky";
  let look: SkyLook = "night";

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

  const apply = (next: SkyLook) => {
    look = next;
    const { skyUniforms: u } = t;
    glow.visible = look === "sunset";
    if (look === "sunset") {
      u.uZenith.value.set("#34407a");
      u.uHorizon.value.set("#ff9b62");
      u.uGround.value.set("#5a3f52");
      u.uSunColor.value.set("#ffb066");
      u.uSunPower.value = 1.7;
      u.uSun.value.copy(SUNSET_DIR);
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
      t.sun.position.copy(SUNSET_DIR).multiplyScalar(SUN_POS.length());
      t.moon.position.copy(SUNSET_DIR).multiplyScalar(MOON_POS.length());
      t.moon.scale.setScalar(1.25);
      t.moonMat.color.set(0xffa848);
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
  return {
    group,
    apply,
    get: () => look,
    update(dt, cam) {
      time += dt;
      strength += ((look === "aurora" ? 1 : 0) - strength) * Math.min(1, dt * 1.2);
      aurora.update(dt, cam, strength, t.renderer);
      t.setOceanAurora?.(strength > 0.002 ? aurora.reflection : null, strength * 0.95);
      if (glow.visible) {
        glow.position.set(cam.x + SUNSET_DIR.x * 2000, 40 + SUNSET_DIR.y * 2000 * 0.5, cam.z + SUNSET_DIR.z * 2000);
        glow.lookAt(cam.x, glow.position.y, cam.z);
      }
    },
    setQuality: (tier) => aurora.setQuality(tier),
    snap() {
      strength = look === "aurora" ? 1 : 0;
    },
    dispose() {
      aurora.dispose();
      glow.geometry.dispose();
      glowMat.dispose();
      glowTex.dispose();
    },
  };
}
