/**
 * The lounge as Vibe City sees it through the glass: far fewer triangles, and
 * the finished light (paint, bake, reflections and film) printed onto it, once
 * for midday, once for golden hour and once for the evening.
 *
 *   node scripts/lounge/window.mjs <work> <out dir>      (dev server on :8080)
 *   python3 scripts/lounge/window-print.py <work> <out dir>
 *
 * It asks the real room to draw itself unrolled: the page's own surface shader
 * runs with every triangle laid out where its lightmap has it. `src/city/cruise/
 * pavilion.ts` reads the result. Run it again after a new bake.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import { MeshoptEncoder } from "../../node_modules/meshoptimizer/meshopt_encoder.module.js";
import { MeshoptSimplifier } from "../../node_modules/meshoptimizer/meshopt_simplifier.module.js";
const { chromium } = createRequire(import.meta.url)("playwright");
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const [work, out] = process.argv.slice(2); fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(out, { recursive: true });
const N = 2048, LOOKS = { noon: [-1, 1], golden: [0, 1], night: [1, 1] };
const b = await chromium.launch({ executablePath: fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); const p = await b.newPage({ viewport: { width: 320, height: 200 } });
p.on("pageerror", (e) => console.log("page:", String(e).slice(0, 400))); p.on("console", (m) => /THREE.WebGLProgram|ERROR/.test(m.text()) && console.log(m.text().slice(0, 1200)));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 8080}/owners-lounge?shot&hold&lq=4`); await p.waitForSelector("[data-lounge=ready]", { timeout: 100000 });
const list = await p.evaluate(() => {
  const L = window.__lounge; const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  // Bronze, window and what is out on the deck belong to the city's own pavilion.
  const skip = new Set(["window", "bronze", "deck", "white", "rubber", "steel", "chart"]); const out = []; window.__b64 = b64; window.__pieces = [];
  for (const m of L.scene.children) {
    if (!m.isMesh || !m.name || skip.has(m.name) || m.name === "wayout" || !m.material.uniforms?.uP0) continue; const f = m.material.fragmentShader; if (!f.includes("uniform sampler2D tC, tN, tR, tLm;") && !f.includes("uThick")) continue; if (f.includes("uThick") && m.material.uniforms.uBack.value) continue;
    const g = m.geometry, P = g.attributes.position, u = m.material.uniforms, n = P.count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), lm = new Float32Array(n * 2); const a = u.uP0.value, d = u.uPd.value, Q = g.attributes.normal, l = g.attributes.lm;
    for (let i = 0; i < n; i++) { pos.set([a.x + P.getX(i) * d.x, a.y + P.getY(i) * d.y, a.z + P.getZ(i) * d.z], i * 3); nor.set([Q.getX(i), Q.getY(i), Q.getZ(i)], i * 3); if (l) lm.set([l.getX(i), l.getY(i)], i * 2); }
    const atlas = l ? (u.tLm.value === L.maps.shell.texture ? "shell" : "things") : f.includes("uThick") ? "glass" : "plain";
    window.__pieces.push({ m, atlas, n }); out.push({ name: m.name, atlas, n, pos: b64(pos), nor: b64(nor), lm: l ? b64(lm) : null, ix: b64(Uint32Array.from(g.index.array)), color: u.uColor.value.toArray(), sheer: !!m.material.defines.SHEER });
  }
  return out;
});
console.log(list.map((x) => `${x.name}:${x.atlas}:${x.n}`).join(" "));
const f32 = (s) => { const u = Buffer.from(s, "base64"); return new Float32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)); }; const u32 = (s) => new Uint32Array(f32(s).buffer);
for (const x of list) { x.pos = f32(x.pos); x.nor = f32(x.nor); x.lm = x.lm && f32(x.lm); x.ix = u32(x.ix); }

// ---- The light, unrolled.
for (const [look, [t, lamp]] of Object.entries(LOOKS)) {
  for (const what of ["floor", "shell", "things", "plain"]) {
    const t0 = Date.now();
    const r = await p.evaluate(([t, lamp, what, N]) => {
      const L = window.__lounge, R = L.renderer; L.evening(t, lamp); L.look([-9, 1.62, 0], [0, 1.2, 0], 50); L.shot(1); const Mat = L.scene.children[1].material.constructor, Scene = L.scene.constructor, RT = L.maps.shell.constructor;
      const mine = window.__pieces.filter((x) => (what === "floor" ? x.m.name === "floor" : x.atlas === what && x.m.name !== "floor")); const W = N, H = what === "plain" ? 256 : N; const rt = new RT(W, H, { type: L.maps.shell.texture.type, depthBuffer: false }); const s = new Scene(); let base = 0; const undo = [];
      L.U.uEye.value.set(-9, 1.62, 0);
      for (const x of mine) {
        const m = x.m.material; const D = { ...m.defines }; delete D.PLANAR; delete D.SHEER; delete D.KEYS; delete D.SWAY;
        // Seen from the deck, but never edge on or from behind: every side of a thing is printed as somebody would see it.
        const fs = m.fragmentShader.replace("vec3 V = normalize(uEye - vP), Ng = normalize(vN);", "vec3 Ng = normalize(vN), V = normalize(uEye - vP); { float s = dot(V, Ng); if (s < .45) V = normalize(V + Ng * (.45 - s) * 1.25); }").replace("if (dot(Ng, V) < 0. && !gl_FrontFacing) Ng = -Ng;", "");
        const vs = m.vertexShader.replace(/gl_Position = projectionMatrix[^;]*;/, what === "plain" ? "float id = float(gl_VertexID) + uBase; gl_Position = vec4((mod(id, 2048.) + .5) / 1024. - 1., (floor(id / 2048.) + .5) / 128. - 1., 0., 1.); gl_PointSize = 1.;" : what === "floor" ? "gl_Position = vec4(p.x / 6.1, p.z / 4.6, 0., normal.y > .9 ? 1. : -1.);" : "gl_Position = vec4(lm * 2. - 1., 0., 1.);").replace("uniform vec2 uU0, uUd;", "uniform vec2 uU0, uUd; uniform float uBase;");
        const mat = new Mat({ vertexShader: vs, fragmentShader: fs, defines: D, uniforms: { ...m.uniforms, uBase: { value: base }, uSway: { value: 0 } }, side: 2, depthTest: false, depthWrite: false, blending: 0 });
        const o = x.m.clone(); if (what === "plain") { o.isMesh = false; o.isPoints = true; const g = o.geometry.clone(); g.setIndex(null); o.geometry = g; } o.material = mat; o.frustumCulled = false; s.add(o); undo.push(mat); x.base = base; base += x.n;
      }
      R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.render(s, new (Object.getPrototypeOf(Object.getPrototypeOf(R.xr.getCamera())).constructor)());
      const px = new Uint16Array(W * H * 4); R.readRenderTargetPixels(rt, 0, 0, W, H, px); R.setRenderTarget(null); for (const m of undo) m.dispose(); rt.dispose(); return { px: window.__b64(px), H, bases: mine.map((x) => x.base) };
    }, [t, lamp, what, N]);
    fs.writeFileSync(`${work}/${what}_${look}.f16`, Buffer.from(r.px, "base64")); if (what === "plain") list.filter((x) => x.atlas === "plain").forEach((x, i) => (x.base = r.bases[i])); console.log(look, what, ((Date.now() - t0) / 1000).toFixed(1) + "s");
  }
}
await b.close();

// ---- Fewer triangles, close enough from outside the glass.
const ROUGH = { bottleb: 0.012, bottlec: 0.012, bottleg: 0.012, bottlek: 0.012, glass: 0.02, brass: 0.007, opal: 0.012, led: 0.01, flame: 0.01, amber: 0.02, ice: 0.04, drape: 0.02, sheer: 0.05, books: 0.012, pages: 0.02, floor: 0.05, rug: 0.05, keywhite: 0.03, keyblack: 0.03, walnut: 0.006 };
const small = new Set(["wax", "lime", "lemon", "ice", "amber", "flame", "felt", "soil"]); const groups = { floor: [], shell: [], things: [], sheer: [], plain: [] }; let before = 0, after = 0;
for (const x of list) {
  if (small.has(x.name)) continue; const e = ROUGH[x.name] ?? 0.01; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < x.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], x.pos[i]); hi[i % 3] = Math.max(hi[i % 3], x.pos[i]); } const span = Math.max(...hi.map((h, i) => h - lo[i])); let ix = x.ix, was = ix.length / 3;
  // Merge corners that only differ in shading first, or nothing can be taken away.
  if (x.ix.length > 600 && x.name !== "floor") {
    if (x.lm) [ix] = MeshoptSimplifier.simplify(x.ix, x.pos, 3, 300, e / span, []);
    else { const seen = new Map(), to = new Uint32Array(x.n); for (let i = 0; i < x.n; i++) { const k = `${Math.round(x.pos[i * 3] * 2000)},${Math.round(x.pos[i * 3 + 1] * 2000)},${Math.round(x.pos[i * 3 + 2] * 2000)}`; if (!seen.has(k)) seen.set(k, i); to[i] = seen.get(k); } ix = x.ix.map((i) => to[i]); [ix] = MeshoptSimplifier.simplify(ix, x.pos, 3, 300, e / span, []); }
  }
  // The parquet is 1,600 blocks; from out here it is one sheet with a picture of them.
  if (x.name === "floor") { const c = [[-6.05, -4.5], [6, -4.5], [6, 4.5], [-6.05, 4.5]]; x.pos = Float32Array.from(c.flatMap(([u, v]) => [u, 0, v])); x.lm = Float32Array.from(c.flatMap(([u, v]) => [(u + 6.1) / 12.2, (v + 4.6) / 9.2])); x.n = 4; ix = Uint32Array.from([0, 2, 1, 0, 3, 2]); }
  before += was; after += ix.length / 3; console.log(x.name.padEnd(12), was, "->", ix.length / 3); groups[x.name === "floor" ? "floor" : x.sheer ? "sheer" : x.atlas === "glass" ? "plain" : x.atlas].push({ x, ix });
}
console.log("triangles", before, "->", after);
const chunks = []; let size = 0; const put = (u8) => { const at = size, pad = (4 - (u8.length % 4)) % 4; chunks.push(Buffer.from(u8), Buffer.alloc(pad)); size += u8.length + pad; return [at, u8.length]; };
const LO = [-6.1, -0.1, -4.6], D = [12.2, 3.4, 9.2]; const head = { lo: LO, d: D, looks: Object.keys(LOOKS), groups: {} }; const colours = [];
for (const [name, parts] of Object.entries(groups)) {
  const pos = [], uv = [], ids = [], index = [];
  for (const { x, ix } of parts) { const m = new Map(); for (const i of ix) { let k = m.get(i); if (k === undefined) { k = pos.length / 3; m.set(i, k); pos.push(x.pos[i * 3], x.pos[i * 3 + 1], x.pos[i * 3 + 2]); if (x.lm) uv.push(x.lm[i * 2], x.lm[i * 2 + 1]); ids.push([x, i]); } index.push(k); } }
  const n = pos.length / 3, S = name === "plain" ? 20 : 12, V = Buffer.alloc(n * S); const ix = Uint32Array.from(index); const [remap] = MeshoptEncoder.reorderMesh(ix, true, true);   // ix is put in its new order in place
  if (name === "plain") ids.forEach(([x, i], k) => colours.push([remap[k], (x.base ?? 0) + i, x.atlas === "glass" ? x.color : null]));
  for (let i = 0; i < n; i++) { const o = remap[i] * S; for (let j = 0; j < 3; j++) V.writeUInt16LE(Math.max(0, Math.min(65535, Math.round(((pos[i * 3 + j] - LO[j]) / D[j]) * 65535))), o + j * 2); if (name !== "plain") for (let j = 0; j < 2; j++) V.writeUInt16LE(Math.round(Math.max(0, Math.min(1, uv[i * 2 + j])) * 65535), o + 8 + j * 2); }
  const I = n < 65536 ? Uint16Array.from(ix) : ix; head.groups[name] = { n, s: S, i: put(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(I.buffer), I.length, I.BYTES_PER_ELEMENT, "TRIANGLES")), k: I.length, b: I.BYTES_PER_ELEMENT }; fs.writeFileSync(`${work}/${name}.verts`, V);
}
// The plain things carry their three colours in their corners; window-print.py develops them like the rest.
fs.writeFileSync(`${work}/plain_ids.json`, JSON.stringify(colours)); fs.writeFileSync(`${work}/index.bin`, Buffer.concat(chunks)); fs.writeFileSync(`${work}/head.json`, JSON.stringify(head)); console.log("index", size);
