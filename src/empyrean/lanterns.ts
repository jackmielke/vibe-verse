/**
 * GRATITUDE LANTERNS — floating messages of thanks.
 *
 * A lantern is a paper shell and a halo sprite. It does not carry a real
 * light: a PointLight that appears and disappears changes every shader's
 * light count and recompiles the city. The shell climbs from wherever it was
 * released. Life is that climb, not a height above the snow, because the deck
 * itself is already six hundred metres up.
 */

import * as THREE from "three";
import type { BuildContext, FrameContext, InteractiveSystem, Interactable } from "./types";
import { LANTERN_RISE, lanternOpacity } from "./wellbeing";

const MAX_LANTERNS = 48;
const DRIFT_SPEED = 0.55;
const SWAY = 0.22;
const READ_RADIUS = 7;

export interface LanternData {
  id: string;
  message: string;
  timestamp: number;
  x: number;
  y: number;
  z: number;
  /** Height it was released at. Fade is measured from here. */
  bornY: number;
  seed: number;
}

interface LanternMesh {
  data: LanternData;
  group: THREE.Group;
  shell: THREE.Mesh;
  halo: THREE.Sprite;
  age: number;
}

export interface LanternHit {
  message: string;
  timestamp: number;
}

export interface LanternsSystem extends InteractiveSystem {
  addLantern(message: string, x: number, y: number, z: number): void;
  getLanterns(): LanternData[];
  setLanterns(lanterns: LanternData[]): void;
  /** The lantern under a click, if the ray meets one. */
  pick(raycaster: THREE.Raycaster): LanternHit | null;
}

function makeShellGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = (t - 0.5) * 2.4;
    const belly = Math.sin(t * Math.PI);
    const r = 0.28 + belly * 0.72 - Math.pow(Math.abs(t - 0.5) * 2, 6) * 0.08;
    pts.push(new THREE.Vector2(Math.max(0.12, r), y));
  }
  return new THREE.LatheGeometry(pts, 12);
}

export function buildLanterns(_ctx: BuildContext): LanternsSystem {
  const group = new THREE.Group();
  group.name = "lanterns";

  const lanterns: LanternMesh[] = [];
  const interactables: Interactable[] = [];
  const shells: THREE.Object3D[] = [];

  const shellGeo = makeShellGeometry();
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xfff1d6,
    emissive: 0xff9a3c,
    emissiveIntensity: 1.35,
    roughness: 0.45,
    metalness: 0,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });

  const haloMap = new THREE.CanvasTexture(haloCanvas());
  haloMap.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.SpriteMaterial({
    map: haloMap,
    color: 0xffc56a,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  function spawn(data: LanternData, age: number): void {
    while (lanterns.length >= MAX_LANTERNS) retire(0);

    const shell = new THREE.Mesh(shellGeo, shellMat.clone());
    shell.castShadow = false;
    shell.receiveShadow = false;
    shell.name = "lantern-shell";

    const halo = new THREE.Sprite(haloMat.clone());
    // Big enough to read from the street. A 1 m shell at 80 m up is a speck.
    halo.scale.set(11, 11, 1);
    halo.position.y = 0.4;

    const holder = new THREE.Group();
    holder.scale.setScalar(2.4);
    holder.add(shell, halo);
    holder.position.set(data.x, data.y, data.z);
    group.add(holder);
    shells.push(shell);

    lanterns.push({ data, group: holder, shell, halo, age });
  }

  function retire(index: number): void {
    const lantern = lanterns[index];
    if (!lantern) return;
    group.remove(lantern.group);
    const si = shells.indexOf(lantern.shell);
    if (si >= 0) shells.splice(si, 1);
    (lantern.shell.material as THREE.Material).dispose();
    (lantern.halo.material as THREE.Material).dispose();
    lanterns.splice(index, 1);
  }

  function addLantern(message: string, x: number, y: number, z: number): void {
    const data: LanternData = {
      id: `lantern-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      message,
      timestamp: Date.now(),
      x,
      y,
      z,
      bornY: y,
      seed: Math.random(),
    };
    spawn(data, 0);
  }

  function sync(lantern: LanternMesh): void {
    lantern.data.x = lantern.group.position.x;
    lantern.data.y = lantern.group.position.y;
    lantern.data.z = lantern.group.position.z;
  }

  function update(ctx: FrameContext): void {
    interactables.length = 0;

    for (let i = lanterns.length - 1; i >= 0; i--) {
      const lantern = lanterns[i];
      lantern.age += ctx.dt;
      const phase = lantern.age * 0.35 + lantern.data.seed * Math.PI * 2;
      lantern.group.position.y += DRIFT_SPEED * ctx.dt;
      lantern.group.position.x += Math.sin(phase) * SWAY * ctx.dt;
      lantern.group.position.z += Math.cos(phase * 0.8) * SWAY * ctx.dt;
      lantern.shell.rotation.y += ctx.dt * 0.15;

      const risen = lantern.group.position.y - lantern.data.bornY;
      const opacity = lanternOpacity(risen);
      const mat = lantern.shell.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.25 + opacity * 0.7;
      mat.emissiveIntensity = 0.4 + opacity * 1.3;
      (lantern.halo.material as THREE.SpriteMaterial).opacity = opacity * 0.85;
      const pulse = 1 + Math.sin(lantern.age * 2.2 + lantern.data.seed * 6) * 0.06;
      lantern.halo.scale.set(11 * pulse, 11 * pulse, 1);

      sync(lantern);

      if (opacity <= 0) {
        retire(i);
        continue;
      }

      const dx = ctx.player.position.x - lantern.group.position.x;
      const dy = ctx.player.position.y - lantern.group.position.y;
      const dz = ctx.player.position.z - lantern.group.position.z;
      if (dx * dx + dy * dy + dz * dz < READ_RADIUS * READ_RADIUS) {
        const hit = { message: lantern.data.message, timestamp: lantern.data.timestamp };
        interactables.push({
          id: lantern.data.id,
          x: lantern.group.position.x,
          y: lantern.group.position.y,
          z: lantern.group.position.z,
          radius: READ_RADIUS,
          label: "Read lantern",
          activate: () => {
            window.dispatchEvent(new CustomEvent("lantern:read", { detail: hit }));
          },
        });
      }
    }
  }

  function pick(raycaster: THREE.Raycaster): LanternHit | null {
    const hits = raycaster.intersectObjects(shells, false);
    const obj = hits[0]?.object;
    if (!obj) return null;
    const found = lanterns.find((l) => l.shell === obj);
    if (!found) return null;
    return { message: found.data.message, timestamp: found.data.timestamp };
  }

  function getLanterns(): LanternData[] {
    return lanterns.map((l) => {
      sync(l);
      return { ...l.data };
    });
  }

  function setLanterns(data: LanternData[]): void {
    while (lanterns.length) retire(0);
    const now = Date.now();
    for (const raw of data) {
      const bornY = Number.isFinite(raw.bornY) ? raw.bornY : raw.y;
      const risen = raw.y - bornY;
      if (risen >= LANTERN_RISE) continue;
      if (now - raw.timestamp > 7 * 24 * 60 * 60 * 1000) continue;
      spawn(
        {
          id: raw.id,
          message: String(raw.message ?? "").slice(0, 120),
          timestamp: raw.timestamp,
          x: raw.x,
          y: raw.y,
          z: raw.z,
          bornY,
          seed: raw.seed ?? Math.random(),
        },
        Math.max(0, (now - raw.timestamp) / 1000),
      );
    }
  }

  function dispose(): void {
    while (lanterns.length) retire(0);
    shellGeo.dispose();
    shellMat.dispose();
    haloMat.dispose();
    haloMap.dispose();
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
    pick,
  };
}

function haloCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d");
  if (!g) return c;
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,244,210,0.95)");
  grd.addColorStop(0.25, "rgba(255,180,70,0.55)");
  grd.addColorStop(1, "rgba(255,140,40,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return c;
}
