#!/usr/bin/env node
/**
 * Scans the real Vibe City for the hologram on the Owner's Lounge table.
 *
 *   node scripts/lounge/holo-scan.mjs <dir>      (dev server on PORT, default 8080)
 *
 * Opens /city, hops round the map so every district has been drawn from
 * outside, and takes two things off each mesh in view: its sharp edges and a
 * scatter of points over its faces. Writes raw floats (edges.f32: x y z x y z
 * a segment; points.f32: x y z a point), bed.u8 (how deep the sea is, on a 3 m
 * grid) and places.json. `holo-pack.py` cleans, thins and packs them. Run both
 * again when the city has grown. `bed` alone as a second argument does only that.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const dir = process.argv[2] ?? "/tmp/holo"; mkdirSync(dir, { recursive: true });
/** Where to look from: x, y, z. High and outside, so rooms stay shut. */
const STOPS = [[0, 60, 0], [-120, 80, -120], [120, 90, -120], [120, 80, 120], [-120, 70, 120], [250, 60, 20], [330, 70, 230], [450, 70, 100], [500, 70, -80], [760, 110, 60], [700, 70, -230], [880, 90, 180], [520, 60, 200], [140, 60, -300], [60, 330, -560], [-250, 60, -250], [-400, 70, -60], [-420, 120, -380], [-300, 80, 120], [-420, 110, 240], [-400, 170, 120], [-150, 60, 200], [40, 60, 330], [-70, 300, 250], [160, 60, 440], [-300, 50, -20]];
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 480, height: 300 } }); page.on("pageerror", (e) => console.log("PAGEERR", e.message.slice(0, 200)));
if (process.argv[3] !== "bed") await page.goto(`http://127.0.0.1:${process.env.PORT ?? 8080}/city?spawn=hub&quality=balanced`, { waitUntil: "domcontentloaded" });
if (process.argv[3] === "bed") await page.goto(`http://127.0.0.1:${process.env.PORT ?? 8080}/creators`); else await page.waitForFunction(() => !!window.__cityDebug?.teleport && !!window.__cityLiveMap, null, { polling: 1000, timeout: 300000 });
if (process.argv[3] !== "bed") await page.evaluate(async () => {
  const src = (await (await fetch("/src/lounge/guests.ts")).text()).match(/from "([^"]*deps\/three\.js[^"]*)"/)[1]; const THREE = await import(src); const S = (window.__scan = { THREE, scene: null, edges: [], points: [], done: new WeakSet(), log: [] });
  const old = THREE.Object3D.prototype.updateMatrixWorld; const catcher = function (f) { if (this.isScene && this.children.length > 40) S.scene = this; return old.call(this, f); }; THREE.Object3D.prototype.updateMatrixWorld = catcher; THREE.Scene.prototype.updateMatrixWorld = catcher;
  S.take = () => {
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), im = new THREE.Matrix4(), mw = new THREE.Matrix4(); let meshes = 0;
    const visit = (o) => {
      if (!o.visible || /sky|^star|cloud|ocean|water|sea|player|ghost|bird|wake|moonlight|halo|glow|beam|fish|whale|traffic|crowd|folk/i.test(o.name)) return;
      if (o.isMesh && !o.isSkinnedMesh && !S.done.has(o)) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material; const g = o.geometry; if (!g?.attributes?.position) return;
        if (m && m.visible !== false && m.blending !== THREE.AdditiveBlending && !(m.transparent && m.opacity < 0.12)) {
          g.boundingBox ?? g.computeBoundingBox(); const box = g.boundingBox.clone().applyMatrix4(o.matrixWorld); const sz = box.getSize(new THREE.Vector3()); const big = Math.max(sz.x, sz.y, sz.z); const c = box.getCenter(new THREE.Vector3());
          if (big < 1500 && c.y > -60 && Math.abs(c.x) < 1200 && Math.abs(c.z) < 900) {
            if (o.isInstancedMesh) { S.done.add(o); const k = Math.min(o.count, 3000); for (let i = 0; i < k; i++) { o.getMatrixAt(i, im); mw.multiplyMatrices(o.matrixWorld, im); one(g, mw, big, true); } meshes++; }
            else if (big > 1.6) { S.done.add(o); one(g, o.matrixWorld, big, false); meshes++; }
          }
        }
      }
      for (const c of o.children) visit(c);
    };
    const one = (g, M, big, inst) => {
      const P = g.attributes.position, I = g.index, T = (I ? I.count : P.count) / 3; if (inst) { g.boundingSphere ?? g.computeBoundingSphere(); const r = g.boundingSphere.radius * M.getMaxScaleOnAxis(); if (r < 0.9 || r > 200) return; }
      const seen = new Map(); const wantLen = inst ? 2.5 : 1.4; const id = (p) => `${Math.round(p.x * 25)},${Math.round(p.y * 25)},${Math.round(p.z * 25)}`; let area = 0; const stride = inst && T > 400 ? Math.ceil(T / 400) : 1;
      for (let t = 0; t < T; t += stride) {
        for (let k = 0; k < 3; k++) { const i = I ? I.getX(t * 3 + k) : t * 3 + k; v[k].fromBufferAttribute(P, i).applyMatrix4(M); }
        e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); n.crossVectors(e1, e2); const A = n.length() / 2; if (!(A > 1e-5)) continue; n.multiplyScalar(0.5 / A);
        // One point about every 14 square metres, far fewer on flat ground.
        const flat = Math.abs(n.y) > 0.96 && v[0].y < 6; area += (A * stride) / (flat ? 110 : 14); while (area > 0) { if (Math.random() < area) { let a = Math.random(), b = Math.random(); if (a + b > 1) { a = 1 - a; b = 1 - b; } S.points.push(v[0].x + e1.x * a + e2.x * b, v[0].y + e1.y * a + e2.y * b, v[0].z + e1.z * a + e2.z * b); } area -= 1; } area = 0;
        if (stride > 1 || T > 700000) continue;
        for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3]; if (a.distanceToSquared(b) < wantLen * wantLen) continue; const p = id(a), q = id(b); const key = p < q ? p + "|" + q : q + "|" + p; const h = seen.get(key); if (h) { if (h.n && h.n.dot(n) > 0.86) h.keep = false; else h.keep = true; h.n = null; } else seen.set(key, { n: n.clone(), a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], keep: true }); }
      }
      for (const h of seen.values()) if (h.keep) S.edges.push(...h.a, ...h.b);
    };
    if (S.scene) for (const c of S.scene.children) visit(c); return [meshes, S.edges.length / 6, S.points.length / 3];
  };
});
const bed = async () => { const b = await page.evaluate(async () => { const { bedHeight } = await import("/src/city/ocean.ts"); const W = 614, H = 534, a = new Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) a[j * W + i] = Math.max(0, Math.min(255, Math.round((bedHeight(-700 + i * 3, -780 + j * 3) + 24) * 9))); return a; }); writeFileSync(`${dir}/bed.u8`, Buffer.from(b)); };
await bed(); if (process.argv[3] === "bed") { await browser.close(); process.exit(0); }
for (const [i, s] of STOPS.entries()) {
  await page.evaluate((s) => window.__cityDebug.teleport(...s), s); await page.waitForTimeout(i ? 3500 : 9000);
  await page.evaluate((s) => window.__cityDebug.teleport(...s), s); await page.waitForTimeout(1200); console.log(s.join(","), JSON.stringify(await page.evaluate(() => window.__scan.take())));
}
writeFileSync(`${dir}/places.json`, JSON.stringify(await page.evaluate(() => window.__cityLiveMap.places()), null, 1));
for (const k of ["edges", "points"]) {
  const n = await page.evaluate((k) => { window.__out = new Uint8Array(new Float32Array(window.__scan[k]).buffer); return window.__out.length; }, k); const parts = [];
  for (let o = 0; o < n; o += 6e6) parts.push(Buffer.from(await page.evaluate(async ([o, e]) => { const b = new Blob([window.__out.subarray(o, e)]); return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(",")[1]); f.readAsDataURL(b); }); }, [o, o + 6e6]), "base64")); writeFileSync(`${dir}/${k}.f32`, Buffer.concat(parts)); console.log(k, n);
}
await browser.close();
