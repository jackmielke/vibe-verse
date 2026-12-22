/**
 * The animals' bodies: procedural, low-poly, one draw call each.
 *
 * A body is a tube of elliptical rings along +z (nose at +L/2, tail at -L/2)
 * with a flattened, paler belly, plus fins as flat triangles. Every vertex
 * carries `aBack`, 0 at the nose and 1 at the tail tip, which is all the
 * vertex shader needs to swim it: the back half sways, more toward the tail,
 * up and down for a whale or a dolphin and side to side for a shark. That one
 * difference is the first thing anybody who has watched either would notice.
 */
import * as THREE from "three";

type V3 = [number, number, number];

export interface Fin {
  /** Corners in body fractions: x and y as a fraction of L, t from nose (0) to tail (1). */
  pts: V3[];
  color: string;
}

export interface BodySpec {
  L: number;
  /** Radius (fraction of L) at t in [0, 1] from nose to tail. */
  radius(t: number): number;
  /** Width and height multipliers on the radius. */
  wx: number;
  hy: number;
  /** How far the belly is flattened, 0..1. */
  flat?: number;
  top: string;
  belly: string;
  /** Where the pale belly starts, as the ring's normalised height (-1..1). */
  line?: number;
  fins: Fin[];
  rings?: number;
  sides?: number;
}

/** Profile helper: a blunt nose rising to `peak` at `at`, tapering to `tail`. */
export function torpedo(peak: number, at: number, tail: number, nose = 0.35) {
  return (t: number) => {
    if (t < at) {
      const k = t / at;
      return peak * Math.pow(Math.sin((k * Math.PI) / 2), nose);
    }
    const k = (t - at) / (1 - at);
    return peak + (tail - peak) * Math.pow(k, 1.25);
  };
}

export function buildBody(spec: BodySpec): THREE.BufferGeometry {
  const { L, wx, hy } = spec;
  const rings = spec.rings ?? 22;
  const sides = spec.sides ?? 12;
  const flat = spec.flat ?? 0.35;
  const line = spec.line ?? -0.15;
  const top = new THREE.Color(spec.top);
  const belly = new THREE.Color(spec.belly);
  const pos: number[] = [];
  const col: number[] = [];
  const back: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const push = (x: number, y: number, z: number, cc: THREE.Color, b: number) => {
    pos.push(x, y, z);
    col.push(cc.r, cc.g, cc.b);
    back.push(b);
  };
  // Nose tip.
  push(0, 0, L / 2, top, 0);
  for (let r = 1; r <= rings; r++) {
    const t = r / rings;
    const rad = spec.radius(t) * L;
    const z = L / 2 - t * L;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      const y = ny < 0 ? ny * (1 - flat) : ny;
      const k = THREE.MathUtils.smoothstep(ny, line - 0.18, line + 0.18);
      c.copy(belly).lerp(top, k);
      push(nx * rad * wx, y * rad * hy, z, c, t);
    }
  }
  for (let s = 0; s < sides; s++) idx.push(0, 1 + ((s + 1) % sides), 1 + s);
  for (let r = 0; r < rings - 1; r++) {
    const a0 = 1 + r * sides;
    const b0 = a0 + sides;
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      idx.push(a0 + s, a0 + s1, b0 + s);
      idx.push(a0 + s1, b0 + s1, b0 + s);
    }
  }
  // Fins: flat, double-sided, own vertices so their normals stay crisp.
  for (const fin of spec.fins) {
    const fc = new THREE.Color(fin.color);
    const base = pos.length / 3;
    for (const [fx, fy, ft] of fin.pts) push(fx * L, fy * L, L / 2 - ft * L, fc, ft);
    for (let i = 1; i < fin.pts.length - 1; i++) idx.push(base, base + i, base + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aBack", new THREE.Float32BufferAttribute(back, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export interface SwimUniforms {
  uPhase: { value: number };
  uAmp: { value: number };
  uWave: { value: number };
  uVert: { value: number };
  uSpots: { value: number };
  uSpotScale: { value: THREE.Vector2 };
}

/**
 * Lambert with vertex colours, plus the swim and an optional spot pattern.
 * `instanced` adds a per-instance phase so a pod does not beat in unison.
 */
export function swimMaterial(o: { vertical: boolean; spots?: number; spotScale?: [number, number]; instanced?: boolean }) {
  const u: SwimUniforms = {
    uPhase: { value: 0 },
    uAmp: { value: 0 },
    uWave: { value: 4.5 },
    uVert: { value: o.vertical ? 1 : 0 },
    uSpots: { value: o.spots ?? 0 },
    uSpotScale: { value: new THREE.Vector2(...(o.spotScale ?? [3, 28])) },
  };
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uPhase;
        uniform float uAmp;
        uniform float uWave;
        uniform float uVert;
        attribute float aBack;
        ${o.instanced ? "attribute float aPhase;" : ""}
        varying vec3 vSL;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSL = position;
        float swW = smoothstep(0.28, 1.0, aBack);
        float swS = sin(uPhase${o.instanced ? " + aPhase" : ""} - aBack * uWave) * uAmp * swW * swW;
        transformed.x += swS * (1.0 - uVert);
        transformed.y += swS * uVert;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uSpots;
        uniform vec2 uSpotScale;
        varying vec3 vSL;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (uSpots > 0.0) {
          // Pale spots on the back: a jittered grid round the body.
          float ang = atan(vSL.y, vSL.x);
          vec2 g = vec2(ang * uSpotScale.x, vSL.z * uSpotScale.y);
          vec2 cell = floor(g);
          float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          vec2 f = fract(g) - 0.5 + (vec2(h, fract(h * 7.13)) - 0.5) * 0.45;
          float spot = 1.0 - smoothstep(0.13, 0.2, length(f));
          spot *= smoothstep(-0.05, 0.25, vSL.y / max(0.001, length(vSL.xy)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.9), spot * uSpots);
        }`,
      );
  };
  return { material: m, uniforms: u };
}

// ---- The cast ------------------------------------------------------------

const tri = (a: V3, b: V3, c: V3, color: string): Fin => ({ pts: [a, b, c], color });
const quad = (a: V3, b: V3, c: V3, d: V3, color: string): Fin => ({ pts: [a, b, c, d], color });
/** A fin and its mirror across the body's centre line. */
const pair = (pts: V3[], color: string): Fin[] => [
  { pts, color },
  { pts: pts.map(([x, y, t]) => [-x, y, t] as V3).reverse(), color },
];

/** Blue whale: long, slender, mottled blue-grey, tiny dorsal far back. 25 m. */
export function blueWhale(): BodySpec {
  const fin = "#566b7d";
  return {
    L: 25,
    radius: torpedo(0.068, 0.28, 0.012, 0.45),
    wx: 1.05,
    hy: 0.82,
    flat: 0.3,
    top: "#5d7487",
    belly: "#9fb0bd",
    line: -0.45,
    rings: 26,
    fins: [
      tri([0, 0.045, 0.7], [0, 0.068, 0.76], [0, 0.04, 0.79], fin),
      ...pair([[0.06, -0.03, 0.27], [0.15, -0.06, 0.37], [0.055, -0.035, 0.33]], fin),
      ...pair([[0.005, 0, 0.93], [0.11, 0.004, 1.02], [0.09, 0, 1.03], [0.005, 0, 0.995]], fin),
    ],
  };
}

/** Humpback: stocky, black over white, very long white pectorals. 14 m. */
export function humpback(): BodySpec {
  return {
    L: 14,
    radius: torpedo(0.1, 0.3, 0.016, 0.5),
    wx: 1.05,
    hy: 0.85,
    flat: 0.25,
    top: "#22262c",
    belly: "#c9ccd0",
    line: -0.55,
    fins: [
      quad([0, 0.07, 0.6], [0, 0.1, 0.65], [0, 0.098, 0.68], [0, 0.06, 0.7], "#22262c"),
      ...pair([[0.085, -0.035, 0.24], [0.33, -0.12, 0.42], [0.31, -0.13, 0.45], [0.075, -0.045, 0.34]], "#dfe2e4"),
      ...pair([[0.008, 0, 0.92], [0.17, 0.006, 1.02], [0.14, 0, 1.05], [0.008, 0, 0.995]], "#2a2e34"),
    ],
  };
}

/** Whale shark: broad flat head, dark blue-grey, pale spots. 12 m. */
export function whaleShark(): BodySpec {
  const fin = "#3b4c5c";
  return {
    L: 12,
    radius: (t) => (t < 0.08 ? 0.085 * Math.pow(t / 0.08, 0.3) : t < 0.35 ? 0.085 + 0.012 * Math.sin(((t - 0.08) / 0.27) * Math.PI) : 0.085 - 0.07 * Math.pow((t - 0.35) / 0.65, 1.1)),
    wx: 1.25,
    hy: 0.72,
    flat: 0.45,
    top: "#3e5264",
    belly: "#d5dadc",
    line: -0.3,
    fins: [
      tri([0, 0.055, 0.42], [0, 0.155, 0.56], [0, 0.05, 0.6], fin),
      tri([0, 0.035, 0.68], [0, 0.07, 0.74], [0, 0.03, 0.76], fin),
      ...pair([[0.1, -0.03, 0.22], [0.27, -0.1, 0.36], [0.24, -0.1, 0.4], [0.09, -0.035, 0.34]], fin),
      // The tail stands up: a tall upper lobe, a short lower one.
      quad([0, 0.01, 0.9], [0, 0.2, 1.05], [0, 0.17, 1.08], [0, 0, 0.99], fin),
      tri([0, -0.005, 0.92], [0, -0.1, 1.0], [0, 0, 0.99], fin),
    ],
  };
}

/** Great white: pointed snout, grey back, crisp white belly, tall dorsal. 5 m. */
export function greatWhite(): BodySpec {
  const fin = "#5f6870";
  return {
    L: 5,
    radius: torpedo(0.11, 0.38, 0.018, 0.55),
    wx: 0.95,
    hy: 1.0,
    flat: 0.2,
    top: "#6a737b",
    belly: "#eceeed",
    line: -0.05,
    fins: [
      tri([0, 0.09, 0.36], [0, 0.24, 0.47], [0, 0.085, 0.53], fin),
      ...pair([[0.08, -0.05, 0.3], [0.27, -0.16, 0.44], [0.075, -0.06, 0.42]], fin),
      quad([0, 0.015, 0.9], [0, 0.2, 1.04], [0, 0.17, 1.06], [0, 0, 0.99], fin),
      tri([0, -0.01, 0.92], [0, -0.17, 1.03], [0, 0, 0.99], fin),
    ],
  };
}

/** Bottlenose dolphin: beak, curved dorsal, grey with a paler flank. 2.6 m. */
export function dolphin(): BodySpec {
  const fin = "#5b6872";
  return {
    L: 2.6,
    radius: (t) => (t < 0.08 ? 0.035 + 0.02 * (t / 0.08) : t < 0.14 ? 0.055 + 0.045 * ((t - 0.08) / 0.06) : torpedo(0.1, 0.25, 0.016, 0.5)(t)),
    wx: 0.95,
    hy: 1.05,
    flat: 0.15,
    top: "#5e6c78",
    belly: "#d9dee2",
    line: -0.2,
    rings: 18,
    sides: 10,
    fins: [
      quad([0, 0.08, 0.4], [0, 0.2, 0.55], [0, 0.17, 0.58], [0, 0.07, 0.6], fin),
      ...pair([[0.07, -0.05, 0.24], [0.22, -0.12, 0.34], [0.07, -0.06, 0.32]], fin),
      ...pair([[0.01, 0, 0.92], [0.17, 0.005, 1.02], [0.14, 0, 1.05], [0.01, 0, 0.995]], fin),
    ],
  };
}

/**
 * Swordfish, for Flipper (src/city/flipper): a long flat bill, a dark blue
 * back over silver, a tall stiff dorsal, sickle pectorals and a crescent tail
 * that stands up and beats side to side. 4.6 m.
 */
export function swordfish(): BodySpec {
  const fin = "#25335a";
  return {
    L: 4.6,
    radius: (t) => {
      if (t < 0.27) return 0.007 + 0.007 * (t / 0.27);
      if (t < 0.38) return 0.014 + 0.066 * Math.sin(((t - 0.27) / 0.11) * (Math.PI / 2));
      if (t < 0.5) return 0.08 + 0.006 * Math.sin(((t - 0.38) / 0.12) * Math.PI);
      return 0.08 - 0.071 * Math.pow((t - 0.5) / 0.5, 1.2);
    },
    wx: 0.85,
    hy: 1.05,
    flat: 0.1,
    top: "#1c2a50",
    belly: "#cfd7df",
    line: -0.05,
    rings: 30,
    sides: 12,
    fins: [
      quad([0, 0.07, 0.38], [0, 0.22, 0.42], [0, 0.19, 0.46], [0, 0.075, 0.47], fin),
      ...pair([[0.06, -0.04, 0.4], [0.24, -0.13, 0.55], [0.22, -0.135, 0.57], [0.055, -0.05, 0.47]], fin),
      // The crescent tail: two long lobes, up and down.
      quad([0, 0.006, 0.93], [0, 0.2, 1.06], [0, 0.17, 1.08], [0, 0, 0.99], fin),
      quad([0, -0.006, 0.93], [0, -0.2, 1.06], [0, -0.17, 1.08], [0, 0, 0.99], fin),
      // The keel and a stripe of eye.
      ...pair([[0.012, 0, 0.9], [0.05, 0.004, 0.94], [0.012, 0, 0.97]], fin),
      ...pair([[0.045, 0.018, 0.33], [0.055, 0.026, 0.345], [0.045, 0.012, 0.35]], "#05070c"),
    ],
  };
}

/**
 * Sea otter, for Flipper: a giant one, so somebody can sit on it. A round
 * head with a pale face, small ears, a long body, webbed hind feet and a
 * thick tapering tail. It swims by rippling up and down. 3.8 m nose to tail.
 */
export function seaOtter(): BodySpec {
  const fur = "#4a2e1c";
  const paw = "#2f1d12";
  return {
    L: 3.8,
    radius: (t) => {
      if (t < 0.13) return 0.03 + 0.05 * Math.sin((t / 0.13) * (Math.PI / 2));
      if (t < 0.2) return 0.08 - 0.012 * Math.sin(((t - 0.13) / 0.07) * Math.PI);
      if (t < 0.6) return 0.08 + 0.022 * Math.sin(((t - 0.2) / 0.4) * Math.PI);
      if (t < 0.66) return 0.08 - 0.045 * ((t - 0.6) / 0.06);
      return 0.035 - 0.027 * ((t - 0.66) / 0.34);
    },
    wx: 1.12,
    hy: 0.9,
    flat: 0.25,
    top: "#5b3a24",
    belly: "#a9825c",
    line: -0.35,
    rings: 28,
    sides: 12,
    fins: [
      // Ears.
      ...pair([[0.045, 0.06, 0.09], [0.06, 0.095, 0.11], [0.068, 0.058, 0.13]], fur),
      // A pale muzzle and dark eyes, nose.
      ...pair([[0.02, 0.012, 0.015], [0.05, 0.035, 0.035], [0.03, 0.0, 0.05]], "#d8c3a0"),
      ...pair([[0.045, 0.05, 0.06], [0.06, 0.058, 0.07], [0.05, 0.042, 0.075]], "#080504"),
      tri([-0.012, 0.018, 0.0], [0.012, 0.018, 0.0], [0, 0.03, 0.012], "#120a06"),
      // Front paws, tucked, and big webbed hind feet.
      ...pair([[0.07, -0.05, 0.22], [0.11, -0.1, 0.25], [0.07, -0.06, 0.29]], paw),
      ...pair([[0.08, -0.03, 0.56], [0.2, -0.04, 0.66], [0.16, -0.035, 0.72], [0.07, -0.03, 0.64]], paw),
    ],
  };
}

/** The top of the back at t (nose 0, tail 1), in the body's own space. */
export function backAt(spec: BodySpec, t: number): { y: number; z: number } {
  return { y: spec.radius(t) * spec.L * spec.hy, z: spec.L / 2 - t * spec.L };
}
