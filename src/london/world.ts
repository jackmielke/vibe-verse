/**
 * London by night, built for one game: a river that bends through the
 * middle, streets of terraced houses with lit windows, and a handful of
 * landmarks to defend (the clock tower and the long hall beside it, the great
 * wheel on the south bank, the domed cathedral and the twin tower bridge).
 * All of it original, drawn from primitives.
 *
 * Buildings are three instanced meshes (walls, roofs, chimneys). Windows are
 * painted in the wall shader from world position, so one material lights the
 * whole city; a frozen building is an instance colour, which the shader also
 * reads to put its windows out.
 */
import * as THREE from "three";
import { rng } from "./rules";

export const RIVER_W = 46;
export function riverZ(x: number) {
  return 46 * Math.sin(x / 240) + 10 * Math.sin(x / 90 + 1);
}

export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  frozen: boolean;
  /** Landmarks count double when frozen. */
  landmark?: string;
}

export interface GunPost {
  name: string;
  x: number;
  y: number;
  z: number;
}

export interface LondonWorld {
  group: THREE.Group;
  buildings: Building[];
  /** Height of whatever stands at (x, z). */
  floor(x: number, z: number): number;
  /** The nearest building to (x, z) within `r`, or -1. */
  nearest(x: number, z: number, r: number): number;
  freeze(i: number): void;
  thaw(): void;
  posts: GunPost[];
  batteries: Array<{ x: number; y: number; z: number }>;
  searchlights: Array<{ x: number; y: number; z: number }>;
  airfield: { x: number; y: number; z: number; yaw: number };
  /** Targets raiders aim for: landmarks first. */
  targets: Array<{ x: number; z: number; name: string }>;
  update(dt: number, t: number): void;
  dispose(): void;
}

const ICE = new THREE.Color("#bfe9ff");

export function buildLondon(opts: { low?: boolean } = {}): LondonWorld {
  const group = new THREE.Group();
  group.name = "london";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const r = rng(1915);
  const low = !!opts.low;

  // ---- Sky, moon, stars, light ---------------------------------------------
  {
    const sky = new THREE.Mesh(
      keep(new THREE.SphereGeometry(2400, 24, 12)),
      keep(new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader:
          "varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 top = vec3(0.02,0.04,0.11); vec3 mid = vec3(0.10,0.14,0.28); vec3 glow = vec3(0.35,0.22,0.18); vec3 c = mix(mid, top, smoothstep(0.0, 0.5, h)); c = mix(glow, c, smoothstep(-0.02, 0.12, h)); gl_FragColor = vec4(c,1.0); }",
      })),
    );
    sky.renderOrder = -10;
    group.add(sky);
    const sp: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const a = r() * Math.PI * 2;
      const e = 0.08 + Math.pow(r(), 0.7) * 1.4;
      sp.push(Math.cos(a) * Math.cos(e) * 2200, Math.sin(e) * 2200, Math.sin(a) * Math.cos(e) * 2200);
    }
    const sg = keep(new THREE.BufferGeometry());
    sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    group.add(new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: 0xdfe8ff, size: 2.2, sizeAttenuation: false, fog: false }))));
    const moon = new THREE.Mesh(keep(new THREE.CircleGeometry(70, 32)), keep(new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false })));
    moon.position.set(-900, 900, -1700);
    moon.lookAt(0, 0, 0);
    group.add(moon);
    group.add(new THREE.HemisphereLight(0x8aa4ff, 0x2a2018, 0.75));
    const moonLight = new THREE.DirectionalLight(0xc7d6ff, 0.9);
    moonLight.position.set(-400, 600, -700);
    group.add(moonLight);
  }

  // ---- Ground and the river --------------------------------------------------
  {
    const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(3200, 3200)), keep(new THREE.MeshLambertMaterial({ color: 0x26302a })));
    g.rotation.x = -Math.PI / 2;
    group.add(g);
    const pos: number[] = [];
    const idx: number[] = [];
    let n = 0;
    for (let x = -1500; x <= 1500; x += 20) {
      const z = riverZ(x);
      pos.push(x, 0.15, z - RIVER_W / 2, x, 0.15, z + RIVER_W / 2);
      if (n) idx.push(n * 2 - 2, n * 2 - 1, n * 2, n * 2 - 1, n * 2 + 1, n * 2);
      n++;
    }
    const rg = keep(new THREE.BufferGeometry());
    rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    rg.setIndex(idx);
    rg.computeVertexNormals();
    const river = new THREE.Mesh(rg, keep(new THREE.MeshStandardMaterial({ color: 0x0d1a2c, roughness: 0.15, metalness: 0.6, side: THREE.DoubleSide })));
    group.add(river);
    // Embankment walls.
    for (const s of [-1, 1]) {
      const ep: number[] = [];
      const ei: number[] = [];
      let m = 0;
      for (let x = -1500; x <= 1500; x += 20) {
        const z = riverZ(x) + s * (RIVER_W / 2 + 0.5);
        ep.push(x, 0, z, x, 1.6, z);
        if (m) ei.push(m * 2 - 2, m * 2 - 1, m * 2, m * 2 - 1, m * 2 + 1, m * 2);
        m++;
      }
      const eg = keep(new THREE.BufferGeometry());
      eg.setAttribute("position", new THREE.Float32BufferAttribute(ep, 3));
      eg.setIndex(ei);
      eg.computeVertexNormals();
      group.add(new THREE.Mesh(eg, keep(new THREE.MeshLambertMaterial({ color: 0x6d675c, side: THREE.DoubleSide }))));
    }
  }

  // ---- Landmarks (merged by colour into a few meshes) -----------------------
  const buildings: Building[] = [];
  const reserved: Array<{ x: number; z: number; r: number }> = [];
  const stone = new Map<number, THREE.BufferGeometry[]>();
  const glowParts = new Map<number, THREE.BufferGeometry[]>();
  const put = (color: number, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, glow = false) => {
    g.rotateX(rx);
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    const geo = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
    const map = glow ? glowParts : stone;
    if (!map.has(color)) map.set(color, []);
    map.get(color)!.push(geo);
  };
  const solid = (x: number, z: number, w: number, d: number, h: number, landmark?: string) => {
    buildings.push({ x, z, w, d, h, frozen: false, landmark });
  };
  const SAND = 0xc9b48a;
  const SLATE = 0x3b4352;
  const GOLDEN = 0xd8b45a;

  // The clock tower and the long hall.
  const CT = { x: -170, z: riverZ(-170) - RIVER_W / 2 - 14 };
  {
    const { x, z } = CT;
    put(SAND, new THREE.BoxGeometry(11, 66, 11), x, 33, z);
    for (const s of [-1, 1]) for (const t of [-1, 1]) put(SAND, new THREE.BoxGeometry(1.2, 70, 1.2), x + s * 5.6, 35, z + t * 5.6);
    put(SAND, new THREE.BoxGeometry(13, 12, 13), x, 72, z);
    put(SLATE, new THREE.ConeGeometry(9.5, 22, 4), x, 89, z, Math.PI / 4);
    put(GOLDEN, new THREE.ConeGeometry(1.2, 9, 8), x, 104, z);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      put(0xfff1c4, new THREE.CircleGeometry(4.4, 28), x + Math.sin(a) * 6.55, 72, z + Math.cos(a) * 6.55, a, 0, 0, true);
      put(0x2a2018, new THREE.BoxGeometry(0.5, 3.4, 0.2), x + Math.sin(a) * 6.62, 73.2, z + Math.cos(a) * 6.62, a);
      put(0x2a2018, new THREE.BoxGeometry(2.6, 0.45, 0.2), x + Math.sin(a) * 6.62 + Math.cos(a) * 1.1, 72, z + Math.cos(a) * 6.62 - Math.sin(a) * 1.1, a);
    }
    solid(x, z, 13, 13, 104, "the clock tower");
    // The hall: long, with pinnacles, along the bank going west.
    const hx = x - 70;
    put(SAND, new THREE.BoxGeometry(120, 22, 26), hx, 11, z - 4);
    put(SLATE, new THREE.BoxGeometry(118, 6, 20), hx, 25, z - 4);
    for (let k = -58; k <= 58; k += 6) {
      put(SAND, new THREE.BoxGeometry(1.4, 30, 1.4), hx + k, 15, z + 9.2);
      put(SLATE, new THREE.ConeGeometry(1.1, 4, 4), hx + k, 32, z + 9.2, Math.PI / 4);
    }
    put(SAND, new THREE.BoxGeometry(16, 48, 16), hx - 60, 24, z - 4);
    put(SLATE, new THREE.ConeGeometry(12, 10, 4), hx - 60, 53, z - 4, Math.PI / 4);
    solid(hx, z - 4, 120, 26, 28, "the long hall");
    solid(hx - 60, z - 4, 16, 16, 58, "the long hall");
    reserved.push({ x, z, r: 16 }, { x: hx, z: z - 4, r: 75 });
  }

  // The great wheel on the south bank (spins, so it is its own group).
  const wheel = new THREE.Group();
  const WH = { x: -40, z: riverZ(-40) + RIVER_W / 2 + 26, r: 34 };
  {
    wheel.position.set(WH.x, WH.r + 6, WH.z);
    wheel.rotation.y = 0.35;
    const spin = new THREE.Group();
    wheel.add(spin);
    const white = keep(new THREE.MeshLambertMaterial({ color: 0xe8edf2, emissive: 0x3a5a8a, emissiveIntensity: 0.25 }));
    spin.add(new THREE.Mesh(keep(new THREE.TorusGeometry(WH.r, 0.6, 6, 64)), white));
    spin.add(new THREE.Mesh(keep(new THREE.TorusGeometry(WH.r - 2, 0.3, 6, 64)), white));
    const spoke = keep(new THREE.CylinderGeometry(0.15, 0.15, WH.r * 2, 4));
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Mesh(spoke, white);
      s.rotation.z = (i / 16) * Math.PI;
      spin.add(s);
    }
    const podGeo = keep(new THREE.SphereGeometry(1.6, 10, 8));
    const podMat = keep(new THREE.MeshBasicMaterial({ color: 0x9ff3ff }));
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const p = new THREE.Mesh(podGeo, podMat);
      p.position.set(Math.cos(a) * (WH.r + 1.4), Math.sin(a) * (WH.r + 1.4), 0);
      p.scale.set(1, 0.8, 1.4);
      spin.add(p);
    }
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.8, 1.1, WH.r + 10, 6)), white);
      leg.position.set(s * 12, -(WH.r + 6) / 2 + 2, -4);
      leg.rotation.z = s * 0.33;
      wheel.add(leg);
    }
    group.add(wheel);
    wheel.userData.spin = spin;
    solid(WH.x, WH.z, 14, 14, WH.r * 2 + 6, "the great wheel");
    reserved.push({ x: WH.x, z: WH.z, r: 40 });
  }

  // The domed cathedral.
  const DC = { x: 170, z: riverZ(170) - RIVER_W / 2 - 90 };
  {
    const { x, z } = DC;
    put(0xd9d2c0, new THREE.BoxGeometry(70, 26, 30), x, 13, z);
    put(0xd9d2c0, new THREE.BoxGeometry(30, 26, 60), x, 13, z);
    put(0xd9d2c0, new THREE.CylinderGeometry(15, 15, 16, 28), x, 34, z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      put(0xeee8d8, new THREE.CylinderGeometry(0.6, 0.6, 12, 6), x + Math.sin(a) * 16, 32, z + Math.cos(a) * 16);
    }
    put(0x8d9aa3, new THREE.SphereGeometry(15, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), x, 42, z);
    put(0xd9d2c0, new THREE.CylinderGeometry(2.5, 3, 8, 12), x, 60, z);
    put(GOLDEN, new THREE.SphereGeometry(1.4, 10, 8), x, 65.5, z);
    put(GOLDEN, new THREE.BoxGeometry(0.4, 4, 0.4), x, 68, z);
    for (const s of [-1, 1]) {
      put(0xd9d2c0, new THREE.BoxGeometry(8, 40, 8), x + s * 26, 20, z + 26);
      put(SLATE, new THREE.ConeGeometry(5, 10, 8), x + s * 26, 45, z + 26);
    }
    for (let k = -2; k <= 2; k++) put(0xfff1c4, new THREE.PlaneGeometry(1.8, 6), x + k * 5, 16, z + 30.05, 0, 0, 0, true);
    solid(x, z, 70, 30, 30, "the cathedral");
    solid(x, z, 30, 60, 68, "the cathedral");
    reserved.push({ x, z, r: 50 });
  }

  // The twin tower bridge.
  const BR = { x: 330 };
  {
    const zc = riverZ(BR.x);
    for (const s of [-1, 1]) {
      const z = zc + s * 13;
      put(0xb7b0a0, new THREE.BoxGeometry(12, 44, 12), BR.x, 22, z);
      put(SLATE, new THREE.ConeGeometry(8.4, 12, 4), BR.x, 50, z, Math.PI / 4);
      for (const t of [-1, 1]) for (const u of [-1, 1]) put(SLATE, new THREE.ConeGeometry(1.6, 7, 4), BR.x + t * 5.5, 47, z + u * 5.5, Math.PI / 4);
      put(0xfff1c4, new THREE.PlaneGeometry(1.4, 3), BR.x + 6.05, 28, z, Math.PI / 2, 0, 0, true);
      solid(BR.x, z, 12, 12, 56, "the bridge");
    }
    put(0x4f6a8a, new THREE.BoxGeometry(10, 1.6, 120), BR.x, 9, zc);
    put(0x4f6a8a, new THREE.BoxGeometry(6, 3, 26), BR.x, 38, zc);
    for (const s of [-1, 1]) put(0x4f6a8a, new THREE.BoxGeometry(1, 1, 50), BR.x + s * 4.6, 10.5, zc + s * 0);
    reserved.push({ x: BR.x, z: zc, r: 30 });
  }

  // The airfield at the west edge: a grass strip, a hangar, a windsock.
  const airfield = { x: -560, y: 0, z: 260, yaw: Math.PI / 2 };
  {
    put(0x3d5a32, new THREE.BoxGeometry(260, 0.3, 40), airfield.x + 40, 0.15, airfield.z);
    for (let k = -120; k <= 120; k += 20) put(0xfff1c4, new THREE.BoxGeometry(1, 0.5, 1), airfield.x + 40 + k, 0.5, airfield.z + 21, 0, 0, 0, true);
    put(0x6b5a44, new THREE.CylinderGeometry(12, 12, 50, 16, 1, false, 0, Math.PI), airfield.x - 30, 0, airfield.z - 50, 0, 0, Math.PI / 2);
    put(0xd9322f, new THREE.ConeGeometry(1.2, 5, 8), airfield.x + 10, 9, airfield.z - 26, 0, 0, Math.PI / 2);
    put(0x6b5a44, new THREE.CylinderGeometry(0.2, 0.2, 9, 5), airfield.x + 13, 4.5, airfield.z - 26);
    reserved.push({ x: airfield.x + 20, z: airfield.z - 10, r: 150 });
  }

  // Gun posts: sandbagged towers the player can man.
  const posts: GunPost[] = [
    { name: "Embankment", x: -110, y: 0, z: riverZ(-110) - RIVER_W / 2 - 22 },
    { name: "South Bank", x: 60, y: 0, z: riverZ(60) + RIVER_W / 2 + 24 },
    { name: "Cathedral Hill", x: 240, y: 0, z: riverZ(240) - RIVER_W / 2 - 60 },
  ];
  for (const p of posts) {
    const H = 26;
    put(0x6d675c, new THREE.BoxGeometry(9, H, 9), p.x, H / 2, p.z);
    put(0x9a8a62, new THREE.TorusGeometry(3.8, 0.9, 6, 16), p.x, H + 0.6, p.z, 0, Math.PI / 2);
    p.y = H + 2.2;
    solid(p.x, p.z, 9, 9, H + 1.5);
    reserved.push({ x: p.x, z: p.z, r: 10 });
  }
  const batteries = [
    { x: -300, z: -160 }, { x: 0, z: -200 }, { x: 260, z: 160 }, { x: -260, z: 170 }, { x: 420, z: -120 }, { x: -420, z: -40 },
  ].map((b) => {
    put(0x9a8a62, new THREE.TorusGeometry(3.6, 0.9, 6, 16), b.x, 0.6, b.z, 0, Math.PI / 2);
    reserved.push({ x: b.x, z: b.z, r: 8 });
    return { x: b.x, y: 2, z: b.z };
  });
  const searchlights = [
    { x: -220, z: -120 }, { x: 120, z: 130 }, { x: 80, z: -150 }, { x: -340, z: 60 }, { x: 380, z: 60 }, { x: -80, z: -260 },
  ].map((s) => {
    put(0x2b2420, new THREE.CylinderGeometry(1.2, 1.6, 2, 10), s.x, 1, s.z);
    reserved.push({ x: s.x, z: s.z, r: 5 });
    return { x: s.x, y: 2.5, z: s.z };
  });

  // ---- The terraces: everything else ----------------------------------------
  const CELL = 30;
  const houses: Building[] = [];
  for (let gx = -620; gx <= 620; gx += CELL) {
    for (let gz = -520; gz <= 520; gz += CELL) {
      if (low && r() < 0.35) continue;
      const cx = gx + CELL / 2;
      const cz = gz + CELL / 2;
      if (Math.abs(cz - riverZ(cx)) < RIVER_W / 2 + 18) continue;
      if (reserved.some((q) => Math.hypot(q.x - cx, q.z - cz) < q.r + 14)) continue;
      const dist = Math.hypot(cx, cz);
      if (dist > 640 + r() * 80) continue;
      // Streets between blocks: build in the inner 22 m of each 30 m cell.
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const along = r() < 0.5;
        const w = along ? 22 / n - 0.6 : 9 + r() * 4;
        const d = along ? 9 + r() * 4 : 22 / n - 0.6;
        const x = along ? cx - 11 + (i + 0.5) * (22 / n) : cx + (r() - 0.5) * 6;
        const z = along ? cz + (r() - 0.5) * 6 : cz - 11 + (i + 0.5) * (22 / n);
        const tall = dist < 260 ? 1.5 : 1;
        const h = (7 + r() * 9) * tall + (r() < 0.06 ? 14 : 0);
        houses.push({ x, z, w, d, h, frozen: false });
      }
    }
  }
  const houseStart = buildings.length;
  buildings.push(...houses);

  // Walls: one instanced box, windows from the shader.
  const wallMat = keep(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  wallMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp;\nvarying float vUp;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 lwp = vec4(transformed, 1.0);
        vec3 lnm = objectNormal;
        #ifdef USE_INSTANCING
        lwp = instanceMatrix * lwp;
        lnm = mat3(instanceMatrix) * lnm;
        #endif
        vWp = (modelMatrix * lwp).xyz;
        vUp = normalize(mat3(modelMatrix) * lnm).y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp;\nvarying float vUp;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float wall = 1.0 - step(0.5, abs(vUp));
        vec2 gw = vec2(vWp.x + vWp.z, vWp.y) / vec2(3.1, 3.3);
        vec2 cellw = floor(gw);
        vec2 fw = fract(gw);
        float winw = step(0.28, fw.x) * step(fw.x, 0.72) * step(0.3, fw.y) * step(fw.y, 0.78) * step(1.6, vWp.y);
        float hw = fract(sin(dot(cellw, vec2(12.9898, 78.233))) * 43758.5453);
        float icew = 0.0;
        #ifdef USE_INSTANCING_COLOR
        icew = step(0.12, vColor.b - vColor.r);
        #endif
        float litw = step(0.5, hw) * (1.0 - icew);
        diffuseColor.rgb *= 1.0 - wall * winw * 0.55;
        totalEmissiveRadiance += wall * winw * litw * vec3(1.0, 0.74, 0.4) * (0.6 + 0.5 * hw);
        totalEmissiveRadiance += icew * vec3(0.06, 0.12, 0.18);`,
      );
  };
  wallMat.customProgramCacheKey = () => "london-walls";
  const walls = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), wallMat, houses.length);
  const roofs = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 3)), keep(new THREE.MeshLambertMaterial({ color: 0xffffff })), houses.length);
  const chimneys = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), keep(new THREE.MeshLambertMaterial({ color: 0x5a3a30 })), houses.length);
  const BRICKS = [0x7a4a3a, 0x8a5a44, 0x6e5f52, 0x9a8a72, 0x5e4a40, 0x7d6a58].map((c) => new THREE.Color(c));
  const ROOF = new THREE.Color(0x353b47);
  const houseColor: THREE.Color[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  houses.forEach((b, i) => {
    m.compose(new THREE.Vector3(b.x, b.h / 2, b.z), q.identity(), new THREE.Vector3(b.w, b.h, b.d));
    walls.setMatrixAt(i, m);
    const c = BRICKS[Math.floor(r() * BRICKS.length)].clone();
    houseColor.push(c);
    walls.setColorAt(i, c);
    // A pitched roof: a triangular prism along the long side, apex up.
    const alongX = b.w > b.d;
    const span = alongX ? b.d : b.w;
    const len = alongX ? b.w : b.d;
    const rh = span * 0.32;
    const basis = alongX
      ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))
      : new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
    const rq = new THREE.Quaternion().setFromRotationMatrix(basis);
    const sz = rh / 0.75;
    m.compose(new THREE.Vector3(b.x, b.h + 0.25 * sz, b.z), rq, new THREE.Vector3(span * 1.2, len, sz));
    roofs.setMatrixAt(i, m);
    roofs.setColorAt(i, ROOF);
    m.compose(new THREE.Vector3(b.x + (r() - 0.5) * b.w * 0.6, b.h + (rh + 2.4) / 2, b.z + (r() - 0.5) * b.d * 0.6), q.identity(), new THREE.Vector3(1, rh + 2.4, 1.4));
    chimneys.setMatrixAt(i, m);
  });
  for (const im of [walls, roofs, chimneys]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  // Bake the landmark parts.
  const landmarkMeshes: THREE.Mesh[] = [];
  for (const [color, list] of stone) {
    const geo = keep(mergeAll(list));
    const mesh = new THREE.Mesh(geo, keep(new THREE.MeshLambertMaterial({ color })));
    landmarkMeshes.push(mesh);
    group.add(mesh);
  }
  for (const [color, list] of glowParts) {
    const geo = keep(mergeAll(list));
    group.add(new THREE.Mesh(geo, keep(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))));
  }

  // Street lamps: warm points along the embankments.
  {
    const lp: number[] = [];
    for (let x = -700; x <= 700; x += 16) {
      for (const s of [-1, 1]) lp.push(x, 4, riverZ(x) + s * (RIVER_W / 2 + 3));
    }
    for (const b of houses) if (r() < 0.25) lp.push(b.x + b.w / 2 + 2, 3.5, b.z);
    const lg = keep(new THREE.BufferGeometry());
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    group.add(new THREE.Points(lg, keep(new THREE.PointsMaterial({ color: 0xffc46a, size: 3, sizeAttenuation: true }))));
  }

  // ---- Lookups --------------------------------------------------------------
  const HC = 20;
  const hash = new Map<string, number[]>();
  buildings.forEach((b, i) => {
    const x0 = Math.floor((b.x - b.w / 2) / HC), x1 = Math.floor((b.x + b.w / 2) / HC);
    const z0 = Math.floor((b.z - b.d / 2) / HC), z1 = Math.floor((b.z + b.d / 2) / HC);
    for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) {
      const k = a + "," + c;
      if (!hash.has(k)) hash.set(k, []);
      hash.get(k)!.push(i);
    }
  });
  const floor = (x: number, z: number) => {
    const list = hash.get(Math.floor(x / HC) + "," + Math.floor(z / HC));
    let h = 0;
    if (list) for (const i of list) {
      const b = buildings[i];
      if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2) h = Math.max(h, b.h);
    }
    // The wheel's rim is open sky; count only its legs (already a footprint).
    return h;
  };
  const nearest = (x: number, z: number, rad: number) => {
    let best = -1;
    let bd = rad;
    const x0 = Math.floor((x - rad) / HC), x1 = Math.floor((x + rad) / HC);
    const z0 = Math.floor((z - rad) / HC), z1 = Math.floor((z + rad) / HC);
    for (let a = x0; a <= x1; a++) for (let c = z0; c <= z1; c++) {
      const list = hash.get(a + "," + c);
      if (!list) continue;
      for (const i of list) {
        const b = buildings[i];
        const dx = Math.max(0, Math.abs(x - b.x) - b.w / 2);
        const dz = Math.max(0, Math.abs(z - b.z) - b.d / 2);
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  };
  const freeze = (i: number) => {
    const b = buildings[i];
    if (!b || b.frozen) return;
    b.frozen = true;
    const hi = i - houseStart;
    if (hi >= 0) {
      walls.setColorAt(hi, ICE);
      roofs.setColorAt(hi, ICE);
      walls.instanceColor!.needsUpdate = true;
      roofs.instanceColor!.needsUpdate = true;
    }
  };
  const thaw = () => {
    buildings.forEach((b, i) => {
      b.frozen = false;
      const hi = i - houseStart;
      if (hi >= 0) {
        walls.setColorAt(hi, houseColor[hi]);
        roofs.setColorAt(hi, ROOF);
      }
    });
    walls.instanceColor!.needsUpdate = true;
    roofs.instanceColor!.needsUpdate = true;
  };

  const targets = [
    { x: CT.x, z: CT.z, name: "the clock tower" },
    { x: WH.x, z: WH.z, name: "the great wheel" },
    { x: DC.x, z: DC.z, name: "the cathedral" },
    { x: BR.x, z: riverZ(BR.x), name: "the bridge" },
    { x: CT.x - 70, z: CT.z - 4, name: "the long hall" },
    { x: 0, z: -120, name: "the West End" },
    { x: 120, z: 200, name: "the docks" },
    { x: -250, z: -260, name: "the market" },
  ];

  return {
    group,
    buildings,
    floor,
    nearest,
    freeze,
    thaw,
    posts,
    batteries,
    searchlights,
    airfield,
    targets,
    update(dt) {
      const spin = wheel.userData.spin as THREE.Group;
      spin.rotation.z += dt * 0.03;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      landmarkMeshes.length = 0;
    },
  };
}

function mergeAll(list: THREE.BufferGeometry[]) {
  let count = 0;
  for (const g of list) count += g.getAttribute("position").count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of list) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const p = g.getAttribute("position").array as Float32Array;
    const n = g.getAttribute("normal").array as Float32Array;
    pos.set(p, o);
    nor.set(n, o);
    o += p.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
