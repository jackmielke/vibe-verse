/**
 * Christmas on Vibe Island and down in the town: decorated trees, candy
 * canes, strings of twinkling lights, presents, a banner, and snow.
 *
 * Chosen from the Holiday menu in God mode (see `holiday.ts`), and on by
 * itself through December. The snow on the ground is the city's own
 * `snowCover`, driven by the page while this is on; the flakes falling round
 * the camera are here.
 *
 * Like Thanksgiving, everything is decoration and nothing collides. Island
 * coordinates are the same ones `thanksgiving.ts` uses: the plaza is r = 11 at
 * the island's origin, the High Street runs down +z with shops at |x| ~ 10.
 * Town coordinates: the plaza is the 28 m square at the origin, and the
 * parade street runs east-west along its north edge at z = -20.
 */
import * as THREE from "three";

export interface Christmas {
  group: THREE.Group;
  setOn(on: boolean): void;
  /** Under a roof: no flakes. */
  setIndoors(v: boolean): void;
  update(dt: number, now: number, camera: THREE.Camera): void;
  dispose(): void;
}

function textTexture(lines: string[], w: number, h: number, bg: string, fg: string, border: string) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = border; g.lineWidth = Math.round(h * 0.06);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
  const size = Math.floor((h * 0.62) / lines.length);
  g.font = `900 ${size}px "Trebuchet MS", system-ui, sans-serif`;
  lines.forEach((l, i) => g.fillText(l, w / 2, h * ((i + 0.5) / lines.length) + size * 0.04));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Red and white stripes, wrapped round a candy cane. */
function stripeTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 64, 256);
  g.fillStyle = "#d32f2f";
  for (let y = -64; y < 256; y += 48) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 32); g.lineTo(64, y + 56); g.lineTo(0, y + 24); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function flakeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.8)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildChristmas(opts: {
  /** Vibe Island's centre at its top surface, world coordinates. */
  island: THREE.Vector3;
  lowDetail?: boolean;
}): Christmas {
  const group = new THREE.Group();
  group.name = "christmas";
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const geo = <G extends THREE.BufferGeometry>(g: G) => { geos.push(g); return g; };
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
    mats.push(m);
    return m;
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; return x; };

  const needles = std(0x1d5e32, { roughness: 0.85 });
  const needlesLight = std(0x2a7a44, { roughness: 0.85 });
  const trunkMat = std(0x5b3a1e);
  const starMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffd23f, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.3 });
  mats.push(starMat);
  const coneGeo = geo(new THREE.ConeGeometry(1, 1, 10));
  const trunkGeo = geo(new THREE.CylinderGeometry(1, 1, 1, 8));
  const ornGeo = geo(new THREE.SphereGeometry(1, 10, 8));
  const ornMats = [0xd32f2f, 0xffc107, 0x1e88e5, 0xe0e0e0, 0x8e24aa].map((c) => std(c, { metalness: 0.6, roughness: 0.25, emissive: c, emissiveIntensity: 0.25 }));
  const starShape = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? 1 : 0.45;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starGeo = geo(new THREE.ExtrudeGeometry(starShape, { depth: 0.25, bevelEnabled: false }));
  starGeo.translate(0, 0, -0.125);

  /** All the twinkling bulbs, wherever they hang, in one instanced mesh. */
  const bulbs: Array<{ p: THREE.Vector3; c: number; phase: number }> = [];
  const BULB_COLS = [0xff3b3b, 0x3bff6b, 0x3b8bff, 0xffd23f, 0xff6bd6];

  /** A decorated tree of height `h`, with lights spiralling round it. */
  const tree = (h: number, parent: THREE.Object3D, x: number, z: number, y0 = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y0, z);
    const trunk = mesh(trunkGeo, trunkMat);
    trunk.scale.set(h * 0.05, h * 0.14, h * 0.05);
    trunk.position.y = h * 0.07;
    g.add(trunk);
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers;
      const c = mesh(coneGeo, i % 2 ? needlesLight : needles);
      const r = h * (0.27 - k * 0.055);
      c.scale.set(r, h * 0.36, r);
      c.position.y = h * (0.28 + k * 0.19);
      g.add(c);
    }
    const star = mesh(starGeo, starMat);
    star.scale.setScalar(h * 0.07);
    star.position.y = h * 0.98;
    g.add(star);
    // Ornaments on the outside of each tier.
    const n = Math.round(h * 2.2);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const y = h * (0.18 + t * 0.68);
      const r = h * 0.235 * (1 - t * 0.78);
      const a = i * 2.4;
      const o = mesh(ornGeo, ornMats[i % ornMats.length]);
      o.scale.setScalar(h * 0.022);
      o.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      g.add(o);
    }
    parent.add(g);
    // Bulbs on a spiral, in world space for the instanced mesh.
    parent.updateMatrixWorld(true);
    g.updateMatrixWorld(true);
    const m = Math.round(h * 5);
    for (let i = 0; i < m; i++) {
      const t = i / m;
      const y = h * (0.15 + t * 0.75);
      const r = h * 0.25 * (1 - t * 0.85) + 0.05;
      const a = t * Math.PI * 2 * 5;
      const p = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      g.localToWorld(p);
      bulbs.push({ p, c: BULB_COLS[i % BULB_COLS.length], phase: i * 1.7 });
    }
    return g;
  };

  // Presents: a box, a ribbon both ways and a bow.
  const boxGeo = geo(new THREE.BoxGeometry(1, 1, 1));
  const wraps = [0xd32f2f, 0x1e88e5, 0x43a047, 0xffc107, 0x8e24aa, 0xffffff].map((c) => std(c, { roughness: 0.5 }));
  const ribbons = [0xffd23f, 0xffffff, 0xd32f2f].map((c) => std(c, { roughness: 0.4, metalness: 0.2 }));
  const present = (parent: THREE.Object3D, x: number, z: number, s: number, i: number, y0 = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y0, z);
    g.rotation.y = i * 0.9;
    const b = mesh(boxGeo, wraps[i % wraps.length]); b.scale.set(s, s * 0.8, s); b.position.y = s * 0.4; g.add(b);
    const rm = ribbons[i % ribbons.length];
    const r1 = mesh(boxGeo, rm); r1.scale.set(s * 1.02, s * 0.82, s * 0.16); r1.position.y = s * 0.4; g.add(r1);
    const r2 = mesh(boxGeo, rm); r2.scale.set(s * 0.16, s * 0.82, s * 1.02); r2.position.y = s * 0.4; g.add(r2);
    const bow = mesh(ornGeo, rm); bow.scale.set(s * 0.25, s * 0.15, s * 0.25); bow.position.y = s * 0.85; g.add(bow);
    parent.add(g);
  };

  // Candy canes.
  const stripes = stripeTexture();
  stripes.repeat.set(1, 3);
  texs.push(stripes);
  const caneMat = std(0xffffff, { map: stripes, roughness: 0.35 });
  const caneStick = geo(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 10));
  const caneHook = geo(new THREE.TorusGeometry(0.25, 0.09, 8, 16, Math.PI));
  const cane = (parent: THREE.Object3D, x: number, z: number, yaw: number, s = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    g.scale.setScalar(s);
    const st = mesh(caneStick, caneMat); st.position.y = 0.8; g.add(st);
    const hk = mesh(caneHook, caneMat); hk.position.set(0.25, 1.6, 0); g.add(hk);
    parent.add(g);
  };

  /** The wire the strands hang on, so the bulbs read as a string and not as confetti. */
  const wire: number[] = [];
  /** A string of bulbs sagging between two points. */
  const strand = (a: THREE.Vector3, b: THREE.Vector3, n: number, sag: number) => {
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      bulbs.push({ p: p.clone().setY(p.y - 0.08), c: BULB_COLS[(i + Math.round(a.x + a.z)) % BULB_COLS.length], phase: i * 2.3 + a.x });
      if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };

  // ---- On the island ---------------------------------------------------
  const isle = new THREE.Group();
  isle.position.copy(opts.island);
  group.add(isle);
  isle.updateMatrixWorld(true);
  // Two trees on the north quarters of the plaza rim (Pegasus and the dragon
  // stand on the south ones), and one at the foot of the High Street.
  tree(7, isle, -9.4, -9.4);
  tree(7, isle, 9.4, -9.4);
  for (let i = 0; i < 5; i++) present(isle, -9.4 + Math.cos(i * 1.3) * 2.2, -9.4 + Math.sin(i * 1.3) * 2.2, 0.5 + (i % 3) * 0.15, i);
  for (let i = 0; i < 5; i++) present(isle, 9.4 + Math.cos(i * 1.3 + 1) * 2.2, -9.4 + Math.sin(i * 1.3 + 1) * 2.2, 0.5 + (i % 3) * 0.15, i + 2);
  // Candy canes down both kerbs of the High Street and the Approach.
  for (const side of [-1, 1]) {
    for (let z = 13; z <= 37; z += 4) cane(isle, side * 5.3, z, side > 0 ? Math.PI : 0, 1.2);
    for (let z = -13; z >= -38; z -= 4) {
      if (z < -17 && z > -23) continue;
      cane(isle, side * 5.3, z, side > 0 ? Math.PI : 0, 1.2);
    }
  }
  // Lights strung across the High Street, zig-zagging down it.
  for (let z = 14; z < 36; z += 5) {
    strand(new THREE.Vector3(-5.2, 4.6, z).add(opts.island), new THREE.Vector3(5.2, 4.6, z + 2.5).add(opts.island), 16, 0.8);
  }
  // A banner across the High Street, where Thanksgiving's hangs in November.
  const bannerTex = textTexture(["HAPPY HOLIDAYS", "FROM VIBE ISLAND"], 1024, 160, "#b3202a", "#ffffff", "#2e7d32");
  texs.push(bannerTex);
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.45 });
  mats.push(bannerMat);
  const banner = new THREE.Group();
  banner.position.set(0, 0, 11.8);
  isle.add(banner);
  const poleGeo = geo(new THREE.CylinderGeometry(0.1, 0.12, 8.6, 8));
  for (const x of [-5.6, 5.6]) { const p = mesh(poleGeo, caneMat); p.position.set(x, 4.3, 0); banner.add(p); }
  const cloth = mesh(geo(new THREE.PlaneGeometry(10, 1.56)), bannerMat);
  cloth.position.y = 7.7;
  banner.add(cloth);
  // Garland under it.
  const garland = mesh(geo(new THREE.TorusGeometry(5.4, 0.22, 6, 40, Math.PI)), needles);
  garland.rotation.z = Math.PI;
  garland.scale.y = 0.18;
  garland.position.y = 7;
  banner.add(garland);
  strand(new THREE.Vector3(-5.4, 6.9, 11.85).add(opts.island), new THREE.Vector3(5.4, 6.9, 11.85).add(opts.island), 18, 0.95);

  // ---- In the town -------------------------------------------------------
  const town = new THREE.Group();
  group.add(town);
  town.updateMatrixWorld(true);
  // The town tree, in the plaza's south-west corner, 16 m tall: beside the
  // arrival view (which looks north from the plaza's south edge), not in it.
  tree(16, town, -10, 10);
  for (let i = 0; i < 9; i++) present(town, -10 + Math.cos(i * 0.7) * (3.2 + (i % 2)), 10 + Math.sin(i * 0.7) * (3.2 + (i % 2)), 0.6 + (i % 3) * 0.2, i);
  // Lights along both kerbs of the parade street, lamp to lamp.
  for (const side of [-1, 1]) {
    for (let x = -140; x < 140; x += 10) {
      const near = [-140, -100, -60, -20, 20, 60, 100, 140].some((c) => Math.abs(x + 5 - c) < 7);
      if (near) continue;
      strand(new THREE.Vector3(x, 5.2, -20 + side * 6.3), new THREE.Vector3(x + 10, 5.2, -20 + side * 6.3), 12, 0.7);
    }
  }
  // The hand-built venues get dressed too: lights round each roof and a
  // pair of trees by the door, so Christmas does not stop at the plaza.
  // Footprints match arcade.ts (ARCADE_AT, 12.5 square, 8.5 tall) and
  // hideouts.ts (warehouse 12 x 11, 12 tall; station 10 x 9, 9 tall).
  const roofLights = (cx: number, cz: number, hx: number, hz: number, y: number) => {
    const c = [
      new THREE.Vector3(cx - hx, y, cz - hz), new THREE.Vector3(cx + hx, y, cz - hz),
      new THREE.Vector3(cx + hx, y, cz + hz), new THREE.Vector3(cx - hx, y, cz + hz),
    ];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      const n = Math.max(6, Math.round(a.distanceTo(b) / 1.6));
      strand(a, b, n, 0.25);
    }
  };
  roofLights(40, 0, 12.6, 12.6, 8.6); // Vibe Arcade
  roofLights(80, 0, 12.1, 11.1, 12.1); // Warehouse 13
  roofLights(-80, 0, 10.1, 9.1, 9.1); // police station
  for (const dz of [-6, 6]) {
    tree(4.5, town, 40 - 15, dz); // either side of the arcade door
    tree(4.5, town, 80 + 14.5, dz); // the warehouse's quiet east side
    tree(4.5, town, -80 - 12.5, dz); // the station's west side, clear of the garage
  }

  // Candy canes round the plaza's edge.
  for (let i = 0; i < 14; i++) {
    const t = (i / 13) * 24 - 12;
    cane(town, t, -13.4, 0, 1.4);
  }

  // ---- The bulbs ---------------------------------------------------------
  const bulbGeo = geo(new THREE.SphereGeometry(opts.lowDetail ? 0.09 : 0.1, 6, 4));
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mats.push(bulbMat);
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbs.length);
  bulbMesh.frustumCulled = false;
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  bulbs.forEach((b, i) => {
    bulbMesh.setMatrixAt(i, m4.makeTranslation(b.p.x, b.p.y, b.p.z));
    bulbMesh.setColorAt(i, col.setHex(b.c));
  });
  group.add(bulbMesh);
  const wireGeo = geo(new THREE.BufferGeometry());
  wireGeo.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1f3a1f });
  mats.push(wireMat);
  const wires = new THREE.LineSegments(wireGeo, wireMat);
  wires.frustumCulled = false;
  group.add(wires);
  // The bulbs are in world space; the island group is not, so parent them to the root.

  // ---- Snowflakes ----------------------------------------------------------
  const COUNT = opts.lowDetail ? 260 : 600;
  const BOX = 36;
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) seed[i] = Math.random() * 100;
  const flakeGeo = geo(new THREE.BufferGeometry());
  flakeGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const ft = flakeTexture();
  texs.push(ft);
  const flakeMat = new THREE.PointsMaterial({ size: 0.22, map: ft, transparent: true, depthWrite: false, color: 0xffffff });
  mats.push(flakeMat);
  const flakes = new THREE.Points(flakeGeo, flakeMat);
  flakes.frustumCulled = false;
  group.add(flakes);
  let seeded = false;
  let lastFloor = NaN;
  const camPos = new THREE.Vector3();
  const wrap = (v: number, c: number) => (v - c > BOX ? v - BOX * 2 : v - c < -BOX ? v + BOX * 2 : v);

  let on = false;
  let indoors = false;
  group.visible = false;
  let twinkleClock = 0;
  return {
    group,
    setOn(v) {
      on = v;
      group.visible = v;
    },
    setIndoors(v) {
      indoors = v;
    },
    update(dt, now, camera) {
      if (!on) return;
      const s = now / 1000;
      // Twinkle a few times a second, not every frame: it is a colour per bulb.
      twinkleClock += dt;
      if (twinkleClock > 0.12) {
        twinkleClock = 0;
        bulbs.forEach((b, i) => {
          const k = 0.35 + 0.65 * Math.max(0, Math.sin(s * 2.2 + b.phase));
          bulbMesh.setColorAt(i, col.setHex(b.c).multiplyScalar(k));
        });
        if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;
      }
      // Flakes, near the island or down in the town.
      camera.getWorldPosition(camPos);
      const nearIsland = Math.hypot(camPos.x - opts.island.x, camPos.z - opts.island.z) < 150 && camPos.y > opts.island.y - 40 && camPos.y < opts.island.y + 90;
      const inTown = camPos.y < 100 && Math.abs(camPos.x) < 260 && Math.abs(camPos.z) < 260;
      flakes.visible = (nearIsland || inTown) && !indoors;
      if (!flakes.visible) return;
      const floorY = nearIsland ? opts.island.y : 0;
      if (!seeded || floorY !== lastFloor) {
        for (let i = 0; i < COUNT; i++) {
          pos[i * 3] = camPos.x + (Math.random() - 0.5) * BOX * 2;
          pos[i * 3 + 1] = Math.random() * 24;
          pos[i * 3 + 2] = camPos.z + (Math.random() - 0.5) * BOX * 2;
        }
        seeded = true;
        lastFloor = floorY;
      }
      flakes.position.set(0, floorY, 0);
      const k = Math.min(dt, 0.05);
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3;
        const sd = seed[i];
        pos[j] += Math.sin(s * 0.7 + sd) * 0.35 * k;
        pos[j + 1] -= (0.9 + (sd % 1) * 0.6) * k;
        pos[j + 2] += Math.cos(s * 0.6 + sd * 1.7) * 0.35 * k;
        if (pos[j + 1] < 0.05) {
          pos[j + 1] = 20 + Math.random() * 6;
          pos[j] = camPos.x + (Math.random() - 0.5) * BOX * 2;
          pos[j + 2] = camPos.z + (Math.random() - 0.5) * BOX * 2;
        }
        pos[j] = wrap(pos[j], camPos.x);
        pos[j + 2] = wrap(pos[j + 2], camPos.z);
      }
      flakeGeo.attributes.position.needsUpdate = true;
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      bulbMesh.dispose();
      group.removeFromParent();
    },
  };
}
