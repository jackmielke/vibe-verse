/**
 * Loads a room: geometry (scripts/lounge/pack.mjs wrote it), textures, the
 * baked light, its own pictures. Everything is fetched from the room's folder
 * and counted, so the door can show how far along it is.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { RoomDef } from "./def";

export interface Mat {
  color: [number, number, number]; rough: number; metal: number;
  tex: string | null; nrm: string | null; rmap: string | null;
  tile: [number, number]; ntile?: [number, number]; ns: number;
  coat?: number; fuzz?: number; thin?: number; alpha?: number; glow?: number; /** Of a glowing screen (glow 5). */ power?: number; kind?: "glass"; ior?: number;
}
interface Ix { at: [number, number]; n: number; b: 2 | 4 }
export interface Piece { name: string; mat: string; atlas: "shell" | "things" | "none"; key: number; n: number; v: [number, number]; i: Ix; l: Ix | null; p: number[]; u: number[]; c: number }
export interface LightInfo { levels: [number, number, number][]; pad: number; probeW: number; probeH: number; skyk?: { golden: number; blue: number }; [k: string]: unknown }
export interface RoomData {
  mats: Record<string, Mat>; pieces: { piece: Piece; geo: THREE.BufferGeometry }[];
  tex: Record<string, THREE.Texture>; files: Record<string, ArrayBuffer>; light: LightInfo;
}
export type Look = "golden" | "blue" | "lamps";
export const LOOKS: Look[] = ["golden", "blue", "lamps"];

/** Asks for a room's files so that they are here by the time somebody wants them. */
export async function prefetchRoom(def: Pick<RoomDef, "base" | "version" | "pictures" | "files">): Promise<void> {
  const get = (n: string) => fetch(`${def.base}${n}?v=${def.version}`, { priority: "low" } as RequestInit); try {
    const [spec] = await Promise.all([get("room.json").then((r) => r.json()) as Promise<{ mats: Record<string, Mat>; pieces: Piece[] }>, get("light.json")]); const names = new Set<string>(["film.png", "room.bin", ...(def.files ?? [])]);
    for (const { mat } of spec.pieces) { const m = spec.mats[mat]; for (const n of [m.tex, m.nrm, m.rmap]) if (n) names.add(n + ".webp"); } for (const l of LOOKS) for (const a of ["lm_shell", "lm_things", "probes", "air"]) names.add(`${a}_${l}.webp`); for (const p of def.pictures) names.add(p.name + ".webp");
    for (const n of names) await (await get(n)).arrayBuffer();
  } catch { /* the door asks again, and says so if it cannot */ }
}

export async function loadRoom(def: Pick<RoomDef, "base" | "version" | "pictures" | "files">, phone: boolean, aniso: number, onProgress: (f: number) => void, signal: AbortSignal): Promise<RoomData> {
  let done = 0, total = 1;
  const get = async (n: string) => {
    const r = await fetch(`${def.base}${n}?v=${def.version}`, { signal });
    if (!r.ok) throw new Error(`${n}: ${r.status}`);
    return r;
  };
  const tick = <T,>(w: number, p: Promise<T>) => { total += w; return p.then((x) => { done += w; onProgress(Math.min(1, done / total)); return x; }); };
  const [spec, light] = await Promise.all([get("room.json").then((r) => r.json()), get("light.json").then((r) => r.json())]) as [{ mats: Record<string, Mat>; pieces: Piece[] }, LightInfo];

  const image = async (n: string, k: number): Promise<ImageBitmap> => {
    const b = await get(n === "film" ? "film.png" : n + ".webp").then((r) => r.blob());
    const full = await createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (k >= 1) return full;
    const small = await createImageBitmap(full, { resizeWidth: Math.max(1, Math.round(full.width * k)), resizeHeight: Math.max(1, Math.round(full.height * k)), resizeQuality: "high", premultiplyAlpha: "none", colorSpaceConversion: "none" });
    full.close(); return small;
  };
  const texture = async (n: string, o: { srgb?: boolean; mips?: boolean; k?: number; wrap?: boolean }) => {
    const im = await image(n, o.k ?? 1); const t = new THREE.Texture(im);
    t.flipY = false; t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = !!o.mips;
    t.minFilter = o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = o.wrap === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = o.mips ? aniso : 1;
    t.onUpdate = () => { im.close(); t.onUpdate = null as unknown as () => void; };
    t.needsUpdate = true; return [n, t] as const;
  };

  const names = new Set<string>();
  for (const { mat } of spec.pieces) { const m = spec.mats[mat]; for (const n of [m.tex, m.nrm, m.rmap]) if (n) names.add(n); }
  const jobs: Promise<readonly [string, THREE.Texture]>[] = [];
  const keep = new Set(["chart_c", "books_c", "rug_c"]);
  for (const n of names) jobs.push(tick(1, texture(n, { srgb: n.endsWith("_c"), mips: true, k: phone && !keep.has(n) ? 0.5 : 1 })));
  jobs.push(tick(1, texture("film", { wrap: false })));
  for (const l of LOOKS) {
    jobs.push(tick(4, texture(`lm_shell_${l}`, { wrap: false, k: phone ? 0.5 : 1 })), tick(4, texture(`lm_things_${l}`, { wrap: false, k: phone ? 0.5 : 1 })));
    jobs.push(tick(1, texture(`probes_${l}`, { wrap: false, k: phone ? 0.5 : 1 })), tick(1, texture(`air_${l}`, { wrap: false })));
  }
  for (const p of def.pictures) jobs.push(tick(1, texture(p.name, { wrap: p.wrap, srgb: p.srgb, mips: true, k: phone && p.heavy ? 0.5 : 1 })));

  const files = Promise.all((def.files ?? []).map(async (n) => [n, await tick(2, get(n).then((r) => r.arrayBuffer()))] as const));
  const geo = tick(16, get("room.bin").then((r) => r.arrayBuffer()).then(async (buf) => {
    await MeshoptDecoder.ready;
    const src = (r: [number, number]) => new Uint8Array(buf, r[0], r[1]);
    return spec.pieces.map((piece) => {
      const S = 24; const v = new Uint8Array(piece.n * S); MeshoptDecoder.decodeGltfBuffer(v, piece.n, S, src(piece.v), "ATTRIBUTES", "NONE");
      const ix = phone && piece.l ? piece.l : piece.i; const raw = new Uint8Array(ix.n * ix.b); MeshoptDecoder.decodeGltfBuffer(raw, ix.n, ix.b, src(ix.at), "TRIANGLES", "NONE");
      const g = new THREE.BufferGeometry(), n = piece.n, u16 = new Uint16Array(v.buffer), i16 = new Int16Array(v.buffer);
      const cut = (from: Uint16Array | Int16Array, at: number, k: number) => {
        const w = k === 3 ? 4 : k; const a = new (from.constructor as Uint16ArrayConstructor)(n * w);
        for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * w + j] = from[i * 12 + at + j];
        return new THREE.BufferAttribute(a, w, true);
      };
      g.setAttribute("position", cut(u16, 0, 3)); g.setAttribute("normal", cut(i16, 3, 3)); g.setAttribute("uv", cut(u16, 6, 2));
      if (piece.atlas !== "none") g.setAttribute("lm", cut(u16, 8, 2));
      if (piece.c) { const a = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) a[i * 4 + j] = v[i * S + 20 + j]; g.setAttribute("tint", new THREE.BufferAttribute(a, 4, true)); }
      g.setIndex(new THREE.BufferAttribute(ix.b === 2 ? new Uint16Array(raw.buffer) : new Uint32Array(raw.buffer), 1));
      return { piece, geo: g };
    });
  }));
  const [pieces, tex, extra] = await Promise.all([geo, Promise.all(jobs), files]);
  return { mats: spec.mats, pieces, tex: Object.fromEntries(tex), files: Object.fromEntries(extra), light };
}
