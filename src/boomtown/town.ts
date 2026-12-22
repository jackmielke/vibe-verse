/**
 * Boomtown: the picture.
 *
 * Built entirely from `BOXES` and `POSTS` in rules.ts, so what you see is
 * what stops paint. Pastel ranch houses, a chrome diner with a rocket on a
 * pole, a filling station, a water tower, a milk truck, mannequin families
 * on the lawns, and past the chain-link the flat desert running to the steel
 * test tower on the horizon, which is where the Big Flash comes from.
 *
 * Paint is decals: one instanced mesh of splat quads in a ring buffer, laid
 * on whatever face a ball hit, in the shooter's colour.
 *
 * Budget: two lights (hemisphere and sun), no real lights anywhere else.
 */
import * as THREE from "three";
import { BOXES, HALF_X, HALF_Z, POSTS, type Box, type Post } from "./rules";

export interface Town {
  group: THREE.Group;
  /** Lay a splat of paint at a point on a surface. */
  splat(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: THREE.ColorRepresentation, size?: number): void;
  /** The Big Flash: `k` goes 0 to 1 and back over the blast. */
  flash(k: number): void;
  /** Throw paint over everything (the end of the Big Flash). */
  drench(color: THREE.ColorRepresentation, count: number): void;
  clearPaint(): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A sign in the fifties manner: a script face over a ground. */
function signTexture(text: string, opts: { bg: string; fg: string; sub?: string; w?: number; h?: number; script?: boolean; border?: string }): THREE.CanvasTexture {
  const w = opts.w ?? 1024, h = opts.h ?? 256;
  return canvasTexture(w, h, (g) => {
    g.fillStyle = opts.bg; g.fillRect(0, 0, w, h);
    if (opts.border) { g.strokeStyle = opts.border; g.lineWidth = h * 0.06; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1); }
    g.fillStyle = opts.fg;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `${opts.script ? "italic 800" : "900"} ${Math.round(h * (opts.sub ? 0.42 : 0.55))}px ${opts.script ? "Georgia, 'Times New Roman', serif" : "'Arial Black', Impact, system-ui, sans-serif"}`;
    g.fillText(text, w / 2, opts.sub ? h * 0.4 : h * 0.52);
    if (opts.sub) { g.font = `700 ${Math.round(h * 0.2)}px system-ui, sans-serif`; g.fillText(opts.sub, w / 2, h * 0.78); }
  });
}

export function buildTown(opts: { light?: boolean } = {}): Town {
  const group = new THREE.Group();
  group.name = "boomtown";
  const disposables: Array<{ dispose(): void }> = [];
  const own = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, rough = 0.8, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const key = `${color}|${rough}|${metal}|${JSON.stringify(extra)}`;
    let m = mats.get(key);
    if (!m) { m = own(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })); mats.set(key, m); }
    return m;
  };
  const geoBox = own(new THREE.BoxGeometry(1, 1, 1));
  const geoCyl = own(new THREE.CylinderGeometry(1, 1, 1, 20));
  const geoSphere = own(new THREE.SphereGeometry(1, 20, 14));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, shadow = true): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material, shadow = true) =>
    add(geoBox, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, shadow);
  const plane = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const p = new THREE.Mesh(own(new THREE.PlaneGeometry(w, h)), m);
    p.position.set(x, y, z); p.rotation.set(rx, ry, 0, "YXZ");
    p.receiveShadow = true;
    group.add(p);
    return p;
  };

  // ---- sky -------------------------------------------------------------------
  const skyUniforms = { uFlash: { value: 0 } };
  const sky = new THREE.Mesh(
    own(new THREE.SphereGeometry(480, 32, 16)),
    own(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFlash;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 top = vec3(0.20, 0.55, 0.86);
          vec3 low = vec3(0.98, 0.86, 0.68);
          vec3 c = mix(low, top, smoothstep(-0.02, 0.45, h));
          float sun = pow(max(0.0, dot(normalize(vDir), normalize(vec3(0.5, 0.75, 0.35)))), 60.0);
          c += vec3(1.0, 0.95, 0.8) * sun * 0.9;
          // The Big Flash comes from the north, from the tower.
          float toward = max(0.0, dot(normalize(vDir), normalize(vec3(0.0, 0.15, -1.0))));
          vec3 flash = mix(vec3(1.0, 0.55, 0.8), vec3(1.0, 0.97, 1.0), pow(toward, 3.0));
          c = mix(c, flash, clamp(uFlash * (0.55 + toward * 0.6), 0.0, 1.0));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    })),
  );
  sky.renderOrder = -1;
  group.add(sky);

  // ---- lights ------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight("#cfe9ff", "#d9b27a", 1.15);
  group.add(hemi);
  const sun = new THREE.DirectionalLight("#fff3dc", 2.3);
  sun.position.set(26, 40, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.light ? 1024 : 2048, opts.light ? 1024 : 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -40; sc.right = 40; sc.top = 32; sc.bottom = -32; sc.near = 5; sc.far = 110;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  group.add(sun);
  group.add(sun.target);

  // ---- ground ---------------------------------------------------------------------
  const sand = canvasTexture(512, 512, (g) => {
    g.fillStyle = "#e3c497"; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.5 ? "rgba(190,150,100,0.25)" : "rgba(255,240,210,0.25)";
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
  });
  sand.wrapS = sand.wrapT = THREE.RepeatWrapping;
  sand.repeat.set(60, 60);
  own(sand);
  const desert = new THREE.Mesh(own(new THREE.PlaneGeometry(900, 900)), own(new THREE.MeshStandardMaterial({ map: sand, roughness: 1 })));
  desert.rotation.x = -Math.PI / 2;
  desert.position.y = -0.02;
  desert.receiveShadow = true;
  group.add(desert);

  // Lawns in the four lots, asphalt for the streets, sidewalks along them.
  const lawn = mat("#8fc46a", 0.95);
  const asphalt = mat("#4a4b50", 0.9);
  const walk = mat("#d9d3c7", 0.9);
  const flat = (x0: number, x1: number, z0: number, z1: number, m: THREE.Material, y: number) => {
    const p = new THREE.Mesh(geoBox, m);
    p.scale.set(x1 - x0, 0.04, z1 - z0);
    p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    p.receiveShadow = true;
    group.add(p);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x0 = sx < 0 ? -HALF_X : 5.5, x1 = sx < 0 ? -5.5 : HALF_X;
    const z0 = sz < 0 ? -HALF_Z : 5.5, z1 = sz < 0 ? -5.5 : HALF_Z;
    flat(x0, x1, z0, z1, walk, 0.0);
    flat(x0 + (sx < 0 ? 0 : 1.6), x1 - (sx < 0 ? 1.6 : 0), z0 + (sz < 0 ? 0 : 1.6), z1 - (sz < 0 ? 1.6 : 0), lawn, 0.01);
  }
  // The filling station's forecourt is concrete, not lawn.
  flat(-18, -5.6, 7.2, 15, mat("#cfcac0", 0.9), 0.025);
  flat(-HALF_X, HALF_X, -4, 4, asphalt, -0.005);
  flat(-4, 4, -HALF_Z, HALF_Z, asphalt, -0.004);
  // Lane markings: dashed yellow down the middle of both streets.
  const yellow = mat("#f2c94c", 0.7);
  for (let x = -HALF_X + 1; x < HALF_X; x += 3.4) if (Math.abs(x) > 4.5) flat(x, x + 1.8, -0.09, 0.09, yellow, 0.02);
  for (let z = -HALF_Z + 1; z < HALF_Z; z += 3.4) if (Math.abs(z) > 4.5) flat(-0.09, 0.09, z, z + 1.8, yellow, 0.021);
  // The roundabout's ring.
  const ring = new THREE.Mesh(own(new THREE.RingGeometry(1.5, 3.1, 40)), mat("#9ec77d", 0.95));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.receiveShadow = true;
  group.add(ring);
  const curb = new THREE.Mesh(own(new THREE.TorusGeometry(3.15, 0.12, 6, 48)), mat("#e8e2d6", 0.8));
  curb.rotation.x = -Math.PI / 2; curb.position.y = 0.05;
  group.add(curb);

  // ---- the chain-link round the town ----------------------------------------------
  const chain = canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(200,205,210,0.95)"; g.lineWidth = 4;
    for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); }
  });
  chain.wrapS = chain.wrapT = THREE.RepeatWrapping;
  own(chain);
  const fenceMat = own(new THREE.MeshStandardMaterial({ map: chain, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 }));
  const fenceH = 2.6;
  const sides: Array<[number, number, number, number]> = [[-HALF_X, -HALF_Z, HALF_X, -HALF_Z], [HALF_X, -HALF_Z, HALF_X, HALF_Z], [HALF_X, HALF_Z, -HALF_X, HALF_Z], [-HALF_X, HALF_Z, -HALF_X, -HALF_Z]];
  const postMat = mat("#9aa0a6", 0.5, 0.6);
  for (const [ax, az, bx, bz] of sides) {
    const len = Math.hypot(bx - ax, bz - az);
    const m = fenceMat.clone(); own(m);
    m.map = chain.clone(); own(m.map);
    m.map.repeat.set(len / 2.4, 1); m.map.needsUpdate = true;
    const p = plane(len, fenceH, m, (ax + bx) / 2, fenceH / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az) + Math.PI / 2);
    p.castShadow = false;
    const n = Math.round(len / 4);
    for (let i = 0; i <= n; i++) add(geoCyl, postMat, ax + ((bx - ax) * i) / n, fenceH / 2, az + ((bz - az) * i) / n, 0.06, fenceH, 0.06, false);
  }

  // ---- far away: mesas and the test tower ----------------------------------------------
  const mesaMat = mat("#c98c5a", 1);
  const mesaTop = mat("#b5764a", 1);
  const mesas = [[-160, -220, 60, 22], [120, -260, 80, 30], [260, -40, 50, 18], [-260, 60, 70, 26], [60, 260, 90, 20], [-120, 230, 40, 16]];
  for (const [x, z, w, h] of mesas) {
    const m = new THREE.Mesh(own(new THREE.CylinderGeometry(w * 0.42, w * 0.55, h, 9)), mesaMat);
    m.position.set(x, h / 2 - 1, z);
    group.add(m);
    const cap = new THREE.Mesh(own(new THREE.CylinderGeometry(w * 0.43, w * 0.42, h * 0.12, 9)), mesaTop);
    cap.position.set(x, h - 1 + h * 0.06, z);
    group.add(cap);
  }
  // Joshua-ish desert scrub just outside the fence.
  const scrub = mat("#7f9a55", 1);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + Math.sin(i * 7.1) * 0.1;
    const r = 48 + ((i * 37) % 30);
    add(geoSphere, scrub, Math.cos(a) * r * 1.2, 0.5, Math.sin(a) * r, 0.9 + (i % 3) * 0.3, 0.6, 0.9 + (i % 4) * 0.2, false);
  }
  // The steel test tower, due north on the horizon.
  const tower = new THREE.Group();
  const steel = mat("#6c6f74", 0.6, 0.7);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(geoCyl, steel);
    leg.scale.set(0.5, 60, 0.5);
    leg.position.set(Math.cos(a) * 4, 30, Math.sin(a) * 4);
    leg.rotation.set(Math.sin(a) * 0.06, 0, -Math.cos(a) * 0.06);
    tower.add(leg);
  }
  // Rings, and an X of bracing on every face between them: a lattice, not a ladder.
  const halfAt = (y: number) => 4 * Math.SQRT1_2 - y * 0.06 * Math.SQRT1_2 * 0.5;
  for (let y = 0; y < 60; y += 10) {
    const h0 = halfAt(y), h1 = halfAt(y + 10);
    const ring = new THREE.Mesh(geoBox, steel);
    ring.scale.set(h1 * 2, 0.35, h1 * 2);
    ring.position.y = y + 10;
    tower.add(ring);
    for (let f = 0; f < 4; f++) {
      const a = (f / 4) * Math.PI * 2;
      for (const sgn of [-1, 1]) {
        const brace = new THREE.Mesh(geoBox, steel);
        const w = h0 + h1;
        const len = Math.hypot(w, 10);
        brace.scale.set(0.22, len, 0.22);
        brace.position.set(Math.cos(a) * (h0 + h1) / 2, y + 5, Math.sin(a) * (h0 + h1) / 2);
        brace.rotation.set(sgn * Math.atan2(w, 10), -a, 0, "YXZ");
        tower.add(brace);
      }
    }
  }
  const shack = new THREE.Mesh(geoBox, mat("#8a8d91", 0.6, 0.5));
  shack.scale.set(5, 4, 5); shack.position.y = 62;
  tower.add(shack);
  tower.position.set(0, 0, -280);
  group.add(tower);

  // The paint cloud that rises over the tower when the flash goes off.
  const cloudMat = own(new THREE.MeshStandardMaterial({ color: "#ff8fc7", emissive: "#ff5fae", emissiveIntensity: 0.6, roughness: 1, transparent: true, opacity: 0 }));
  const cloud = new THREE.Group();
  const stem = new THREE.Mesh(geoCyl, cloudMat); stem.scale.set(10, 70, 10); stem.position.y = 35; cloud.add(stem);
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const p = new THREE.Mesh(geoSphere, cloudMat);
    p.position.set(Math.cos(a) * 26, 78 + Math.sin(i * 2.3) * 6, Math.sin(a) * 26);
    p.scale.setScalar(18 + (i % 3) * 5);
    cloud.add(p); puffs.push(p);
  }
  const crown = new THREE.Mesh(geoSphere, cloudMat); crown.position.y = 90; crown.scale.set(34, 22, 34); cloud.add(crown);
  cloud.position.set(0, 0, -280);
  cloud.visible = false;
  group.add(cloud);

  // ---- textures for the buildings ------------------------------------------------------
  const windowMat = mat("#2c4a6e", 0.15, 0.3, { emissive: "#0d1b2a", emissiveIntensity: 0.3 });
  const frameMat = mat("#ffffff", 0.6);
  const doorMat = mat("#d9534f", 0.6);
  const roofMats = ["#5b6770", "#7a5b4a", "#4f6b6a"];
  const picket = canvasTexture(256, 64, (g) => {
    g.clearRect(0, 0, 256, 64);
    g.fillStyle = "#ffffff";
    for (let x = 4; x < 256; x += 21) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x, 10); g.lineTo(x + 6, 2); g.lineTo(x + 12, 10); g.lineTo(x + 12, 64); g.fill(); }
    g.fillRect(0, 18, 256, 7); g.fillRect(0, 46, 256, 7);
  });
  picket.wrapS = THREE.RepeatWrapping;
  own(picket);
  const sandbagTex = canvasTexture(256, 128, (g) => {
    g.fillStyle = "#b49a6c"; g.fillRect(0, 0, 256, 128);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 5; c++) {
      const x = c * 64 + (r % 2) * 32, y = r * 32;
      g.fillStyle = r % 2 ? "#c8ad7c" : "#bfa271";
      g.beginPath(); g.roundRect(x + 2, y + 2, 60, 28, 12); g.fill();
      g.strokeStyle = "rgba(90,70,40,0.4)"; g.lineWidth = 2; g.stroke();
    }
  });
  own(sandbagTex);

  /** Windows on the long faces of a box, front and back. */
  const windows = (b: Box, y: number, h: number, every: number, w: number) => {
    const faces: Array<{ along: "x" | "z"; at: number; n: number }> = [
      { along: "x", at: b.z1 + 0.02, n: 1 }, { along: "x", at: b.z0 - 0.02, n: -1 },
      { along: "z", at: b.x1 + 0.02, n: 1 }, { along: "z", at: b.x0 - 0.02, n: -1 },
    ];
    for (const f of faces) {
      const a0 = f.along === "x" ? b.x0 : b.z0, a1 = f.along === "x" ? b.x1 : b.z1;
      const len = a1 - a0;
      const count = Math.max(1, Math.floor(len / every));
      for (let i = 0; i < count; i++) {
        const c = a0 + ((i + 0.5) * len) / count;
        if (f.along === "x") {
          block(c - w / 2 - 0.08, c + w / 2 + 0.08, y - 0.08, y + h + 0.08, f.at - 0.02, f.at + 0.04 * f.n, frameMat, false);
          block(c - w / 2, c + w / 2, y, y + h, f.at, f.at + 0.07 * f.n, windowMat, false);
        } else {
          block(f.at - 0.02, f.at + 0.04 * f.n, y - 0.08, y + h + 0.08, c - w / 2 - 0.08, c + w / 2 + 0.08, frameMat, false);
          block(f.at, f.at + 0.07 * f.n, y, y + h, c - w / 2, c + w / 2, windowMat, false);
        }
      }
    }
  };

  /** A low gable roof along the box's long side. */
  const gable = (b: Box, color: string) => {
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    const alongX = w >= d;
    const span = (alongX ? d : w) + 1.2;
    const len = (alongX ? w : d) + 1.2;
    const rise = 1.5;
    const shape = new THREE.Shape();
    shape.moveTo(-span / 2, 0); shape.lineTo(span / 2, 0); shape.lineTo(0, rise); shape.closePath();
    const geo = own(new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }));
    geo.translate(0, 0, -len / 2);
    const roof = new THREE.Mesh(geo, mat(color, 0.85));
    roof.position.set((b.x0 + b.x1) / 2, b.h, (b.z0 + b.z1) / 2);
    if (alongX) roof.rotation.y = Math.PI / 2;
    roof.castShadow = true; roof.receiveShadow = true;
    group.add(roof);
  };

  // ---- the boxes ---------------------------------------------------------------------------
  let roofIdx = 0;
  const decorate = (b: Box) => {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    switch (b.kind) {
      case "house": {
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat(b.tint ?? "#f4e3c1", 0.85));
        block(b.x0 - 0.05, b.x1 + 0.05, 0, 0.5, b.z0 - 0.05, b.z1 + 0.05, mat("#a08f7a", 0.9), false);
        gable(b, roofMats[roofIdx++ % roofMats.length]);
        windows(b, 1.2, 1.4, 3.2, 1.8);
        // A door facing the street.
        const front = Math.abs(b.z0) < Math.abs(b.z1) ? b.z0 : b.z1;
        const n = front === b.z0 ? -1 : 1;
        block(cx + 1.5, cx + 2.6, 0.05, 2.2, front + n * 0.02, front + n * 0.1, doorMat, false);
        // Chimney.
        block(b.x0 + 2, b.x0 + 3, b.h, b.h + 2.4, cz - 0.5, cz + 0.5, mat("#b5654a", 0.9));
        break;
      }
      case "porch":
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat("#c9a27a", 0.85));
        for (const x of [b.x0 + 0.2, b.x1 - 0.2]) block(x - 0.1, x + 0.1, b.h, b.h + 2.6, b.z1 - 0.3, b.z1 - 0.1, frameMat);
        block(b.x0, b.x1, b.h + 2.6, b.h + 2.8, b.z0, b.z1, mat("#ffffff", 0.7));
        break;
      case "diner": {
        const chrome = mat("#dfe6ea", 0.25, 0.85);
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat(b.tint ?? "#eef2f4", 0.5, 0.2));
        block(b.x0 - 0.06, b.x1 + 0.06, 1.0, 1.35, b.z0 - 0.06, b.z1 + 0.06, mat("#e0413a", 0.5));
        block(b.x0 - 0.06, b.x1 + 0.06, b.h - 0.4, b.h, b.z0 - 0.06, b.z1 + 0.06, mat("#40b8b0", 0.5));
        // A wall of glass along the street side.
        block(b.x0 + 0.6, b.x1 - 0.6, 1.5, 3.4, b.z1 + 0.01, b.z1 + 0.08, windowMat, false);
        for (let x = b.x0 + 0.6; x <= b.x1 - 0.5; x += 2.1) block(x - 0.06, x + 0.06, 1.45, 3.45, b.z1 + 0.02, b.z1 + 0.12, chrome, false);
        // Rounded chrome roof edge.
        const edge = new THREE.Mesh(geoCyl, chrome);
        edge.rotation.z = Math.PI / 2; edge.scale.set(0.35, b.x1 - b.x0 + 0.4, 0.35);
        edge.position.set(cx, b.h, b.z1);
        group.add(edge);
        const sign = new THREE.Mesh(own(new THREE.PlaneGeometry(9, 2.2)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("Rocket Diner", { bg: "#1d2b3a", fg: "#ff6f61", sub: "BURGERS · MALTS · OPEN ALL NIGHT", script: true, border: "#40b8b0" })), emissive: "#ffffff", emissiveIntensity: 0.15, roughness: 0.6 })));
        sign.position.set(cx, b.h + 1.3, b.z1 - 0.4);
        group.add(sign);
        block(cx - 4.6, cx + 4.6, b.h, b.h + 0.2, b.z1 - 0.6, b.z1 - 0.3, chrome);
        // Door.
        block(b.x1 - 2.4, b.x1 - 1.2, 0.05, 2.4, b.z1 + 0.02, b.z1 + 0.1, mat("#40b8b0", 0.5));
        break;
      }
      case "booth": {
        block(b.x0, b.x1, 0.6, b.h - 0.3, b.z0 + 0.5, b.z1 - 0.5, mat("#f0f0ea", 0.4));
        block(b.x0, b.x1, 0, 0.6, b.z0, b.z0 + 0.5, mat("#e0413a", 0.5));
        block(b.x0, b.x1, 0, 0.6, b.z1 - 0.5, b.z1, mat("#e0413a", 0.5));
        block(b.x0, b.x1, 0.6, b.h, b.z0, b.z0 + 0.15, mat("#e0413a", 0.5));
        block(b.x0, b.x1, 0.6, b.h, b.z1 - 0.15, b.z1, mat("#e0413a", 0.5));
        // A parasol.
        add(geoCyl, frameMat, cx, 1.7, (b.z0 + b.z1) / 2, 0.05, 2.4, 0.05, false);
        const um = new THREE.Mesh(own(new THREE.ConeGeometry(1.7, 0.6, 12)), mat("#40b8b0", 0.6));
        um.position.set(cx, 3.0, (b.z0 + b.z1) / 2); um.castShadow = true;
        group.add(um);
        break;
      }
      case "station": {
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat(b.tint ?? "#fff1c9", 0.8));
        block(b.x0 - 0.06, b.x1 + 0.06, b.h - 0.6, b.h, b.z0 - 0.06, b.z1 + 0.06, mat("#2f7fc1", 0.5));
        windows(b, 1.1, 1.5, 3, 2.2);
        const sign = new THREE.Mesh(own(new THREE.PlaneGeometry(7, 1.8)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("SUNBURST", { bg: "#2f7fc1", fg: "#ffd34e", sub: "GAS · OIL · ATOMIC-AGE SERVICE" })), roughness: 0.6 })));
        sign.position.set(b.x1 + 0.08, b.h + 0.95, cx === 0 ? 0 : (b.z0 + b.z1) / 2);
        sign.rotation.y = Math.PI / 2;
        group.add(sign);
        block(b.x1 + 0.02, b.x1 + 0.05, 0.05, 2.3, cz - 0.6, cz + 0.6, doorMat, false);
        // The canopy over the pumps, up on four posts: you can run and shoot under it.
        const cy = 4.1;
        block(-15.6, -6.8, cy, cy + 0.35, 8.4, 13.6, mat("#ffffff", 0.6));
        block(-15.7, -6.7, cy - 0.25, cy, 8.3, 13.7, mat("#e0413a", 0.6));
        for (const [x, z] of [[-15.2, 8.8], [-7.2, 8.8], [-15.2, 13.2], [-7.2, 13.2]]) add(geoCyl, mat("#ffffff", 0.5), x, cy / 2, z, 0.12, cy, 0.12);
        // A starburst on a pole.
        const star = new THREE.Mesh(own(new THREE.CircleGeometry(1.2, 12)), own(new THREE.MeshStandardMaterial({ map: own(canvasTexture(256, 256, (g) => {
          g.translate(128, 128);
          g.fillStyle = "#ffd34e";
          g.beginPath();
          for (let i = 0; i < 24; i++) { const r = i % 2 ? 60 : 126; const a = (i / 24) * Math.PI * 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
          g.fill();
          g.fillStyle = "#e0413a"; g.beginPath(); g.arc(0, 0, 50, 0, Math.PI * 2); g.fill();
        })), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, emissive: "#ffd34e", emissiveIntensity: 0.2 })));
        star.position.set(-6.2, 6.4, 6.8);
        group.add(star);
        add(geoCyl, mat("#ffffff", 0.5), -6.2, 2.7, 6.8, 0.1, 5.4, 0.1);
        break;
      }
      case "pump": {
        block(b.x0, b.x1, 0, b.h - 0.35, b.z0 + 0.4, b.z1 - 0.4, mat("#e0413a", 0.45, 0.1));
        block(b.x0 - 0.05, b.x1 + 0.05, b.h - 0.35, b.h - 0.25, b.z0 + 0.35, b.z1 - 0.35, frameMat);
        block(b.x0 - 0.1, b.x1 + 0.1, 0, 0.18, b.z0, b.z1, mat("#cfcac0", 0.9));
        const globe = new THREE.Mesh(geoSphere, mat("#fffbe8", 0.3, 0, { emissive: "#ffe9a8", emissiveIntensity: 0.35 }));
        globe.scale.setScalar(0.32); globe.position.set(cx, b.h - 0.05, cz);
        group.add(globe);
        break;
      }
      case "shelter": {
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat("#9a9b93", 0.95));
        block(b.x0 + 0.3, b.x1 - 0.3, b.h, b.h + 0.08, b.z0 + 0.3, b.z1 - 0.3, mat("#7f9a55", 1), false);
        // The hatch, and a sign in yellow and black.
        const hatch = new THREE.Mesh(geoCyl, mat("#6b6e70", 0.5, 0.6));
        hatch.scale.set(0.6, 0.12, 0.6); hatch.position.set(cx, b.h + 0.12, cz);
        group.add(hatch);
        const sign = new THREE.Mesh(own(new THREE.PlaneGeometry(2.4, 0.8)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("SHELTER", { bg: "#ffd200", fg: "#111111", w: 512, h: 160, border: "#111111" })), roughness: 0.7 })));
        sign.position.set(b.x0 - 0.02, 0.8, cz); sign.rotation.y = -Math.PI / 2;
        group.add(sign);
        break;
      }
      case "fence": {
        const m = own(new THREE.MeshStandardMaterial({ map: picket.clone(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }));
        own(m.map!);
        const len = Math.max(b.x1 - b.x0, b.z1 - b.z0);
        m.map!.repeat.set(len / 2.5, 1); m.map!.needsUpdate = true;
        const alongX = b.x1 - b.x0 > b.z1 - b.z0;
        const p = plane(len, b.h, m, cx, b.h / 2, cz, alongX ? 0 : Math.PI / 2);
        p.castShadow = true;
        break;
      }
      case "wagon":
      case "jeep": {
        const alongX = b.x1 - b.x0 > b.z1 - b.z0;
        const body = mat(b.tint ?? "#7fd6c5", 0.35, 0.3);
        block(b.x0, b.x1, 0.35, b.h * 0.62, b.z0, b.z1, body);
        if (alongX) block(b.x0 + 0.5, b.x1 - (b.kind === "jeep" ? 1.4 : 0.4), b.h * 0.62, b.h, b.z0 + 0.15, b.z1 - 0.15, b.kind === "jeep" ? mat("#5f6b3f", 0.8) : windowMat);
        else block(b.x0 + 0.15, b.x1 - 0.15, b.h * 0.62, b.h, b.z0 + 0.4, b.z1 - 1.4, windowMat);
        if (b.kind === "wagon") {
          if (alongX) block(b.x0 + 0.5, b.x1 - 0.4, b.h - 0.04, b.h + 0.04, b.z0 + 0.15, b.z1 - 0.15, body); else block(b.x0 + 0.15, b.x1 - 0.15, b.h - 0.04, b.h + 0.04, b.z0 + 0.4, b.z1 - 1.4, body);
          // Wood panel sides, as station wagons had.
          if (!alongX) { block(b.x0 - 0.02, b.x0, 0.5, 0.85, b.z0 + 0.3, b.z1 - 0.3, mat("#9c6b3f", 0.7), false); block(b.x1, b.x1 + 0.02, 0.5, 0.85, b.z0 + 0.3, b.z1 - 0.3, mat("#9c6b3f", 0.7), false); }
        }
        const wheel = mat("#1d1d1f", 0.8);
        const wx = alongX ? [b.x0 + 0.7, b.x1 - 0.7] : [b.x0, b.x1];
        const wz = alongX ? [b.z0, b.z1] : [b.z0 + 0.7, b.z1 - 0.7];
        for (const x of wx) for (const z of wz) {
          const w = new THREE.Mesh(geoCyl, wheel);
          w.scale.set(0.36, 0.25, 0.36);
          w.position.set(x, 0.36, z);
          w.rotation.set(alongX ? Math.PI / 2 : 0, 0, alongX ? 0 : Math.PI / 2);
          group.add(w);
        }
        break;
      }
      case "truck": {
        block(b.x0, b.x1, 0.4, b.h, b.z0, b.z1 - 1.8, mat(b.tint ?? "#f7f7f2", 0.5));
        block(b.x0 + 0.1, b.x1 - 0.1, 0.4, b.h - 0.5, b.z1 - 1.8, b.z1, mat("#5fa8d3", 0.5));
        block(b.x0 + 0.2, b.x1 - 0.2, 1.4, b.h - 0.7, b.z1 + 0.01, b.z1 + 0.06, windowMat, false);
        for (const side of [b.x0 - 0.03, b.x1 + 0.03]) {
          const s = new THREE.Mesh(own(new THREE.PlaneGeometry(4.4, 1.2)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("Moon Valley Milk", { bg: "#f7f7f2", fg: "#2f7fc1", w: 1024, h: 280, script: true })), roughness: 0.6 })));
          s.position.set(side, 1.7, (b.z0 + b.z1 - 1.8) / 2);
          s.rotation.y = side < cx ? -Math.PI / 2 : Math.PI / 2;
          group.add(s);
        }
        const wheel = mat("#1d1d1f", 0.8);
        for (const z of [b.z0 + 1, b.z1 - 1.1]) for (const x of [b.x0, b.x1]) {
          const w = new THREE.Mesh(geoCyl, wheel); w.scale.set(0.45, 0.3, 0.45); w.position.set(x, 0.45, z); w.rotation.z = Math.PI / 2; group.add(w);
        }
        break;
      }
      case "sandbags": {
        const m = own(new THREE.MeshStandardMaterial({ map: sandbagTex, roughness: 1 }));
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, m);
        break;
      }
      case "billboard": {
        for (const z of [b.z0 + 0.6, b.z1 - 0.6]) block(b.x0, b.x1, 0, b.h, z - 0.15, z + 0.15, mat("#8b6b4a", 0.9));
        const board = new THREE.Mesh(own(new THREE.PlaneGeometry(10, 4.2)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("Welcome to BOOMTOWN", { bg: "#ffe9c4", fg: "#d6453d", sub: "POP. 57 · MIND THE SIREN · HAVE A SWELL DAY", script: true, border: "#2f7fc1" })), roughness: 0.7 })));
        board.position.set(b.x0 - 0.05, b.h + 2.1, (b.z0 + b.z1) / 2);
        board.rotation.y = -Math.PI / 2;
        group.add(board);
        const back = new THREE.Mesh(geoBox, mat("#8b6b4a", 0.9));
        back.scale.set(0.2, 4.4, 10.2); back.position.set(b.x0 + 0.08, b.h + 2.1, (b.z0 + b.z1) / 2); back.castShadow = true;
        group.add(back);
        break;
      }
      default:
        block(b.x0, b.x1, 0, b.h, b.z0, b.z1, mat(b.tint ?? "#cccccc"));
    }
  };
  for (const b of BOXES) decorate(b);

  // ---- the posts ------------------------------------------------------------------------------
  const spinning: THREE.Object3D[] = [];
  let towerDone = false;
  const clothes = ["#f08fb0", "#6fb7e8", "#f5c45b", "#9ad17e", "#c79bf0", "#ff9e6b"];
  let mannequinIdx = 0;
  const post = (p: Post) => {
    switch (p.kind) {
      case "atom": {
        add(geoCyl, mat("#e8e2d6", 0.8), p.x, 0.6, p.z, p.r, 1.2, p.r);
        add(geoCyl, mat("#d6453d", 0.5), p.x, 1.9, p.z, 0.15, 1.6, 0.15);
        const atom = new THREE.Group();
        atom.position.set(p.x, 3.3, p.z);
        const nucleus = new THREE.Mesh(geoSphere, mat("#ffd34e", 0.4, 0.1, { emissive: "#ffb000", emissiveIntensity: 0.25 }));
        nucleus.scale.setScalar(0.55); nucleus.castShadow = true;
        atom.add(nucleus);
        // A smile: the town mascot is a cheerful atom.
        const face = new THREE.Mesh(own(new THREE.CircleGeometry(0.5, 20)), own(new THREE.MeshBasicMaterial({ map: own(canvasTexture(128, 128, (g) => {
          g.clearRect(0, 0, 128, 128);
          g.fillStyle = "#3a2a10";
          g.beginPath(); g.arc(44, 50, 9, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.arc(84, 50, 9, 0, Math.PI * 2); g.fill();
          g.lineWidth = 8; g.strokeStyle = "#3a2a10"; g.beginPath(); g.arc(64, 66, 28, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
        })), transparent: true })));
        face.position.z = 0.56;
        atom.add(face);
        for (let i = 0; i < 3; i++) {
          const orbit = new THREE.Mesh(own(new THREE.TorusGeometry(1.15, 0.05, 8, 48)), mat("#40b8b0", 0.3, 0.6));
          orbit.rotation.set(Math.PI / 2 + (i - 1) * 1.05, (i - 1) * 0.6, 0);
          const e = new THREE.Mesh(geoSphere, mat("#e0413a", 0.4));
          e.scale.setScalar(0.12); e.position.x = 1.15;
          orbit.add(e);
          atom.add(orbit);
          spinning.push(orbit);
        }
        group.add(atom);
        break;
      }
      case "rocket": {
        add(geoCyl, mat("#dfe6ea", 0.3, 0.8), p.x, 3, p.z, 0.15, 6, 0.15);
        const rocket = new THREE.Group();
        rocket.position.set(p.x, 7.4, p.z);
        const hull = new THREE.Mesh(geoCyl, mat("#f4f4f4", 0.35, 0.3)); hull.scale.set(0.42, 2.4, 0.42); rocket.add(hull);
        const nose = new THREE.Mesh(own(new THREE.ConeGeometry(0.42, 1.1, 20)), mat("#e0413a", 0.4)); nose.position.y = 1.75; rocket.add(nose);
        const band = new THREE.Mesh(geoCyl, mat("#e0413a", 0.4)); band.scale.set(0.44, 0.3, 0.44); band.position.y = 0.3; rocket.add(band);
        for (let i = 0; i < 3; i++) {
          const fin = new THREE.Mesh(geoBox, mat("#e0413a", 0.4));
          const a = (i / 3) * Math.PI * 2;
          fin.scale.set(0.08, 0.9, 0.6);
          fin.position.set(Math.sin(a) * 0.5, -1.0, Math.cos(a) * 0.5);
          fin.rotation.y = a;
          rocket.add(fin);
        }
        const port = new THREE.Mesh(geoSphere, windowMat); port.scale.set(0.2, 0.2, 0.1); port.position.set(0, 0.7, 0.4); rocket.add(port);
        rocket.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
        rocket.rotation.z = 0.12;
        group.add(rocket);
        break;
      }
      case "leg": {
        add(geoCyl, mat("#c8ccd0", 0.4, 0.7), p.x, p.h / 2, p.z, p.r * 0.6, p.h, p.r * 0.6);
        if (!towerDone) {
          towerDone = true;
          const legs = POSTS.filter((q) => q.kind === "leg");
          const cx = legs.reduce((s, q) => s + q.x, 0) / legs.length, cz = legs.reduce((s, q) => s + q.z, 0) / legs.length;
          const tank = add(geoCyl, mat("#c8ccd0", 0.35, 0.7), cx, p.h + 2, cz, 3.6, 4, 3.6);
          tank.castShadow = true;
          const roof = new THREE.Mesh(own(new THREE.ConeGeometry(3.8, 1.6, 24)), mat("#b0b5ba", 0.35, 0.7));
          roof.position.set(cx, p.h + 4.8, cz); roof.castShadow = true;
          group.add(roof);
          const label = new THREE.Mesh(own(new THREE.CylinderGeometry(3.62, 3.62, 1.6, 32, 1, true, -Math.PI * 0.4, Math.PI * 0.8)), own(new THREE.MeshStandardMaterial({ map: own(signTexture("BOOMTOWN", { bg: "#c8ccd0", fg: "#2f7fc1", w: 1024, h: 200 })), roughness: 0.4, metalness: 0.5 })));
          label.position.set(cx, p.h + 2, cz);
          group.add(label);
          // Cross bracing between the legs.
          block(cx - 3, cx + 3, 3.5, 3.65, cz - 0.05, cz + 0.05, mat("#c8ccd0", 0.4, 0.7), false);
          block(cx - 0.05, cx + 0.05, 3.5, 3.65, cz - 1.8, cz + 1.8, mat("#c8ccd0", 0.4, 0.7), false);
        }
        break;
      }
      case "drum": {
        add(geoCyl, mat("#f2c94c", 0.5, 0.3), p.x, p.h / 2, p.z, p.r, p.h, p.r);
        add(geoCyl, mat("#3b3b3b", 0.6), p.x, p.h * 0.33, p.z, p.r + 0.01, 0.06, p.r + 0.01, false);
        add(geoCyl, mat("#3b3b3b", 0.6), p.x, p.h * 0.66, p.z, p.r + 0.01, 0.06, p.r + 0.01, false);
        break;
      }
      case "lamp": {
        add(geoCyl, mat("#40b8b0", 0.4, 0.4), p.x, p.h / 2, p.z, 0.08, p.h, 0.08);
        const head = new THREE.Mesh(own(new THREE.ConeGeometry(0.5, 0.4, 16, 1, true)), mat("#40b8b0", 0.4, 0.4, { side: THREE.DoubleSide }));
        head.position.set(p.x, p.h, p.z); head.castShadow = true;
        group.add(head);
        const bulb = new THREE.Mesh(geoSphere, mat("#fff6d8", 0.2, 0, { emissive: "#ffe9a8", emissiveIntensity: 0.8 }));
        bulb.scale.setScalar(0.18); bulb.position.set(p.x, p.h - 0.15, p.z);
        group.add(bulb);
        break;
      }
      case "mannequin": {
        // Smooth, faceless, very fifties, and very patient.
        const s = p.h / 1.75;
        const skin = mat("#efe2cf", 0.55);
        const cloth = mat(clothes[mannequinIdx++ % clothes.length], 0.75);
        add(geoCyl, skin, p.x - 0.1 * s, 0.45 * s, p.z, 0.07 * s, 0.9 * s, 0.07 * s);
        add(geoCyl, skin, p.x + 0.1 * s, 0.45 * s, p.z, 0.07 * s, 0.9 * s, 0.07 * s);
        const skirt = new THREE.Mesh(own(new THREE.ConeGeometry(0.32 * s, 0.55 * s, 14)), cloth);
        skirt.position.set(p.x, 0.95 * s, p.z); skirt.castShadow = true;
        group.add(skirt);
        add(geoCyl, cloth, p.x, 1.25 * s, p.z, 0.2 * s, 0.5 * s, 0.14 * s);
        add(geoCyl, skin, p.x - 0.26 * s, 1.2 * s, p.z, 0.05 * s, 0.55 * s, 0.05 * s);
        add(geoCyl, skin, p.x + 0.26 * s, 1.2 * s, p.z, 0.05 * s, 0.55 * s, 0.05 * s);
        add(geoSphere, skin, p.x, 1.62 * s, p.z, 0.13 * s, 0.16 * s, 0.13 * s);
        break;
      }
    }
  };
  for (const p of POSTS) post(p);

  // ---- paint ------------------------------------------------------------------------------------
  const MAX_SPLATS = opts.light ? 450 : 900;
  const splatTex = own(canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = "#ffffff";
    g.translate(64, 64);
    g.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 30 + Math.sin(i * 2.7) * 6 + (i % 5 === 0 ? 16 : 0);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1, r = 40 + (i % 3) * 8;
      g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 4 + (i % 3) * 2, 0, Math.PI * 2); g.fill();
    }
  }));
  const splatMat = own(new THREE.MeshStandardMaterial({ map: splatTex, transparent: true, alphaTest: 0.35, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false }));
  const splatGeo = own(new THREE.PlaneGeometry(1, 1));
  const splats = new THREE.InstancedMesh(splatGeo, splatMat, MAX_SPLATS);
  splats.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  splats.count = 0;
  splats.frustumCulled = false;
  splats.renderOrder = 2;
  group.add(splats);
  let next = 0;
  let filled = 0;
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpN = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpC = new THREE.Color();
  const spin = new THREE.Quaternion();
  let splatSeed = 1;
  const srnd = () => { splatSeed = (splatSeed * 16807) % 2147483647; return (splatSeed - 1) / 2147483646; };

  function splat(x: number, y: number, z: number, nx: number, ny: number, nz: number, color: THREE.ColorRepresentation, size = 0.8) {
    tmpN.set(nx, ny, nz).normalize();
    tmpQ.setFromUnitVectors(zAxis, tmpN);
    spin.setFromAxisAngle(zAxis, srnd() * Math.PI * 2);
    tmpQ.multiply(spin);
    const s = size * (0.75 + srnd() * 0.5);
    tmpM.compose(new THREE.Vector3(x + tmpN.x * 0.015, Math.max(0.035, y + tmpN.y * 0.015), z + tmpN.z * 0.015), tmpQ, new THREE.Vector3(s, s, s));
    splats.setMatrixAt(next, tmpM);
    splats.setColorAt(next, tmpC.set(color));
    next = (next + 1) % MAX_SPLATS;
    filled = Math.min(MAX_SPLATS, filled + 1);
    splats.count = filled;
    splats.instanceMatrix.needsUpdate = true;
    if (splats.instanceColor) splats.instanceColor.needsUpdate = true;
  }

  /** Paint thrown over everything: a sample of surfaces, tops and walls. */
  function drench(color: THREE.ColorRepresentation, count: number) {
    for (let i = 0; i < count; i++) {
      const r = srnd();
      if (r < 0.45) {
        splat((srnd() * 2 - 1) * HALF_X, 0, (srnd() * 2 - 1) * HALF_Z, 0, 1, 0, color, 1.4 + srnd() * 1.6);
      } else if (r < 0.85) {
        const b = BOXES[Math.floor(srnd() * BOXES.length)];
        // A north face (the blast's side) or the roof.
        if (srnd() < 0.6) splat(b.x0 + srnd() * (b.x1 - b.x0), b.h * srnd(), b.z0, 0, 0, -1, color, 1 + srnd() * 1.2);
        else splat(b.x0 + srnd() * (b.x1 - b.x0), b.h, b.z0 + srnd() * (b.z1 - b.z0), 0, 1, 0, color, 1.2 + srnd());
      } else {
        const p = POSTS[Math.floor(srnd() * POSTS.length)];
        const a = srnd() * Math.PI * 2;
        splat(p.x + Math.cos(a) * p.r, p.h * (0.3 + srnd() * 0.6), p.z + Math.sin(a) * p.r, Math.cos(a), 0, Math.sin(a), color, 0.6);
      }
    }
  }

  let flashK = 0;
  return {
    group,
    splat,
    drench,
    clearPaint() { next = 0; filled = 0; splats.count = 0; },
    flash(k) {
      flashK = k;
      skyUniforms.uFlash.value = k;
      hemi.intensity = 1.15 + k * 2.5;
      cloud.visible = k > 0.01 || cloudMat.opacity > 0.01;
    },
    update(dt, time) {
      for (let i = 0; i < spinning.length; i++) spinning[i].rotation.z = time * (0.8 + i * 0.35);
      // The paint cloud rises during a flash and fades slowly after.
      if (flashK > 0.02) { cloudMat.opacity = Math.min(0.92, cloudMat.opacity + dt * 1.6); cloud.scale.setScalar(Math.min(1, cloud.scale.x + dt * 0.5)); }
      else if (cloudMat.opacity > 0) { cloudMat.opacity = Math.max(0, cloudMat.opacity - dt * 0.06); if (cloudMat.opacity <= 0.01) { cloud.visible = false; cloud.scale.setScalar(0.2); } }
      for (let i = 0; i < puffs.length; i++) puffs[i].position.y = 78 + Math.sin(time * 0.4 + i) * 3;
    },
    dispose() {
      for (const d of disposables) d.dispose();
      group.clear();
    },
  };
}
