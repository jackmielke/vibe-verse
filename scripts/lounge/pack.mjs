/**
 * Packs the lounge's geometry for the browser.
 *
 *   node scripts/lounge/pack.mjs <work> <out dir>
 *
 * Its own small format rather than a .glb: positions, normals and both sets of
 * UVs are 16 bit, meshopt squeezes them, and each piece carries a second,
 * lighter index list for phones. `src/lounge/room.ts` reads it.
 */
import fs from "node:fs";
import { MeshoptEncoder } from "../../node_modules/meshoptimizer/meshopt_encoder.module.js";
import { MeshoptSimplifier } from "../../node_modules/meshoptimizer/meshopt_simplifier.module.js";
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const [work, out] = process.argv.slice(2);
const MATS = JSON.parse(fs.readFileSync(`${work}/mats.json`));
const glb = fs.readFileSync(`${work}/lounge_raw.glb`); const jl = glb.readUInt32LE(12); const g = JSON.parse(glb.subarray(20, 20 + jl)); const bin = glb.subarray(20 + jl + 8);
const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }; const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const read = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], C = T[a.componentType]; const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); const n = a.count * N[a.type]; return { a: new C(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * C.BYTES_PER_ELEMENT)), n: a.count, k: N[a.type], c: a.componentType }; };
const chunks = []; let size = 0; const put = (u8) => { const at = size; const pad = (4 - (u8.length % 4)) % 4; chunks.push(Buffer.from(u8), Buffer.alloc(pad)); size += u8.length + pad; return [at, u8.length]; };
const range = (a, k) => { const lo = Array(k).fill(Infinity), hi = Array(k).fill(-Infinity); for (let i = 0; i < a.length; i++) { const j = i % k; if (a[i] < lo[j]) lo[j] = a[i]; if (a[i] > hi[j]) hi[j] = a[i]; } return { lo, d: hi.map((h, j) => Math.max(h - lo[j], 1e-6)) }; };
const SLAB = { x: 0.55, z: 0.95, r: 0.6, y: 0.299 };
const FIXED = new Set(["window", "painting", "chart", "floor", "deck", "rug", "sheer", "drape", "iron", "rivet"]);
const pieces = []; let full = 0, lite = 0;
for (const m of g.meshes) {
  const [t, atlas, key] = m.name.split("__"); const p = m.primitives[0]; const at = p.attributes;
  const pos = read(at.POSITION), nor = read(at.NORMAL), uv = read(at.TEXCOORD_0), lm = at.TEXCOORD_1 !== undefined ? read(at.TEXCOORD_1) : null, col = at.COLOR_0 !== undefined ? read(at.COLOR_0) : null;
  const n = pos.n; let idx = Uint32Array.from(read(p.indices).a);
  const mat = MATS[t] ? t : { floor: MATS.deck ? "deck" : "oak", deck: "teak", window: "glass", rug: "rug" }[t]; if (!mat) throw new Error("no material for " + t);
  // v grows upwards in here, as it does in the textures
  const flip = (u) => { const a = new Float32Array(u.a); for (let i = 1; i < a.length; i += 2) a[i] = 1 - a[i]; return a; };
  const UV = flip(uv), LM = lm && flip(lm);
  // The coffee table's stone is one slab, not a strip wound round it: lay the picture flat across the top and fold it down over the edge.
  if (t === "travertine") { let top = 0, k = 0; const on = (i) => Math.hypot(pos.a[i * 3] - SLAB.x, pos.a[i * 3 + 2] - SLAB.z) < SLAB.r + 0.01 && pos.a[i * 3 + 1] > SLAB.y && pos.a[i * 3 + 1] < SLAB.y + 0.16; for (let i = 0; i < n; i++) if (on(i)) top = Math.max(top, pos.a[i * 3 + 1]); for (let i = 0; i < n; i++) if (on(i)) { const x = pos.a[i * 3] - SLAB.x, z = pos.a[i * 3 + 2] - SLAB.z, r = Math.hypot(x, z), l = r + top - pos.a[i * 3 + 1]; UV[i * 2] = r ? (x / r) * l : 0; UV[i * 2 + 1] = r ? (z / r) * l : 0; k++; } console.log("slab", k, "points, top", top); } const rp = range(pos.a, 3), ru = range(UV, 2);
  const stride = 24; const V = Buffer.alloc(n * stride); const q = (x, lo, d) => Math.max(0, Math.min(65535, Math.round(((x - lo) / d) * 65535)));
  for (let i = 0; i < n; i++) {
    const o = i * stride; for (let j = 0; j < 3; j++) V.writeUInt16LE(q(pos.a[i * 3 + j], rp.lo[j], rp.d[j]), o + j * 2);
    for (let j = 0; j < 3; j++) V.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(nor.a[i * 3 + j] * 32767))), o + 6 + j * 2);
    for (let j = 0; j < 2; j++) V.writeUInt16LE(q(UV[i * 2 + j], ru.lo[j], ru.d[j]), o + 12 + j * 2);
    if (LM) for (let j = 0; j < 2; j++) V.writeUInt16LE(q(LM[i * 2 + j], 0, 1), o + 16 + j * 2);
    for (let j = 0; j < 3; j++) V[o + 20 + j] = col ? Math.round(255 * Math.min(1, col.a[i * col.k + j] * (col.c === 5126 ? 1 : 1 / (col.c === 5123 ? 65535 : 255)))) : 255;
  }
  let li = idx; const tri = idx.length / 3;
  if (tri > 1500 && !FIXED.has(t) && !key) { const e = ["glass", "brass", "bottleb", "bottlec", "bottleg", "bottlek"].includes(t) ? 0.0016 : 0.003; const s = Math.max(...rp.d); [li] = MeshoptSimplifier.simplify(idx, Float32Array.from(pos.a), 3, Math.floor(tri * 0.3) * 3, e / s, []); }
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true); li = li === idx ? idx : li.map((i) => remap[i]); if (unique !== n && Math.max(...[0]) > n) throw 0;
  const W = Buffer.alloc(unique * stride); for (let i = 0; i < n; i++) if (remap[i] !== 0xffffffff) V.copy(W, remap[i] * stride, i * stride, (i + 1) * stride);
  const enc = (ix) => { const v = unique < 65536 ? Uint16Array.from(ix) : ix; return { at: put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(v.buffer), v.length, v.BYTES_PER_ELEMENT, "TRIANGLES")), n: v.length, b: v.BYTES_PER_ELEMENT }; };
  const same = li.length === idx.length; pieces.push({ name: t, mat, atlas, key: key ? 1 : 0, n: unique, v: put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(W.buffer, W.byteOffset, W.length), unique, stride, "ATTRIBUTES")), i: enc(idx), l: same ? null : enc(li), p: [...rp.lo, ...rp.d], u: [...ru.lo, ...ru.d], c: col ? 1 : 0 });
  full += tri; lite += li.length / 3;
}
fs.writeFileSync(`${out}/room.bin`, Buffer.concat(chunks)); const r = (x) => (typeof x === "number" && !Number.isInteger(x) ? +x.toFixed(6) : x);
fs.writeFileSync(`${out}/room.json`, JSON.stringify({ mats: MATS, pieces }, (k, v) => r(v)));
console.log(`${pieces.length} pieces, ${full} triangles, ${lite} on phones, ${(size / 1e6).toFixed(2)} MB`);
