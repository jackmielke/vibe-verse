/**
 * Barnacle Bottom: a cartoon town on the shelf, west of the carrier.
 *
 * The opposite of Atlantis on purpose. Atlantis is marble and gold and lit by
 * itself in the dark; this is bright, round, silly and lit by the sun,
 * twenty-odd metres down where the caustics still dance on everything. Five
 * houses that are each one big object (a mango, a conch, a diving helmet, a
 * boot and a teapot), a clam-shell diner with a burger on the roof, a meadow
 * of jellies, and the Bubble Dome: a glass dome full of air with a lawn and a
 * palm tree in it, where you stop swimming and walk.
 */
import * as THREE from "three";
import { bedHeight } from "@/city/ocean";
import { AIR_POCKETS, ATLANTIS, TOWN } from "@/city/abyss/layout";
import { Kit, seeded, signTexture, twoSided } from "@/city/abyss/kit";
import { addCoral, addKelp, kelpMaterial } from "@/city/abyss/atlantis";

export interface TownWorld {
  group: THREE.Group;
  materials: THREE.Material[];
  update(dt: number, t: number, eye: THREE.Vector3, under: boolean): void;
  dispose(): void;
}

const TAU = Math.PI * 2;

export function buildTown(opts: { lowDetail?: boolean } = {}): TownWorld {
  const group = new THREE.Group();
  group.name = "barnacle-bottom";
  group.visible = false;
  const trash: Array<{ dispose(): void }> = [];
  const kit = new Kit();
  const rnd = seeded(31);
  const low = !!opts.lowDetail;
  const gy = (x: number, z: number) => bedHeight(x, z);
  const TX = TOWN.x;
  const TZ = TOWN.z;

  const toon = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
  const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: "#ffffff", emissiveIntensity: 1.1 });
  glow.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor;",
    );
  };
  glow.customProgramCacheKey = () => "abyss-town-glow";
  const coral = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: "#ff4fa0", emissiveIntensity: 0.06 });
  const kelpTime = { value: 0 };
  const kelp = kelpMaterial(kelpTime);
  trash.push(toon, shiny, glow, coral, kelp);

  /** Place relative to a local origin with a yaw. */
  const at = (ox: number, oz: number, yaw: number) => (lx: number, ly: number, lz: number) => {
    const x = ox + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
    const z = oz - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
    return { x, y: gy(ox, oz) + ly, z };
  };
  /** Yaw that faces a point toward the town square. */
  const faceSquare = (x: number, z: number) => Math.atan2(TX - x, TZ - z);

  // ---- The square and the roads -------------------------------------------
  kit.add("toon", new THREE.CylinderGeometry(13, 13.5, 0.4, 48), { x: TX, y: gy(TX, TZ) + 0.05, z: TZ }, "#f2dfae");
  kit.add("toon", new THREE.TorusGeometry(13.2, 0.35, 6, 64), { x: TX, y: gy(TX, TZ) + 0.25, z: TZ, rx: Math.PI / 2 }, "#e3b26b");
  const road = (a: number, len: number) => {
    for (let s = 14; s < len; s += 2.5) {
      const x = TX + Math.sin(a) * s;
      const z = TZ + Math.cos(a) * s;
      kit.add("toon", new THREE.BoxGeometry(5, 0.3, 2.7), { x, y: gy(x, z) + 0.1, z, ry: a }, s % 5 < 2.5 ? "#f0d9a0" : "#ead196");
    }
  };
  road(0, 30); // north, to the dome
  road(Math.PI / 2, 60); // east, toward Atlantis
  road(Math.PI, 26);
  road(-Math.PI / 2, 24);
  // A fountain in the square: a big shell with bubbles.
  kit.add("toon", new THREE.CylinderGeometry(3, 3.4, 1, 24), { x: TX, y: gy(TX, TZ) + 0.6, z: TZ }, "#ffb4a2");
  kit.add("toon", new THREE.SphereGeometry(2.4, 20, 10, 0, TAU, 0, Math.PI / 2), { x: TX, y: gy(TX, TZ) + 1.1, z: TZ, sy: 0.5 }, "#ffd6c9");
  kit.add("shiny", new THREE.TorusKnotGeometry(0.7, 0.22, 64, 8), { x: TX, y: gy(TX, TZ) + 3, z: TZ }, "#ffd166");

  // ---- 1. The Mango House --------------------------------------------------
  {
    const [hx, hz] = [TX - 25, TZ + 8];
    const ry = faceSquare(hx, hz);
    const p = at(hx, hz, ry);
    kit.add("toon", new THREE.SphereGeometry(4.2, 28, 18), { ...p(0, 4.6, 0), sy: 1.35, ry }, "#ffa62b");
    // Freckles: little bumps of darker orange.
    for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU;
      const v = 0.25 + rnd() * 0.6;
      const r = 4.2 * Math.sin(v * Math.PI);
      const lx = Math.sin(a) * r;
      const lz = Math.cos(a) * r;
      const ly = 4.6 + Math.cos(v * Math.PI) * 4.2 * 1.35;
      kit.add("toon", new THREE.SphereGeometry(0.28, 6, 4), p(lx, ly, lz), "#f08a24");
    }
    // A crown of leaves.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const g = new THREE.ConeGeometry(0.55, 4.4, 5);
      g.translate(0, 2.2, 0);
      kit.add("toon", g, { ...p(0, 10.2, 0), ry: a, rx: 0.55 + (i % 2) * 0.25 }, i % 2 ? "#3fae49" : "#58c95f");
    }
    // Door and windows.
    kit.add("toon", new THREE.CylinderGeometry(1.1, 1.1, 0.3, 20), { ...p(0, 1.6, 4.05), rx: Math.PI / 2, ry }, "#8d5a2b");
    kit.add("shiny", new THREE.TorusGeometry(1.15, 0.12, 6, 24), { ...p(0, 1.6, 4.12), ry }, "#c9a227");
    for (const s of [-1, 1]) {
      kit.add("glow", new THREE.CircleGeometry(0.7, 18), { ...p(s * 2.1, 5.6, 3.6), ry: ry + s * 0.5 }, "#ffe28a");
      kit.add("shiny", new THREE.TorusGeometry(0.75, 0.12, 6, 20), { ...p(s * 2.12, 5.6, 3.62), ry: ry + s * 0.5 }, "#c9a227");
    }
    // Chimney pipe.
    kit.add("shiny", new THREE.CylinderGeometry(0.35, 0.35, 2.2, 10), p(2.2, 9.6, -1), "#9aa5ad");
  }

  // ---- 2. The Conch House --------------------------------------------------
  {
    const [hx, hz] = [TX - 18, TZ - 22];
    const ry = faceSquare(hx, hz);
    const p = at(hx, hz, ry);
    for (let i = 0; i < 9; i++) {
      const r = 4.4 - i * 0.45;
      kit.add("toon", new THREE.TorusGeometry(r, 0.95 - i * 0.07, 10, 28), { ...p(Math.sin(i * 0.9) * 0.3, 1 + i * 1.15, Math.cos(i * 0.9) * 0.3), rx: Math.PI / 2 }, i % 2 ? "#ffd1dc" : "#ffb3c6");
    }
    kit.add("toon", new THREE.ConeGeometry(0.6, 2.2, 10), p(0, 12, 0), "#ff8fab");
    kit.add("toon", new THREE.CylinderGeometry(4.2, 4.6, 2, 24), p(0, 0.8, 0), "#ffc2d1");
    kit.add("toon", new THREE.BoxGeometry(1.6, 2.4, 0.3), { ...p(0, 1.2, 4.6), ry }, "#7a4a2a");
    kit.add("glow", new THREE.CircleGeometry(0.6, 16), { ...p(0, 5.5, 3.3), ry }, "#ffe28a");
  }

  // ---- 3. The Helmet House -------------------------------------------------
  {
    const [hx, hz] = [TX + 22, TZ - 20];
    const ry = faceSquare(hx, hz);
    const p = at(hx, hz, ry);
    kit.add("shiny", new THREE.SphereGeometry(4.6, 28, 18), p(0, 4.9, 0), "#c98b3c");
    kit.add("shiny", new THREE.CylinderGeometry(4.0, 4.6, 1.4, 24), p(0, 0.7, 0), "#b07a33");
    // Three portholes: front and sides, with cages.
    for (const [lx, lz, r, a] of [[0, 4.35, 1.6, 0], [4.35, 0, 1.1, Math.PI / 2], [-4.35, 0, 1.1, -Math.PI / 2]] as const) {
      kit.add("glow", new THREE.CircleGeometry(r, 20), { ...p(lx, 5, lz), ry: ry + a }, "#bdf7ff");
      kit.add("shiny", new THREE.TorusGeometry(r + 0.1, 0.22, 8, 24), { ...p(lx * 1.01, 5, lz * 1.01), ry: ry + a }, "#e6b35a");
      for (const b of [-0.5, 0.5]) {
        kit.add("shiny", new THREE.BoxGeometry(0.1, r * 2, 0.1), { ...p(lx * 1.03, 5, lz * 1.03), ry: ry + a, rz: b }, "#e6b35a");
      }
    }
    // Bolts round the collar.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      kit.add("shiny", new THREE.SphereGeometry(0.25, 6, 4), p(Math.sin(a) * 4.5, 1.5, Math.cos(a) * 4.5), "#ffd27a");
    }
    // Air hose rising toward the surface.
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const q = p(-1 + Math.sin(i * 0.6) * 2, 9.4 + i * 1.3, -2 - i * 0.4);
      pts.push(new THREE.Vector3(q.x, q.y, q.z));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.35, 8, false);
    kit.add("toon", tube, { x: 0, y: 0, z: 0 }, "#4a4f54");
    kit.add("toon", new THREE.BoxGeometry(1.8, 2.8, 0.3), { ...p(0, 1.4, 4.25), ry }, "#6a4426");
  }

  // ---- 4. The Boot House ---------------------------------------------------
  {
    const [hx, hz] = [TX + 26, TZ + 6];
    const ry = faceSquare(hx, hz) + Math.PI / 2;
    const p = at(hx, hz, ry);
    kit.add("toon", new THREE.CylinderGeometry(3.3, 3.6, 9, 22), p(0, 4.5, 0), "#8b5a2b");
    kit.add("toon", new THREE.BoxGeometry(6.8, 3.2, 10), p(0, 1.6, 2.8), "#8b5a2b");
    kit.add("toon", new THREE.SphereGeometry(3.4, 18, 12), { ...p(0, 1.6, 7.6), sy: 0.5, sx: 1.05 }, "#7a4d24");
    kit.add("toon", new THREE.BoxGeometry(7.2, 0.6, 11.5), p(0, 0.3, 2.6), "#3b2a1c");
    kit.add("toon", new THREE.TorusGeometry(3.4, 0.4, 8, 26), { ...p(0, 9, 0), rx: Math.PI / 2 }, "#a06b38");
    // Laces.
    for (let i = 0; i < 4; i++) {
      kit.add("toon", new THREE.BoxGeometry(0.15, 0.15, 3.2), { ...p(0, 3.4 + i * 1.3, 3.3), ry: ry + 0.6 }, "#f5f0e1");
      kit.add("toon", new THREE.BoxGeometry(0.15, 0.15, 3.2), { ...p(0, 3.4 + i * 1.3, 3.3), ry: ry - 0.6 }, "#f5f0e1");
    }
    kit.add("glow", new THREE.CircleGeometry(0.75, 16), { ...p(3.65, 5.5, 0), ry: ry + Math.PI / 2 }, "#ffe28a");
    kit.add("toon", new THREE.BoxGeometry(0.3, 2.4, 1.5), { ...p(3.45, 1.4, 4), ry }, "#4a2f1a");
  }

  // ---- 5. The Teapot House -------------------------------------------------
  {
    const [hx, hz] = [TX - 4, TZ - 30];
    const ry = faceSquare(hx, hz);
    const p = at(hx, hz, ry);
    kit.add("toon", new THREE.SphereGeometry(4.4, 26, 16), { ...p(0, 3.9, 0), sy: 0.85 }, "#f4f1ea");
    kit.add("toon", new THREE.TorusGeometry(2.6, 0.3, 8, 24), { ...p(0, 7.4, 0), rx: Math.PI / 2 }, "#5fa8d3");
    kit.add("toon", new THREE.SphereGeometry(2.4, 16, 8, 0, TAU, 0, Math.PI / 2), { ...p(0, 7.3, 0), sy: 0.45 }, "#f4f1ea");
    kit.add("toon", new THREE.SphereGeometry(0.6, 10, 8), p(0, 8.6, 0), "#5fa8d3");
    const spout = new THREE.CylinderGeometry(0.45, 0.9, 4.2, 12);
    kit.add("toon", spout, { ...p(4.6, 4.8, 0), rz: -0.8, ry }, "#f4f1ea");
    kit.add("toon", new THREE.TorusGeometry(1.8, 0.45, 8, 20, Math.PI * 1.3), { ...p(-4.4, 4.2, 0), ry: ry + Math.PI / 2, rz: Math.PI * 0.35 }, "#f4f1ea");
    // Painted flowers.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      kit.add("toon", new THREE.CircleGeometry(0.5, 5), { ...p(Math.sin(a) * 4.41, 3.6, Math.cos(a) * 4.41), ry: ry + a }, i % 2 ? "#5fa8d3" : "#ef476f");
    }
    kit.add("toon", new THREE.BoxGeometry(1.6, 2.4, 0.3), { ...p(0, 1.2, 4.3), ry }, "#5fa8d3");
    kit.add("glow", new THREE.CircleGeometry(0.6, 16), { ...p(1.9, 4.6, 3.7), ry: ry + 0.4 }, "#ffe28a");
  }

  // ---- The Clam Shack, with a burger on the roof ---------------------------
  {
    const cx = TX + 20;
    const cz = TZ + 26;
    const ry = faceSquare(cx, cz);
    const p = at(cx, cz, ry);
    // Bottom shell, scalloped by ribs.
    kit.add("toon", new THREE.SphereGeometry(7, 32, 12, 0, TAU, Math.PI / 2, Math.PI / 2), { ...p(0, 3, 0), sy: 0.45 }, "#f7c8d6");
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI - Math.PI / 2;
      kit.add("toon", new THREE.CylinderGeometry(0.35, 0.15, 7.2, 6), { ...p(Math.sin(a) * 3.4, 2.2, 0), rz: a * 0.9, ry }, "#f2a7bb");
    }
    // Top shell, propped open.
    kit.add("toon", new THREE.SphereGeometry(7, 32, 12, 0, TAU, 0, Math.PI / 2), { ...p(0, 3.6, -2.4), sy: 0.42, rx: -0.55, ry }, "#ffd3df");
    // Pearl-white counter and stools.
    kit.add("toon", new THREE.BoxGeometry(7, 1.2, 1.2), { ...p(0, 3.2, 2), ry }, "#fff6ea");
    for (let i = -2; i <= 2; i++) {
      kit.add("shiny", new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6), p(i * 1.4, 1.2 + 0.7, 4.2), "#c0c6cc");
      kit.add("toon", new THREE.CylinderGeometry(0.55, 0.55, 0.25, 14), p(i * 1.4, 2.7, 4.2), "#ef476f");
    }
    // The burger.
    const b = p(0, 7.4, -2.6);
    kit.add("toon", new THREE.SphereGeometry(2.6, 20, 10, 0, TAU, 0, Math.PI / 2), { ...b, y: b.y + 1.0, sy: 0.75 }, "#e9a03b");
    kit.add("toon", new THREE.CylinderGeometry(2.7, 2.7, 0.7, 24), { ...b, y: b.y + 0.55 }, "#6b3f1f");
    kit.add("toon", new THREE.CylinderGeometry(2.9, 2.9, 0.2, 10), { ...b, y: b.y + 0.95 }, "#7bd389");
    kit.add("toon", new THREE.CylinderGeometry(2.8, 2.8, 0.15, 4), { ...b, y: b.y + 1.05, ry: 0.4 }, "#ffd23f");
    kit.add("toon", new THREE.CylinderGeometry(2.6, 2.5, 0.7, 24), { ...b, y: b.y }, "#e9a03b");
    for (let i = 0; i < 10; i++) {
      const a = rnd() * TAU;
      kit.add("toon", new THREE.SphereGeometry(0.12, 5, 3), { ...b, x: b.x + Math.sin(a) * 1.6, y: b.y + 2.6, z: b.z + Math.cos(a) * 1.6 }, "#fff3c4");
    }
    // Neon sign on a post.
    const tex = signTexture(["THE CLAM SHACK", "kelp burgers · bubble tea"], { w: 1024, h: 320, fg: "#fff0f6", stroke: "#ff2e88", bg: "rgba(40,0,30,0.85)" });
    if (tex) {
      trash.push(tex);
      const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
      trash.push(m);
      const g = new THREE.PlaneGeometry(7, 2.2);
      trash.push(g);
      const sign = twoSided(new THREE.Mesh(g, m));
      const sp = p(-6.5, 6.5, 3);
      sign.position.set(sp.x, sp.y, sp.z);
      sign.rotation.y = ry;
      group.add(sign);
      kit.add("shiny", new THREE.CylinderGeometry(0.15, 0.15, 5.4, 8), p(-6.5, 2.7, 3), "#9aa5ad");
    }
    // A cartoon boat-car parked out front.
    const c = at(cx - 10, cz - 4, ry + 0.4);
    kit.add("toon", new THREE.CapsuleGeometry(1.2, 2.6, 6, 14), { ...c(0, 1.3, 0), rx: Math.PI / 2, ry: ry + 0.4, sy: 1, sx: 1.1 }, "#4cc9f0");
    kit.add("toon", new THREE.SphereGeometry(1.0, 14, 8, 0, TAU, 0, Math.PI / 2), c(0, 2.0, 0.3), "#caf0f8");
    for (const [wx, wz] of [[-1.1, -1.3], [1.1, -1.3], [-1.1, 1.3], [1.1, 1.3]]) {
      kit.add("toon", new THREE.TorusGeometry(0.42, 0.2, 6, 14), { ...c(wx, 0.55, wz), ry: ry + 0.4 + Math.PI / 2 }, "#222");
    }
  }

  // ---- The Bubble Dome ------------------------------------------------------
  const dome = AIR_POCKETS.find((a) => a.key === "bubble")!;
  {
    const { x: dx, z: dz, floor, r } = dome;
    // Base ring and floor.
    kit.add("shiny", new THREE.TorusGeometry(r, 0.5, 8, 72), { x: dx, y: floor, z: dz, rx: Math.PI / 2 }, "#b8c4cc");
    kit.add("toon", new THREE.CylinderGeometry(r, r + 0.4, 1.2, 64), { x: dx, y: floor - 0.65, z: dz }, "#9aa5ad");
    kit.add("toon", new THREE.CylinderGeometry(r - 0.3, r - 0.3, 0.1, 64), { x: dx, y: floor + 0.0, z: dz }, "#58a44a");
    // Ribs.
    for (let i = 0; i < 8; i++) {
      kit.add("shiny", new THREE.TorusGeometry(r + 0.02, 0.14, 5, 48, Math.PI / 2), { x: dx, y: floor, z: dz, ry: (i / 8) * TAU }, "#d6dee4");
    }
    kit.add("shiny", new THREE.TorusGeometry(r * 0.72, 0.14, 5, 64), { x: dx, y: floor + r * 0.69, z: dz, rx: Math.PI / 2 }, "#d6dee4");
    // Airlock tube on the south side, facing the square.
    const da = Math.atan2(TX - dx, TZ - dz);
    const [ax, az] = [dx + Math.sin(da) * r, dz + Math.cos(da) * r];
    kit.add("shiny", new THREE.CylinderGeometry(2.1, 2.1, 4, 20, 1, true), { x: ax, y: floor + 1.9, z: az, rx: Math.PI / 2, ry: da }, "#c3ccd3");
    kit.add("shiny", new THREE.TorusGeometry(2.15, 0.25, 8, 24), { x: ax + Math.sin(da) * 2, y: floor + 1.9, z: az + Math.cos(da) * 2, ry: da }, "#ffd166");
    kit.add("glow", new THREE.TorusGeometry(2.0, 0.08, 6, 24), { x: ax + Math.sin(da) * 2.05, y: floor + 1.9, z: az + Math.cos(da) * 2.05, ry: da }, "#7cfc8a");
    // The garden: a palm, flowers, a picnic table, a little lab and a telescope.
    const palm = (px: number, pz: number, h: number) => {
      for (let i = 0; i < 9; i++) {
        kit.add("toon", new THREE.CylinderGeometry(0.42 - i * 0.02, 0.5 - i * 0.02, h / 9 + 0.05, 10), {
          x: px + Math.sin(i * 0.3) * 0.25 * i * 0.2, y: floor + (i + 0.5) * (h / 9), z: pz, rz: 0.05,
        }, i % 2 ? "#a0703c" : "#8a5d30");
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const g = new THREE.PlaneGeometry(1.2, 4.6, 1, 4);
        const pos = g.getAttribute("position") as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) pos.setZ(k, -Math.pow((pos.getY(k) + 2.3) / 4.6, 2) * 1.6);
        g.translate(0, 2.3, 0);
        kit.add("toon", g, { x: px + 0.6, y: floor + h, z: pz, ry: a, rx: 1.1 }, i % 2 ? "#3fae49" : "#2f9e44");
      }
      for (let i = 0; i < 3; i++) kit.add("toon", new THREE.SphereGeometry(0.32, 8, 6), { x: px + 0.6 + Math.sin(i * 2) * 0.4, y: floor + h - 0.4, z: pz + Math.cos(i * 2) * 0.4 }, "#7a4e2d");
    };
    palm(dx - 4, dz - 2, 8);
    palm(dx + 5, dz - 5, 6.5);
    // Picnic table.
    kit.add("toon", new THREE.BoxGeometry(3.2, 0.2, 1.4), { x: dx + 3, y: floor + 1.0, z: dz + 3, ry: 0.3 }, "#c58b4c");
    for (const s of [-1, 1]) {
      kit.add("toon", new THREE.BoxGeometry(3.2, 0.15, 0.5), { x: dx + 3 + Math.cos(0.3) * 0 + Math.sin(0.3) * s * 1.1, y: floor + 0.55, z: dz + 3 + Math.cos(0.3) * s * 1.1, ry: 0.3 }, "#b07a3e");
    }
    kit.add("toon", new THREE.BoxGeometry(0.2, 1.0, 1.2), { x: dx + 1.7, y: floor + 0.5, z: dz + 2.6, ry: 0.3 }, "#8a5d30");
    kit.add("toon", new THREE.BoxGeometry(0.2, 1.0, 1.2), { x: dx + 4.3, y: floor + 0.5, z: dz + 3.4, ry: 0.3 }, "#8a5d30");
    // Lab bench with glowing flasks.
    kit.add("toon", new THREE.BoxGeometry(4, 1.1, 1.3), { x: dx - 6, y: floor + 0.55, z: dz + 5.5, ry: -0.6 }, "#e8edf2");
    for (let i = 0; i < 4; i++) {
      const fx = dx - 6 + Math.cos(-0.6) * (i - 1.5) * 0.9;
      const fz = dz + 5.5 - Math.sin(-0.6) * (i - 1.5) * 0.9;
      kit.add("glow", new THREE.SphereGeometry(0.28, 10, 8), { x: fx, y: floor + 1.4, z: fz }, ["#7cfc8a", "#ff6fd8", "#6ff7ff", "#ffd166"][i]);
      kit.add("toon", new THREE.CylinderGeometry(0.07, 0.1, 0.4, 6), { x: fx, y: floor + 1.75, z: fz }, "#dfe7ee");
    }
    // Telescope pointing up at the surface.
    kit.add("shiny", new THREE.CylinderGeometry(0.25, 0.35, 2.6, 12), { x: dx + 7, y: floor + 2.2, z: dz + 1, rz: 0.6, rx: 0.3 }, "#caa25a");
    for (const [lx, lz] of [[-0.5, -0.3], [0.5, -0.3], [0, 0.5]]) {
      kit.add("shiny", new THREE.CylinderGeometry(0.05, 0.05, 1.8, 5), { x: dx + 7 + lx, y: floor + 0.85, z: dz + 1 + lz, rz: lx * 0.3, rx: lz * 0.3 }, "#555");
    }
    // Flower beds round the edge.
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * TAU + rnd() * 0.1;
      if (Math.abs(((a - da + TAU * 1.5) % TAU) - Math.PI) < 0.35) continue;
      const rr = r - 1.6 - rnd() * 1.2;
      const fx = dx + Math.sin(a) * rr;
      const fz = dz + Math.cos(a) * rr;
      kit.add("toon", new THREE.CylinderGeometry(0.04, 0.04, 0.6, 4), { x: fx, y: floor + 0.3, z: fz }, "#2f9e44");
      kit.add("toon", new THREE.SphereGeometry(0.22, 7, 5), { x: fx, y: floor + 0.65, z: fz }, ["#ff6b6b", "#ffd93d", "#c77dff", "#ffffff", "#ff9f1c"][i % 5]);
    }
  }
  // The glass itself is its own mesh: transparent, drawn after the inside.
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#c9f6ff", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16,
    side: THREE.DoubleSide, depthWrite: false, emissive: "#3fd4e6", emissiveIntensity: 0.12,
  });
  trash.push(glassMat);
  const glassGeo = new THREE.SphereGeometry(dome.r, 48, 20, 0, TAU, 0, Math.PI / 2);
  trash.push(glassGeo);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(dome.x, dome.floor, dome.z);
  glass.renderOrder = 5;
  group.add(glass);
  // The sign by the airlock.
  {
    const tex = signTexture(["THE BUBBLE DOME", "air inside! wipe your fins"], { w: 1024, h: 320, fg: "#1b3a4b", bg: "#fdf6e3" });
    if (tex) {
      trash.push(tex);
      const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
      trash.push(m);
      const g = new THREE.PlaneGeometry(5, 1.6);
      trash.push(g);
      const sign = twoSided(new THREE.Mesh(g, m));
      const da = Math.atan2(TX - dome.x, TZ - dome.z);
      const sx = dome.x + Math.sin(da) * (dome.r + 4.5) + Math.cos(da) * 3.5;
      const sz = dome.z + Math.cos(da) * (dome.r + 4.5) - Math.sin(da) * 3.5;
      sign.position.set(sx, gy(sx, sz) + 3, sz);
      sign.rotation.y = da;
      group.add(sign);
      kit.add("toon", new THREE.BoxGeometry(0.25, 2.6, 0.25), { x: sx, y: gy(sx, sz) + 1.3, z: sz }, "#8a5d30");
    }
  }

  // ---- Welcome sign and a signpost to Atlantis ----------------------------
  {
    const tex = signTexture(["WELCOME TO", "BARNACLE BOTTOM", "pop. 14 fish and a crab"], { w: 1024, h: 512, fg: "#5a3410", bg: "#ffe8b0" });
    if (tex) {
      trash.push(tex);
      const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 });
      trash.push(m);
      const g = new THREE.PlaneGeometry(6, 3);
      trash.push(g);
      const sign = twoSided(new THREE.Mesh(g, m));
      const [sx, sz] = [TX + 15, TZ - 10];
      sign.position.set(sx, gy(sx, sz) + 4, sz);
      sign.rotation.y = Math.PI / 2 + 0.3;
      group.add(sign);
      for (const s of [-2.6, 2.6]) {
        kit.add("toon", new THREE.CylinderGeometry(0.2, 0.25, 4, 8), { x: sx + Math.cos(Math.PI / 2 + 0.3) * s, y: gy(sx, sz) + 2, z: sz - Math.sin(Math.PI / 2 + 0.3) * s }, "#8a5d30");
      }
    }
    const arrow = signTexture(["ATLANTIS  →"], { w: 512, h: 128, fg: "#fff3c4", bg: "#1d4e89" });
    if (arrow) {
      trash.push(arrow);
      const m = new THREE.MeshStandardMaterial({ map: arrow, side: THREE.DoubleSide, roughness: 0.8 });
      trash.push(m);
      const g = new THREE.PlaneGeometry(4, 1);
      trash.push(g);
      const a = new THREE.Mesh(g, m); // one-sided on purpose: from behind a flipped arrow would point the wrong way
      const [sx, sz] = [TX + 40, TZ + 3];
      a.position.set(sx, gy(sx, sz) + 3.2, sz);
      // Readable from the road, pointing east toward the crater.
      a.rotation.y = Math.atan2(ATLANTIS.x - sx, ATLANTIS.z - sz) - Math.PI / 2;
      group.add(a);
      kit.add("toon", new THREE.CylinderGeometry(0.15, 0.18, 3.6, 8), { x: sx, y: gy(sx, sz) + 1.8, z: sz }, "#8a5d30");
    }
  }

  // ---- Jelly lamps along the roads, coral, kelp ----------------------------
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.1;
    const R = 16 + (i % 2) * 2;
    const x = TX + Math.sin(a) * R;
    const z = TZ + Math.cos(a) * R;
    const y = gy(x, z);
    kit.add("toon", new THREE.CylinderGeometry(0.1, 0.14, 3, 6), { x, y: y + 1.5, z }, "#6d6875");
    kit.add("glow", new THREE.SphereGeometry(0.55, 14, 8, 0, TAU, 0, Math.PI / 2), { x, y: y + 3, z }, i % 2 ? "#ff8fd8" : "#8ff7ff");
    for (let k = 0; k < 4; k++) {
      kit.add("glow", new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4), { x: x + Math.sin(k * 1.6) * 0.3, y: y + 2.55, z: z + Math.cos(k * 1.6) * 0.3 }, i % 2 ? "#ff8fd8" : "#8ff7ff");
    }
  }
  for (let i = 0; i < (low ? 40 : 80); i++) {
    const a = rnd() * TAU;
    const r = 34 + rnd() * 26;
    const x = TX + Math.sin(a) * r;
    const z = TZ + Math.cos(a) * r;
    addCoral(kit, x, gy(x, z), z, 0.8 + rnd() * 0.9, rnd);
  }
  for (let i = 0; i < (low ? 60 : 140); i++) {
    const a = rnd() * TAU;
    const r = 40 + rnd() * 30;
    const x = TX + Math.sin(a) * r;
    const z = TZ + Math.cos(a) * r;
    // Keep the road east to Atlantis clear.
    if (Math.abs(z - TZ) < 5 && x > TX) continue;
    addKelp(kit, x, gy(x, z) - 0.2, z, 4 + rnd() * 8, rnd);
  }
  // The Jelly Meadow: pink coral flowers south-east of the square.
  const MEADOW = { x: TX + 30, z: TZ - 40 };
  for (let i = 0; i < 50; i++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * 16;
    const x = MEADOW.x + Math.sin(a) * r;
    const z = MEADOW.z + Math.cos(a) * r;
    const y = gy(x, z);
    kit.add("coral", new THREE.CylinderGeometry(0.06, 0.08, 1.2, 4), { x, y: y + 0.6, z }, "#5fb36a");
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * TAU;
      kit.add("coral", new THREE.SphereGeometry(0.28, 6, 4), { x: x + Math.sin(pa) * 0.3, y: y + 1.25, z: z + Math.cos(pa) * 0.3, sy: 0.4 }, i % 3 ? "#ff8fc7" : "#ffd6ec");
    }
  }

  kit.build({ toon, shiny, glow, coral, kelp }, group, trash);

  // ---- Drifting jellies over the meadow, and flower lights up top ----------
  const jellyMat = new THREE.MeshStandardMaterial({
    color: "#ffc4ec", emissive: "#ff7ad6", emissiveIntensity: 0.8, transparent: true, opacity: 0.72, depthWrite: false,
  });
  trash.push(jellyMat);
  const JN = low ? 16 : 34;
  const jellyGeo = new THREE.SphereGeometry(0.55, 12, 8, 0, TAU, 0, Math.PI / 2);
  trash.push(jellyGeo);
  const jellies = new THREE.InstancedMesh(jellyGeo, jellyMat, JN);
  jellies.frustumCulled = false;
  group.add(jellies);
  const jseed = Array.from({ length: JN }, () => ({ a: rnd() * TAU, r: rnd() * 18, h: 2 + rnd() * 7, ph: rnd() * TAU, s: 0.6 + rnd() * 0.7 }));
  // Flower-shaped light patches drifting just under the surface: the sun
  // through the waves, but in a town this cheerful it comes out as flowers.
  const flowerTex = (() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    if (!g) return null;
    g.translate(64, 64);
    for (let i = 0; i < 5; i++) {
      g.rotate((Math.PI * 2) / 5);
      const grd = g.createRadialGradient(0, -26, 2, 0, -26, 28);
      grd.addColorStop(0, "rgba(255,255,255,0.95)");
      grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(0, -26, 22, 30, 0, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  if (flowerTex) trash.push(flowerTex);
  const flowers: THREE.Mesh[] = [];
  const flowerCols = ["#ffd6ec", "#d6f5ff", "#fff3b0", "#e2d6ff", "#d6ffe0"];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.MeshBasicMaterial({
      color: flowerCols[i % flowerCols.length], map: flowerTex ?? undefined, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    trash.push(m);
    const g = new THREE.PlaneGeometry(1, 1);
    trash.push(g);
    const f = new THREE.Mesh(g, m);
    f.rotation.x = -Math.PI / 2;
    const s = 5 + rnd() * 7;
    f.scale.set(s, s, 1);
    f.userData = { a: rnd() * TAU, r: 10 + rnd() * 40, y: -3 - rnd() * 5, sp: (rnd() - 0.5) * 0.02 };
    flowers.push(f);
    group.add(f);
  }

  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();

  return {
    group,
    materials: [toon, shiny, coral, glassMat],
    update(dt, t, eye, under) {
      group.visible = under && Math.hypot(eye.x - TX, eye.z - TZ) < 260;
      if (!group.visible) return;
      kelpTime.value = t;
      for (let i = 0; i < JN; i++) {
        const j = jseed[i];
        const beat = Math.sin(t * 2 + j.ph);
        P.set(MEADOW.x + Math.sin(j.a + t * 0.03) * j.r, gy(MEADOW.x, MEADOW.z) + j.h + Math.sin(t * 0.5 + j.ph) * 1.2, MEADOW.z + Math.cos(j.a + t * 0.03) * j.r);
        S.set(j.s * (1 + beat * 0.12), j.s * (1 - beat * 0.16), j.s * (1 + beat * 0.12));
        jellies.setMatrixAt(i, M.compose(P, Q.identity(), S));
      }
      jellies.instanceMatrix.needsUpdate = true;
      for (const f of flowers) {
        const u = f.userData as { a: number; r: number; y: number; sp: number };
        const a = u.a + t * u.sp;
        f.position.set(TX + Math.sin(a) * u.r, u.y, TZ + Math.cos(a) * u.r);
        f.rotation.z = t * u.sp * 4;
      }
    },
    dispose() {
      trash.forEach((d) => d.dispose());
    },
  };
}
