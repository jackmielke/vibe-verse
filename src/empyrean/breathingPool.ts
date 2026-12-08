/**
 * THE STILL POOL and the Quiet Rim.
 *
 * The pool sits on the west side of the Halo, in open plaza, and breathes:
 * four seconds in, six seconds out. Near it the jetpack's rise is capped
 * lower. The rim is a bench at the west edge with one prompt.
 *
 * One point light, added once. Its intensity moves. Its existence does not,
 * because a light that comes and goes recompiles the city.
 */

import * as THREE from "three";
import type { BuildContext, FrameContext, Interactable, InteractiveSystem } from "./types";
import { ISLAND_Y } from "./config";
import { breathAt } from "./wellbeing";

/** West Halo, clear of the Beacon (26 m) and the Cistern (r = 44). */
export const POOL_AT = { x: -32, z: -18 };
/** West rim avenue, outside the Observatory (that one is due north). */
export const RIM_AT = { x: -318, z: 28 };

const POOL_R = 8;
const NEAR = 18;
const NEAR_Y = 12;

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

  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(POOL_R, 0.28, 8, 40),
    new THREE.MeshStandardMaterial({
      color: 0xd7ecf4,
      emissive: 0x7fd4ea,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.15,
    }),
  );
  lip.rotation.x = Math.PI / 2;
  lip.position.y = ISLAND_Y + 0.38;
  pool.add(lip);

  const waterGeo = new THREE.CircleGeometry(POOL_R - 0.35, 40);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x7fd0ea,
    emissive: 0x3aa8c8,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.72,
    roughness: 0.08,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = ISLAND_Y + 0.42;
  pool.add(water);

  const light = new THREE.PointLight(0x9be7f6, 1.1, 16, 2);
  light.position.set(0, ISLAND_Y + 0.2, 0);
  light.castShadow = false;
  pool.add(light);

  const moteGeo = new THREE.SphereGeometry(0.07, 8, 8);
  const motes: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const mote = new THREE.Mesh(
      moteGeo,
      new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.45 }),
    );
    const a = (i / 8) * Math.PI * 2;
    const radius = 2.2 + (i % 3) * 1.5;
    mote.position.set(Math.cos(a) * radius, ISLAND_Y + 0.7, Math.sin(a) * radius);
    mote.userData.baseY = mote.position.y;
    mote.userData.phase = a;
    motes.push(mote);
    pool.add(mote);
  }

  const rim = new THREE.Group();
  rim.position.set(RIM_AT.x, 0, RIM_AT.z);
  group.add(rim);
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.42, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xc8b49a, roughness: 0.8 }),
  );
  seat.position.y = ISLAND_Y + 0.42;
  rim.add(seat);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 12, 10),
    new THREE.MeshStandardMaterial({
      color: 0xffe2b0,
      emissive: 0xffb15a,
      emissiveIntensity: 1.2,
    }),
  );
  marker.position.y = ISLAND_Y + 1.35;
  rim.add(marker);

  let cycleTime = 0;
  let mindful = 0;
  let latest: CalmRead | null = null;
  const interactables: Interactable[] = [
    {
      id: "quiet-rim",
      x: RIM_AT.x,
      y: ISLAND_Y + 1.2,
      z: RIM_AT.z,
      radius: 4.5,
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

  function update(ctx: FrameContext): void {
    cycleTime += ctx.dt;
    const breath = breathAt(cycleTime);
    const v = breath.value;

    water.position.y = ISLAND_Y + 0.36 + v * 0.85;
    waterMat.opacity = 0.55 + v * 0.28;
    waterMat.emissiveIntensity = 0.25 + v * 0.7;
    (lip.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + v * 0.9;
    light.intensity = 0.55 + v * 1.7;

    for (const mote of motes) {
      const bob = Math.sin(cycleTime * 0.6 + mote.userData.phase) * 0.12;
      mote.position.y = mote.userData.baseY + bob + v * 0.35;
      (mote.material as THREE.MeshBasicMaterial).opacity = 0.25 + v * 0.4;
    }

    const near = inProximity(ctx.player.position.x, ctx.player.position.z, ctx.player.position.y);
    if (near) {
      mindful += ctx.dt;
      latest = { inhaling: breath.inhaling, breath: v };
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
    },
  };
}
