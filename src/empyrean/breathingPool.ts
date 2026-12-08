/**
 * BREATHING POOL — a still pool of water that breathes.
 *
 * The water and light rise and fall in a slow breath cycle (4s in, 6s out).
 * Near it, the jetpack slows and an optional subtle breath guide appears.
 */

import * as THREE from "three";
import type { BuildContext, FrameContext, System } from "./types";
import { ISLAND_Y } from "./config";

// Breathing timing
const INHALE_DURATION = 4.0; // seconds
const EXHALE_DURATION = 6.0; // seconds
const TOTAL_CYCLE = INHALE_DURATION + EXHALE_DURATION;

// Pool dimensions and location
const POOL_RADIUS = 12; // metres
const POOL_X = -180; // Location: near the edge, west side
const POOL_Z = 120;
const POOL_Y = ISLAND_Y + 0.1; // slightly above plaza deck

// Visual parameters
const WATER_MIN_Y = POOL_Y;
const WATER_MAX_Y = POOL_Y + 0.3; // subtle rise
const LIGHT_MIN_INTENSITY = 0.8;
const LIGHT_MAX_INTENSITY = 2.5;
const LIGHT_MIN_DISTANCE = 15;
const LIGHT_MAX_DISTANCE = 30;

// Proximity effect
const PROXIMITY_RADIUS = 25; // metres - when you feel the calm
const JETPACK_SLOW_FACTOR = 0.4; // reduce speed to 40%

export interface BreathingPoolSystem extends System {
  /** Current breath phase 0..1 through the full cycle */
  breathPhase(): number;
  /** Whether player is in the calming zone */
  inProximity(playerX: number, playerZ: number): boolean;
  /** Get the jetpack speed multiplier based on proximity */
  jetpackMultiplier(playerX: number, playerZ: number): number;
}

export function buildBreathingPool(ctx: BuildContext): BreathingPoolSystem {
  const group = new THREE.Group();
  group.name = "breathing-pool";
  group.position.set(POOL_X, 0, POOL_Z);

  let cycleTime = 0; // accumulates continuously

  // Pool base - stone circle
  const baseGeometry = new THREE.CylinderGeometry(POOL_RADIUS, POOL_RADIUS, 0.5, 32);
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b9bb4,
    roughness: 0.7,
    metalness: 0.1,
  });
  const base = new THREE.Mesh(baseGeometry, baseMaterial);
  base.position.y = POOL_Y - 0.25;
  base.castShadow = false;
  base.receiveShadow = true;
  group.add(base);

  // Water surface - animated height and opacity
  const waterGeometry = new THREE.CircleGeometry(POOL_RADIUS - 0.5, 32);
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x5eb8d6,
    transparent: true,
    opacity: 0.6,
    roughness: 0.1,
    metalness: 0.3,
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_MIN_Y;
  water.castShadow = false;
  water.receiveShadow = true;
  group.add(water);

  // Underwater glow - point light that breathes
  const light = new THREE.PointLight(0x7dd3e8, LIGHT_MIN_INTENSITY, LIGHT_MIN_DISTANCE);
  light.position.set(0, POOL_Y - 0.2, 0);
  light.castShadow = false;
  group.add(light);

  // Ambient particles (optional visual) - small floating orbs
  const particles: THREE.Mesh[] = [];
  const particleGeometry = new THREE.SphereGeometry(0.08, 8, 8);
  const particleMaterial = new THREE.MeshBasicMaterial({
    color: 0xa8e6f5,
    transparent: true,
    opacity: 0.4,
  });

  for (let i = 0; i < 12; i++) {
    const particle = new THREE.Mesh(particleGeometry, particleMaterial.clone());
    const angle = (i / 12) * Math.PI * 2;
    const radius = 2 + Math.random() * (POOL_RADIUS - 3);
    particle.position.set(
      Math.cos(angle) * radius,
      POOL_Y + 0.1 + Math.random() * 0.2,
      Math.sin(angle) * radius
    );
    particle.userData.baseY = particle.position.y;
    particle.userData.floatPhase = Math.random() * Math.PI * 2;
    particles.push(particle);
    group.add(particle);
  }

  function breathPhase(): number {
    return (cycleTime % TOTAL_CYCLE) / TOTAL_CYCLE;
  }

  function inProximity(playerX: number, playerZ: number): boolean {
    const dx = playerX - POOL_X;
    const dz = playerZ - POOL_Z;
    const distSq = dx * dx + dz * dz;
    return distSq < PROXIMITY_RADIUS * PROXIMITY_RADIUS;
  }

  function jetpackMultiplier(playerX: number, playerZ: number): number {
    if (!inProximity(playerX, playerZ)) return 1.0;
    
    // Smooth falloff from center to edge
    const dx = playerX - POOL_X;
    const dz = playerZ - POOL_Z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const t = Math.min(1, dist / PROXIMITY_RADIUS);
    // Ease out - stronger effect near center
    const factor = 1 - (1 - t) * (1 - t);
    return JETPACK_SLOW_FACTOR + (1 - JETPACK_SLOW_FACTOR) * factor;
  }

  function update(ctx: FrameContext): void {
    cycleTime += ctx.dt;
    
    // Calculate breath state
    const phase = breathPhase();
    let breathValue: number;
    
    if (phase < INHALE_DURATION / TOTAL_CYCLE) {
      // Inhale phase - ease in
      const t = phase / (INHALE_DURATION / TOTAL_CYCLE);
      breathValue = t * t * (3 - 2 * t); // smoothstep
    } else {
      // Exhale phase - ease out, longer
      const t = (phase - INHALE_DURATION / TOTAL_CYCLE) / (EXHALE_DURATION / TOTAL_CYCLE);
      breathValue = 1 - (t * t * (3 - 2 * t));
    }

    // Animate water surface
    water.position.y = THREE.MathUtils.lerp(WATER_MIN_Y, WATER_MAX_Y, breathValue);
    waterMaterial.opacity = 0.5 + breathValue * 0.2;

    // Animate light
    light.intensity = THREE.MathUtils.lerp(LIGHT_MIN_INTENSITY, LIGHT_MAX_INTENSITY, breathValue);
    light.distance = THREE.MathUtils.lerp(LIGHT_MIN_DISTANCE, LIGHT_MAX_DISTANCE, breathValue);

    // Animate particles - gentle float
    particles.forEach((p) => {
      const floatOffset = Math.sin(cycleTime * 0.5 + p.userData.floatPhase) * 0.15;
      p.position.y = p.userData.baseY + floatOffset + breathValue * 0.1;
      (p.material as THREE.MeshBasicMaterial).opacity = 0.3 + breathValue * 0.2;
    });

    // Dispatch breath event for UI if player is nearby
    if (inProximity(ctx.player.position.x, ctx.player.position.z)) {
      window.dispatchEvent(new CustomEvent("breathingpool:proximity", {
        detail: { 
          phase,
          breathValue,
          inhaling: phase < INHALE_DURATION / TOTAL_CYCLE
        }
      }));
    }
  }

  function dispose(): void {
    baseGeometry.dispose();
    baseMaterial.dispose();
    waterGeometry.dispose();
    waterMaterial.dispose();
    particleGeometry.dispose();
    particles.forEach(p => {
      if (p.material instanceof THREE.Material) {
        p.material.dispose();
      }
    });
    light.dispose();
  }

  return {
    name: "breathing-pool",
    group,
    reflected: false, // not tall enough to matter in reflection
    update,
    dispose,
    breathPhase,
    inProximity,
    jetpackMultiplier,
  };
}
