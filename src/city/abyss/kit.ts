/**
 * A tiny merge kit for building big static places out of primitives.
 *
 * Atlantis is a few thousand primitives — columns, steps, roofs, lamps — and
 * drawing each one as its own mesh would cost a draw call apiece. So every
 * piece is baked into world space with its own colour in a vertex attribute,
 * and everything sharing a material becomes one mesh. Thirty-odd draw calls
 * for a whole city.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S = new THREE.Vector3();
const P = new THREE.Vector3();
const C = new THREE.Color();
const W = new THREE.Color();

export interface Place {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** Recolours one vertex in place (world position and normal), e.g. moss and grime. */
export type Weather = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color) => void;

export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>();
  /** Per-batch weathering, applied to each vertex as it is baked. */
  weather: Record<string, Weather> = {};

  /** Bake `g` (consumed) at `at`, coloured `color`, into the `key` batch. */
  add(key: string, g: THREE.BufferGeometry, at: Place, color: THREE.ColorRepresentation = "#ffffff") {
    E.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0, "YXZ");
    Q.setFromEuler(E);
    P.set(at.x, at.y, at.z);
    S.set(at.sx ?? 1, at.sy ?? 1, at.sz ?? 1);
    M.compose(P, Q, S);
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.applyMatrix4(M);
    if (!geo.getAttribute("uv")) {
      geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(geo.getAttribute("position").count * 2), 2));
    }
    // Only the three attributes everything has, so any two pieces can merge.
    for (const name of Object.keys(geo.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") geo.deleteAttribute(name);
    }
    C.set(color);
    const n = geo.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    const wx = this.weather[key];
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    for (let i = 0; i < n; i++) {
      if (wx && nor) {
        W.copy(C);
        wx(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), W);
        col[i * 3] = W.r;
        col[i * 3 + 1] = W.g;
        col[i * 3 + 2] = W.b;
        continue;
      }
      col[i * 3] = C.r;
      col[i * 3 + 1] = C.g;
      col[i * 3 + 2] = C.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    let list = this.parts.get(key);
    if (!list) this.parts.set(key, (list = []));
    list.push(geo);
  }

  /** Merge every batch into one mesh with its material. */
  build(materials: Record<string, THREE.Material>, out: THREE.Group, trash: Array<{ dispose(): void }>) {
    for (const [key, list] of this.parts) {
      const mat = materials[key];
      if (!mat || !list.length) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      trash.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `abyss-${key}`;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      out.add(mesh);
    }
    this.parts.clear();
  }
}

/** Deterministic random, so the city is the same city on every machine. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A canvas texture with text on it, for signs. */
export function signTexture(
  lines: string[],
  opts: { w?: number; h?: number; bg?: string; fg?: string; font?: string; stroke?: string } = {},
): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = opts.w ?? 512;
  c.height = opts.h ?? 256;
  const g = c.getContext("2d");
  if (!g) return null;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, c.width, c.height);
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lh = c.height / (lines.length + 0.4);
  lines.forEach((line, i) => {
    g.font = opts.font ?? `bold ${Math.round(lh * 0.62)}px "Trebuchet MS", system-ui, sans-serif`;
    const y = lh * (i + 0.7);
    if (opts.stroke) {
      g.lineWidth = lh * 0.12;
      g.strokeStyle = opts.stroke;
      g.strokeText(line, c.width / 2, y);
    }
    g.fillStyle = opts.fg ?? "#ffffff";
    g.fillText(line, c.width / 2, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * A sign readable from both sides. A DoubleSide plane shows its text mirrored
 * from behind, which reads as a bug; this draws the front face only and adds a
 * back face turned round, sharing the geometry and material.
 */
export function twoSided(sign: THREE.Mesh): THREE.Mesh {
  (sign.material as THREE.Material).side = THREE.FrontSide;
  const back = new THREE.Mesh(sign.geometry, sign.material);
  back.rotation.y = Math.PI;
  sign.add(back);
  return sign;
}
