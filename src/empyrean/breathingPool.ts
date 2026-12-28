/**
 * THE STILL POOL and the Quiet Rim.
 *
 * The pool sits on the west side of the Halo, in open plaza, and breathes:
 * four seconds in, six seconds out. The rise, the ripples and the mist are
 * sized for the orbit camera, where a few centimetres of water does not
 * read. Near it the jetpack's rise is capped lower.
 *
 * The rim is not another bench. A stone crescent, a paper lantern on a mast
 * and a twilight halo mark it from the avenue, even when the sunset sits
 * behind the west edge.
 *
 * One point light, added once. Its intensity moves. Its existence does not,
 * because a light that comes and goes recompiles the city.
 */

import * as THREE from "three";
import type { BuildContext, FrameContext, Interactable, InteractiveSystem } from "./types";
import { ISLAND_Y } from "./config";
import { BREATH_RISE, QUIET_RIM_BEACON, breathAt, lanternProfile, mistHeight } from "./wellbeing";

/** West Halo, clear of the Beacon (26 m) and the Cistern (r = 44). */
export const POOL_AT = { x: -32, z: -18 };
/** West rim avenue, outside the Observatory (that one is due north). */
export const RIM_AT = { x: -318, z: 28 };

const POOL_R = 8;
const NEAR = 18;
const NEAR_Y = 12;
const MIST_COUNT = 22;

export interface CalmRead {
  inhaling: boolean;
  breath: number;
}

export interface BreathingPoolSystem extends InteractiveSystem {
  breathPhase(): number;
  inProximity(playerX: number, playerZ: number, playerY?: number): boolean;
  /** 1 far away, about 0.35 at the middle of the pool. */
  jetpackMultiplier(playerX: number, playerZ: number, playerY?: number): number;
  /** Null when the player is not in the calm. */
  guide(): CalmRead | null;
  mindfulSeconds(): number;
  remember(seconds: number): void;
  /** Harness: put the breath clock at `seconds`. */
  seek(seconds: number): void;
}

function rimLantern(): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) {
    const p = lanternProfile(i / 16);
    pts.push(new THREE.Vector2(p.r, p.y));
  }
  const paper = new THREE.Mesh(
    new THREE.LatheGeometry(pts, 14),
    new THREE.MeshStandardMaterial({
      color: 0xfff1dc,
      emissive: 0xff8a4a,
      emissiveIntensity: 1.15,
      roughness: 0.72,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  paper.name = "quiet-rim-lantern";
  const belly = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe8b8, transparent: true, opacity: 0.9 }),
  );
  belly.scale.set(1, 1.35, 1);
  belly.position.y = 0.15;
  const bamboo = new THREE.MeshStandardMaterial({
    color: 0xd4a66a,
    emissive: 0xb07838,
    emissiveIntensity: 0.4,
    roughness: 0.55,
    metalness: 0.16,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.15, 5), bamboo);
    const p = lanternProfile(0.5);
    rib.position.set(Math.cos(a) * (p.r + 0.02), 0.15, Math.sin(a) * (p.r + 0.02));
    g.add(rib);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.016, 6, 16), bamboo);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = lanternProfile(0.08).y;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 7), bamboo);
  cap.position.y = lanternProfile(1).y + 0.14;
  g.add(belly, paper, collar, cap);
  g.scale.setScalar(0.78);
  return g;
}

function mistCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  if (!g) return c;
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, "rgba(255,255,255,0.7)");
  grd.addColorStop(0.4, "rgba(210,240,255,0.28)");
  grd.addColorStop(1, "rgba(180,220,240,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export function buildBreathingPool(_ctx: BuildContext): BreathingPoolSystem {
  const group = new THREE.Group();
  group.name = "breathing-pool";

  const pool = new THREE.Group();
  pool.position.set(POOL_AT.x, 0, POOL_AT.z);
  group.add(pool);

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(POOL_R + 0.7, POOL_R + 0.9, 0.35, 40),
    new THREE.MeshStandardMaterial({ color: 0x8ea0b4, roughness: 0.72, metalness: 0.08 }),
  );
  basin.position.y = ISLAND_Y + 0.16;
  basin.receiveShadow = true;
  pool.add(basin);

  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xd7ecf4,
    emissive: 0x7fd4ea,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.15,
  });
  const lip = new THREE.Mesh(new THREE.TorusGeometry(POOL_R, 0.28, 8, 40), lipMat);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = ISLAND_Y + 0.38;
  pool.add(lip);

  const waterGeo = new THREE.CircleGeometry(POOL_R - 0.35, 48);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x7fd0ea,
    emissive: 0x3aa8c8,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.62,
    roughness: 0.08,
    metalness: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = ISLAND_Y + 0.42;
  pool.add(water);

  const heartMat = new THREE.MeshBasicMaterial({
    color: 0xf4fdff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const heart = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), heartMat);
  heart.rotation.x = -Math.PI / 2;
  heart.position.y = ISLAND_Y + 0.5;
  heart.renderOrder = 2;
  pool.add(heart);

  const ringGeo = new THREE.RingGeometry(0.78, 1, 56);
  const ripples: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffffff : 0xdff7ff,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = ISLAND_Y + 0.55;
    ring.renderOrder = 3;
    ring.userData.slot = i;
    ripples.push(ring);
    pool.add(ring);
  }

  const light = new THREE.PointLight(0x9be7f6, 1.1, 22, 2);
  light.position.set(0, ISLAND_Y + 1.2, 0);
  light.castShadow = false;
  pool.add(light);

  const mistMap = new THREE.CanvasTexture(mistCanvas());
  mistMap.colorSpace = THREE.SRGBColorSpace;
  const mistMat = new THREE.SpriteMaterial({
    map: mistMap,
    color: 0xe8f7ff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.35,
  });
  const motes: THREE.Sprite[] = [];
  for (let i = 0; i < MIST_COUNT; i++) {
    const mote = new THREE.Sprite(mistMat.clone());
    const a = (i / MIST_COUNT) * Math.PI * 2 + (i % 3) * 0.2;
    const radius = 0.8 + (i % 5) * 1.15;
    mote.position.set(Math.cos(a) * radius, ISLAND_Y + 0.7, Math.sin(a) * radius);
    mote.userData.phase = a;
    mote.userData.lift = (i % 7) / 6;
    mote.userData.radius = radius;
    mote.scale.set(0.55, 0.7, 1);
    motes.push(mote);
    pool.add(mote);
  }

  const rim = new THREE.Group();
  rim.name = "quiet-rim";
  rim.position.set(RIM_AT.x, 0, RIM_AT.z);
  group.add(rim);

  const stone = new THREE.MeshStandardMaterial({ color: 0xd5e4f0, roughness: 0.58, metalness: 0.08 });
  const seat = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.34, 10, 22, Math.PI * 1.05), stone);
  seat.rotation.x = Math.PI / 2;
  // Open toward the drop, which is further west. Shifted south of the mast
  // so a three-quarter view holds the crescent and the beacon together.
  seat.rotation.z = -Math.PI / 2;
  seat.position.set(1.55, ISLAND_Y + 0.5, -1.85);
  seat.name = "quiet-rim-seat";
  rim.add(seat);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.78, 0.32, 8),
    new THREE.MeshStandardMaterial({ color: 0x8d97a3, roughness: 0.7, metalness: 0.15 }),
  );
  plinth.position.set(-0.35, ISLAND_Y + 0.18, 0.55);
  rim.add(plinth);

  const mastH = 6.2;
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.12, mastH, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a2a28, roughness: 0.42, metalness: 0.4 }),
  );
  mast.position.set(-0.35, ISLAND_Y + mastH / 2 + 0.16, 0.55);
  rim.add(mast);

  const head = rimLantern();
  // Crown at QUIET_RIM_BEACON. The shell's mouth lands on the mast.
  head.position.set(-0.35, ISLAND_Y + QUIET_RIM_BEACON - 0.55, 0.55);
  rim.add(head);
  const headPaper = head.children.find((c) => c.name === "quiet-rim-lantern") as THREE.Mesh;

  const haloMap = new THREE.CanvasTexture(mistCanvas());
  haloMap.colorSpace = THREE.SRGBColorSpace;
  const twilight = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloMap,
      color: 0xc43a68,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      opacity: 0.42,
    }),
  );
  twilight.scale.set(3.4, 4.1, 1);
  twilight.position.set(-0.35, ISLAND_Y + QUIET_RIM_BEACON - 0.35, 0.55);
  twilight.name = "quiet-rim-halo";
  rim.add(twilight);

  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffd0b0,
    emissive: 0xff6a4a,
    emissiveIntensity: 1.8,
    roughness: 0.4,
  });
  const groundRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.1, 8, 48), groundMat);
  groundRing.rotation.x = Math.PI / 2;
  groundRing.position.y = ISLAND_Y + 0.07;
  rim.add(groundRing);
  const groundRingInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.7, 0.055, 8, 32),
    groundMat.clone(),
  );
  groundRingInner.rotation.x = Math.PI / 2;
  groundRingInner.position.y = ISLAND_Y + 0.08;
  rim.add(groundRingInner);

  // A dark rose sheath, not an additive wash. Additive pink plus a gold
  // sunset is a pale column; a saturated edge holds against the brightest sky.
  const sheathMat = new THREE.MeshBasicMaterial({
    color: 0x6a1834,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.78, 11.5, 16, 1, true), sheathMat);
  sheath.position.set(-0.35, ISLAND_Y + 6.2, 0.55);
  sheath.renderOrder = 1;
  sheath.name = "quiet-rim-sheath";
  rim.add(sheath);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd4456a,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.48, 11.5, 16, 1, true), beamMat);
  beam.position.copy(sheath.position);
  beam.renderOrder = 2;
  rim.add(beam);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffd0b8,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 11.5, 8, 1, true), coreMat);
  core.position.copy(beam.position);
  core.renderOrder = 3;
  rim.add(core);

  let cycleTime = 0;
  let mindful = 0;
  let latest: CalmRead | null = null;
  const interactables: Interactable[] = [
    {
      id: "quiet-rim",
      x: RIM_AT.x,
      y: ISLAND_Y + 1.2,
      z: RIM_AT.z,
      radius: 5.5,
      label: "Name one good thing",
      detail: "Release it from the quiet rim",
      activate: () => {
        window.dispatchEvent(new CustomEvent("wellbeing:compose"));
      },
    },
  ];

  function inProximity(playerX: number, playerZ: number, playerY = ISLAND_Y): boolean {
    if (Math.abs(playerY - ISLAND_Y) > NEAR_Y) return false;
    const dx = playerX - POOL_AT.x;
    const dz = playerZ - POOL_AT.z;
    return dx * dx + dz * dz < NEAR * NEAR;
  }

  function jetpackMultiplier(playerX: number, playerZ: number, playerY = ISLAND_Y): number {
    if (!inProximity(playerX, playerZ, playerY)) return 1;
    const dx = playerX - POOL_AT.x;
    const dz = playerZ - POOL_AT.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const t = Math.min(1, dist / NEAR);
    const factor = 1 - (1 - t) * (1 - t);
    return 0.35 + 0.65 * factor;
  }

  function paintBreath(v: number, phase: number): void {
    water.position.y = ISLAND_Y + 0.4 + v * BREATH_RISE;
    water.scale.setScalar(0.92 + v * 0.1);
    waterMat.opacity = 0.5 + v * 0.16;
    waterMat.emissiveIntensity = 0.28 + v * 0.85;
    waterMat.emissive.setHex(v > 0.72 ? 0x8adff2 : 0x3aa8c8);
    lipMat.emissiveIntensity = 0.2 + v * 1.15;
    light.intensity = 0.4 + v * 1.8;

    heart.position.y = water.position.y + 0.05;
    heart.scale.setScalar(0.7 + v * 1.15);
    heartMat.opacity = 0.06 + v * 0.2;

    for (const ring of ripples) {
      const slot = ring.userData.slot as number;
      const u = (phase * 1.15 + slot / 5) % 1;
      const radius = 1.15 + u * (POOL_R - 1.05);
      ring.scale.setScalar(radius);
      ring.position.y = water.position.y + 0.035 + slot * 0.012;
      const fade = Math.sin(u * Math.PI);
      (ring.material as THREE.MeshBasicMaterial).opacity = fade * (0.28 + v * 0.5);
    }

    for (const mote of motes) {
      const lift = mote.userData.lift as number;
      const a = mote.userData.phase as number;
      const radius = (mote.userData.radius as number) * (0.85 + v * 0.28);
      mote.position.x = Math.cos(a + cycleTime * 0.08) * radius;
      mote.position.z = Math.sin(a + cycleTime * 0.08) * radius;
      mote.position.y = water.position.y + mistHeight(v, lift);
      const s = 0.55 + v * 0.85 + lift * 0.18;
      mote.scale.set(s, s * 1.35, 1);
      (mote.material as THREE.SpriteMaterial).opacity = 0.16 + v * 0.64;
    }
  }

  function update(ctx: FrameContext): void {
    cycleTime += ctx.dt;
    const breath = breathAt(cycleTime);
    paintBreath(breath.value, breath.phase);

    const pulse = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(cycleTime * 1.35));
    if (headPaper) {
      const mat = headPaper.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.85 + pulse * 1.9;
      mat.opacity = 0.5 + pulse * 0.2;
    }
    groundMat.emissiveIntensity = 0.85 + pulse * 2.2;
    (groundRingInner.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6 + pulse * 1.8;
    sheathMat.opacity = 0.4 + pulse * 0.16;
    beamMat.opacity = 0.36 + pulse * 0.16;
    coreMat.opacity = 0.42 + pulse * 0.2;
    (twilight.material as THREE.SpriteMaterial).opacity = 0.32 + pulse * 0.16;
    head.rotation.y = cycleTime * 0.15;

    const near = inProximity(ctx.player.position.x, ctx.player.position.z, ctx.player.position.y);
    if (near) {
      mindful += ctx.dt;
      latest = { inhaling: breath.inhaling, breath: breath.value };
    } else {
      latest = null;
    }
  }

  function dispose(): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    light.dispose();
    mistMap.dispose();
    haloMap.dispose();
  }

  return {
    name: "breathing-pool",
    group,
    update,
    dispose,
    interactables: () => interactables,
    breathPhase: () => breathAt(cycleTime).phase,
    inProximity,
    jetpackMultiplier,
    guide: () => latest,
    mindfulSeconds: () => mindful,
    remember(seconds: number) {
      if (Number.isFinite(seconds) && seconds > 0) mindful = Math.min(seconds, 60 * 60 * 24);
    },
    seek(seconds: number) {
      cycleTime = seconds;
      const breath = breathAt(cycleTime);
      paintBreath(breath.value, breath.phase);
    },
  };
}
