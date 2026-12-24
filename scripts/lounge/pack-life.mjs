/**
 * Packs the reef, the whale and everybody else outside the undersea lounge.
 *
 *   node scripts/lounge/pack-life.mjs <life dir> <out dir>      (life dir: unzip of life.npz)
 *
 * Sixteen bytes a point (place and give, normal, colour and open water), squeezed by
 * meshopt, with a full set of triangles for close by and a light one for far off and
 * for phones. `src/undersea/life.ts` reads it.
 */
import fs from "node:fs";
import { MeshoptEncoder } from "../../node_modules/meshoptimizer/meshopt_encoder.module.js";
import { MeshoptSimplifier } from "../../node_modules/meshoptimizer/meshopt_simplifier.module.js";
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; const [work, out] = process.argv.slice(2);
const npy = (n) => { const b = fs.readFileSync(`${work}/${n}.npy`), l = b.readUInt16LE(8), h = b.subarray(10, 10 + l).toString(); const shape = h.match(/'shape': \(([^)]*)\)/)[1].split(",").filter((x) => x.trim()).map(Number), C = h.includes("<f4") ? Float32Array : Uint32Array; const raw = b.subarray(10 + l); return { shape, a: new C(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) }; };
const names = JSON.parse(fs.readFileSync(`${work}/names.json`)), chunks = []; let size = 0; const put = (u) => { const at = size, pad = (4 - (u.length % 4)) % 4; chunks.push(Buffer.from(u), Buffer.alloc(pad)); size += u.length + pad; return [at, u.length]; };
const NEAR = 5200, FAR = { whale: 9000, turtle: 1400, floor: 14000, swift: 90, disc: 90, dart: 90, fan: 1500, fanred: 1500, stag: 1300, stagblue: 1300, anemone: 1300 }; const shapes = {};
/** For bushes of loose twigs, which cannot be thinned edge by edge: points that share a cell become one point. */
const coarse = (ix, P, N, want) => {
  const at = (g) => { const first = new Map(), to = new Uint32Array(N); for (const i of new Set(ix)) { const k = `${Math.round(P[i * 3] / g)},${Math.round(P[i * 3 + 1] / g)},${Math.round(P[i * 3 + 2] / g)}`; if (!first.has(k)) first.set(k, i); to[i] = first.get(k); } const o = [], had = new Set(); for (let i = 0; i < ix.length; i += 3) { const a = to[ix[i]], b = to[ix[i + 1]], c = to[ix[i + 2]]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (!had.has(k)) { had.add(k); o.push(a, b, c); } } return o; };
  let lo = 0.002, hi = 0.2; for (let i = 0; i < 9; i++) { const g = Math.sqrt(lo * hi); if (at(g).length / 3 > want) lo = g; else hi = g; } return Uint32Array.from(at(hi));
};
for (const n of names.names) {
  const { shape: [N, K], a } = npy(`${n}_v`); let idx = npy(`${n}_f`).a; const lo = [0, 1, 2].map((k) => { let m = 1e9; for (let i = 0; i < N; i++) m = Math.min(m, a[i * K + k]); return m; }), d = [0, 1, 2].map((k) => { let m = -1e9; for (let i = 0; i < N; i++) m = Math.max(m, a[i * K + k]); return Math.max(m - lo[k], 1e-6); });
  const S = 16, V = Buffer.alloc(N * S), P = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const o = i * S, q = i * K; for (let k = 0; k < 3; k++) { P[i * 3 + k] = a[q + k]; V.writeUInt16LE(Math.round(((a[q + k] - lo[k]) / d[k]) * 65535), o + k * 2); V.writeInt8(Math.max(-127, Math.min(127, Math.round(a[q + 4 + k] * 127))), o + 8 + k); V[o + 12 + k] = Math.round(255 * Math.sqrt(Math.max(0, Math.min(1, a[q + 7 + k])))); } V.writeUInt16LE(Math.round(Math.min(1, a[q + 3] / 2) * 65535), o + 6); V[o + 15] = Math.round(255 * a[q + 10]); }
  const big = Math.max(...d), tri = idx.length / 3; const less = (ix, t, e) => { if (ix.length / 3 <= t) return ix; const [x] = MeshoptSimplifier.simplify(ix, P, 3, t * 3, e, []); if (x.length / 3 <= t * 1.5) return x; return coarse(x, P, N, t); };
  if (!["whale", "floor", "turtle"].includes(n)) idx = less(idx, NEAR, 0.006); let far = less(idx, FAR[n] ?? 800, 0.05);
  const [remap, u] = MeshoptEncoder.reorderMesh(idx, true, true); if (far !== idx) far = far.map((i) => remap[i]); const W = Buffer.alloc(u * S); for (let i = 0; i < N; i++) if (remap[i] !== 0xffffffff) V.copy(W, remap[i] * S, i * S, i * S + S);
  const enc = (ix) => ({ at: put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(Uint16Array.from(ix).buffer), ix.length, 2, "TRIANGLES")), n: ix.length }); if (u > 65535) throw new Error("too many points: " + n);
  shapes[n] = { n: u, p: [...lo, ...d].map((x) => +x.toFixed(5)), v: put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(W.buffer, W.byteOffset, W.length), u, S, "ATTRIBUTES")), i: enc(idx), l: far === idx ? null : enc(far) }; console.log(n, u, "points", tri, "->", idx.length / 3, "far", far.length / 3);
}
const reef = npy("put"); const at = put(new Uint8Array(reef.a.buffer)); fs.writeFileSync(`${out}/life.bin`, Buffer.concat(chunks)); fs.writeFileSync(`${out}/life.json`, JSON.stringify({ shapes, kinds: names.kinds, reef: { at, n: reef.shape[0], k: reef.shape[1] } })); console.log((size / 1e6).toFixed(2), "MB");
