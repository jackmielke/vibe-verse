/**
 * The outside of the Life Star: a blue planet you could hold a door open in.
 *
 * It is a seed, not a weapon. Four thousand hull cells (the dual of an
 * icosphere, so they are hexagons) over a glowing skin that shows through the
 * seams, patches of real garden where land would be with grass hanging off
 * them, a crown of spires on top, and at the front the Bloom: two rings of
 * petals round the mouth of the dock. The Life Beam and Pip, the little dusty
 * moon it wakes up, are here too.
 *
 * All of it is lit by arithmetic from the sky's own sun direction: no real
 * lights, no shadows, no fog (it hangs past the city's fog on purpose, so it
 * fades itself a little toward the horizon colour instead).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BEAM, CENTER, MOUTH, PIP, R, liftPoint, beamPower, pipLife, type V3 } from "./layout";
import { rng } from "./kit";

export interface SkyLook {
  /** Toward the sun (or the moon), world. */
  sun: THREE.Vector3;
  /** The horizon's colour, linear. */
  haze: THREE.Color;
  night: boolean;
}

const TAIL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const HULL_VERT = /* glsl */ `
  attribute vec3 color; attribute vec4 cell;
  varying vec3 vCol; varying vec4 vCell; varying vec3 vN; varying vec3 vP; varying vec3 vV;
  void main() {
    vCol = color; vCell = cell; vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    vP = p.xyz; vN = normalize(mat3(modelMatrix) * n);
    vec4 w = modelMatrix * p; vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const HULL_FRAG = /* glsl */ `
  uniform float uTime, uNight, uCharge; uniform vec3 uSun, uHaze;
  varying vec3 vCol; varying vec4 vCell; varying vec3 vN; varying vec3 vP; varying vec3 vV;
  float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vN); vec3 v = normalize(vV); float dist = length(vV);
    float kind = vCell.x; float r = vCell.y; vec2 q = vCell.zw;
    float day = 1.0 - uNight;
    float sun = max(0.0, dot(n, uSun) * 0.8 + 0.2);
    vec3 light = mix(vec3(0.10, 0.15, 0.26), vec3(0.42, 0.52, 0.66), day) * (0.65 + 0.35 * n.y)
               + sun * mix(vec3(0.22, 0.30, 0.44), vec3(1.05, 0.96, 0.84), day);
    float lod = clamp(1.0 - dist / 420.0, 0.0, 1.0);
    vec3 base = vCol;
    // Fine plating inside a cell, only when you are near enough to see it.
    if (kind < 2.5 && lod > 0.0) {
      vec2 g = fract(q * vec2(0.5, 0.8) + r * 7.0); vec2 e = min(g, 1.0 - g);
      base *= mix(1.0, 0.72 + 0.28 * smoothstep(0.02, 0.05, min(e.x, e.y)), lod);
      base *= 1.0 - 0.22 * lod * step(0.8, h1(floor(q * vec2(0.5, 0.8) + r * 7.0)));
    }
    vec3 c = base * light;
    if (kind > 0.5 && kind < 1.5) { // windows, somebody home
      vec2 k = q * vec2(1.1, 1.7); vec2 f = fract(k); float h = h1(floor(k) + r * 91.0);
      float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.75) * step(0.52, h);
      float near = clamp(1.6 - dist / 260.0, 0.0, 1.0);
      vec3 tone = mix(vec3(1.0, 0.78, 0.42), vec3(0.55, 0.92, 1.0), step(0.8, h));
      c += mix(vec3(0.6, 0.62, 0.6) * 0.34, tone * win, near) * (0.35 + 1.15 * uNight);
    }
    if (kind > 2.5 && kind < 3.5) c += vCol * (0.25 + 0.75 * uNight) * (0.8 + 0.2 * sin(uTime + r * 30.0)); // lamps
    // Air: a soft blue edge, and a little of the horizon in everything far off.
    float rim = pow(1.0 - abs(dot(n, v)), 2.6);
    c += rim * mix(vec3(0.10, 0.34, 0.62), vec3(0.34, 0.52, 0.66), day) * 0.8;
    c = mix(c, uHaze, clamp((dist - 180.0) / 1500.0, 0.0, 0.42));
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;

export interface Exterior {
  /** Station coordinates (put it at CENTER). */
  group: THREE.Group;
  /** World coordinates: the lift's column of light. */
  worldGroup: THREE.Group;
  update(dt: number, t: number, sky: SkyLook, o: { near: number; inside: boolean; window: boolean; scoped: boolean; beamT: number | null; lift: boolean }): void;
  /** 0 to 1, for a script. */
  life(): number;
  dispose(): void;
}

/** Hexagon cells over a sphere. */
function buildHull(detail: number, keepOut: (d: THREE.Vector3) => boolean, rand: () => number) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const p = ico.getAttribute("position");
  const verts: THREE.Vector3[] = [];
  const key = new Map<string, number>();
  const faces: Array<[number, number, number]> = [];
  const idOf = (i: number) => {
    const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
    let id = key.get(k);
    if (id === undefined) {
      id = verts.length;
      key.set(k, id);
      verts.push(new THREE.Vector3().fromBufferAttribute(p, i));
    }
    return id;
  };
  for (let i = 0; i < p.count; i += 3) faces.push([idOf(i), idOf(i + 1), idOf(i + 2)]);
  const around: THREE.Vector3[][] = verts.map(() => []);
  for (const [a, b, c] of faces) {
    const m = new THREE.Vector3().add(verts[a]).add(verts[b]).add(verts[c]).normalize();
    around[a].push(m);
    around[b].push(m);
    around[c].push(m);
  }
  ico.dispose();

  const pos: number[] = [], nor: number[] = [], col: number[] = [], cell: number[] = [], idx: number[] = [];
  const land: THREE.Vector3[] = [];
  const blues = [0x2467b8, 0x2f7fd0, 0x3f93dc, 0x1d58a4, 0x5aa9e6].map((c) => new THREE.Color(c));
  const greens = [0x3f9a4f, 0x57b25a, 0x2f8550, 0x86c765].map((c) => new THREE.Color(c));
  const pale = new THREE.Color(0xbfe4f7);
  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), c = new THREE.Color();
  verts.forEach((d, vi) => {
    if (keepOut(d)) return;
    const ring = around[vi];
    t1.set(0, 1, 0).cross(d);
    if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
    t1.normalize();
    t2.copy(d).cross(t1);
    ring.sort((a, b) => Math.atan2(a.dot(t2), a.dot(t1)) - Math.atan2(b.dot(t2), b.dot(t1)));
    const n = Math.sin(d.x * 3.1 + 1.3) + Math.sin(d.y * 4.3 - d.x * 2.1) + Math.sin(d.z * 3.7 + d.y * 2.6 + 0.6) + 0.5 * Math.sin(d.x * 9 + d.z * 7) + 0.4 * Math.sin(d.y * 11 - d.z * 6);
    const r = rand();
    const isLand = n > 1.05;
    let kind = 0;
    let h = 0.3 + rand() * 0.5;
    if (isLand) {
      kind = 2.8 - 0.1; // garden: plating off, lamps off
      c.copy(greens[Math.floor(rand() * greens.length)]);
      h = 1.0 + (n - 1.05) * 1.3;
      if (rand() < 0.75) land.push(d.clone().multiplyScalar(R + h));
    } else {
      c.copy(blues[Math.floor(rand() * blues.length)]);
      if (n > 0.86) c.lerp(pale, 0.75); // a pale shore round every garden
      else if (r < 0.17) {
        kind = 1;
        c.multiplyScalar(0.55);
        h = 0.9 + rand() * 1.3;
      } else if (r > 0.95) {
        h = 2.2 + rand() * 1.6;
        c.lerp(pale, 0.4);
      }
    }
    const k2 = isLand ? 2.45 : kind;
    const rr = rand();
    const base = pos.length / 3;
    // Top: a fan, its corners' normals leaning out a little so edges catch the light.
    const push = (q: THREE.Vector3, rad: number, nx: number, ny: number, nz: number, shade: number) => {
      pos.push(q.x * rad, q.y * rad, q.z * rad);
      nor.push(nx, ny, nz);
      col.push(c.r * shade, c.g * shade, c.b * shade);
      cell.push(k2, rr, q.dot(t1) * R, q.dot(t2) * R);
    };
    push(d, R + h + (isLand ? 0.5 : 0.12), d.x, d.y, d.z, 1.06);
    const m = ring.length;
    const q = new THREE.Vector3(), nn = new THREE.Vector3();
    for (const v of ring) {
      q.copy(d).lerp(v, 0.93).normalize();
      nn.copy(v).sub(d).normalize().multiplyScalar(0.35).add(d).normalize();
      push(q, R + h, nn.x, nn.y, nn.z, 0.94);
    }
    for (let i = 0; i < m; i++) idx.push(base, base + 1 + i, base + 1 + ((i + 1) % m));
    // Skirt.
    const sb = pos.length / 3;
    for (const v of ring) {
      q.copy(d).lerp(v, 0.93).normalize();
      nn.copy(v).sub(d).normalize();
      push(q, R + h, nn.x, nn.y, nn.z, 0.7);
      push(q, R - 1.2, nn.x, nn.y, nn.z, 0.35);
    }
    for (let i = 0; i < m; i++) {
      const a = sb + i * 2, b = sb + ((i + 1) % m) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("cell", new THREE.Float32BufferAttribute(cell, 4));
  g.setIndex(idx);
  return { g, land };
}

/** Give plain geometry the hull's attributes. */
function asHull(g: THREE.BufferGeometry, color: number, kind = 0, r = 0.5, scale = 1): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  const c = new THREE.Color(color);
  const col = new Float32Array(n * 3), cell = new Float32Array(n * 4);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < n; i++) {
    col.set([c.r, c.g, c.b], i * 3);
    cell.set([kind, r, (uv ? uv.getX(i) : 0) * 20 * scale, (uv ? uv.getY(i) : 0) * 20 * scale], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("cell", new THREE.BufferAttribute(cell, 4));
  g.deleteAttribute("uv");
  if (!g.index) g.setIndex([...Array(n).keys()]);
  return g;
}

export function buildExterior(opts: { lowDetail: boolean; groundY: number }): Exterior {
  const low = opts.lowDetail;
  const rand = rng(77);
  const group = new THREE.Group();
  group.name = "life-star-outside";
  const worldGroup = new THREE.Group();
  worldGroup.name = "life-star-lift";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const u = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uCharge: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uHaze: { value: new THREE.Color() },
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, parent = group) => {
    keep(g);
    const o = new THREE.Mesh(g, m);
    o.name = name;
    parent.add(o);
    return o;
  };

  // ---- The hull ------------------------------------------------------------------------
  const hullMat = keep(new THREE.ShaderMaterial({ vertexShader: HULL_VERT, fragmentShader: HULL_FRAG, uniforms: u }));
  const mouthDir = new THREE.Vector3(0, MOUTH.y, -Math.sqrt(R * R - MOUTH.r * MOUTH.r)).normalize();
  const cosOut = Math.cos(Math.asin(42 / R));
  const { g: hullG, land } = buildHull(low ? 12 : 19, (d) => d.dot(mouthDir) > cosOut, rand);
  const hullParts = [hullG];

  // The collar: from the mouth's lip out over the ragged edge of the cells.
  const collarParts: THREE.BufferGeometry[] = [];
  {
    const prof: Array<[number, number]> = [[24, 138], [24, 152], [26, 154], [30, 152.6], [31, 150], [40, 149.4], [41, 147.5], [47, 144.6], [48, 141]];
    const g = new THREE.LatheGeometry(prof.reverse().map(([r, z]) => new THREE.Vector2(r, z)), low ? 40 : 72);
    g.rotateX(-Math.PI / 2); // +y to -z
    g.translate(0, MOUTH.y, 0);
    g.computeVertexNormals();
    collarParts.push(asHull(g, 0xcfeaf6, 0, 0.3, 3));
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const b = new THREE.BoxGeometry(1.2, 3.4, 1.4);
      b.rotateZ(a - Math.PI / 2);
      b.translate(Math.cos(a) * 35.5, MOUTH.y + Math.sin(a) * 35.5, -150.4);
      collarParts.push(asHull(b, i % 3 ? 0x3f86c4 : 0xffd27a, i % 3 ? 0 : 3, i / 48));
    }
  }
  // The crown.
  {
    const spire = (x: number, z: number, h: number, w: number, tip: number) => {
      const y0 = Math.sqrt(Math.max(0, R * R - x * x - z * z)) - 2;
      const g = new THREE.LatheGeometry(
        [[w * 1.7, 0], [w * 1.2, 1.5], [w, 3], [w * 0.86, h * 0.35], [w * 1.25, h * 0.38], [w * 1.25, h * 0.42], [w * 0.7, h * 0.46], [w * 0.42, h * 0.74], [w * 0.66, h * 0.77], [w * 0.3, h * 0.81], [0.12, h]].map(([a, b]) => new THREE.Vector2(a, b)),
        12,
      );
      g.computeVertexNormals();
      g.translate(x, y0, z);
      hullParts.push(asHull(g, 0x9ccbe8, 1, rand(), 2));
      const s = new THREE.SphereGeometry(w * 0.34, 8, 6);
      s.translate(x, y0 + h, z);
      hullParts.push(asHull(s, tip, 3, rand()));
    };
    spire(0, 0, 44, 5, 0xffd27a);
    for (let i = 0; i < 6; i++) spire(Math.cos(i * 1.047) * 13, Math.sin(i * 1.047) * 13, 22 + (i % 2) * 7, 2.6, 0x9ff3ff);
    for (let i = 0; i < 10; i++) spire(Math.cos(i * 0.628 + 0.2) * 27, Math.sin(i * 0.628 + 0.2) * 27, 11 + (i % 3) * 3, 1.8, 0xff9ee0);
  }
  const hullMerged = mergeGeometries(hullParts, false)!;
  hullParts.forEach((g) => g.dispose());
  const hullMesh = mesh(hullMerged, hullMat, "life-star-hull");
  /** What would hang in the way of the bridge's window: gone while you look out of it. */
  const inTheWay: THREE.Object3D[] = [];
  const collar = mergeGeometries(collarParts, false)!;
  collarParts.forEach((g) => g.dispose());
  inTheWay.push(mesh(collar, hullMat, "life-star-collar"));

  // Trees on the gardens, so the green has an edge against the sky.
  {
    const g = keep(asHull(new THREE.IcosahedronGeometry(1, low ? 0 : 1), 0x3d9450, 2.45, 0.5));
    const n = Math.min(land.length, low ? 220 : 900);
    const im = new THREE.InstancedMesh(g, hullMat, n);
    im.name = "life-star-trees";
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const d = land[Math.floor((i / n) * land.length)];
      o.position.copy(d);
      o.position.x += (rand() - 0.5) * 4;
      o.position.z += (rand() - 0.5) * 4;
      o.up.set(0, 1, 0);
      o.lookAt(0, 0, 0);
      const s = 1.2 + rand() * 2.1;
      o.scale.set(s, s, s * 1.25);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    }
    im.computeBoundingSphere();
    group.add(im);
    inTheWay.push(im);
  }

  // Grass that has run over the edge of its garden and hangs down the hull.
  {
    const BLADES = 5;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let b = 0; b < BLADES; b++) {
      const x0 = (b / (BLADES - 1) - 0.5) * 1.25, len = 0.6 + 0.4 * Math.abs(Math.sin(b * 2.4 + 1)), n = 7;
      for (let k = 0; k <= n; k++) {
        const y = k / n, w = 0.27 * (1 - y * y * 0.9);
        for (const q of [-1, 1]) {
          pos.push(x0 * (1 + y * 0.25) + q * w + Math.sin(y * 3 + b) * 0.1, y * len, 0.05 * b);
          uv.push(q, y);
        }
        if (k < n) {
          const j = pos.length / 3 - 2;
          idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
        }
      }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    // `at` is where the root is, `size` how wide and how long it falls.
    const at: number[] = [], size: number[] = [];
    const spots = land.filter((d) => d.y > -122 && !(d.z < -118 && Math.hypot(d.x, d.y - MOUTH.y) < 44));
    // Most of it at the gardens' edges (the low cells), where it has somewhere to fall.
    const brink = spots.filter((d) => d.length() < R + 1.5);
    const n = low ? 600 : 2100;
    for (let i = 0; i < n; i++) {
      const edge = rand() < 0.62 && brink.length > 0;
      const from = edge ? brink : spots;
      const d = from[Math.floor(rand() * from.length)];
      const p = new THREE.Vector3(d.x + (rand() - 0.5) * 9, d.y + (rand() - 0.5) * 9, d.z + (rand() - 0.5) * 9).setLength(d.length() + 0.35);
      at.push(p.x, p.y, p.z);
      // Short on top, where it only stands up; long down the sides.
      const side = Math.sqrt(Math.max(0, 1 - (p.y / R) ** 2));
      size.push(2 + rand() * 2.2, ((edge ? 9 : 4) + rand() * rand() * (edge ? 30 : 14)) * (0.3 + 0.7 * side), rand());
    }
    g.setAttribute("at", new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
    g.setAttribute("size", new THREE.InstancedBufferAttribute(new Float32Array(size), 3));
    const m = keep(new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: u,
      vertexShader: `attribute vec3 at, size; uniform float uTime; varying float vY, vS; varying vec3 vN, vV;
        void main() {
          vec3 n0 = normalize(at); vec3 e = normalize(cross(vec3(0.0, 1.0, 0.0), n0));
          // Follow the curve down until it is steep, then hang.
          float ang = position.y * size.y / ${R.toFixed(1)}; float a0 = asin(n0.y);
          vec3 down = normalize(cross(n0, e)); down *= down.y > 0.0 ? -1.0 : 1.0;
          float on = min(ang, max(0.0, a0));
          vec3 p = (n0 * cos(on) + down * sin(on)) * length(at) - vec3(0.0, (ang - on) * ${R.toFixed(1)}, 0.0);
          float y = position.y; float sway = sin(uTime * 1.1 + size.z * 40.0 + y * 2.0) * y * y * 0.5;
          p += n0 * (sin(y * 2.6) * 1.1 + 0.25) + e * (position.x * size.x + sway);
          vN = normalize(n0 + e * position.x * 0.5); vY = y; vS = size.z;
          vec4 w = modelMatrix * vec4(p, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `uniform float uNight; uniform vec3 uSun, uHaze; varying float vY, vS; varying vec3 vN, vV;
        void main() {
          float dist = length(vV); float day = 1.0 - uNight; vec3 n = normalize(vN);
          vec3 c = mix(vec3(0.04, 0.22, 0.07), vec3(0.22, 0.55, 0.16), vY); c = mix(c, vec3(0.45, 0.68, 0.2), step(0.75, vS) * vY * 0.7);
          vec3 light = mix(vec3(0.16, 0.22, 0.32), vec3(0.5, 0.56, 0.6), day) + max(0.0, dot(n, uSun)) * mix(vec3(0.12, 0.16, 0.24), vec3(1.0, 0.92, 0.75), day);
          c *= light;
          // A bead of light at the tip of some, at night.
          c += vec3(0.5, 1.0, 0.7) * smoothstep(0.9, 1.0, vY) * step(0.6, vS) * uNight * 1.2;
          c = mix(c, uHaze, clamp((dist - 180.0) / 1500.0, 0.0, 0.42));
          gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
    }));
    const grass = new THREE.InstancedMesh(g, m, n);
    // Every blade places itself from `at`; the matrices stay where they are.
    for (let i = 0; i < n; i++) grass.setMatrixAt(i, new THREE.Matrix4());
    grass.name = "life-star-grass";
    grass.frustumCulled = false;
    group.add(grass);
    inTheWay.push(grass);
  }

  // The skin under the cells: light in the seams, a slow pulse from the Bloom.
  const skinMat = keep(new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime, uNight, uCharge; varying vec3 vP;
      void main() {
        float a = acos(clamp(-vP.z, -1.0, 1.0));
        float p = pow(0.5 + 0.5 * sin(a * 14.0 - uTime * 1.3), 6.0);
        float w = 0.5 + 0.5 * sin(vP.x * 23.0 + sin(vP.y * 17.0 + uTime * 0.4) * 2.0);
        vec3 c = mix(vec3(0.10, 0.55, 0.85), vec3(0.35, 1.0, 0.75), w) * (0.45 + 0.75 * p);
        c *= 0.55 + 0.75 * uNight; c += uCharge * vec3(0.9, 1.0, 0.5) * p;
        gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
  }));
  {
    // Leave the mouth open: a sphere from the collar back.
    const g = new THREE.SphereGeometry(R - 0.7, 64, 40, 0, Math.PI * 2, Math.asin(42 / R), Math.PI - Math.asin(42 / R));
    g.rotateX(-Math.PI / 2);
    inTheWay.push(mesh(g, skinMat, "life-star-skin"));
  }

  // ---- The Bloom -------------------------------------------------------------------------
  const petalMat = keep(new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: u,
    vertexShader: `varying vec2 vU; varying vec3 vN; varying vec3 vV; varying float vI;
      void main() { vU = uv; mat4 m = modelMatrix * instanceMatrix; vN = normalize(mat3(m) * normal); vec4 w = m * vec4(position, 1.0);
        vV = cameraPosition - w.xyz; vI = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uNight, uCharge; uniform vec3 uSun, uHaze; varying vec2 vU; varying vec3 vN; varying vec3 vV; varying float vI;
      void main() {
        vec3 v = normalize(vV); vec3 n = normalize(vN); if (dot(n, v) < 0.0) n = -n; float dist = length(vV);
        float x = abs(vU.x - 0.5) * 2.0; float y = vU.y;
        vec3 c = mix(vec3(0.05, 0.22, 0.55), vec3(0.28, 0.66, 0.92), smoothstep(0.0, 0.5, y));
        c = mix(c, vec3(1.0, 0.62, 0.72), smoothstep(0.55, 0.88, y)); c = mix(c, vec3(1.0, 0.86, 0.5), smoothstep(0.88, 1.0, y));
        float day = 1.0 - uNight;
        float li = max(0.0, dot(n, uSun)) + 0.35 * max(0.0, dot(-n, uSun));
        vec3 light = mix(vec3(0.16, 0.2, 0.32), vec3(0.5, 0.56, 0.66), day) + li * mix(vec3(0.2, 0.26, 0.36), vec3(0.95, 0.88, 0.78), day);
        // Veins: a spine and ribs that light runs along, out to the tip.
        float rib = abs(fract(y * 11.0 - x * 2.6) - 0.5); float aw = 0.02 + dist * 0.00025;
        float vein = smoothstep(0.05 + aw, 0.02, rib * 0.6) * step(x, 0.94) + smoothstep(0.05 + aw, 0.01, x);
        float edge = smoothstep(0.9, 0.97, x);
        float run = pow(0.5 + 0.5 * sin(y * 9.0 - uTime * 2.0 + vI * 0.5), 3.0);
        vec3 col = c * light * (1.0 - 0.25 * vein);
        col += (vein * (0.12 + run * 0.6) + edge * 0.45) * mix(vec3(0.4, 0.95, 1.0), vec3(1.0, 0.85, 0.5), y) * (0.35 + 0.75 * uNight + uCharge * 2.0);
        col = mix(col, uHaze, clamp((dist - 180.0) / 1500.0, 0.0, 0.42));
        gl_FragColor = vec4(col, 1.0); ${TAIL} }`,
  }));
  const petalG = (len: number, wid: number) => {
    const nx = 8, ny = low ? 10 : 18;
    const g = new THREE.PlaneGeometry(1, 1, nx, ny);
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      const x = (uv.getX(i) - 0.5) * 2, y = uv.getY(i);
      const w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + y * 0.84)), 0.62) * (y > 0.995 ? 0.02 : 1);
      // Along +y, cupped toward -z, the tip curling back out.
      p.setXYZ(i, x * w, y * len, -(1 - x * x) * 0 - 7 * Math.sin(y * Math.PI) * (len / 50) - x * x * w * 0.3);
    }
    g.computeVertexNormals();
    return keep(g);
  };
  const ringsOf = [
    { im: new THREE.InstancedMesh(petalG(58, 11.5), petalMat, 12), n: 12, r: 44, z: -144, rest: 1.12, wide: 1.34, off: 0 },
    { im: new THREE.InstancedMesh(petalG(38, 8.5), petalMat, 12), n: 12, r: 31, z: -151, rest: 0.72, wide: 1.06, off: Math.PI / 12 },
  ];
  ringsOf.forEach((r, i) => {
    r.im.name = `life-star-petals-${i}`;
    r.im.frustumCulled = false;
    group.add(r.im);
    inTheWay.push(r.im);
  });
  const o3 = new THREE.Object3D();
  o3.rotation.order = "ZYX";
  const setPetals = (open: number, t: number) => {
    for (const r of ringsOf) {
      for (let i = 0; i < r.n; i++) {
        const a = (i / r.n) * Math.PI * 2 + r.off;
        const lean = r.rest + (r.wide - r.rest) * open + Math.sin(t * 0.5 + i * 0.52) * 0.03;
        o3.position.set(Math.cos(a) * r.r, MOUTH.y + Math.sin(a) * r.r, r.z);
        // Local +y starts along the radius; lean is how far it has opened from straight ahead.
        o3.rotation.set(-(Math.PI / 2 - lean), 0, a - Math.PI / 2);
        o3.updateMatrix();
        r.im.setMatrixAt(i, o3.matrix);
      }
      r.im.instanceMatrix.needsUpdate = true;
    }
  };
  setPetals(0, 0);

  // The veil over the mouth: a shimmer you fly through.
  const veilU = { uTime: u.uTime, uK: { value: 0.5 }, uCharge: u.uCharge };
  const veilMat = keep(new THREE.ShaderMaterial({
    uniforms: veilU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime, uK, uCharge; varying vec2 vU;
      void main() { float r = length(vU); float a = atan(vU.y, vU.x);
        float w = pow(0.5 + 0.5 * sin(a * 12.0 + sin(r * 9.0 - uTime * 1.4) * 2.0 + uTime * 0.3), 3.0);
        float ring = smoothstep(0.08, 0.0, abs(fract(r * 2.5 - uTime * 0.25) - 0.5) * 0.5);
        vec3 c = mix(vec3(0.3, 0.9, 1.0), vec3(1.0, 0.8, 0.6), r) * (0.10 + 0.30 * w * r + 0.14 * ring + pow(r, 8.0) * 0.6);
        c = c * uK + uCharge * vec3(0.8, 1.0, 0.5) * (1.2 - r);
        gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
  }));
  const veil = mesh(new THREE.CircleGeometry(MOUTH.r, 48), veilMat, "life-star-veil");
  veil.position.set(0, MOUTH.y, -151);
  veil.renderOrder = 4;
  inTheWay.push(veil);

  // ---- The lift's column of light ------------------------------------------------------------
  const liftU = { uTime: u.uTime, uK: { value: 0.2 } };
  const liftMat = keep(new THREE.ShaderMaterial({
    uniforms: liftU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vU; varying vec3 vN; varying vec3 vV; void main() { vU = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uK; varying vec2 vU; varying vec3 vN; varying vec3 vV;
      void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
        float p = pow(0.5 + 0.5 * sin(vU.x * 90.0 - uTime * 3.0), 8.0); float s = 0.5 + 0.5 * sin(vU.y * 18.85 + vU.x * 60.0 - uTime * 2.0);
        vec3 c = mix(vec3(0.35, 0.95, 1.0), vec3(0.6, 1.0, 0.7), vU.x) * f * (0.35 + 0.5 * p + 0.25 * s) * uK;
        c *= smoothstep(1.0, 0.94, vU.x);
        gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
  }));
  {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) pts.push(new THREE.Vector3(...liftPoint(i / 40, opts.groundY)));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), low ? 40 : 80, 2, 12);
    const m = mesh(g, liftMat, "life-star-lift-beam", worldGroup);
    m.renderOrder = 4;
  }

  // ---- Pip -----------------------------------------------------------------------------------
  const pipU = { uTime: u.uTime, uSun: u.uSun, uHaze: u.uHaze, uNight: u.uNight, uLife: { value: 0 }, uHit: { value: new THREE.Vector3() } };
  const beamFrom = new THREE.Vector3(0, MOUTH.y, -172);
  const pipAt = new THREE.Vector3(PIP.x, PIP.y, PIP.z);
  pipU.uHit.value.copy(beamFrom).sub(pipAt).normalize();
  const PIP_LIT = /* glsl */ `
    vec3 pipLight(vec3 n) { float day = 1.0 - uNight; return mix(vec3(0.14, 0.18, 0.3), vec3(0.4, 0.48, 0.6), day) + max(0.0, dot(n, uSun)) * mix(vec3(0.3, 0.36, 0.5), vec3(1.05, 0.95, 0.82), day); }`;
  const pipMat = keep(new THREE.ShaderMaterial({
    uniforms: pipU,
    vertexShader: `attribute float hgt; varying vec3 vP; varying vec3 vN; varying float vH; varying vec3 vV; void main() { vP = normalize(position); vH = hgt; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uNight, uLife; uniform vec3 uSun, uHaze, uHit; varying vec3 vP; varying vec3 vN; varying float vH; varying vec3 vV; ${PIP_LIT}
      void main() { vec3 n = normalize(vN); float a = acos(clamp(dot(vP, uHit), -1.0, 1.0)) / 3.1416; a += 0.03 * sin(vP.x * 19.0 + vP.y * 23.0);
        float k = smoothstep(a, a + 0.07, uLife * 1.12);
        vec3 dust = mix(vec3(0.13, 0.12, 0.15), vec3(0.46, 0.43, 0.41), smoothstep(-0.6, 0.45, vH));
        vec3 sea = mix(vec3(0.03, 0.22, 0.5), vec3(0.08, 0.55, 0.72), smoothstep(-0.8, -0.05, vH));
        vec3 land = mix(vec3(0.85, 0.78, 0.5), vec3(0.22, 0.6, 0.25), smoothstep(0.0, 0.14, vH)); land = mix(land, vec3(0.95), smoothstep(0.75, 0.95, vH));
        float dry = step(-0.03, vH); vec3 live = mix(sea, land, dry); vec3 nn = mix(vP, n, mix(0.25, 1.0, dry)); vec3 c = mix(dust * pipLight(n), live * pipLight(mix(n, normalize(nn), k)), k);
        float front = smoothstep(0.1, 0.0, abs(uLife * 1.12 - a - 0.03)) * step(0.001, uLife) * step(uLife, 0.999);
        c += front * vec3(0.7, 1.4, 0.6);
        c += k * pow(1.0 - abs(dot(normalize(mix(n, vP, k)), normalize(vV))), 2.5) * vec3(0.25, 0.6, 0.9);
        c = mix(c, uHaze, clamp((length(vV) - 180.0) / 1500.0, 0.0, 0.42));
        gl_FragColor = vec4(c, 1.0); ${TAIL} }`,
  }));
  const pip = new THREE.Group();
  pip.name = "life-star-pip";
  pip.position.copy(pipAt);
  group.add(pip);
  const pipShut: THREE.Object3D[] = [], pipOpen: THREE.Object3D[] = [];
  const craters = Array.from({ length: 16 }, () => ({ d: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), r: 0.12 + rand() * 0.26 }));
  const pipH = (d: THREE.Vector3) => {
    let h = 0.45 * Math.sin(d.x * 4 + 1) * Math.cos(d.y * 3.4 - d.z * 2) + 0.3 * Math.sin(d.z * 7 + d.x * 3) + 0.14 * Math.sin(d.y * 15 + d.x * 11);
    for (const c of craters) {
      const a = d.angleTo(c.d) / c.r;
      if (a < 1.25) h += a < 1 ? -0.45 * (1 - a * a) : 0.22 * (1.25 - a) * 4 * 0.25;
    }
    return h;
  };
  {
    const g = new THREE.SphereGeometry(1, low ? 40 : 80, low ? 28 : 56);
    const p = g.getAttribute("position");
    const h = new Float32Array(p.count);
    const d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      h[i] = pipH(d);
      d.multiplyScalar(PIP.r + h[i] * 2.3);
      p.setXYZ(i, d.x, d.y, d.z);
    }
    g.setAttribute("hgt", new THREE.BufferAttribute(h, 1));
    g.computeVertexNormals();
    mesh(g, pipMat, "life-star-pip-ground", pip);
    // A sleepy face, turned to the station. The eyes open when the garden comes.
    const ink = keep(new THREE.MeshBasicMaterial({ color: 0x14121c, fog: false }));
    const toStar = pipAt.clone().negate().add(new THREE.Vector3(0, 20, -90)).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(toStar).normalize();
    const upP = toStar.clone().cross(side);
    const on = (o: THREE.Object3D, a: number, b: number) => {
      const q = toStar.clone().addScaledVector(side, a).addScaledVector(upP, b).normalize();
      o.position.copy(q).multiplyScalar(PIP.r + 1.6);
      o.up.copy(upP);
      o.lookAt(pipAt.clone().addScaledVector(q, 60).sub(pipAt));
      pip.add(o);
    };
    const lid = keep(new THREE.TorusGeometry(1.9, 0.34, 8, 24, Math.PI).rotateZ(Math.PI));
    const eye = keep(new THREE.SphereGeometry(1.5, 20, 14).scale(0.85, 1.3, 0.5));
    for (const s of [-1, 1]) {
      const shut = new THREE.Mesh(lid, ink), wide = new THREE.Mesh(eye, ink);
      on(shut, s * 0.36, 0.1);
      on(wide, s * 0.36, 0.1);
      pipShut.push(shut);
      pipOpen.push(wide);
    }
    const smile = new THREE.Mesh(keep(new THREE.TorusGeometry(1.5, 0.3, 8, 20, Math.PI).rotateZ(Math.PI)), ink);
    on(smile, 0, -0.16);
    // Its trees and flowers, waiting underground.
    const n = low ? 90 : 260;
    const tg = keep(new THREE.IcosahedronGeometry(1, 1));
    const treeMat = keep(new THREE.ShaderMaterial({
      uniforms: pipU,
      vertexShader: `uniform float uLife; uniform vec3 uHit; varying vec3 vN; varying vec3 vC;
        void main() { vec3 at = instanceMatrix[3].xyz; float a = acos(clamp(dot(normalize(at), uHit), -1.0, 1.0)) / 3.1416;
          float k = smoothstep(a + 0.03, a + 0.16, uLife * 1.2); k *= 1.0 + 0.35 * sin(k * 3.1416);
          mat3 m = mat3(instanceMatrix); vN = normalize(mat3(modelMatrix) * m * normal); vC = instanceColor;
          vec4 w = modelMatrix * vec4(at + m * position * k, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uNight; uniform vec3 uSun; varying vec3 vN; varying vec3 vC; ${PIP_LIT}
        void main() { gl_FragColor = vec4(vC * pipLight(normalize(vN)), 1.0); ${TAIL} }`,
    }));
    const im = new THREE.InstancedMesh(tg, treeMat, n);
    im.name = "life-star-pip-trees";
    const o = new THREE.Object3D();
    const cc = [0x3fae55, 0x67c95f, 0xff9ecb, 0xffd166, 0xfff1f6].map((c) => new THREE.Color(c));
    let i = 0;
    for (let tries = 0; i < n && tries < 6000; tries++) {
      d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const hh = pipH(d);
      if (hh < 0.08 || hh > 0.75) continue;
      o.position.copy(d).multiplyScalar(PIP.r + hh * 1.7 + 0.3);
      o.lookAt(0, 0, 0);
      const s = 0.35 + rand() * 0.75;
      o.scale.set(s, s, s * 1.4);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      im.setColorAt(i, cc[rand() < 0.7 ? Math.floor(rand() * 2) : 2 + Math.floor(rand() * 3)]);
      i++;
    }
    im.count = i;
    im.computeBoundingSphere();
    pip.add(im);
  }

  // ---- The Life Beam ---------------------------------------------------------------------------
  const beamU = { uTime: u.uTime, uK: { value: 0 }, uGrow: { value: 0 } };
  const beamMat = keep(new THREE.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vU; varying vec3 vN; varying vec3 vV; void main() { vU = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uK, uGrow; varying vec2 vU; varying vec3 vN; varying vec3 vV;
      void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.2);
        float h1 = pow(0.5 + 0.5 * sin(vU.x * 6.2832 * 2.0 + vU.y * 34.0 - uTime * 14.0), 5.0);
        float h2 = pow(0.5 + 0.5 * sin(-vU.x * 6.2832 * 3.0 + vU.y * 22.0 - uTime * 9.0), 6.0);
        vec3 c = vec3(0.55, 1.0, 0.45) * h1 * 1.5 + vec3(1.0, 0.8, 0.35) * h2 * 1.3 + vec3(0.6, 1.0, 0.85) * 0.28;
        gl_FragColor = vec4(c * f * uK * step(vU.y, uGrow), 1.0); ${TAIL} }`,
  }));
  const beam = new THREE.Group();
  beam.name = "life-star-beam";
  {
    const dir = pipAt.clone().sub(beamFrom);
    const L = dir.length() - PIP.r * 0.7;
    for (const r of [1.4, 4.2, 7]) {
      const g = new THREE.CylinderGeometry(r * 0.8, r, L, 24, 1, true);
      g.translate(0, L / 2, 0);
      const m = mesh(g, beamMat, "life-star-beam", beam);
      m.renderOrder = 5;
      m.frustumCulled = false;
    }
    beam.position.copy(beamFrom);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    beam.visible = false;
    group.add(beam);
  }
  // Petals of light that burst off Pip when it wakes.
  const burstN = low ? 160 : 420;
  const burstU = { uT: { value: 0 }, uScale: { value: low ? 500 : 800 } };
  const burstMat = keep(new THREE.ShaderMaterial({
    uniforms: burstU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT, uScale; attribute vec3 dir; attribute vec4 rnd; varying vec3 vC; void main() {
        float k = 1.0 - exp(-uT * (0.5 + rnd.x)); vec3 p = position + dir * k * (12.0 + 34.0 * rnd.y); p.y -= uT * uT * 0.25 * rnd.z; p.x += sin(uT * 2.0 + rnd.w * 30.0) * 1.4 * k;
        vC = mix(vec3(0.6, 1.0, 0.5), mix(vec3(1.0, 0.55, 0.8), vec3(1.0, 0.85, 0.45), step(0.5, rnd.z)), step(0.45, rnd.w)) * max(0.0, 1.0 - uT / 9.0) * step(0.0, uT);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uScale * (0.5 + rnd.x) / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = 1.0 - dot(q, q); if (d <= 0.0) discard; gl_FragColor = vec4(vC * d * d, 1.0); ${TAIL} }`,
  }));
  {
    const g = keep(new THREE.BufferGeometry());
    const p: number[] = [], dd: number[] = [], rr: number[] = [];
    const d = new THREE.Vector3();
    for (let i = 0; i < burstN; i++) {
      d.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      p.push(d.x * PIP.r, d.y * PIP.r, d.z * PIP.r);
      dd.push(d.x, d.y, d.z);
      rr.push(rand(), rand(), rand(), rand());
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("dir", new THREE.Float32BufferAttribute(dd, 3));
    g.setAttribute("rnd", new THREE.Float32BufferAttribute(rr, 4));
    const pts = new THREE.Points(g, burstMat);
    pts.name = "life-star-burst";
    pts.frustumCulled = false;
    pts.visible = false;
    pip.add(pts);
  }
  const burst = pip.children[pip.children.length - 1];

  let open = 0;
  let night = 0;
  return {
    group,
    worldGroup,
    update(dt, t, sky, o) {
      u.uTime.value = t % 1000;
      night += ((sky.night ? 1 : 0) - night) * Math.min(1, dt * 0.8);
      u.uNight.value = night;
      u.uSun.value.copy(sky.sun).normalize();
      u.uHaze.value.copy(sky.haze);
      const wantOpen = o.near < 260 ? 1 : 0;
      open += (wantOpen - open) * Math.min(1, dt * 0.7);
      // Petals sway; from across the bay every other frame is plenty.
      for (const x of inTheWay) x.visible = !o.window;
      hullMesh.visible = !o.scoped;
      if (!o.inside || o.beamT !== null) setPetals(open, t);
      veilU.uK.value = 0.1 + 0.6 * Math.min(1, Math.max(0, o.near - 170) / 500);
      liftU.uK.value = o.lift ? 0.7 : 0.12 + 0.22 * night;
      const bt = o.beamT;
      const life = bt === null ? 0 : pipLife(bt);
      pipU.uLife.value = life;
      for (const e of pipShut) e.visible = life < 0.75;
      for (const e of pipOpen) {
        e.visible = life >= 0.75;
        e.scale.y = t % 4.3 < 0.13 ? 0.1 : 1;
      }
      const power = bt === null ? 0 : beamPower(bt);
      const charge = bt === null || bt > BEAM.off ? 0 : bt < BEAM.charge ? bt / BEAM.charge : power;
      u.uCharge.value = charge * charge;
      beam.visible = power > 0;
      if (bt !== null) {
        beamU.uK.value = power;
        beamU.uGrow.value = Math.max(0, (bt - BEAM.charge) / (BEAM.hit - BEAM.charge));
        const since = bt - BEAM.hit;
        burst.visible = since > 0 && since < 9;
        burstU.uT.value = Math.max(0, since);
      } else burst.visible = false;
    },
    life: () => pipU.uLife.value,
    dispose() {
      trash.forEach((x) => x.dispose());
      ringsOf.forEach((r) => r.im.dispose());
      group.removeFromParent();
      worldGroup.removeFromParent();
    },
  };
}

export const CENTER_V = new THREE.Vector3(...(CENTER as V3));
