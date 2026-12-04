/**
 * Placing a design: a see-through ghost of the thing that rides where you
 * are looking, with its footprint glowing on the ground, until you press
 * Place. Then it becomes a Wizard edit like any granted wish, for everybody.
 *
 * The ghost is drawn by its own Wizard layer, so it is exactly the thing
 * that will land, with its own copies of the materials made translucent (the
 * layer's material cache is shared with the real world and must not change).
 *
 * Steering is the camera: it goes the way you look, and tilting the view up
 * pushes it out to 40 m, down brings it in to a step past its own size. By default the
 * front faces you, so it always looks at whoever is placing it; the rotate
 * buttons turn it from there. State goes to `setPlacing` for the HUD.
 */
import * as THREE from "three";

import type { Thing } from "../../supabase/functions/vibe-wizard/spec.ts";
import { setPlacing, type Design, type Placing } from "@/build-mode/placement";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { createWizardLayer, thingBounds } from "./render";

export interface PlacerOpts {
  scene: THREE.Scene;
  camera: THREE.Camera;
  player: () => THREE.Vector3;
  groundAt: (x: number, z: number, nearY: number) => number;
  place: (design: Thing, token: string, at: [number, number, number], yaw: number, scale: number) => Promise<{ ok: boolean; error?: string }>;
  onPlaced?: (at: THREE.Vector3) => void;
}

export interface WorldPlacer {
  begin(design: Design): void;
  update(dt: number, now: number): void;
  active(): boolean;
  dispose(): void;
}

const DEG = Math.PI / 180;
const TEAL = new THREE.Color("#7cf0c8");
const MAX_REACH = 40;

export function createPlacer(opts: PlacerOpts): WorldPlacer {
  const root = new THREE.Group();
  root.name = "design-ghost";
  root.visible = false;
  opts.scene.add(root);

  let layer: ReturnType<typeof createWizardLayer> | null = null;
  let design: Design | null = null;
  let ghostMats: THREE.Material[] = [];
  let footprint: THREE.Group | null = null;
  let footMats: Array<THREE.Material & { opacity: number }> = [];
  let footGeos: THREE.BufferGeometry[] = [];
  let radius = 2;
  let dial = 1;
  let turn = 0;
  let yaw = 0;
  let snapped = false;
  let busy = false;
  let error: string | null = null;
  let done = false;
  let doneTimer = 0;
  const target = new THREE.Vector3();
  const dir = new THREE.Vector3();

  const clearGhost = () => {
    if (layer) {
      root.remove(layer.group);
      layer.dispose();
      layer = null;
    }
    ghostMats.forEach((m) => m.dispose());
    ghostMats = [];
    if (footprint) root.remove(footprint);
    footprint = null;
    footMats.forEach((m) => m.dispose());
    footGeos.forEach((g) => g.dispose());
    footMats = [];
    footGeos = [];
  };

  const end = () => {
    clearGhost();
    design = null;
    root.visible = false;
    busy = false;
    error = null;
    done = false;
    window.removeEventListener("keydown", onKey, true);
    setPlacing(null);
  };

  const publish = () => {
    if (!design) return;
    const p: Placing = {
      name: design.thing.name,
      scale: dial,
      yaw: Math.round(((turn % 360) + 360) % 360),
      busy,
      error,
      done,
      rotate: (deg) => {
        turn += deg;
        publish();
      },
      grow: (f) => grow(f),
      confirm: () => void confirm(),
      cancel: end,
    };
    setPlacing(p);
  };

  const confirm = async () => {
    if (!design || busy || done) return;
    busy = true;
    error = null;
    publish();
    const at: [number, number, number] = [root.position.x, root.position.y, root.position.z].map((n) => Math.round(n * 100) / 100) as [number, number, number];
    const res = await opts.place(design.thing, design.token, at, yaw / DEG, dial).catch(() => ({ ok: false, error: "It would not stay put. Try again?" }));
    if (!design) return;
    busy = false;
    if (!res.ok) {
      error = res.error ?? "It would not stay put. Try again?";
      publish();
      return;
    }
    // The real one grows in where the ghost was; the HUD cheers, then goes.
    opts.onPlaced?.(root.position.clone());
    done = true;
    clearGhost();
    root.visible = false;
    doneTimer = 1.8;
    publish();
  };

  function onKey(e: KeyboardEvent) {
    if (!design) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
    const k = e.key;
    let hit = true;
    if (k === "Enter") void confirm();
    else if (k === "Escape") end();
    else if (k === "[" || k === ",") (turn -= 15), publish();
    else if (k === "]" || k === ".") (turn += 15), publish();
    else if (k === "-" || k === "_") grow(1 / 1.15);
    else if (k === "=" || k === "+") grow(1.15);
    else hit = false;
    if (hit) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  function grow(f: number) {
    dial = Math.max(0.25, Math.min(4, Math.round(dial * f * 100) / 100));
    root.scale.setScalar(dial);
    publish();
  }

  const makeFootprint = (box: THREE.Box3, s: number) => {
    const g = new THREE.Group();
    const w = (box.max.x - box.min.x) * s + 0.6;
    const d = (box.max.z - box.min.z) * s + 0.6;
    const cx = ((box.min.x + box.max.x) / 2) * s;
    const cz = ((box.min.z + box.max.z) / 2) * s;
    const fillGeo = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    const fillMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.25, depthWrite: false });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.position.set(cx, 0.06, cz);
    fill.renderOrder = 5;
    // The edge: four flat strips, thick enough to read from a distance
    // (a LineLoop is one pixel wide on most GPUs).
    const t = 0.28;
    const strips = [
      [w + t, t, 0, -d / 2], [w + t, t, 0, d / 2], [t, d + t, -w / 2, 0], [t, d + t, w / 2, 0],
    ].map(([sw, sd, x, z]) => new THREE.PlaneGeometry(sw, sd).rotateX(-Math.PI / 2).translate(x, 0, z));
    const lineGeo = mergeGeometries(strips, false) ?? strips[0];
    strips.forEach((g) => g !== lineGeo && g.dispose());
    const lineMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
    const line = new THREE.Mesh(lineGeo, lineMat);
    line.position.set(cx, 0.08, cz);
    line.renderOrder = 6;
    // A tall soft beam so it can be found from across the island.
    const beamGeo = new THREE.CylinderGeometry(0.12, 0.12, 30, 8, 1, true).translate(0, 15, 0);
    const beamMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(cx, 0, cz);
    // An arrow on the ground at the front, so "which way does it face" is obvious.
    const arrowGeo = new THREE.ConeGeometry(0.45, 0.9, 3).rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.9, depthTest: false });
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.position.set(cx, 0.15, cz + d / 2 + 0.7);
    arrow.renderOrder = 6;
    g.add(fill, line, beam, arrow);
    footMats = [fillMat, lineMat, beamMat, arrowMat];
    footGeos = [fillGeo, lineGeo, beamGeo, arrowGeo];
    return g;
  };

  const api: WorldPlacer = {
    begin(d) {
      clearGhost();
      design = d;
      dial = 1;
      turn = 0;
      busy = false;
      error = null;
      done = false;
      snapped = false;
      const thing: Thing = { ...d.thing, id: "ghost", at: [0, 0, 0], yaw: 0, by: undefined };
      layer = createWizardLayer({ cullDistance: 1e6 });
      layer.setState({ things: new Map([[thing.id, thing]]) });
      const swapped = new Map<THREE.Material, THREE.Material>();
      layer.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const src = mesh.material as THREE.Material;
        let m = swapped.get(src);
        if (!m) {
          m = src.clone();
          m.transparent = true;
          (m as THREE.MeshStandardMaterial).opacity = Math.min(0.72, (src as THREE.MeshStandardMaterial).opacity ?? 1);
          m.depthWrite = false;
          const std = m as THREE.MeshStandardMaterial;
          if (std.emissive) {
            std.emissive = std.emissive.clone().lerp(TEAL, 0.35);
            std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, 0.35);
          }
          swapped.set(src, m);
          ghostMats.push(m);
        }
        mesh.material = m;
        mesh.castShadow = false;
      });
      root.add(layer.group);
      const box = thingBounds(thing);
      const s = thing.scale ?? 1;
      radius = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.5 * s;
      footprint = makeFootprint(box, s);
      root.add(footprint);
      root.scale.setScalar(1);
      root.visible = true;
      window.addEventListener("keydown", onKey, true);
      publish();
    },
    update(dt, now) {
      if (doneTimer > 0) {
        doneTimer -= dt;
        if (doneTimer <= 0) end();
        return;
      }
      if (!design || !layer) return;
      const me = opts.player();
      opts.camera.getWorldDirection(dir);
      // The camera orbits the player, so its ray mostly lands on the player.
      // Steer by heading instead: it goes the way you look, and tilting the
      // view up pushes it further out (down brings it closer).
      const minD = radius * dial + 3.5;
      const maxD = Math.max(minD + 4, MAX_REACH);
      const tilt = THREE.MathUtils.clamp((-dir.y - 0.15) / 0.4, 0, 1);
      const want = minD + (maxD - minD) * (1 - tilt) * (1 - tilt);
      const h = Math.hypot(dir.x, dir.z) || 1;
      const tx = me.x + (dir.x / h) * want;
      const tz = me.z + (dir.z / h) * want;
      target.set(tx, opts.groundAt(tx, tz, me.y), tz);
      if (!snapped) {
        root.position.copy(target);
        snapped = true;
      } else root.position.lerp(target, 1 - Math.exp(-dt * 10));
      // Front (+z) faces the player, then the player's own turn on top.
      const face = Math.atan2(me.x - root.position.x, me.z - root.position.z);
      yaw = face + turn * DEG;
      root.rotation.y = yaw;
      const pulse = 0.5 + Math.sin(now / 260) * 0.5;
      if (footMats[0]) footMats[0].opacity = 0.18 + pulse * 0.16;
      if (footMats[2]) footMats[2].opacity = 0.15 + pulse * 0.15;
      layer.update(dt, now);
    },
    active: () => !!design || doneTimer > 0,
    dispose() {
      end();
      opts.scene.remove(root);
    },
  };

  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__placer = {
      begin: (d: Design) => api.begin(d),
      active: () => api.active(),
      where: () => ({ at: root.position.toArray(), yaw: yaw / DEG, scale: dial }),
    };
  }
  return api;
}
