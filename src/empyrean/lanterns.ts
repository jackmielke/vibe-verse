/**
 * GRATITUDE LANTERNS — floating messages of thanks.
 *
 * A lantern is a translucent paper shell, a warm inner flame, hairline bamboo
 * ribs, a bronze collar at the mouth, and a small halo. It does not carry a
 * real light: a PointLight that appears and disappears changes every shader's
 * light count and recompiles the city. The shell climbs from wherever it was
 * released. Life is that climb, not a height above the snow, because the deck
 * itself is already six hundred metres up.
 *
 * The halo stays just outside the paper. A halo many times the shell reads
 * as a glowing orb and hides the ribs. Far from the camera the paper thickens,
 * the glow drops and the ribs darken, so a climbed lantern still reads as a
 * shell rather than a warm ball.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { BuildContext, FrameContext, InteractiveSystem, Interactable } from "./types";
import {
  LANTERN_COLLAR,
  LANTERN_RIB_FAR,
  LANTERN_RIB_HALF,
  LANTERN_RIBS,
  LANTERN_RISE,
  lanternLod,
  lanternOpacity,
  lanternProfile,
} from "./wellbeing";

const MAX_LANTERNS = 48;
const DRIFT_SPEED = 0.55;
const SWAY = 0.22;
const READ_RADIUS = 7;
/** World size of the paper. Large enough to read from the orbit camera, small enough to stay a lantern. */
const MODEL_SCALE = 1.5;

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
  belly: THREE.Mesh;
  flame: THREE.Mesh;
  frame: THREE.Mesh;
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

function shellPoints(): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const p = lanternProfile(i / n);
    pts.push(new THREE.Vector2(p.r, p.y));
  }
  return pts;
}

function makeShellGeometry(): THREE.LatheGeometry {
  const geo = new THREE.LatheGeometry(shellPoints(), 20);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const span = Math.max(0.001, yMax - yMin);
  for (let i = 0; i < pos.count; i++) {
    const yn = (pos.getY(i) - yMin) / span;
    const belly = Math.sin(yn * Math.PI);
    const pinch = 1 - belly;
    colors[i * 3] = 1 - pinch * 0.12;
    colors[i * 3 + 1] = 0.78 + belly * 0.16 - pinch * 0.1;
    colors[i * 3 + 2] = 0.48 + belly * 0.28 - pinch * 0.08;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Hairline bamboo ribs, a warm collar, a crown and a silk tassel. Shared by every lantern. */
function makeFrameGeometry(ribHalf = LANTERN_RIB_HALF): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const samples = 16;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < LANTERN_RIBS; i++) {
    const a = (i / LANTERN_RIBS) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sx = -sa;
    const sz = ca;
    const hw = ribHalf;
    const base = positions.length / 3;
    for (let k = 0; k <= samples; k++) {
      const p = lanternProfile(k / samples);
      const r = p.r + 0.018;
      const cx = ca * r;
      const cz = sa * r;
      positions.push(cx + sx * hw, p.y, cz + sz * hw);
      positions.push(cx - sx * hw, p.y, cz - sz * hw);
    }
    for (let k = 0; k < samples; k++) {
      const o = base + k * 2;
      indices.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const ribs = new THREE.BufferGeometry();
  ribs.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const uv = new Float32Array((positions.length / 3) * 2);
  ribs.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  ribs.setIndex(indices);
  ribs.computeVertexNormals();
  parts.push(ribs);

  const hoopAt = (t: number, tube: number) => {
    const p = lanternProfile(t);
    const hoop = new THREE.TorusGeometry(p.r + 0.02, tube, 5, 22);
    hoop.rotateX(Math.PI / 2);
    hoop.translate(0, p.y, 0);
    parts.push(hoop);
  };
  // Mouth collar and a whisper of a crown ring. No belly hoop: that band
  // was the black cage the last critic flagged.
  hoopAt(0.08, LANTERN_COLLAR);
  hoopAt(0.94, LANTERN_COLLAR * 0.7);

  const cap = new THREE.ConeGeometry(0.2, 0.26, 8);
  cap.translate(0, lanternProfile(1).y + 0.15, 0);
  parts.push(cap);

  const tassel = new THREE.CylinderGeometry(0.01, 0.016, 0.58, 5);
  tassel.translate(0, lanternProfile(0).y - 0.4, 0);
  parts.push(tassel);

  const knot = new THREE.SphereGeometry(0.04, 7, 6);
  knot.translate(0, lanternProfile(0).y - 0.72, 0);
  parts.push(knot);

  const flat = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    return n;
  });
  const merged = mergeGeometries(flat, false);
  for (const g of flat) g.dispose();
  if (!merged) return new THREE.BufferGeometry();
  return merged;
}

export function buildLanterns(_ctx: BuildContext): LanternsSystem {
  const group = new THREE.Group();
  group.name = "lanterns";

  const lanterns: LanternMesh[] = [];
  const interactables: Interactable[] = [];
  const shells: THREE.Object3D[] = [];

  const shellGeo = makeShellGeometry();
  const frameGeo = makeFrameGeometry(LANTERN_RIB_HALF);
  const frameFarGeo = makeFrameGeometry(LANTERN_RIB_FAR);
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e8,
    emissive: 0xffb86a,
    emissiveIntensity: 0.95,
    roughness: 0.82,
    metalness: 0,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    vertexColors: true,
  });
  const bellyMat = new THREE.MeshBasicMaterial({
    color: 0xfff4d8,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffe2a0,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xb8884e,
    emissive: 0x8a5428,
    emissiveIntensity: 0.28,
    roughness: 0.62,
    metalness: 0.12,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
  });

  const haloMap = new THREE.CanvasTexture(haloCanvas());
  haloMap.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.SpriteMaterial({
    map: haloMap,
    color: 0xffc56a,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.28,
  });

  function spawn(data: LanternData, age: number): void {
    while (lanterns.length >= MAX_LANTERNS) retire(0);

    const shell = new THREE.Mesh(shellGeo, shellMat.clone());
    shell.castShadow = false;
    shell.receiveShadow = false;
    shell.name = "lantern-shell";
    shell.renderOrder = 2;

    const belly = new THREE.Mesh(shellGeo, bellyMat.clone());
    belly.scale.set(0.52, 0.68, 0.52);
    belly.name = "lantern-belly";
    belly.renderOrder = 1;

    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), flameMat.clone());
    flame.scale.set(0.95, 1.7, 0.95);
    flame.position.y = 0.08;
    flame.name = "lantern-flame";
    flame.renderOrder = 1;

    const frame = new THREE.Mesh(frameGeo, frameMat.clone());
    frame.name = "lantern-frame";
    frame.renderOrder = 3;

    const halo = new THREE.Sprite(haloMat.clone());
    // Just outside the paper. A halo of many metres hides the shell.
    halo.scale.set(2.6, 2.6, 1);
    halo.position.y = 0.15;
    halo.renderOrder = 0;

    const holder = new THREE.Group();
    holder.scale.setScalar(MODEL_SCALE);
    holder.add(belly, flame, shell, frame, halo);
    holder.position.set(data.x, data.y, data.z);
    group.add(holder);
    shells.push(shell);

    lanterns.push({ data, group: holder, shell, belly, flame, frame, halo, age });
  }

  function retire(index: number): void {
    const lantern = lanterns[index];
    if (!lantern) return;
    group.remove(lantern.group);
    const si = shells.indexOf(lantern.shell);
    if (si >= 0) shells.splice(si, 1);
    (lantern.shell.material as THREE.Material).dispose();
    (lantern.belly.material as THREE.Material).dispose();
    (lantern.flame.material as THREE.Material).dispose();
    lantern.flame.geometry.dispose();
    (lantern.frame.material as THREE.Material).dispose();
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
      lantern.group.rotation.y += ctx.dt * 0.1;
      lantern.group.rotation.z = Math.sin(phase * 0.9) * 0.07;
      lantern.group.rotation.x = Math.cos(phase * 0.65) * 0.045;

      const risen = lantern.group.position.y - lantern.data.bornY;
      const opacity = lanternOpacity(risen);
      const flicker =
        0.88 +
        Math.sin(lantern.age * 6.4 + lantern.data.seed * 12) * 0.08 +
        Math.sin(lantern.age * 11.2 + lantern.data.seed * 5) * 0.04;
      const dist = ctx.camera.position.distanceTo(lantern.group.position);
      const lod = lanternLod(dist);
      lantern.frame.geometry = lod > 0.45 ? frameFarGeo : frameGeo;
      const paper = lantern.shell.material as THREE.MeshStandardMaterial;
      paper.opacity = (0.26 + opacity * 0.24) * (1 - lod) + (0.58 + opacity * 0.28) * lod;
      paper.emissiveIntensity = ((0.5 + opacity * 0.85) * (1 - lod) + (0.22 + opacity * 0.28) * lod) * flicker;
      (lantern.belly.material as THREE.MeshBasicMaterial).opacity = opacity * (0.82 * (1 - lod) + 0.28 * lod);
      (lantern.belly.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.94 * flicker, 0.74 * flicker);
      const flame = lantern.flame.material as THREE.MeshBasicMaterial;
      flame.opacity = opacity * (0.7 + flicker * 0.25) * (1 - lod * 0.45);
      flame.color.setRGB(1, 0.86 * flicker, 0.48 * flicker);
      lantern.flame.scale.set(0.92 + flicker * 0.1, 1.55 + flicker * 0.22, 0.92 + flicker * 0.1);
      const frame = lantern.frame.material as THREE.MeshStandardMaterial;
      frame.opacity = Math.max(0.08, opacity * (0.78 + lod * 0.18));
      frame.color.setRGB(0.83 - lod * 0.38, 0.65 - lod * 0.32, 0.42 - lod * 0.22);
      frame.emissiveIntensity = 0.38 * (1 - lod) + 0.08 * lod;
      (lantern.halo.material as THREE.SpriteMaterial).opacity = opacity * (0.38 * (1 - lod) + 0.12 * lod) * flicker;
      const pulse = 1 + Math.sin(lantern.age * 2.2 + lantern.data.seed * 6) * 0.06;
      const halo = (3.1 * (1 - lod) + 1.85 * lod) * pulse;
      lantern.halo.scale.set(halo, halo, 1);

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
    frameGeo.dispose();
    frameFarGeo.dispose();
    shellMat.dispose();
    bellyMat.dispose();
    flameMat.dispose();
    frameMat.dispose();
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
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,244,210,0.35)");
  grd.addColorStop(0.45, "rgba(255,180,70,0.16)");
  grd.addColorStop(1, "rgba(255,140,40,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return c;
}
