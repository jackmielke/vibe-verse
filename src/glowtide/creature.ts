/**
 * Glowtide: the orca and the dolphin, built from code. One merged mesh with
 * vertex colours (the orca's white belly, eye patch and grey saddle), a
 * fluke beat in the vertex shader and a neon rim so the body reads at night
 * and under the water. Faces +z.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MountKey } from "./physics";

export interface Creature {
  group: THREE.Group;
  /** Where the rider's feet go: on the back, just ahead of the dorsal fin. */
  saddle: THREE.Object3D;
  /** Where the wake comes off, in the group's space. */
  tailZ: number;
  update(t: number, beat: number, rim: number): void;
  dispose(): void;
}

interface Spec {
  length: number;
  girth: number;
  top: THREE.Color;
  belly: THREE.Color;
  patch: boolean;
  fin: number;
  finSweep: number;
  rim: THREE.Color;
}

const SPECS: Record<MountKey, Spec> = {
  orca: { length: 8, girth: 1.0, top: new THREE.Color(0.018, 0.02, 0.03), belly: new THREE.Color(0.92, 0.95, 1), patch: true, fin: 1.75, finSweep: 0.25, rim: new THREE.Color("#2ff3ff") },
  dolphin: { length: 5.6, girth: 0.62, top: new THREE.Color(0.2, 0.26, 0.34), belly: new THREE.Color(0.78, 0.84, 0.9), patch: false, fin: 0.7, finSweep: 0.75, rim: new THREE.Color("#ff5cf0") },
};

/** Radius along the body, u = 0 at the tail and 1 at the nose. */
function profile(u: number, beak: boolean): number {
  const a = 1.15;
  const b = beak ? 0.9 : 0.62;
  const peak = Math.pow(a / (a + b), a) * Math.pow(b / (a + b), b);
  let r = (Math.pow(u, a) * Math.pow(1 - u, b)) / peak;
  if (beak && u > 0.9) r = Math.max(r, 0.18 * (1 - (u - 0.9) / 0.1) + 0.04);
  return Math.max(r, 0.03);
}

function paint(geo: THREE.BufferGeometry, c: THREE.Color) {
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
}

function body(spec: Spec, beak: boolean): THREE.BufferGeometry {
  const L = spec.length;
  const R = spec.girth;
  const NU = 56;
  const NV = 28;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const grey = new THREE.Color(0.32, 0.36, 0.42);
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    const r = R * profile(u, beak);
    const z = (u - 0.5) * L;
    // The tail stock is tall and thin; the head sits a touch low.
    const wx = u < 0.3 ? 0.5 + 0.36 * (u / 0.3) : 0.86;
    const cy = u > 0.85 ? -0.08 * R * (u - 0.85) / 0.15 : 0;
    for (let j = 0; j <= NV; j++) {
      const th = (j / NV) * Math.PI * 2;
      const s = Math.sin(th);
      const k = Math.cos(th);
      const flat = s < 0 ? 0.86 : 1;
      pos.push(k * r * wx, cy + s * r * flat, z);
      c.copy(spec.top);
      if (spec.patch) {
        const jag = 0.08 * Math.sin(u * 40);
        if (s < -0.3 + jag && u > 0.16 && u < 0.96) c.copy(spec.belly);
        if (u > 0.9 && s < 0.15) c.copy(spec.belly);
        if (u > 0.7 && u < 0.82 && s > 0.02 && s < 0.5 && Math.abs(k) > 0.55) {
          const e = (u - 0.76) / 0.06;
          const f = (s - 0.26) / 0.24;
          if (e * e + f * f < 1) c.copy(spec.belly);
        }
        if (u > 0.4 && u < 0.56 && s > 0.75) c.copy(grey);
      } else if (s < -0.15 + 0.1 * Math.sin(u * 9)) c.copy(spec.belly);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function fin(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.4, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function buildCreature(kind: MountKey): Creature {
  const spec = SPECS[kind];
  const L = spec.length;
  const R = spec.girth;
  const beak = kind === "dolphin";
  const parts: THREE.BufferGeometry[] = [body(spec, beak)];

  // Dorsal fin, in the (z, y) plane, swept back.
  {
    const h = spec.fin;
    const base = h * (kind === "orca" ? 0.62 : 1.1);
    const s = new THREE.Shape();
    s.moveTo(-base * 0.5, 0);
    s.quadraticCurveTo(-base * 0.1 + spec.finSweep * h * 0.3, h * 0.6, -spec.finSweep * h, h);
    s.quadraticCurveTo(base * 0.05, h * 0.55, base * 0.5, 0);
    s.lineTo(-base * 0.5, 0);
    const g = fin(s, 0.1 * R + 0.04);
    g.rotateY(-Math.PI / 2);
    const u = 0.52;
    g.translate(0, R * profile(u, beak) * 0.92, (u - 0.5) * L);
    parts.push(paint(g, spec.top));
  }
  // Pectoral paddles.
  for (const side of [-1, 1]) {
    const s = new THREE.Shape();
    const len = R * (kind === "orca" ? 1.05 : 0.8);
    s.absellipse(0, 0, len * 0.5, len * (kind === "orca" ? 0.3 : 0.18), 0, Math.PI * 2, false, 0);
    const g = fin(s, 0.06 * R + 0.03);
    g.translate(len * 0.5, 0, 0);
    g.rotateX(Math.PI / 2);
    g.rotateY(side < 0 ? Math.PI + 0.5 : -0.5);
    g.rotateZ(side * -0.25);
    const u = 0.74;
    g.translate(side * R * profile(u, beak) * 0.72, -R * 0.42, (u - 0.5) * L);
    parts.push(paint(g, spec.top));
  }
  // Flukes, flat.
  {
    const w = R * (kind === "orca" ? 1.5 : 1.25);
    const s = new THREE.Shape();
    s.moveTo(0, 0.1 * w);
    s.quadraticCurveTo(w * 0.6, 0.05 * w, w * 1.05, -0.55 * w);
    s.quadraticCurveTo(w * 0.55, -0.35 * w, 0, -0.22 * w);
    s.quadraticCurveTo(-w * 0.55, -0.35 * w, -w * 1.05, -0.55 * w);
    s.quadraticCurveTo(-w * 0.6, 0.05 * w, 0, 0.1 * w);
    const g = fin(s, 0.08 * R + 0.03);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI);
    g.translate(0, 0, -L * 0.5 + 0.05 * L);
    parts.push(paint(g, spec.top));
  }
  // Eyes: a dark bead each side.
  for (const side of [-1, 1]) {
    const g = new THREE.SphereGeometry(0.06 * R + 0.03, 8, 6).toNonIndexed();
    const u = 0.83;
    g.translate(side * R * profile(u, beak) * 0.8, R * 0.05, (u - 0.5) * L);
    parts.push(paint(g, new THREE.Color(0.01, 0.01, 0.015)));
  }

  for (const p of parts) if (p.attributes.uv) p.deleteAttribute("uv");
  const geo = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  geo.computeBoundingSphere();

  const uniforms = {
    uTime: { value: 0 },
    uBeat: { value: 1 },
    uRim: { value: spec.rim.clone() },
    uRimK: { value: 1 },
    uLen: { value: L },
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.26, metalness: 0.05 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uBeat;\nuniform float uLen;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          float z0 = 0.08 * uLen;
          float a = clamp((z0 - position.z) / (uLen * 0.58), 0.0, 1.0);
          transformed.y += sin(uTime * 5.2 - position.z * 0.55) * a * a * 0.42 * uBeat * (uLen / 8.0);
          float b = clamp((position.z + 0.1 * uLen) / (uLen * 0.6), 0.0, 1.0);
          transformed.y += sin(uTime * 5.2 + 1.2) * b * 0.04 * uBeat;
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRim;\nuniform float uRimK;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          float fr = 1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
          totalEmissiveRadiance += uRim * pow(fr, 3.0) * 0.8 * uRimK;
          totalEmissiveRadiance += vColor.rgb * vColor.rgb * 0.16;
        }`,
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const group = new THREE.Group();
  group.add(mesh);
  const saddle = new THREE.Object3D();
  const su = kind === "orca" ? 0.67 : 0.66;
  saddle.position.set(0, R * profile(su, beak) * 0.9, (su - 0.5) * L);
  group.add(saddle);

  return {
    group,
    saddle,
    tailZ: -L * 0.5,
    update(t, beat, rim) {
      uniforms.uTime.value = t;
      uniforms.uBeat.value = beat;
      uniforms.uRimK.value = rim;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
