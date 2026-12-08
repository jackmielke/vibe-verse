/**
 * GRATITUDE LANTERNS — floating messages of thanks.
 *
 * The player types one thing they're grateful for and releases a glowing
 * lantern that drifts into the sky. Click a lantern to read its message.
 * Persists locally; optionally shared if Supabase backend is configured.
 */

import * as THREE from "three";
import type { BuildContext, FrameContext, InteractiveSystem, Interactable } from "./types";

const MAX_LANTERNS = 100; // Sky capacity
const DRIFT_SPEED = 0.5; // m/s upward
const LATERAL_DRIFT = 0.15; // gentle sideways motion
const FADE_START_HEIGHT = 300; // start fading at this altitude
const FADE_END_HEIGHT = 400; // gone by this height
const GLOW_INTENSITY = 2.5;
const LANTERN_SCALE = 1.2;
const INTERACTION_RADIUS = 8; // how close to click

export interface LanternData {
  id: string;
  message: string;
  timestamp: number;
  x: number;
  y: number;
  z: number;
  seed: number; // for deterministic lateral drift
}

interface LanternMesh {
  data: LanternData;
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  age: number; // seconds since spawn
}

export interface LanternsSystem extends InteractiveSystem {
  /** Add a new lantern to the sky. */
  addLantern(message: string, x: number, y: number, z: number): void;
  /** Get all lanterns for persistence. */
  getLanterns(): LanternData[];
  /** Restore lanterns from storage. */
  setLanterns(lanterns: LanternData[]): void;
}

export function buildLanterns(ctx: BuildContext): LanternsSystem {
  const group = new THREE.Group();
  group.name = "lanterns";
  
  const lanterns: LanternMesh[] = [];
  const interactables: Interactable[] = [];
  
  // Shared geometry and materials for performance
  const geometry = new THREE.SphereGeometry(LANTERN_SCALE, 16, 12);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffeecc,
    emissive: 0xffbb66,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.95,
    metalness: 0.1,
    roughness: 0.3,
  });

  function addLantern(message: string, x: number, y: number, z: number): void {
    if (lanterns.length >= MAX_LANTERNS) {
      // Remove oldest
      const oldest = lanterns.shift();
      if (oldest) {
        group.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        if (Array.isArray(oldest.mesh.material)) {
          oldest.mesh.material.forEach(m => m.dispose());
        } else {
          oldest.mesh.material.dispose();
        }
        oldest.light.dispose();
      }
    }

    const mesh = new THREE.Mesh(geometry, material.clone());
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    
    const light = new THREE.PointLight(0xffbb66, GLOW_INTENSITY, 20);
    light.position.copy(mesh.position);
    mesh.add(light);
    
    group.add(mesh);

    const data: LanternData = {
      id: `lantern-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      message,
      timestamp: Date.now(),
      x,
      y,
      z,
      seed: Math.random(),
    };

    lanterns.push({ data, mesh, light, age: 0 });
  }

  function update(ctx: FrameContext): void {
    interactables.length = 0;

    for (let i = lanterns.length - 1; i >= 0; i--) {
      const lantern = lanterns[i];
      lantern.age += ctx.dt;

      // Drift upward with gentle lateral motion
      const lateralPhase = lantern.age * 0.3 + lantern.data.seed * Math.PI * 2;
      lantern.mesh.position.y += DRIFT_SPEED * ctx.dt;
      lantern.mesh.position.x += Math.sin(lateralPhase) * LATERAL_DRIFT * ctx.dt;
      lantern.mesh.position.z += Math.cos(lateralPhase * 0.7) * LATERAL_DRIFT * ctx.dt;

      // Gentle rotation
      lantern.mesh.rotation.y += ctx.dt * 0.2;
      lantern.mesh.rotation.x = Math.sin(lantern.age * 0.5) * 0.1;

      // Fade out at high altitude
      const fadeRange = FADE_END_HEIGHT - FADE_START_HEIGHT;
      const fadeProgress = Math.max(0, Math.min(1, 
        (lantern.mesh.position.y - FADE_START_HEIGHT) / fadeRange
      ));
      const opacity = 1 - fadeProgress;
      (lantern.mesh.material as THREE.MeshStandardMaterial).opacity = opacity;
      lantern.light.intensity = GLOW_INTENSITY * opacity;

      // Remove if fully faded
      if (lantern.mesh.position.y > FADE_END_HEIGHT) {
        group.remove(lantern.mesh);
        lantern.mesh.geometry.dispose();
        if (Array.isArray(lantern.mesh.material)) {
          lantern.mesh.material.forEach(m => m.dispose());
        } else {
          lantern.mesh.material.dispose();
        }
        lantern.light.dispose();
        lanterns.splice(i, 1);
        continue;
      }

      // Make clickable if close enough
      const dx = ctx.player.position.x - lantern.mesh.position.x;
      const dy = ctx.player.position.y - lantern.mesh.position.y;
      const dz = ctx.player.position.z - lantern.mesh.position.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      
      if (distSq < INTERACTION_RADIUS * INTERACTION_RADIUS) {
        interactables.push({
          id: lantern.data.id,
          x: lantern.mesh.position.x,
          y: lantern.mesh.position.y,
          z: lantern.mesh.position.z,
          radius: INTERACTION_RADIUS,
          label: "Read lantern",
          detail: undefined,
          activate: () => {
            // Dispatch event that React layer will listen for
            window.dispatchEvent(new CustomEvent("lantern:read", { 
              detail: { 
                message: lantern.data.message,
                timestamp: lantern.data.timestamp
              } 
            }));
          },
        });
      }
    }
  }

  function getLanterns(): LanternData[] {
    return lanterns.map(l => ({ ...l.data }));
  }

  function setLanterns(data: LanternData[]): void {
    // Clear existing
    lanterns.forEach(l => {
      group.remove(l.mesh);
      l.mesh.geometry.dispose();
      if (Array.isArray(l.mesh.material)) {
        l.mesh.material.forEach(m => m.dispose());
      } else {
        l.mesh.material.dispose();
      }
      l.light.dispose();
    });
    lanterns.length = 0;

    // Restore from data
    data.forEach(d => {
      const mesh = new THREE.Mesh(geometry, material.clone());
      mesh.position.set(d.x, d.y, d.z);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      
      const light = new THREE.PointLight(0xffbb66, GLOW_INTENSITY, 20);
      light.position.copy(mesh.position);
      mesh.add(light);
      
      group.add(mesh);

      // Calculate age from timestamp
      const age = (Date.now() - d.timestamp) / 1000;
      lanterns.push({ data: d, mesh, light, age });
    });
  }

  function dispose(): void {
    lanterns.forEach(l => {
      l.mesh.geometry.dispose();
      if (Array.isArray(l.mesh.material)) {
        l.mesh.material.forEach(m => m.dispose());
      } else {
        l.mesh.material.dispose();
      }
      l.light.dispose();
    });
    geometry.dispose();
    material.dispose();
  }

  return {
    name: "lanterns",
    group,
    update,
    dispose,
    interactables: () => interactables,
    addLantern,
    getLanterns,
    setLanterns,
  };
}
