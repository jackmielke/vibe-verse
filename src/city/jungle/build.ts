/**
 * Drawing the Glass Jungle: the glass and its frame, the rock it floats on,
 * the rainforest, the falls, the Canopy Walk, the balcony and the Sky Bridge.
 * Static things are merged into one mesh per material; the small plants are
 * instanced. No real lights (see Glitch Guard): the sun does the work and the
 * glass is a fresnel tint.
 */
import * as THREE from "three";
import { Bin, at, between, rng } from "./kit";
import {
  BALCONY,
  BRIDGE,
  CAPYS,
  DOOR,
  DOOR_X,
  FALLS_R,
  GLASS_FOOT,
  GLASS_Y,
  KAPOKS,
  KEEL,
  OCULUS,
  PADS,
  PALMS,
  POOL,
  R,
  RIM,
  RING,
  SPUR,
  WALK,
  bridgeHeight,
  groundAt,
  walkHeight,
} from "./layout";

export interface JungleLook {
  group: THREE.Group;
  /** Hidden from far away. */
  inner: THREE.Group;
  textures: THREE.Texture[];
  /** Per frame: the falls and the mist. */
  tick(t: number): void;
  dispose(): void;
}

const C = (hex: number) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.max(0, Math.min(1, t)));

export function buildLook(low: boolean): JungleLook {
  const group = new THREE.Group();
  group.name = "glass-jungle";
  const inner = new THREE.Group();
  inner.name = "glass-jungle-inner";
  group.add(inner);
  const disposables: { dispose(): void }[] = [];
  const textures: THREE.Texture[] = [];
  const rand = rng(2026_12_22);

  const lit = (o: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o });
    disposables.push(m);
    return m;
  };
  const matGround = lit({ roughness: 0.95, flatShading: true });
  const matRock = lit({ roughness: 0.92, flatShading: true });
  const matBark = lit({ roughness: 0.9, flatShading: true });
  const matLeaf = lit({ roughness: 0.75, side: THREE.DoubleSide, flatShading: true });
  const matFrame = lit({ roughness: 0.35, metalness: 0.55 });
  const matConcrete = lit({ roughness: 0.7 });
  const matWood = lit({ roughness: 0.85 });

  /* ---------------------------------------------------------------- */
  /* The glass and its frame.                                          */
  /* ---------------------------------------------------------------- */
  {
    const ico = new THREE.IcosahedronGeometry(R, low ? 5 : 7).toNonIndexed();
    const p = ico.attributes.position;
    const keep: number[] = [];
    const edges = new Map<string, [THREE.Vector3, THREE.Vector3]>();
    const nodes = new Map<string, THREE.Vector3>();
    const key = (v: THREE.Vector3) => `${Math.round(v.x * 10)},${Math.round(v.y * 10)},${Math.round(v.z * 10)}`;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i).y += GLASS_Y;
      b.fromBufferAttribute(p, i + 1).y += GLASS_Y;
      c.fromBufferAttribute(p, i + 2).y += GLASS_Y;
      m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      if (Math.max(a.y, b.y, c.y) < 0.2) continue;
      if (m.x > 0 && Math.hypot(m.y - DOOR.y, m.z) < DOOR.r + 0.4) continue;
      if (m.y > OCULUS.y - 8 && Math.hypot(m.x, m.z) < OCULUS.r + 0.4) continue;
      keep.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        const ku = key(u), kv = key(v);
        const k = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
        if (!edges.has(k)) edges.set(k, [u.clone(), v.clone()]);
        if (!nodes.has(ku)) nodes.set(ku, u.clone());
        if (!nodes.has(kv)) nodes.set(kv, v.clone());
      }
    }
    ico.dispose();
    const glassGeo = new THREE.BufferGeometry();
    glassGeo.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3));
    glassGeo.computeVertexNormals();
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xd8f2ff,
      roughness: 0.06,
      metalness: 0.35,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Glass is clear looking straight through and silver at a grazing look.
    glassMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        `{
          float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);
          gl_FragColor.rgb += vec3(0.35, 0.45, 0.5) * fres * 0.5;
          gl_FragColor.a = clamp(gl_FragColor.a + fres * 0.42, 0.0, 0.62);
        }
        #include <dithering_fragment>`,
      );
    };
    disposables.push(glassMat);
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.name = "jungle-glass";
    glass.renderOrder = 6;
    group.add(glass);

    // The frame: one strut per edge and a hub at every node.
    const frame = new Bin();
    const pos: number[] = [];
    const w = 0.2;
    const d = new THREE.Vector3(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3(), out = new THREE.Vector3();
    for (const [u, v] of edges.values()) {
      d.subVectors(v, u);
      out.copy(u).add(v).multiplyScalar(0.5).sub(new THREE.Vector3(0, GLASS_Y, 0)).normalize();
      s1.crossVectors(d, out).normalize().multiplyScalar(w);
      s2.copy(out).multiplyScalar(w * 1.6);
      // A flat bar, deeper than it is wide, like the steel in the picture.
      const q = [
        [u.x - s1.x - s2.x * 0.5, u.y - s1.y - s2.y * 0.5, u.z - s1.z - s2.z * 0.5],
        [u.x + s1.x - s2.x * 0.5, u.y + s1.y - s2.y * 0.5, u.z + s1.z - s2.z * 0.5],
        [u.x + s1.x + s2.x * 0.5, u.y + s1.y + s2.y * 0.5, u.z + s1.z + s2.z * 0.5],
        [u.x - s1.x + s2.x * 0.5, u.y - s1.y + s2.y * 0.5, u.z - s1.z + s2.z * 0.5],
      ];
      const r = q.map(([x, y, z]) => [x + d.x, y + d.y, z + d.z]);
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        pos.push(...q[k], ...r[k], ...r[k2], ...q[k], ...r[k2], ...q[k2]);
      }
    }
    frame.tris(pos, 0xe9eef2);
    for (const n of nodes.values()) {
      frame.add(new THREE.OctahedronGeometry(0.42, 0), at(n.x, n.y, n.z), 0xf4f7f9);
    }
    // The door ring and the Rain Well's collar.
    frame.add(new THREE.TorusGeometry(DOOR.r, 0.95, 14, 72), at(DOOR_X, DOOR.y, 0, Math.PI / 2), 0xdcdedb);
    frame.add(new THREE.TorusGeometry(DOOR.r + 0.4, 0.55, 10, 72), at(DOOR_X - 1.4, DOOR.y, 0, Math.PI / 2), 0xc9ccc8);
    frame.add(new THREE.TorusGeometry(OCULUS.r, 1.2, 12, 64), at(0, OCULUS.y, 0, 0, 1, Math.PI / 2), 0xdcdedb);
    // The ring in the picture has a deep sleeve, a tunnel of concrete.
    const sleeve = new THREE.CylinderGeometry(DOOR.r - 0.6, DOOR.r - 0.6, 2.8, 64, 1, true);
    frame.add(sleeve, at(DOOR_X - 1, DOOR.y, 0, 0, 1, 0, Math.PI / 2), 0xd2d5d0);
    const fm = frame.mesh(matFrame, "jungle-frame");
    fm.castShadow = true;
    group.add(fm);
  }

  /* ---------------------------------------------------------------- */
  /* The floor and the rock under it.                                  */
  /* ---------------------------------------------------------------- */
  {
    const moss = C(0x356b26), dark = C(0x1b4217), path = C(0x8a6a45), sand = C(0xc9b083), stone = C(0x7c776a), rockC = C(0x8a7458), rockD = C(0x5e5246);
    const groundCol = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      const n = 0.5 + 0.5 * Math.sin(x * 0.37 + Math.cos(z * 0.29) * 2) * Math.cos(z * 0.41 - x * 0.13);
      let c = mix(dark, moss, n);
      if (r > GLASS_FOOT + 0.5) c = mix(c, mix(rockC, moss, 0.55), 0.6);
      const onPath = (x > 14 && Math.abs(z) < 2.6) || Math.abs(r - 45) < 1.4;
      if (onPath) c = mix(c, path, 0.7);
      if (Math.abs(r - WALK.r) < WALK.half + 0.8) c = mix(c, path, 0.3);
      if (r < POOL.r + 1.6) c = mix(c, sand, 1 - (r - POOL.r) / 1.6);
      if (r < POOL.r) c = mix(stone, sand, 0.3);
      return c;
    };
    const rings = low ? 40 : 60, segs = low ? 72 : 128;
    const pt = (i: number, j: number): [number, number, number] => {
      const r = (i / rings) * RIM;
      const a = (j / segs) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      return [x, groundAt(x, z) ?? 0, z];
    };
    const pos: number[] = [];
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
        if (i === 0) pos.push(...a, ...c, ...b);
        else pos.push(...a, ...c, ...b, ...a, ...d, ...c);
      }
    }
    const ground = new Bin();
    ground.tris(pos, (x, _y, z) => groundCol(x, z));
    const gm = ground.mesh(matGround, "jungle-floor");
    gm.receiveShadow = true;
    group.add(gm);

    // The rock: a jagged cone hanging under the rim.
    const rock = new Bin();
    const rp: number[] = [];
    const layers = 14, rs = low ? 40 : 64;
    const rk = (i: number, j: number): [number, number, number] => {
      const t = i / layers;
      const a = (j / rs) * Math.PI * 2;
      const n = 1 + 0.09 * Math.sin(a * 5 + i * 1.3) + 0.06 * Math.sin(a * 13 - i * 2.1) + (i > 0 ? (rng(i * 997 + j)() - 0.5) * 0.12 : 0);
      const r = i === 0 ? RIM + 0.6 : (RIM + 1) * Math.pow(1 - t, 0.85) * n;
      const y = i === 0 ? (groundAt(Math.cos(a) * (RIM - 0.01), Math.sin(a) * (RIM - 0.01)) ?? 0) + 0.4 : -1.2 - t * KEEL + Math.sin(a * 3 + i) * (i < layers ? 1.4 : 0);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    for (let i = 0; i < layers; i++) {
      for (let j = 0; j < rs; j++) {
        const a = rk(i, j), b = rk(i + 1, j), c = rk(i + 1, j + 1), d = rk(i, j + 1);
        rp.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    rock.tris(rp, (x, y, z) => {
      const n = 0.5 + 0.5 * Math.sin(x * 0.21 + y * 0.33) * Math.cos(z * 0.27 - y * 0.15);
      let c = mix(rockD, rockC, n);
      if (y > -6) c = mix(c, C(0x4e7a32), (y + 6) / 7 * 0.8);
      return c;
    });
    // Roots down the rock, like the picture's.
    const roots: THREE.Vector3[][] = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + rand() * 0.3;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 6; s++) {
        const t = s / 6;
        const r = (RIM + 1.4) * Math.pow(1 - t * 0.78, 0.85) + Math.sin(t * 9 + k) * 1.2;
        const aa = a + Math.sin(t * 4 + k) * 0.12;
        pts.push(new THREE.Vector3(Math.cos(aa) * r, 0.2 - t * KEEL * 0.78, Math.sin(aa) * r));
      }
      roots.push(pts);
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.55 - rand() * 0.2, 6, false);
      rock.add(tube, null, 0x5a4532);
    }
    const rm = rock.mesh(matRock, "jungle-rock");
    group.add(rm);

    // Vines hanging off the rim and the roots.
    const vines = new Bin();
    for (let k = 0; k < (low ? 70 : 150); k++) {
      const a = rand() * Math.PI * 2;
      const r0 = RIM + 0.3 - rand() * 3;
      const len = 3 + rand() * rand() * 22;
      const x = Math.cos(a) * r0, z = Math.sin(a) * r0;
      const y0 = (groundAt(Math.cos(a) * (RIM - 0.1), Math.sin(a) * (RIM - 0.1)) ?? 0) + 0.3;
      const pts: number[] = [];
      const n = 6;
      const w = 0.35 + rand() * 0.3;
      const tx = -Math.sin(a) * w, tz = Math.cos(a) * w;
      for (let s = 0; s < n; s++) {
        const t0 = s / n, t1 = (s + 1) / n;
        const out0 = Math.sin(t0 * 3) * 0.8, out1 = Math.sin(t1 * 3) * 0.8;
        const p0 = [x + Math.cos(a) * out0, y0 - t0 * len, z + Math.sin(a) * out0];
        const p1 = [x + Math.cos(a) * out1, y0 - t1 * len, z + Math.sin(a) * out1];
        const w0 = 1 - t0 * 0.7, w1 = 1 - t1 * 0.7;
        pts.push(p0[0] - tx * w0, p0[1], p0[2] - tz * w0, p1[0] - tx * w1, p1[1], p1[2] - tz * w1, p1[0] + tx * w1, p1[1], p1[2] + tz * w1);
        pts.push(p0[0] - tx * w0, p0[1], p0[2] - tz * w0, p1[0] + tx * w1, p1[1], p1[2] + tz * w1, p0[0] + tx * w0, p0[1], p0[2] + tz * w0);
      }
      const g = rand();
      vines.tris(pts, mix(C(0x2f6b25), C(0x6e9a3a), g));
    }
    group.add(vines.mesh(matLeaf, "jungle-vines"));
  }

  /* ---------------------------------------------------------------- */
  /* Trees.                                                            */
  /* ---------------------------------------------------------------- */
  const bark = new Bin();
  const leaves = new Bin();
  const leafG = [C(0x2e6b2a), C(0x3d8a33), C(0x1f5222), C(0x57a03d), C(0x2a7a40)];
  const lianaEnds: THREE.Vector3[] = [];
  for (const [kx, kz, kh, kr] of KAPOKS) {
    const g0 = groundAt(kx, kz) ?? 0;
    const tr = new THREE.CylinderGeometry(0.9, 1.9, kh * 0.72, 10, 4);
    bark.add(tr, at(kx, g0 + kh * 0.36, kz), (x, y) => mix(C(0x8d7d68), C(0x6f604f), Math.sin(y * 1.7 + x) * 0.5 + 0.5));
    // Buttress roots: thin triangular fins flaring out from the trunk.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + kx;
      const L = 2.6 + rand() * 1.6, H = 3 + rand() * 2.2;
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(L, 0);
      sh.quadraticCurveTo(L * 0.25, H * 0.2, 0, H);
      sh.lineTo(0, 0);
      const fin = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 5 });
      fin.translate(0.9, 0, -0.15);
      bark.add(fin, at(kx, g0 - 0.25, kz, a), 0x7a6a56);
    }
    // Branches and their crowns.
    for (let b = 0; b < 5; b++) {
      const a = (b / 5) * Math.PI * 2 + kz * 0.3;
      const y0 = g0 + kh * (0.5 + (b % 3) * 0.08);
      const len = kr * (0.55 + rand() * 0.25);
      const tip = new THREE.Vector3(kx + Math.cos(a) * len, g0 + kh * (0.78 + rand() * 0.12), kz + Math.sin(a) * len);
      bark.add(new THREE.CylinderGeometry(0.35, 0.65, 1, 6), between(new THREE.Vector3(kx, y0, kz), tip, 1), 0x7d6e5c);
      for (let k = 0; k < 4; k++) {
        const s = kr * (0.34 + rand() * 0.2);
        const blob = new THREE.IcosahedronGeometry(1, 1);
        leaves.add(blob, at(tip.x + (rand() - 0.5) * s, tip.y + (rand() - 0.3) * s * 0.5, tip.z + (rand() - 0.5) * s, rand() * 6, [s, s * 0.62, s]), leafG[(b + k) % leafG.length]);
      }
      if (b < 3) lianaEnds.push(tip.clone());
    }
    leaves.add(new THREE.IcosahedronGeometry(1, 1), at(kx, g0 + kh * 0.95, kz, 0, [kr * 0.6, kr * 0.3, kr * 0.6]), leafG[1]);
  }
  // Lianas from the crowns to the floor.
  for (const e of lianaEnds) {
    const gx = e.x + (rand() - 0.5) * 2, gz = e.z + (rand() - 0.5) * 2;
    const g = groundAt(gx, gz) ?? 0;
    const mid = new THREE.Vector3((e.x + gx) / 2 + 0.6, (e.y + g) / 2, (e.z + gz) / 2);
    bark.add(new THREE.CylinderGeometry(0.07, 0.07, 1, 4), between(e, mid, 1), 0x4f5d2e);
    bark.add(new THREE.CylinderGeometry(0.07, 0.07, 1, 4), between(mid, new THREE.Vector3(gx, g, gz), 1), 0x4f5d2e);
  }
  // The understory: smaller round-crowned trees filling the gaps.
  const under: [number, number, number][] = [];
  {
    let guard = 0;
    while (under.length < (low ? 26 : 52) && guard++ < 4000) {
      const a = rand() * Math.PI * 2, r = 15 + Math.sqrt(rand()) * 44;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(r - WALK.r) < WALK.half + 2.5 || (x > 12 && Math.abs(z) < 5) || Math.abs(r - 45) < 2.5) continue;
      if (KAPOKS.some(([kx, kz]) => Math.hypot(kx - x, kz - z) < 6)) continue;
      under.push([x, z, 7 + rand() * 7]);
    }
  }
  for (const [ux, uz, uh] of under) {
    const g0 = groundAt(ux, uz) ?? 0;
    bark.add(new THREE.CylinderGeometry(0.22, 0.36, uh * 0.75, 6), at(ux, g0 + uh * 0.37, uz, 0, 1, (rand() - 0.5) * 0.15, (rand() - 0.5) * 0.15), 0x6f604f);
    for (let k = 0; k < 3; k++) {
      const s = uh * (0.26 + rand() * 0.14);
      leaves.add(new THREE.IcosahedronGeometry(1, 1), at(ux + (rand() - 0.5) * s, g0 + uh * (0.72 + rand() * 0.2), uz + (rand() - 0.5) * s, rand() * 6, [s, s * 0.7, s]), leafG[(k + Math.floor(ux)) & 3]);
    }
  }
  // Palms.
  for (const [px, pz, ph] of PALMS) {
    const g0 = groundAt(px, pz) ?? 0;
    const lean = rand() * Math.PI * 2;
    let prev = new THREE.Vector3(px, g0, pz);
    const segs = 6;
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const nx = px + Math.cos(lean) * t * t * ph * 0.18, nz = pz + Math.sin(lean) * t * t * ph * 0.18;
      const next = new THREE.Vector3(nx, g0 + t * ph, nz);
      bark.add(new THREE.CylinderGeometry(0.22, 0.27, 1, 7), between(prev, next, 1), s % 2 ? 0x9c8a6a : 0x8a7958);
      prev = next;
    }
    const top = prev;
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * Math.PI * 2 + rand() * 0.3;
      const L = 4.2 + rand() * 1.2;
      const pts: number[] = [];
      const n = 6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const P = (t: number, side: number) => {
        const w = Math.sin(Math.PI * Math.min(1, t * 1.1)) * 0.75 * side;
        const out = t * L;
        const y = top.y + Math.sin(t * 1.6) * 1.1 - t * t * 2.4;
        return [top.x + ca * out - sa * w, y - Math.abs(w) * 0.25, top.z + sa * out + ca * w];
      };
      for (let s = 0; s < n; s++) {
        const t0 = s / n, t1 = (s + 1) / n;
        const m0 = P(t0, 0), m1 = P(t1, 0), l0 = P(t0, -1), l1 = P(t1, -1), r0 = P(t0, 1), r1 = P(t1, 1);
        pts.push(...m0, ...l1, ...m1, ...m0, ...l0, ...l1, ...m0, ...m1, ...r1, ...m0, ...r1, ...r0);
      }
      leaves.tris(pts, leafG[(f + 1) % 4]);
    }
  }
  {
    const bm = bark.mesh(matBark, "jungle-bark");
    bm.castShadow = true;
    inner.add(bm);
    const lm = leaves.mesh(matLeaf, "jungle-leaves");
    lm.castShadow = true;
    group.add(lm);
  }

  /* ---------------------------------------------------------------- */
  /* Undergrowth, instanced.                                           */
  /* ---------------------------------------------------------------- */
  const spots = (n: number, ok: (x: number, z: number) => boolean) => {
    const out: [number, number][] = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 30) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (GLASS_FOOT - 2);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (ok(x, z)) out.push([x, z]);
    }
    return out;
  };
  const clear = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    if (r < POOL.r + 1.5) return false;
    if (Math.abs(r - WALK.r) < WALK.half + 1.2) return false;
    if (x > 12 && Math.abs(z) < 3.6) return false;
    if (Math.abs(r - 45) < 2.2) return false;
    return true;
  };
  const fernGeo = (() => {
    const b = new Bin();
    for (let f = 0; f < 7; f++) {
      const a = (f / 7) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts: number[] = [];
      const n = 4;
      const P = (t: number, side: number) => {
        const w = Math.sin(Math.PI * t) * 0.22 * side;
        return [ca * t * 1.1 - sa * w, Math.sin(t * 2.2) * 0.75 - t * t * 0.35, sa * t * 1.1 + ca * w];
      };
      for (let s = 0; s < n; s++) {
        const t0 = s / n, t1 = (s + 1) / n;
        pts.push(...P(t0, 0), ...P(t1, -1), ...P(t1, 0), ...P(t0, 0), ...P(t0, -1), ...P(t1, -1), ...P(t0, 0), ...P(t1, 0), ...P(t1, 1), ...P(t0, 0), ...P(t1, 1), ...P(t0, 1));
      }
      b.tris(pts, 0xffffff);
    }
    return b.mesh(matLeaf, "fern").geometry;
  })();
  const bigLeafGeo = (() => {
    const b = new Bin();
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI * 2 + 0.4;
      const ca = Math.cos(a), sa = Math.sin(a);
      b.add(new THREE.CylinderGeometry(0.03, 0.05, 1, 4), between({ x: 0, y: 0, z: 0 }, { x: ca * 0.5, y: 1.2, z: sa * 0.5 }, 1), 0xffffff);
      const pts: number[] = [];
      const P = (t: number, side: number) => {
        const w = Math.sin(Math.PI * Math.min(1, t)) * 0.55 * side;
        return [ca * (0.5 + t * 1.3) - sa * w, 1.2 + Math.sin(t * 2) * 0.2 - t * t * 0.6, sa * (0.5 + t * 1.3) + ca * w];
      };
      for (let s = 0; s < 4; s++) {
        const t0 = s / 4, t1 = (s + 1) / 4;
        pts.push(...P(t0, 0), ...P(t1, -1), ...P(t1, 0), ...P(t0, 0), ...P(t0, -1), ...P(t1, -1), ...P(t0, 0), ...P(t1, 0), ...P(t1, 1), ...P(t0, 0), ...P(t1, 1), ...P(t0, 1));
      }
      b.tris(pts, 0xffffff);
    }
    return b.mesh(matLeaf, "bigleaf").geometry;
  })();
  const flowerGeo = (() => {
    const b = new Bin();
    b.add(new THREE.CylinderGeometry(0.02, 0.03, 0.9, 4), at(0, 0.45, 0), 0x3d7a2a);
    for (let k = 0; k < 5; k++) b.add(new THREE.ConeGeometry(0.09, 0.32, 4), at(0, 0.55 + k * 0.13, 0, k * 1.3, 1, 0, k % 2 ? 1.1 : -1.1), 0xffffff);
    return b.mesh(matLeaf, "flower").geometry;
  })();
  const plant = (geo: THREE.BufferGeometry, list: [number, number][], scale: [number, number], tint: (i: number) => THREE.Color, name: string) => {
    const mesh = new THREE.InstancedMesh(geo, matLeaf, list.length);
    mesh.name = name;
    const m = new THREE.Matrix4();
    list.forEach(([x, z], i) => {
      const s = scale[0] + rand() * (scale[1] - scale[0]);
      m.compose(new THREE.Vector3(x, (groundAt(x, z) ?? 0) - 0.05, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6.28, 0)), new THREE.Vector3(s, s, s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint(i));
    });
    mesh.computeBoundingSphere();
    disposables.push(geo);
    inner.add(mesh);
    return mesh;
  };
  plant(fernGeo, spots(low ? 260 : 560, clear), [1.0, 2.3], () => mix(C(0x2f7a2a), C(0x6fae45), rand()), "jungle-ferns");
  plant(bigLeafGeo, spots(low ? 90 : 200, clear), [1.0, 1.9], () => mix(C(0x1f5f2a), C(0x3f8f3a), rand()), "jungle-bigleaves");
  const flowerCols = [C(0xe8432f), C(0xff9a1f), C(0xf2d23a), C(0xe8459a)];
  plant(flowerGeo, spots(low ? 60 : 140, clear), [0.9, 1.4], (i) => flowerCols[i % 4], "jungle-flowers");
  // The rim outside the glass: ferns and bushes along the edge.
  plant(
    fernGeo.clone(),
    Array.from({ length: low ? 50 : 110 }, () => {
      const a = rand() * Math.PI * 2, r = GLASS_FOOT + 1.6 + rand() * (RIM - GLASS_FOOT - 2.4);
      return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
    }).filter(([x, z]) => !(x > BALCONY.x0 - 4 && Math.abs(z) < BALCONY.half + 1)),
    [1.2, 2.4],
    () => mix(C(0x2f6b25), C(0x6e9a3a), rand()),
    "jungle-rim-ferns",
  );

  /* ---------------------------------------------------------------- */
  /* Water.                                                            */
  /* ---------------------------------------------------------------- */
  const streak = document.createElement("canvas");
  streak.width = 64;
  streak.height = 256;
  {
    const g = streak.getContext("2d")!;
    g.clearRect(0, 0, 64, 256);
    for (let i = 0; i < 70; i++) {
      const x = rand() * 64, w = 1 + rand() * 4, y = rand() * 256, h = 40 + rand() * 180;
      const gr = g.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(0.5, `rgba(255,255,255,${0.35 + rand() * 0.6})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(x, y, w, h);
      g.fillRect(x, y - 256, w, h);
    }
  }
  const fallsTex = new THREE.CanvasTexture(streak);
  fallsTex.wrapS = fallsTex.wrapT = THREE.RepeatWrapping;
  fallsTex.repeat.set(5, 3);
  const fallsTex2 = fallsTex.clone();
  fallsTex2.needsUpdate = true;
  fallsTex2.repeat.set(4, 2);
  textures.push(fallsTex, fallsTex2);
  const fallH = OCULUS.y + 1;
  const fallsMat = new THREE.MeshBasicMaterial({ map: fallsTex, color: 0xeaf7ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const fallsMat2 = new THREE.MeshBasicMaterial({ map: fallsTex2, color: 0xbfe6ff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  disposables.push(fallsMat, fallsMat2);
  const falls = new THREE.Mesh(new THREE.CylinderGeometry(FALLS_R, FALLS_R * 1.18, fallH, 28, 1, true), fallsMat);
  falls.position.y = fallH / 2 - 0.3;
  falls.renderOrder = 4;
  falls.name = "jungle-falls";
  const falls2 = new THREE.Mesh(new THREE.CylinderGeometry(FALLS_R * 0.82, FALLS_R, fallH, 24, 1, true), fallsMat2);
  falls2.position.y = fallH / 2 - 0.3;
  falls2.renderOrder = 4;
  group.add(falls, falls2);
  disposables.push(falls.geometry, falls2.geometry);

  const poolMat = new THREE.MeshStandardMaterial({ color: 0x2a8f86, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.86 });
  disposables.push(poolMat);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(POOL.r + 1.2, 56), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = -0.18;
  pool.renderOrder = 2;
  pool.name = "jungle-pool";
  inner.add(pool);
  disposables.push(pool.geometry);

  // Mist and the cloud that lives in the Rain Well.
  const puff = document.createElement("canvas");
  puff.width = puff.height = 64;
  {
    const g = puff.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, "rgba(255,255,255,0.9)");
    gr.addColorStop(0.5, "rgba(255,255,255,0.35)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const puffTex = new THREE.CanvasTexture(puff);
  textures.push(puffTex);
  const mistMat = new THREE.SpriteMaterial({ map: puffTex, color: 0xf2fbff, transparent: true, opacity: 0.55, depthWrite: false });
  const cloudMat = new THREE.SpriteMaterial({ map: puffTex, color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
  disposables.push(mistMat, cloudMat);
  const mists: { s: THREE.Sprite; a: number; r: number; y: number; k: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(mistMat);
    const k = 5 + rand() * 4;
    s.scale.set(k, k, 1);
    s.renderOrder = 5;
    inner.add(s);
    mists.push({ s, a: rand() * 6.28, r: FALLS_R + rand() * 3, y: 0.8 + rand() * 2.5, k });
  }
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(cloudMat);
    const a = (i / 9) * Math.PI * 2;
    const k = 7 + rand() * 5;
    s.scale.set(k, k * 0.7, 1);
    s.position.set(Math.cos(a) * (OCULUS.r * 0.55), OCULUS.y - 1.5 + rand() * 3, Math.sin(a) * (OCULUS.r * 0.55));
    s.renderOrder = 7;
    group.add(s);
  }

  /* ---------------------------------------------------------------- */
  /* The Canopy Walk, the spur and the Falls Platform.                  */
  /* ---------------------------------------------------------------- */
  {
    const wood = new Bin();
    const plank = C(0x9b7448), plank2 = C(0x86623b), rope = C(0xc9b48a), post = C(0x5d4630);
    const deck: number[] = [];
    const sides: number[] = [];
    const step = (Math.PI / 180) * 1.5;
    const ri = WALK.r - WALK.half, ro = WALK.r + WALK.half, th = 0.28;
    for (let a = WALK.a0; a < WALK.a2 - 1e-6; a += step) {
      const b = Math.min(WALK.a2, a + step);
      const ha = walkHeight(a)! + 0.02, hb = walkHeight(b)! + 0.02;
      const P = (r: number, t: number, h: number): [number, number, number] => [Math.cos(t) * r, h, Math.sin(t) * r];
      deck.push(...P(ri, a, ha), ...P(ri, b, hb), ...P(ro, b, hb), ...P(ri, a, ha), ...P(ro, b, hb), ...P(ro, a, ha));
      deck.push(...P(ri, a, ha - th), ...P(ro, b, hb - th), ...P(ri, b, hb - th), ...P(ri, a, ha - th), ...P(ro, a, ha - th), ...P(ro, b, hb - th));
      for (const r of [ri, ro]) sides.push(...P(r, a, ha), ...P(r, a, ha - th), ...P(r, b, hb - th), ...P(r, a, ha), ...P(r, b, hb - th), ...P(r, b, hb));
    }
    let flip = 0;
    wood.tris(deck, (x, y, z) => ((Math.floor(Math.atan2(z, x) * 60) + flip++ * 0) % 2 ? plank : plank2));
    wood.tris(sides, post);
    // Posts, rails and the poles that hold it up.
    const railTops: [number, number, number][][] = [[], []];
    for (let a = WALK.a0; a <= WALK.a2 + 1e-6; a += (Math.PI / 180) * 4) {
      const h = walkHeight(Math.min(a, WALK.a2))!;
      const spurGap = a > WALK.a1 && Math.abs(a - SPUR.a) < (SPUR.half + 0.4) / WALK.r;
      [ri - 0.15, ro + 0.15].forEach((r, side) => {
        if (side === 0 && spurGap) return;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (h > 0.5) wood.add(new THREE.BoxGeometry(0.12, 1.05, 0.12), at(x, h + 0.52, z), post);
        railTops[side].push([x, h + 1.05, z]);
      });
      if (h > 1.2 && Math.round((a - WALK.a0) / ((Math.PI / 180) * 4)) % 4 === 0) {
        for (const r of [ri + 0.3, ro - 0.3]) {
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          const g = groundAt(x, z) ?? 0;
          wood.add(new THREE.CylinderGeometry(0.16, 0.2, 1, 6), between({ x, y: g - 0.3, z }, { x, y: h - th, z }, 1), post);
        }
      }
    }
    for (const line of railTops) {
      for (let i = 1; i < line.length; i++) {
        const [ax, ay, az] = line[i - 1], [bx, by, bz] = line[i];
        if (Math.hypot(bx - ax, bz - az) > 3) continue;
        if (ay < 0.9 && by < 0.9) continue;
        wood.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), between({ x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }, 1), rope);
      }
    }
    // The spur in to the falls.
    const ca = Math.cos(SPUR.a), sa = Math.sin(SPUR.a);
    const len = SPUR.r1 - SPUR.r0 + 0.6, mid = (SPUR.r0 + SPUR.r1) / 2 + 0.1;
    wood.add(new THREE.BoxGeometry(len, th, SPUR.half * 2), at(ca * mid, WALK.top + 0.02 - th / 2, sa * mid, -SPUR.a), plank);
    for (const side of [-1, 1]) {
      const ox = -sa * (SPUR.half + 0.15) * side, oz = ca * (SPUR.half + 0.15) * side;
      for (let s = SPUR.r0 + 0.6; s <= SPUR.r1 - 0.4; s += 2.4) wood.add(new THREE.BoxGeometry(0.12, 1.05, 0.12), at(ca * s + ox, WALK.top + 0.52, sa * s + oz), post);
      wood.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), between({ x: ca * (SPUR.r0 + 0.4) + ox, y: WALK.top + 1.05, z: sa * (SPUR.r0 + 0.4) + oz }, { x: ca * (SPUR.r1 - 0.2) + ox, y: WALK.top + 1.05, z: sa * (SPUR.r1 - 0.2) + oz }, 1), rope);
    }
    // The Falls Platform: a ring of planks round the falls.
    const ring = new THREE.RingGeometry(RING.r0, RING.r1, 48, 1);
    ring.rotateX(-Math.PI / 2);
    wood.add(ring, at(0, WALK.top + 0.02, 0), plank2);
    const ringU = new THREE.RingGeometry(RING.r0, RING.r1, 48, 1);
    ringU.rotateX(Math.PI / 2);
    wood.add(ringU, at(0, WALK.top - th, 0), post);
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const nearSpur = Math.abs(((a - SPUR.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < (SPUR.half + 0.5) / RING.r1;
      for (const r of [RING.r0 - 0.15, RING.r1 + 0.15]) {
        if (r > RING.r1 && nearSpur) continue;
        wood.add(new THREE.BoxGeometry(0.1, 1.05, 0.1), at(Math.cos(a) * r, WALK.top + 0.52, Math.sin(a) * r), post);
      }
    }
    wood.add(new THREE.TorusGeometry(RING.r0 - 0.15, 0.05, 4, 64), at(0, WALK.top + 1.05, 0, 0, 1, Math.PI / 2), rope);
    wood.add(new THREE.TorusGeometry(RING.r1 + 0.15, 0.05, 4, 64, Math.PI * 2 - 0.5), at(0, WALK.top + 1.05, 0, -(SPUR.a + 0.25), 1, Math.PI / 2), rope);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const x = Math.cos(a) * (RING.r1 - 0.4), z = Math.sin(a) * (RING.r1 - 0.4);
      wood.add(new THREE.CylinderGeometry(0.22, 0.28, 1, 6), between({ x, y: -0.8, z }, { x, y: WALK.top - th, z }, 1), post);
    }
    // Lily pads.
    for (const [x, z] of PADS) wood.add(new THREE.CircleGeometry(0.9, 10).rotateX(-Math.PI / 2), at(x, -0.15, z), 0x3f9a3a);
    // Capybara Beach: a flat warm rock.
    const [cx, cz] = CAPYS[1];
    wood.add(new THREE.CylinderGeometry(3.2, 3.6, 0.5, 9), at(cx + 1, (groundAt(cx, cz) ?? 0) - 0.15, cz + 2), 0x9a8f7c);
    const wm = wood.mesh(matWood, "jungle-walk");
    wm.castShadow = true;
    wm.receiveShadow = true;
    inner.add(wm);
  }

  /* ---------------------------------------------------------------- */
  /* The balcony and the Sky Bridge.                                   */
  /* ---------------------------------------------------------------- */
  {
    const conc = new Bin();
    const L = BALCONY.x1 - BALCONY.x0 + 2;
    conc.add(new THREE.BoxGeometry(L, 0.7, BALCONY.half * 2 + 0.6), at(BALCONY.x0 - 1 + L / 2, -0.35, 0), 0xe6e7e2);
    conc.add(new THREE.BoxGeometry(L - 4, 0.5, BALCONY.half * 2 - 2), at(BALCONY.x0 + L / 2, -0.95, 0), 0xcfd1cc);
    // Struts under it, back into the rock.
    for (const z of [-BALCONY.half + 1, BALCONY.half - 1]) conc.add(new THREE.CylinderGeometry(0.25, 0.25, 1, 8), between({ x: BALCONY.x1 - 1, y: -0.7, z }, { x: GLASS_FOOT - 2, y: -9, z: z * 0.6 }, 1), 0xbfc2bd);
    // Rail posts (the panels are glass).
    for (const side of [-1, 1]) {
      for (let x = BALCONY.x0 + 0.5; x <= BALCONY.x1; x += 2.2) conc.add(new THREE.BoxGeometry(0.1, 1.1, 0.1), at(x, 0.55, side * (BALCONY.half + 0.2)), 0xf3f4f1);
      conc.add(new THREE.BoxGeometry(L - 1, 0.08, 0.14), at(BALCONY.x0 + L / 2 - 1, 1.12, side * (BALCONY.half + 0.2)), 0xf3f4f1);
      conc.add(new THREE.BoxGeometry(0.1, 1.1, BALCONY.half - BRIDGE.half), at(BALCONY.x1 + 0.2, 0.55, side * (BALCONY.half + BRIDGE.half) / 2), 0xf3f4f1);
    }
    const cm = conc.mesh(matConcrete, "jungle-balcony");
    cm.receiveShadow = true;
    group.add(cm);
    const railGlass = new THREE.MeshStandardMaterial({ color: 0xcfefff, transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide });
    disposables.push(railGlass);
    for (const side of [-1, 1]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(L - 1, 1.0), railGlass);
      pane.position.set(BALCONY.x0 + L / 2 - 1, 0.55, side * (BALCONY.half + 0.2));
      pane.renderOrder = 5;
      group.add(pane);
      disposables.push(pane.geometry);
    }

    // The Sky Bridge: planks on cables, down to the airport.
    const br = new Bin();
    const plank = C(0xa77d4f), plank2 = C(0x8e6a42), rope = C(0xd6c49c), steel = C(0x9aa3a8);
    const n = Math.ceil(BRIDGE.x1 - BRIDGE.x0);
    for (let i = 0; i < n; i++) {
      const x0 = BRIDGE.x0 + i, x1 = Math.min(BRIDGE.x1, x0 + 1);
      const y0 = bridgeHeight(x0)!, y1 = bridgeHeight(x1)!;
      const len = Math.hypot(x1 - x0, y1 - y0);
      br.add(new THREE.BoxGeometry(len * 0.92, 0.12, BRIDGE.half * 2), at((x0 + x1) / 2, (y0 + y1) / 2 - 0.06, 0, 0, 1, 0, Math.atan2(y1 - y0, x1 - x0)), i % 2 ? plank : plank2);
    }
    // Rails: posts and two ropes a side; and the long cables from the towers.
    for (const side of [-1, 1]) {
      const z = side * (BRIDGE.half + 0.18);
      let prev: THREE.Vector3 | null = null;
      for (let x = BRIDGE.x0; x <= BRIDGE.x1 + 0.01; x += 3) {
        const y = bridgeHeight(Math.min(x, BRIDGE.x1))!;
        br.add(new THREE.BoxGeometry(0.1, 1.1, 0.1), at(x, y + 0.5, z), plank2);
        const top = new THREE.Vector3(x, y + 1.08, z);
        if (prev) {
          br.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 4), between(prev, top, 1), rope);
          br.add(new THREE.CylinderGeometry(0.035, 0.035, 1, 4), between(prev.clone().setY(prev.y - 0.5), top.clone().setY(top.y - 0.5), 1), rope);
        }
        prev = top;
      }
      // Towers at both ends and the main cables between them, with hangers.
      const tA = new THREE.Vector3(BRIDGE.x0 + 0.6, 0, side * (BRIDGE.half + 0.6));
      const tB = new THREE.Vector3(BRIDGE.x1 - 0.6, BRIDGE.y1, side * (BRIDGE.half + 0.6));
      br.add(new THREE.BoxGeometry(0.5, 9, 0.5), at(tA.x, tA.y + 4.5, tA.z), steel);
      br.add(new THREE.BoxGeometry(0.5, 9, 0.5), at(tB.x, tB.y + 4.5, tB.z), steel);
      let last: THREE.Vector3 | null = null;
      const segs = 24;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const x = tA.x + (tB.x - tA.x) * t;
        const deckY = bridgeHeight(x)!;
        const y = tA.y + 9 + (tB.y - tA.y) * t - Math.sin(Math.PI * t) * 7.2;
        const p = new THREE.Vector3(x, Math.max(y, deckY + 1.4), tA.z);
        if (last) br.add(new THREE.CylinderGeometry(0.09, 0.09, 1, 5), between(last, p, 1), steel);
        if (s > 0 && s < segs) br.add(new THREE.CylinderGeometry(0.025, 0.025, 1, 3), between(p, new THREE.Vector3(x, deckY + 1.08, z), 1), steel);
        last = p;
      }
    }
    // Prayer-flag bunting along the towers' tops, for colour.
    const flags = [0xe8432f, 0xf2d23a, 0x2f9be8, 0x3fbf5a, 0xffffff];
    for (let s = 0; s < 40; s++) {
      const t = (s + 0.5) / 40;
      const x = BRIDGE.x0 + 0.6 + (BRIDGE.x1 - BRIDGE.x0 - 1.2) * t;
      const y = 9 + BRIDGE.y1 * t - Math.sin(Math.PI * t) * 7.2;
      const deck = bridgeHeight(x)!;
      const yy = Math.max(y, deck + 1.4) - 0.3;
      for (const side of [-1, 1]) {
        br.tris([x - 0.35, yy, side * (BRIDGE.half + 0.6), x + 0.35, yy, side * (BRIDGE.half + 0.6), x, yy - 0.6, side * (BRIDGE.half + 0.6)], flags[s % flags.length]);
      }
    }
    const bm = br.mesh(matLeaf, "jungle-bridge");
    bm.castShadow = true;
    group.add(bm);
  }

  /* ---------------------------------------------------------------- */
  /* Signs.                                                            */
  /* ---------------------------------------------------------------- */
  const sign = (lines: string[], w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = Math.round((512 * h) / w);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#1f3b25";
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = "#d9c38c";
    g.lineWidth = 8;
    g.strokeRect(10, 10, cv.width - 20, cv.height - 20);
    g.fillStyle = "#f3ead2";
    g.textAlign = "center";
    g.textBaseline = "middle";
    lines.forEach((l, i) => {
      const big = i === 0;
      g.font = `${big ? "bold " : ""}${big ? Math.round(cv.height * 0.3) : Math.round(cv.height * 0.15)}px Georgia, serif`;
      g.fillText(l, cv.width / 2, cv.height * (big ? 0.38 : 0.62 + (i - 1) * 0.17), cv.width - 40);
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    disposables.push(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    disposables.push(m.geometry);
    return m;
  };
  {
    const a = sign(["THE GLASS JUNGLE", "Sky Bridge to the door. Mind the macaws."], 6, 2.2);
    a.position.set(BRIDGE.x1 - 1.5, BRIDGE.y1 + 3.2, BRIDGE.half + 2.4);
    a.rotation.y = -Math.PI / 2 + 0.5;
    group.add(a);
    const b = sign(["THE GLASS JUNGLE", "Eight kinds of animal. Find them all."], 5, 1.8);
    b.position.set(BALCONY.x1 - 6, 1.8, -BALCONY.half + 0.2);
    group.add(b);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.2, 0.15), matConcrete);
    post.position.set(BRIDGE.x1 - 1.5, BRIDGE.y1 + 1.6, BRIDGE.half + 2.4);
    disposables.push(post.geometry);
    group.add(post);
  }

  return {
    group,
    inner,
    textures,
    tick(t: number) {
      fallsTex.offset.y = (t * 0.55) % 1;
      fallsTex2.offset.y = (t * 0.42 + 0.3) % 1;
      fallsTex2.offset.x = (t * 0.01) % 1;
      for (const m of mists) {
        const a = m.a + t * 0.25;
        const y = m.y + ((t * 0.5 + m.a) % 3);
        m.s.position.set(Math.cos(a) * m.r, y, Math.sin(a) * m.r);
        m.s.material.opacity = 0.55;
      }
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
