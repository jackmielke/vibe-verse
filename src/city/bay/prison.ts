/**
 * The Rock: the old prison, out in the bay on an island of its own.
 *
 * It used to sit at the far end of the Vibe Gate Bridge, which is the wrong
 * way round for anybody who knows the real bay, so it moved north into open
 * water and the bridge now lands on Penguin Point. Nothing connects it to the
 * shore: you come by the Vibe Ferry (or swim, or fly), which is the point of
 * an island prison.
 *
 * A long white cellhouse with barred windows that glow at night and a roof
 * you can climb to, a lighthouse sweeping the water, a water tower, a guard
 * tower with a searchlight, a fence line and a dock.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { beam, canvas, merge, signTexture, tex } from "../landmarks/common";
import { buildDock, buildIslet } from "./islet";

export const PRISON_X = -340;
export const PRISON_Z = -300;
export const PRISON_TOP = 4.2;
export const PRISON_R = 34;

export interface Prison {
  /** Where "take me to the Rock" lands you: on the plateau by the cellhouse. */
  spot: THREE.Vector3;
  /** Where the ferry ties up: the dock's outer end, and the way out from it. */
  dock: { end: THREE.Vector3; out: THREE.Vector3 };
  setDay(day: boolean): void;
  update(dt: number, t: number): void;
}

export function buildPrison(o: {
  group: THREE.Group;
  boxes: WorldBox[];
  keep: <T extends { dispose(): void }>(t: T) => T;
  concrete: THREE.Material;
  wood: THREE.Material;
}): Prison {
  const { group, boxes, keep, concrete } = o;
  const X = PRISON_X;
  const Z = PRISON_Z;
  const TOP = PRISON_TOP;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const rockMat = keep(new THREE.MeshStandardMaterial({ color: 0x766c61, roughness: 1, flatShading: true }));
  const grassMat = keep(new THREE.MeshStandardMaterial({ color: 0x5a7a48, roughness: 1 }));
  markLawn(grassMat, { tint: "#6a8a52" });
  buildIslet({ group, boxes, keep, x: X, z: Z, top: TOP, r: PRISON_R, cliff: rockMat, cap: grassMat, seed: 2.7 });

  // ---- Cellhouse ----------------------------------------------------------
  const cellX = X - 3;
  const cellZ = Z - 4;
  const cellW = 36;
  const cellD = 13;
  const cellH = 10;
  const { c, x } = canvas(512, 128);
  x.fillStyle = "#ebe6da";
  x.fillRect(0, 0, 512, 128);
  // Weathering streaks under the windows.
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(90,80,70,${0.04 + Math.random() * 0.05})`;
    x.fillRect(Math.random() * 512, 0, 2 + Math.random() * 6, 128);
  }
  x.fillStyle = "#c9c2b3";
  x.fillRect(0, 118, 512, 10);
  for (let i = 0; i < 14; i++) {
    for (const row of [22, 70]) {
      x.fillStyle = "#23262c";
      x.fillRect(14 + i * 36, row, 20, 32);
      x.fillStyle = "#9aa0a6";
      for (let b = 0; b < 4; b++) x.fillRect(16 + i * 36 + b * 5.5, row, 1.6, 32);
    }
  }
  const wallTex = keep(tex(c));
  // Glow map: only the window panes, so night lights the windows and not the wall.
  const glow = canvas(512, 128);
  glow.x.fillStyle = "#000";
  glow.x.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 14; i++) {
    for (const row of [22, 70]) {
      if ((i * 7 + row) % 5 === 0) continue; // some cells are dark
      glow.x.fillStyle = "#ffcf7a";
      glow.x.fillRect(14 + i * 36, row, 20, 32);
    }
  }
  const glowTex = keep(tex(glow.c));
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85, emissive: 0xffffff, emissiveMap: glowTex, emissiveIntensity: 0 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x8e8a82, roughness: 0.95 }));
  const body = new THREE.Mesh(keep(new THREE.BoxGeometry(cellW, cellH, cellD)), [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  body.position.set(cellX, TOP + cellH / 2, cellZ);
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  boxes.push({ minX: cellX - cellW / 2, maxX: cellX + cellW / 2, minZ: cellZ - cellD / 2, maxZ: cellZ + cellD / 2, base: TOP, height: TOP + cellH });
  // Parapet, roof vents and a cornice line so the roof reads from the air.
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      parts.push(new THREE.BoxGeometry(cellW + 0.6, 0.7, 0.4).translate(cellX, TOP + cellH + 0.35, cellZ + s * (cellD / 2 + 0.05)));
      parts.push(new THREE.BoxGeometry(0.4, 0.7, cellD + 0.6).translate(cellX + s * (cellW / 2 + 0.05), TOP + cellH + 0.35, cellZ));
      parts.push(new THREE.BoxGeometry(cellW + 0.4, 0.3, 0.3).translate(cellX, TOP + cellH - 0.6, cellZ + s * (cellD / 2 + 0.1)));
    }
    for (let i = -2; i <= 2; i++) parts.push(new THREE.BoxGeometry(1.6, 1.2, 1.6).translate(cellX + i * 6.5, TOP + cellH + 0.6, cellZ));
    const m = new THREE.Mesh(keep(merge(parts)), concrete);
    m.castShadow = true;
    group.add(m);
  }
  // Signs on the two faces you see from the water.
  {
    const st = keep(signTexture([{ text: "THE ROCK", size: 120, color: "#2a2d33" }, { text: "VIBE CITY PENITENTIARY", size: 46, color: "#5a1e18" }], "#efe9da", 1024, 256));
    const sm = keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
    const sg = keep(new THREE.PlaneGeometry(12, 3));
    const a = new THREE.Mesh(sg, sm);
    a.position.set(cellX + cellW / 2 + 0.06, TOP + cellH - 2.4, cellZ);
    a.rotation.y = Math.PI / 2;
    const b = new THREE.Mesh(sg, sm);
    b.position.set(cellX + 6, TOP + cellH - 2.4, cellZ + cellD / 2 + 0.06);
    group.add(a, b);
  }
  // Steps up to the roof at the east end, for the view.
  for (let i = 0; i < 16; i++) {
    const top = TOP + ((i + 1) * cellH) / 16;
    const x1 = cellX + cellW / 2 + 1 + (16 - i) * 0.9;
    const g = new THREE.BoxGeometry(0.9, 0.25, 2.4);
    g.translate(x1 - 0.45, top - 0.125, cellZ + cellD / 2 + 1.4);
    group.add(new THREE.Mesh(keep(g), concrete));
    boxes.push({ minX: x1 - 0.9, maxX: x1, minZ: cellZ + cellD / 2 + 0.2, maxZ: cellZ + cellD / 2 + 2.6, base: top - 0.3, height: top });
  }
  boxes.push({ minX: cellX + cellW / 2 - 2, maxX: cellX + cellW / 2 + 1.9, minZ: cellZ + cellD / 2 - 0.5, maxZ: cellZ + cellD / 2 + 2.6, base: TOP + cellH - 0.4, height: TOP + cellH });

  // ---- Water tower ----------------------------------------------------------
  {
    const tx = X + 18;
    const tz = Z - 16;
    const legs: THREE.BufferGeometry[] = [];
    for (const [dx, dz] of [[-2.2, -2.2], [2.2, -2.2], [2.2, 2.2], [-2.2, 2.2]]) {
      legs.push(beam(V(tx + dx * 1.2, TOP, tz + dz * 1.2), V(tx + dx, TOP + 13, tz + dz), 0.2));
    }
    legs.push(beam(V(tx - 2.6, TOP + 6, tz - 2.6), V(tx + 2.6, TOP + 9, tz + 2.6), 0.08));
    legs.push(beam(V(tx + 2.6, TOP + 6, tz - 2.6), V(tx - 2.6, TOP + 9, tz + 2.6), 0.08));
    legs.push(new THREE.CylinderGeometry(3.3, 3.3, 5, 16).translate(tx, TOP + 15.5, tz));
    legs.push(new THREE.ConeGeometry(3.6, 1.7, 16).translate(tx, TOP + 18.8, tz));
    const m = new THREE.Mesh(keep(merge(legs)), keep(new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 0.8 })));
    m.castShadow = true;
    group.add(m);
    boxes.push({ minX: tx - 3.3, maxX: tx + 3.3, minZ: tz - 3.3, maxZ: tz + 3.3, base: TOP + 13, height: TOP + 18 });
  }

  // ---- Lighthouse, and its beam ------------------------------------------------
  const lhX = X - 20;
  const lhZ = Z + 14;
  const lhTop = TOP + 22;
  const beamGroup = new THREE.Group();
  const lensMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 0.3 }));
  const beamMat = keep(new THREE.MeshBasicMaterial({ color: 0xfff1c0, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  {
    const white = keep(new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.7 }));
    const tower = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.6, 2.5, 20, 12).translate(lhX, TOP + 10, lhZ)), white);
    tower.castShadow = true;
    group.add(tower);
    const gallery = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 14).translate(lhX, lhTop - 1.4, lhZ)), keep(new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.6 })));
    group.add(gallery);
    group.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 12).translate(lhX, lhTop, lhZ)), lensMat));
    group.add(new THREE.Mesh(keep(new THREE.ConeGeometry(1.9, 1.7, 12).translate(lhX, lhTop + 1.95, lhZ)), gallery.material as THREE.Material));
    boxes.push({ minX: lhX - 2, maxX: lhX + 2, minZ: lhZ - 2, maxZ: lhZ + 2, base: TOP, height: TOP + 20 });
    const cone = new THREE.ConeGeometry(14, 160, 20, 1, true);
    const uv = cone.attributes.uv as THREE.BufferAttribute;
    const col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) col.fill(Math.pow(uv.getY(i), 2.2), i * 3, i * 3 + 3);
    cone.setAttribute("color", new THREE.BufferAttribute(col, 3));
    cone.translate(0, -80, 0);
    cone.rotateZ(Math.PI / 2);
    const a = new THREE.Mesh(keep(cone), beamMat);
    const b = new THREE.Mesh(cone, beamMat);
    b.rotation.y = Math.PI;
    beamGroup.add(a, b);
    beamGroup.position.set(lhX, lhTop, lhZ);
    beamGroup.visible = false;
    group.add(beamGroup);
  }

  // ---- Guard tower with a searchlight -------------------------------------------
  const gtX = X + 20;
  const gtZ = Z + 16;
  const searchGroup = new THREE.Group();
  const searchMat = keep(new THREE.MeshBasicMaterial({ color: 0xdff2ff, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  {
    const parts: THREE.BufferGeometry[] = [];
    for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) parts.push(beam(V(gtX + dx, TOP, gtZ + dz), V(gtX + dx * 0.8, TOP + 8, gtZ + dz * 0.8), 0.14));
    parts.push(new THREE.BoxGeometry(3.2, 0.3, 3.2).translate(gtX, TOP + 8, gtZ));
    parts.push(new THREE.BoxGeometry(3.2, 1.0, 0.15).translate(gtX, TOP + 8.6, gtZ - 1.55));
    parts.push(new THREE.BoxGeometry(3.2, 1.0, 0.15).translate(gtX, TOP + 8.6, gtZ + 1.55));
    parts.push(new THREE.BoxGeometry(0.15, 1.0, 3.2).translate(gtX - 1.55, TOP + 8.6, gtZ));
    parts.push(new THREE.BoxGeometry(0.15, 1.0, 3.2).translate(gtX + 1.55, TOP + 8.6, gtZ));
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) parts.push(new THREE.BoxGeometry(0.12, 2.2, 0.12).translate(gtX + dx, TOP + 9.6, gtZ + dz));
    parts.push(new THREE.ConeGeometry(2.6, 1.3, 4).rotateY(Math.PI / 4).translate(gtX, TOP + 11.3, gtZ));
    const m = new THREE.Mesh(keep(merge(parts)), o.wood);
    m.castShadow = true;
    group.add(m);
    const cone = new THREE.ConeGeometry(4, 46, 16, 1, true);
    const uv = cone.attributes.uv as THREE.BufferAttribute;
    const col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) col.fill(Math.pow(uv.getY(i), 1.8), i * 3, i * 3 + 3);
    cone.setAttribute("color", new THREE.BufferAttribute(col, 3));
    cone.translate(0, -23, 0);
    cone.rotateX(-Math.PI / 2 + 0.38);
    searchGroup.add(new THREE.Mesh(keep(cone), searchMat));
    searchGroup.position.set(gtX, TOP + 9.4, gtZ);
    searchGroup.visible = false;
    group.add(searchGroup);
  }

  // ---- Fence line along the south rim, and a few cypresses -------------------------
  {
    const posts: THREE.BufferGeometry[] = [];
    const wire: THREE.BufferGeometry[] = [];
    const r = PRISON_R - 3;
    for (let a = 0.35; a < Math.PI - 0.35; a += 0.12) {
      const px = X + Math.cos(a) * r;
      const pz = Z + Math.sin(a) * r;
      posts.push(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5).translate(px, TOP + 1.2, pz));
      const a2 = a + 0.12;
      if (a2 < Math.PI - 0.35) {
        for (const h of [0.6, 1.4, 2.2]) wire.push(beam(V(px, TOP + h, pz), V(X + Math.cos(a2) * r, TOP + h, Z + Math.sin(a2) * r), 0.02, 3));
      }
    }
    group.add(new THREE.Mesh(keep(merge([...posts, ...wire])), keep(new THREE.MeshStandardMaterial({ color: 0x5b6067, roughness: 0.6, metalness: 0.4 }))));
    const leaf = keep(new THREE.MeshStandardMaterial({ color: 0x2f4a2c, roughness: 1 }));
    const trees: THREE.BufferGeometry[] = [];
    for (const [dx, dz, h] of [[-26, -6, 7], [-24, -14, 5.5], [8, 22, 6], [-6, 20, 6.5], [26, -2, 5]] as const) {
      trees.push(new THREE.ConeGeometry(1.1, h, 7).translate(X + dx, TOP + h / 2 + 0.6, Z + dz));
    }
    const tm = new THREE.Mesh(keep(merge(trees)), leaf);
    tm.castShadow = true;
    group.add(tm);
  }

  const dock = buildDock({ group, boxes, keep, x: X + 8, z: Z, top: TOP, r: PRISON_R, side: 1, wood: o.wood, stone: concrete });

  return {
    spot: new THREE.Vector3(X + 14, TOP + 0.2, Z + 6),
    dock,
    setDay(d) {
      lensMat.emissiveIntensity = d ? 0.3 : 3;
      wallMat.emissiveIntensity = d ? 0 : 0.9;
      beamGroup.visible = !d;
      beamMat.opacity = d ? 0 : 0.35;
      searchGroup.visible = !d;
      searchMat.opacity = d ? 0 : 0.28;
    },
    update(_dt, t) {
      if (beamGroup.visible) beamGroup.rotation.y = t * 0.6;
      if (searchGroup.visible) searchGroup.rotation.y = Math.sin(t * 0.35) * 1.4 + 2.4;
    },
  };
}
