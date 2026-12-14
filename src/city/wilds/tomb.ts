/**
 * The Great Pyramid's inside, dressed (Jack, Dec 9: "polish up the inside to
 * be super attention-to-detail"). `index.ts` builds the rooms, walls and the
 * puzzle; this adds what makes them a tomb:
 *
 *  - painted friezes and murals (Vibey-headed processions, the sun boat),
 *    lapis ceilings full of gold stars, tiled floors, a gold sun inlay;
 *  - wall torches that flicker, a shaft of daylight on the Star Altar with
 *    dust turning in it, painted bands on the columns, corbelled walls up
 *    the Grand Gallery;
 *  - a seated colossus of the first Vibe King, two jackal guardians at the
 *    way in, red granite and treasure in the King's Chamber;
 *  - Wrappy, the Queen's mummy, who steps out of his case when you open her
 *    sarcophagus and waves.
 *
 * Budget, same as the rest of The Wilds: no real lights (flames are
 * emissive, glows are additive sprites), painted planes merged one mesh per
 * material, solid pieces merged one mesh per material.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Kit } from "@/city/cableCar/kit";
import { DAIS, GALLERY, KINGS, KING_Y, PASSAGE, PYRAMID, SEALED_DOOR, SHAFT, STAIR, SUN_HALL } from "./layout";

export interface TombCtx {
  group: THREE.Group;
  low: boolean;
  mat<T extends THREE.Material>(m: T): T;
  geo<T extends THREE.BufferGeometry>(g: T): T;
  /** A canvas texture, kept for disposal. */
  tex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat?: boolean): THREE.CanvasTexture;
  /** An additive halo sprite, kept for disposal. */
  glow(r: number, g: number, b: number, size: number): THREE.Sprite;
  addKit(k: Kit, m: THREE.Material, name: string, shadow?: boolean): THREE.Mesh | null;
  /** Emissive by vertex colour. */
  glowMat: THREE.Material;
  solid(minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number): unknown;
}

export interface Tomb {
  update(dt: number, time: number, near: boolean): void;
  /** The sarcophagus is open: Wrappy's case creaks open and he steps out. */
  wake(): void;
  awake(): boolean;
  /** Close enough to Wrappy to talk to him. */
  nearWrappy(p: THREE.Vector3): boolean;
  /** His next line. */
  line(): string;
}

const PX = PYRAMID.x;
const PZ = PYRAMID.z;
const PY = PYRAMID.y;

/** A repeatable little random, so the paint is the same on every machine. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WRAPPY_LINES = [
  "Mmmf! Oh. Oh, a visitor! Four thousand years in a cupboard and you are the first one to open the Queen's box. Hello!",
  "I am Wrappy. I was the Queen's royal dog walker. She did not have a dog. It was a very relaxed job.",
  "The colossus downstairs is the first Vibe King. He sat down to rest his feet and never got up again. Relatable.",
  "If you see little gold beetles about, pick them up. The Queen hid nine of them all over the Wilds. She loved a treasure hunt.",
  "The star shaft? Climb in. Best ride in the whole pyramid. I would go, but I unravel in wind.",
  "Tell the Sphinx I said hi. It still owes me a riddle answer from the year 2000 BC.",
];

export function buildTomb(ctx: TombCtx): Tomb {
  const { group, low } = ctx;

  // ---- Paint -------------------------------------------------------------------------
  const frieze = ctx.tex(1024, 128, (c) => {
    c.fillStyle = "#c9a56a";
    c.fillRect(0, 0, 1024, 128);
    const band = ["#2d5d8a", "#a33a2a", "#e0b04a", "#3f7f5f"];
    for (let x = 0; x < 1024; x += 24) {
      c.fillStyle = band[(x / 24) % 4];
      c.fillRect(x, 0, 22, 14);
      c.fillRect(x, 114, 22, 14);
    }
    c.fillStyle = "#3a2614";
    c.fillRect(0, 16, 1024, 3);
    c.fillRect(0, 109, 1024, 3);
    const glyphs = ["☥", "◉", "✶", "☀", "≈", "☾", "△", "⌇"];
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "56px serif";
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 3 === 0 ? "#1f4f86" : i % 3 === 1 ? "#3a2614" : "#8e2f22";
      c.fillText(glyphs[i % glyphs.length], 32 + i * 64, 66);
    }
  });
  const mural = ctx.tex(1024, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#dcbc80");
    g.addColorStop(1, "#cba266");
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 512);
    const check = (y: number) => {
      for (let x = 0; x < 1024; x += 16) {
        c.fillStyle = (x / 16) % 2 ? "#2d5d8a" : "#a33a2a";
        c.fillRect(x, y, 16, 10);
      }
    };
    check(0);
    check(251);
    check(502);
    // Top register: a procession of the Vibe folk, each with an ankh.
    for (let i = 0; i < 5; i++) {
      const x = 70 + i * 204;
      const base = 236;
      c.fillStyle = "#8a4b2a";
      c.fillRect(x - 14, base - 58, 10, 58);
      c.fillRect(x + 6, base - 58, 10, 58);
      c.fillStyle = "#f2ead8";
      c.beginPath();
      c.moveTo(x - 22, base - 60);
      c.lineTo(x + 24, base - 60);
      c.lineTo(x + 30, base - 96);
      c.lineTo(x - 26, base - 96);
      c.closePath();
      c.fill();
      c.fillStyle = "#8a4b2a";
      c.fillRect(x - 16, base - 150, 34, 56);
      c.fillStyle = "#e0b04a";
      c.fillRect(x - 18, base - 150, 38, 10);
      // Arm forward with an ankh.
      c.fillStyle = "#8a4b2a";
      c.fillRect(x + 16, base - 140, 34, 9);
      c.fillStyle = "#e0b04a";
      c.font = "bold 40px serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("☥", x + 60, base - 138);
      // Vibey's head: a screen with two eyes and an antenna.
      c.fillStyle = "#ece6d4";
      c.fillRect(x - 24, base - 200, 50, 46);
      c.fillStyle = "#1d2430";
      c.fillRect(x - 18, base - 194, 38, 32);
      c.fillStyle = "#6fe3ff";
      c.beginPath();
      c.arc(x - 6, base - 178, 5, 0, Math.PI * 2);
      c.arc(x + 10, base - 178, 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#3a2614";
      c.fillRect(x, base - 214, 3, 14);
      c.fillStyle = "#e04a3a";
      c.beginPath();
      c.arc(x + 1.5, base - 216, 5, 0, Math.PI * 2);
      c.fill();
      // A column of glyphs between figures.
      c.fillStyle = "#1f4f86";
      c.font = "28px serif";
      ["✶", "◉", "≈", "☾"].forEach((s, k) => c.fillText(s, x + 112, 40 + k * 44));
    }
    // Bottom register: the sun boat on the river of night.
    for (let i = 0; i < 2; i++) {
      const x = 256 + i * 512;
      c.fillStyle = "#6e4a26";
      c.beginPath();
      c.moveTo(x - 190, 400);
      c.quadraticCurveTo(x, 470, x + 190, 400);
      c.lineTo(x + 170, 430);
      c.quadraticCurveTo(x, 492, x - 170, 430);
      c.closePath();
      c.fill();
      c.fillStyle = "#e0b04a";
      c.beginPath();
      c.arc(x, 340, 56, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#c2352a";
      c.beginPath();
      c.arc(x, 340, 44, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#1d2430";
      c.fillRect(x - 24, 324, 48, 30);
      c.fillStyle = "#6fe3ff";
      c.beginPath();
      c.arc(x - 10, 339, 6, 0, Math.PI * 2);
      c.arc(x + 10, 339, 6, 0, Math.PI * 2);
      c.fill();
      // Rowers.
      for (let r = -2; r <= 2; r++) {
        if (r === 0) continue;
        c.fillStyle = "#8a4b2a";
        c.fillRect(x + r * 56 - 6, 386, 12, 26);
        c.fillStyle = "#1d2430";
        c.fillRect(x + r * 56 - 8, 370, 16, 16);
        c.strokeStyle = "#3a2614";
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(x + r * 56, 398);
        c.lineTo(x + r * 56 - 22, 456);
        c.stroke();
      }
    }
    c.strokeStyle = "#2d5d8a";
    c.lineWidth = 5;
    for (let y = 470; y < 500; y += 12) {
      c.beginPath();
      for (let x = 0; x <= 1024; x += 16) c.lineTo(x, y + ((x / 16) % 2 ? 5 : -5));
      c.stroke();
    }
    c.fillStyle = "#e0b04a";
    c.font = "30px serif";
    for (let i = 0; i < 9; i++) c.fillText("✶", 60 + i * 115, 290 + (i % 2) * 22);
  });
  const stars = ctx.tex(256, 256, (c) => {
    c.fillStyle = "#14244e";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#e7c35a";
    const star = (x: number, y: number, r: number) => {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? r * 0.42 : r;
        c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      c.closePath();
      c.fill();
    };
    star(64, 64, 18);
    star(192, 192, 18);
    star(192, 64, 11);
    star(64, 192, 11);
  });
  const tiles = ctx.tex(256, 256, (c) => {
    const r = seeded(11);
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 4; i++) {
        const v = 168 + Math.floor(r() * 28);
        c.fillStyle = `rgb(${v + 14},${v - 6},${v - 52})`;
        c.fillRect(i * 64, j * 64, 64, 64);
      }
    }
    c.fillStyle = "#6f5634";
    for (let k = 0; k <= 4; k++) {
      c.fillRect(k * 64 - 1.5, 0, 3, 256);
      c.fillRect(0, k * 64 - 1.5, 256, 3);
    }
  });
  const granite = ctx.tex(256, 256, (c) => {
    c.fillStyle = "#8a3a2d";
    c.fillRect(0, 0, 256, 256);
    const r = seeded(5);
    for (let i = 0; i < 2200; i++) {
      const k = r();
      c.fillStyle = k < 0.45 ? "#5c241b" : k < 0.8 ? "#b65a46" : "#e9d2c4";
      c.fillRect(r() * 256, r() * 256, 1 + r() * 2.5, 1 + r() * 2.5);
    }
  });
  const sunInlay = ctx.tex(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512);
    c.translate(256, 256);
    c.fillStyle = "#d9a83f";
    for (let i = 0; i < 16; i++) {
      c.save();
      c.rotate((i / 16) * Math.PI * 2);
      c.beginPath();
      c.moveTo(-18, -120);
      c.lineTo(0, i % 2 ? -200 : -240);
      c.lineTo(18, -120);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.beginPath();
    c.arc(0, 0, 128, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#24508f";
    c.beginPath();
    c.arc(0, 0, 104, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#d9a83f";
    c.beginPath();
    c.arc(0, 0, 84, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#1d2430";
    c.fillRect(-56, -36, 112, 72);
    c.fillStyle = "#6fe3ff";
    c.beginPath();
    c.arc(-24, 0, 14, 0, Math.PI * 2);
    c.arc(24, 0, 14, 0, Math.PI * 2);
    c.fill();
  }, false);
  const pool = ctx.tex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,240,200,0.75)");
    g.addColorStop(0.6, "rgba(255,230,180,0.25)");
    g.addColorStop(1, "rgba(255,230,180,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }, false);

  const painted = (map: THREE.Texture, glow: number, offset = 0) =>
    ctx.mat(new THREE.MeshStandardMaterial({
      map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: 0.9,
      polygonOffset: offset !== 0, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
    }));
  const friezeMat = painted(frieze, 0.22, -1);
  const muralMat = painted(mural, 0.22, -1);
  const starMat = painted(stars, 0.45, -1);
  const tileMat = painted(tiles, 0.12, -2);
  const graniteMat = painted(granite, 0.12, -1);
  const inlayMat = ctx.mat(new THREE.MeshStandardMaterial({
    map: sunInlay, transparent: true, emissive: 0xffffff, emissiveMap: sunInlay, emissiveIntensity: 0.4,
    metalness: 0.5, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  const poolMat = ctx.mat(new THREE.MeshBasicMaterial({
    map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));

  // Painted planes, merged one mesh per material at the end.
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const Y_UP = new THREE.Euler(-Math.PI / 2, 0, 0);
  const Y_DOWN = new THREE.Euler(Math.PI / 2, 0, 0);
  /**
   * A painted plane, local to the pyramid. `facing`: "n" faces +z (on a
   * room's north wall), "s" faces -z, "w" faces +x (west wall), "e" faces -x,
   * "up" a floor, "down" a ceiling. u/v are the plane's width and height;
   * ru/rv how many times the paint repeats across them.
   */
  const plane = (m: THREE.Material, facing: "n" | "s" | "w" | "e" | "up" | "down", cx: number, cy: number, cz: number, u: number, v: number, ru = 1, rv = 1) => {
    const g = new THREE.PlaneGeometry(u, v);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv);
    const e = facing === "up" ? Y_UP : facing === "down" ? Y_DOWN : new THREE.Euler(0, facing === "n" ? 0 : facing === "s" ? Math.PI : facing === "w" ? Math.PI / 2 : -Math.PI / 2, 0);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
    g.translate(PX + cx, cy, PZ + cz);
    const list = batches.get(m) ?? [];
    list.push(g);
    batches.set(m, list);
  };
  /** A horizontal band along a wall from a0 to a1 (x for n/s walls, z for w/e). */
  const band = (m: THREE.Material, facing: "n" | "s" | "w" | "e", a0: number, a1: number, at: number, y0: number, y1: number, perRepeat: number) => {
    const len = a1 - a0;
    if (len <= 0.05) return;
    const h = y1 - y0;
    const mid = (a0 + a1) / 2;
    if (facing === "n" || facing === "s") plane(m, facing, mid, (y0 + y1) / 2, at, len, h, len / perRepeat, 1);
    else plane(m, facing, at, (y0 + y1) / 2, mid, len, h, len / perRepeat, 1);
  };
  const W = 0.03; // off the wall, so paint never fights stone

  // Solid dressing: stone pieces darkened like the walls, and bright painted pieces.
  const stone = new Kit();
  const paint = new Kit();
  const glow = new Kit();

  // ---- The Hall of Glyphs ----------------------------------------------------------------
  {
    const P = PASSAGE;
    const len0 = P.x0 + 1;
    band(friezeMat, "n", len0, P.x1, P.z0 + W, PY + 5.55, PY + 6.35, 6.4);
    band(friezeMat, "s", len0, P.x1, P.z1 - W, PY + 5.55, PY + 6.35, 6.4);
    band(friezeMat, "n", len0, P.x1, P.z0 + W, PY + 0.05, PY + 0.6, 4.4);
    band(friezeMat, "s", len0, P.x1, P.z1 - W, PY + 0.05, PY + 0.6, 4.4);
    plane(starMat, "down", (P.x0 + P.x1) / 2, P.ceil - W, 0, P.x1 - P.x0, P.z1 - P.z0, (P.x1 - P.x0) / 4, (P.z1 - P.z0) / 4);
    plane(tileMat, "up", (P.x0 + P.x1) / 2, PY + 0.02, 0, P.x1 - P.x0, P.z1 - P.z0, (P.x1 - P.x0) / 4, (P.z1 - P.z0) / 4);
  }

  // ---- The Sun Chamber ---------------------------------------------------------------------
  const S = SUN_HALL;
  {
    const cx = (S.x0 + S.x1) / 2;
    plane(tileMat, "up", cx, PY + 0.02, 0, S.x1 - S.x0, S.z1 - S.z0, (S.x1 - S.x0) / 4, (S.z1 - S.z0) / 4);
    plane(inlayMat, "up", -25, PY + 0.04, 0, 10, 10);
    plane(starMat, "down", cx, S.ceil - W, 0, S.x1 - S.x0, S.z1 - S.z0, (S.x1 - S.x0) / 5, (S.z1 - S.z0) / 5);
    // Murals: south wall whole, north wall over the sealed door, west over the way in.
    band(muralMat, "s", S.x0 + 0.5, S.x1 - 0.5, S.z1 - W, PY + 5, PY + 12, 14);
    band(muralMat, "n", S.x0 + 0.5, S.x1 - 0.5, S.z0 + W, PY + 7.2, PY + 13.2, 12);
    band(muralMat, "w", S.z0 + 0.5, S.z1 - 0.5, S.x0 + W, PY + 8, PY + 14, 12);
    // Friezes round the top and along the foot of every wall.
    band(friezeMat, "s", S.x0, S.x1, S.z1 - W, PY + 17.2, PY + 18.4, 9.6);
    band(friezeMat, "n", S.x0, S.x1, S.z0 + W, PY + 17.2, PY + 18.4, 9.6);
    band(friezeMat, "w", S.z0, S.z1, S.x0 + W, PY + 17.2, PY + 18.4, 9.6);
    band(friezeMat, "e", S.z0, S.z1, S.x1 - W, PY + 17.2, PY + 18.4, 9.6);
    band(friezeMat, "s", S.x0, S.x1, S.z1 - W, PY + 0.05, PY + 0.75, 5.6);
    band(friezeMat, "n", S.x0, SEALED_DOOR.x0 - 0.3, S.z0 + W, PY + 0.05, PY + 0.75, 5.6);
    band(friezeMat, "n", SEALED_DOOR.x1 + 0.3, S.x1, S.z0 + W, PY + 0.05, PY + 0.75, 5.6);
    band(friezeMat, "w", S.z0, PASSAGE.z0 - 0.3, S.x0 + W, PY + 0.05, PY + 0.75, 5.6);
    band(friezeMat, "w", PASSAGE.z1 + 0.3, S.z1, S.x0 + W, PY + 0.05, PY + 0.75, 5.6);
    // A gold frame round the sealed door.
    paint.box(PX + SEALED_DOOR.x0 - 0.7, PY, PZ + S.z0 - 0.02, PX + SEALED_DOOR.x0 - 0.1, PY + SEALED_DOOR.h + 0.6, PZ + S.z0 + 0.25, 0xd9a83f);
    paint.box(PX + SEALED_DOOR.x1 + 0.1, PY, PZ + S.z0 - 0.02, PX + SEALED_DOOR.x1 + 0.7, PY + SEALED_DOOR.h + 0.6, PZ + S.z0 + 0.25, 0xd9a83f);
    paint.box(PX + SEALED_DOOR.x0 - 0.7, PY + SEALED_DOOR.h, PZ + S.z0 - 0.02, PX + SEALED_DOOR.x1 + 0.7, PY + SEALED_DOOR.h + 0.6, PZ + S.z0 + 0.25, 0xd9a83f);

    // Painted bands on the columns: red, lapis, gold, at the foot and under the capitals.
    const ring = [0xa33a2a, 0x2d5d8a, 0xe0b04a];
    for (const x of [-30, -18, -6, 6, 18]) {
      for (const z of [-15, 15]) {
        ring.forEach((c, i) => {
          paint.post(PX + x, PZ + z, PY + 1.2 + i * 0.4, PY + 1.52 + i * 0.4, 1.36, c, 12);
          paint.post(PX + x, PZ + z, S.ceil - 3.2 + i * 0.4, S.ceil - 2.88 + i * 0.4, 1.36, c, 12);
        });
        // A strip of glyphs up the shaft, facing the aisle.
        const facing = z < 0 ? 1 : -1;
        for (let k = 0; k < 6; k++) paint.box(PX + x - 0.32, PY + 3.4 + k * 1.9, PZ + z + facing * 1.28, PX + x + 0.32, PY + 4.6 + k * 1.9, PZ + z + facing * 1.34, k % 2 ? 0x2d5d8a : 0xa33a2a);
      }
    }

    // The seated colossus of the first Vibe King, against the east wall, facing in.
    const SAND = 0xc9a76f;
    const GOLD = 0xd9a83f;
    const LAPIS = 0x2c5a9a;
    const x1 = S.x1;
    stone.box(PX + x1 - 6.5, PY, PZ - 5.2, PX + x1, PY + 6, PZ + 5.2, 0xb39260); // throne
    stone.box(PX + x1 - 2, PY + 6, PZ - 5.2, PX + x1, PY + 15, PZ + 5.2, 0xb39260); // its back
    paint.box(PX + x1 - 6.55, PY + 0.4, PZ - 5.25, PX + x1 - 0.5, PY + 1.2, PZ + 5.25, LAPIS);
    for (const s of [-1, 1]) {
      paint.box(PX + x1 - 11, PY + 5.2, PZ + s * 0.5, PX + x1 - 3.5, PY + 7.6, PZ + s * 3.4, SAND); // thigh
      paint.box(PX + x1 - 11, PY + 1, PZ + s * 0.7, PX + x1 - 8.4, PY + 6, PZ + s * 3.2, SAND); // shin
      paint.box(PX + x1 - 12.6, PY, PZ + s * 0.6, PX + x1 - 8.2, PY + 1.2, PZ + s * 3.3, SAND); // foot
      paint.box(PX + x1 - 10.6, PY + 7.6, PZ + s * 2.4, PX + x1 - 5, PY + 9, PZ + s * 4, SAND); // forearm on the knee
      paint.box(PX + x1 - 6, PY + 9, PZ + s * 3.3, PX + x1 - 4, PY + 14, PZ + s * 4.4, SAND); // upper arm
      paint.box(PX + x1 - 11.2, PY + 7.4, PZ + s * 2.2, PX + x1 - 10.2, PY + 9.2, PZ + s * 4.2, GOLD); // fist with a cuff
    }
    paint.box(PX + x1 - 6.4, PY + 7.4, PZ - 3.4, PX + x1 - 2, PY + 14.6, PZ + 3.4, SAND); // torso
    paint.box(PX + x1 - 6.5, PY + 12.4, PZ - 3.5, PX + x1 - 2.4, PY + 13.4, PZ + 3.5, GOLD); // collar
    paint.box(PX + x1 - 6.5, PY + 11.6, PZ - 3.5, PX + x1 - 2.4, PY + 12.4, PZ + 3.5, LAPIS);
    paint.box(PX + x1 - 6.5, PY + 7.2, PZ - 3.6, PX + x1 - 4.8, PY + 9.4, PZ + 3.6, 0xf2ead8); // kilt
    // The nemes headdress, striped, and Vibey's screen for a face.
    for (let k = 0; k < 9; k++) {
      const y0 = PY + 14.6 + k * 0.5;
      paint.box(PX + x1 - 7, y0, PZ - 3.4 + k * 0.08, PX + x1 - 2.2, y0 + 0.5, PZ + 3.4 - k * 0.08, k % 2 ? LAPIS : GOLD);
    }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) paint.box(PX + x1 - 7.1, PY + 11.4 + k * 0.55, PZ + s * 2.4, PX + x1 - 5.4, PY + 11.95 + k * 0.55, PZ + s * 3.5, k % 2 ? LAPIS : GOLD); // lappets
    }
    paint.box(PX + x1 - 7.25, PY + 15, PZ - 2.3, PX + x1 - 6.95, PY + 18, PZ + 2.3, 0x1b2230); // screen
    paint.box(PX + x1 - 7.4, PY + 13.1, PZ - 0.45, PX + x1 - 6.7, PY + 15, PZ + 0.45, GOLD); // beard
    paint.box(PX + x1 - 5, PY + 19, PZ - 0.6, PX + x1 - 4, PY + 19.6, PZ + 0.6, GOLD); // uraeus nub
    glow.add(new THREE.SphereGeometry(0.42, 12, 8).scale(0.4, 1, 1).translate(PX + x1 - 7.32, PY + 16.7, PZ - 1), 0x5fe0ff);
    glow.add(new THREE.SphereGeometry(0.42, 12, 8).scale(0.4, 1, 1).translate(PX + x1 - 7.32, PY + 16.7, PZ + 1), 0x5fe0ff);
    ctx.solid(PX + x1 - 12.6, PX + x1, PZ - 5.2, PZ + 5.2, PY, PY + 7.6);
    // His name, under his feet.
    const plaque = ctx.tex(512, 128, (c) => {
      c.fillStyle = "#2a1f14";
      c.fillRect(0, 0, 512, 128);
      c.strokeStyle = "#d9a441";
      c.lineWidth = 5;
      c.strokeRect(8, 8, 496, 112);
      c.fillStyle = "#f4cf72";
      c.font = "bold 38px Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("VIBE-KHUFU, THE FIRST KING", 256, 64);
    }, false);
    const pm = new THREE.Mesh(ctx.geo(new THREE.PlaneGeometry(4.2, 1.05)), ctx.mat(new THREE.MeshStandardMaterial({ map: plaque, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: 0.5 })));
    pm.position.set(PX + x1 - 6.58, PY + 3.2, PZ);
    pm.rotation.y = -Math.PI / 2;
    group.add(pm);

    // Two jackal guardians either side of the way in, lying on their chests.
    for (const s of [-1, 1]) {
      const z = s * 7.2;
      stone.box(PX + S.x0, PY, PZ + z - 1.6, PX + S.x0 + 5.4, PY + 1.6, PZ + z + 1.6, 0x8d7550);
      paint.box(PX + S.x0 + 0.1, PY + 1.25, PZ + z - 1.65, PX + S.x0 + 5.5, PY + 1.45, PZ + z + 1.65, 0xd9a83f);
      const BLACK = 0x1c1a1f;
      paint.box(PX + S.x0 + 0.4, PY + 1.6, PZ + z - 0.9, PX + S.x0 + 3.6, PY + 2.7, PZ + z + 0.9, BLACK); // body
      paint.box(PX + S.x0 + 3.4, PY + 1.6, PZ + z - 0.7, PX + S.x0 + 5.2, PY + 2.0, PZ + z - 0.2, BLACK); // paws
      paint.box(PX + S.x0 + 3.4, PY + 1.6, PZ + z + 0.2, PX + S.x0 + 5.2, PY + 2.0, PZ + z + 0.7, BLACK);
      paint.box(PX + S.x0 + 3.0, PY + 2.4, PZ + z - 0.5, PX + S.x0 + 4.0, PY + 3.8, PZ + z + 0.5, BLACK); // neck
      paint.box(PX + S.x0 + 3.0, PY + 2.5, PZ + z - 0.62, PX + S.x0 + 4.05, PY + 2.8, PZ + z + 0.62, 0xd9a83f); // collar
      paint.box(PX + S.x0 + 3.2, PY + 3.6, PZ + z - 0.5, PX + S.x0 + 4.6, PY + 4.4, PZ + z + 0.5, BLACK); // head
      paint.box(PX + S.x0 + 4.6, PY + 3.7, PZ + z - 0.24, PX + S.x0 + 5.5, PY + 4.05, PZ + z + 0.24, BLACK); // snout
      for (const e of [-1, 1]) paint.box(PX + S.x0 + 3.4, PY + 4.4, PZ + z + e * 0.42 - 0.13, PX + S.x0 + 3.8, PY + 5.4, PZ + z + e * 0.42 + 0.13, BLACK); // ears
      paint.box(PX + S.x0 + 0.2, PY + 1.8, PZ + z - 0.15, PX + S.x0 + 0.5, PY + 2.2, PZ + z + 0.15, BLACK); // tail
      for (const e of [-1, 1]) glow.add(new THREE.SphereGeometry(0.09, 8, 6).translate(PX + S.x0 + 4.62, PY + 4.15, PZ + z + e * 0.28), 0xffc04a);
      ctx.solid(PX + S.x0, PX + S.x0 + 5.5, PZ + z - 1.6, PZ + z + 1.6, PY, PY + 2.7);
    }
  }

  // ---- Torches, with a flicker -----------------------------------------------------------------
  const halos: THREE.Sprite[] = [];
  const torch = (lx: number, y: number, lz: number, out: "n" | "s" | "w" | "e") => {
    const dx = out === "w" ? 1 : out === "e" ? -1 : 0;
    const dz = out === "n" ? 1 : out === "s" ? -1 : 0;
    const x = PX + lx;
    const z = PZ + lz;
    stone.box(x - 0.18 + dx * 0.2, y - 0.9, z - 0.18 + dz * 0.2, x + 0.18 + dx * 0.2, y - 0.2, z + 0.18 + dz * 0.2, 0x3c3226);
    paint.add(new THREE.CylinderGeometry(0.34, 0.18, 0.4, 8).translate(x + dx * 0.4, y - 0.05, z + dz * 0.4), 0x8a6a2a);
    glow.add(new THREE.ConeGeometry(0.22, 0.75, 7).translate(x + dx * 0.4, y + 0.5, z + dz * 0.4), 0xffa340);
    glow.add(new THREE.ConeGeometry(0.11, 0.42, 6).translate(x + dx * 0.4, y + 0.42, z + dz * 0.4), 0xfff0b0);
    if (low && halos.length > 8) return;
    const h = ctx.glow(255, 170, 80, 3.6);
    h.position.set(x + dx * 0.45, y + 0.5, z + dz * 0.45);
    h.userData.base = 3.6;
    h.userData.phase = halos.length * 1.7;
    group.add(h);
    halos.push(h);
  };
  {
    const P = PASSAGE;
    for (const x of [-76, -67, -58, -49]) {
      torch(x, PY + 5.0, P.z0, "n");
      torch(x + 4.5, PY + 5.0, P.z1, "s");
    }
    for (const x of [-30, -18, -6, 6, 18]) {
      torch(x - 6, PY + 4.6, S.z1, "s");
      if (x - 6 < SEALED_DOOR.x0 - 1) torch(x - 6, PY + 4.6, S.z0, "n");
    }
    // Halos for the Gallery's own torches (index.ts places the flames).
    const stairY = (lx: number) => (lx >= STAIR.x0 ? PY : lx <= STAIR.x1 ? KING_Y : PY + ((STAIR.x0 - lx) / (STAIR.x0 - STAIR.x1)) * STAIR.rise);
    for (let i = 0; i < 8; i++) {
      if (low && i % 2) continue;
      const x = STAIR.x0 - 4 - i * 7.6;
      const h = ctx.glow(255, 170, 80, 3.4);
      h.position.set(PX + x, stairY(x) + 2.9, PZ + GALLERY.z0 + 0.45);
      h.userData.base = 3.4;
      h.userData.phase = i * 2.3;
      group.add(h);
      halos.push(h);
    }
    // Corbels: the Gallery's walls step inward as they rise, following the stair.
    const G = GALLERY;
    const segs = 12;
    const span = (G.x1 - G.x0) / segs;
    for (let i = 0; i < segs; i++) {
      const xa = G.x0 + i * span;
      const xb = xa + span + 0.02;
      const base = stairY((xa + xb) / 2) + 6.5;
      for (let k = 0; k < 6; k++) {
        const y0 = base + k * 1.6;
        if (y0 + 1.6 > G.ceil - 0.2) break;
        const o = (k + 1) * 0.32;
        const c = k % 2 ? 0xb69a6a : 0xa88c5e;
        stone.box(PX + xa, y0, PZ + G.z0, PX + xb, y0 + 1.6, PZ + G.z0 + o, c);
        stone.box(PX + xa, y0, PZ + G.z1 - o, PX + xb, y0 + 1.6, PZ + G.z1, c);
      }
    }
    band(friezeMat, "n", G.x0, G.x1, G.z0 + W, PY + 0.05, PY + 0.7, 5.6);
  }

  // ---- The light from the oculus, and the dust in it -------------------------------------------
  const dustGeo = ctx.geo(new THREE.BufferGeometry());
  const DUST = low ? 70 : 180;
  const dustBase = new Float32Array(DUST * 4);
  const dustPos = new Float32Array(DUST * 3);
  let dust: THREE.Points | null = null;
  let beam: THREE.Mesh | null = null;
  {
    const top = S.ceil - 0.05;
    const bottom = PY + 0.42;
    const hgt = top - bottom;
    const bm = ctx.mat(new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.085, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam = new THREE.Mesh(ctx.geo(new THREE.CylinderGeometry(1.5, 3.4, hgt, 28, 1, true)), bm);
    beam.position.set(PX + DAIS.x, bottom + hgt / 2, PZ + DAIS.z);
    beam.name = "the-wilds/oculus-beam";
    group.add(beam);
    const inner = new THREE.Mesh(ctx.geo(new THREE.CylinderGeometry(0.9, 2.2, hgt, 20, 1, true)), bm);
    inner.position.copy(beam.position);
    group.add(inner);
    const sky = ctx.glow(255, 245, 215, 5);
    sky.position.set(PX + DAIS.x, top - 0.2, PZ + DAIS.z);
    group.add(sky);
    stone.add(new THREE.TorusGeometry(1.7, 0.25, 6, 24).rotateX(Math.PI / 2).translate(PX + DAIS.x, top - 0.1, PZ + DAIS.z), 0xd9a83f);
    plane(poolMat, "up", DAIS.x, PY + 0.43, DAIS.z, 7.5, 7.5);
    const r = seeded(3);
    for (let i = 0; i < DUST; i++) {
      const t = r();
      const rad = (1.4 + t * 1.8) * Math.sqrt(r());
      const a = r() * Math.PI * 2;
      dustBase[i * 4] = Math.cos(a) * rad;
      dustBase[i * 4 + 1] = Math.sin(a) * rad;
      dustBase[i * 4 + 2] = r() * hgt;
      dustBase[i * 4 + 3] = r() * Math.PI * 2;
    }
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dust = new THREE.Points(dustGeo, ctx.mat(new THREE.PointsMaterial({ color: 0xfff1c9, size: 0.09, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
    dust.position.set(PX + DAIS.x, bottom, PZ + DAIS.z);
    dust.frustumCulled = false;
    dust.userData.h = hgt;
    group.add(dust);
  }

  // ---- The King's Chamber: red granite, stars, treasure ---------------------------------------
  const K = KINGS;
  let caseDoor: THREE.Group | null = null;
  let wrappy: THREE.Group | null = null;
  let wrappyArm: THREE.Group | null = null;
  // The chamber's north wall is the Gallery's south wall, two metres thick: its face is here.
  const KN = Math.max(K.z0, SUN_HALL.z0);
  const WRAPPY_HOME = new THREE.Vector3(PX + K.x1 - 0.9, K.floor, PZ + K.z0 + 3.25);
  {
    const y0 = K.floor;
    const y1 = K.ceil;
    const ym = (y0 + y1) / 2;
    const hh = y1 - y0;
    plane(graniteMat, "w", K.x0 + W, ym, (K.z0 + K.z1) / 2, K.z1 - K.z0, hh, (K.z1 - K.z0) / 3, hh / 3);
    plane(graniteMat, "e", K.x1 - W, ym, (K.z0 + K.z1) / 2, K.z1 - K.z0, hh, (K.z1 - K.z0) / 3, hh / 3);
    plane(graniteMat, "n", (K.x0 + 10 + K.x1) / 2, ym, KN + W, K.x1 - K.x0 - 10, hh, (K.x1 - K.x0 - 10) / 3, hh / 3);
    plane(graniteMat, "n", K.x0 + 5, y0 + 9, KN + W, 10, 2, 10 / 3, 2 / 3);
    const sx0 = SHAFT.x - 1.2;
    const sx1 = SHAFT.x + 1.2;
    plane(graniteMat, "s", (K.x0 + sx0) / 2, ym, K.z1 - W, sx0 - K.x0, hh, (sx0 - K.x0) / 3, hh / 3);
    plane(graniteMat, "s", (sx1 + K.x1) / 2, ym, K.z1 - W, K.x1 - sx1, hh, (K.x1 - sx1) / 3, hh / 3);
    plane(graniteMat, "s", SHAFT.x, (y0 + 3.6 + y1) / 2, K.z1 - W, 2.4, y1 - y0 - 3.6, 0.8, (hh - 3.6) / 3);
    plane(starMat, "down", (K.x0 + K.x1) / 2, y1 - W, (K.z0 + K.z1) / 2, K.x1 - K.x0, K.z1 - K.z0, (K.x1 - K.x0) / 4, (K.z1 - K.z0) / 4);
    plane(tileMat, "up", (K.x0 + K.x1) / 2, y0 + 0.02, (K.z0 + K.z1) / 2, K.x1 - K.x0, K.z1 - K.z0, (K.x1 - K.x0) / 4, (K.z1 - K.z0) / 4);
    band(friezeMat, "w", K.z0, K.z1, K.x0 + 2 * W, y1 - 1.6, y1 - 0.6, 6.4);
    band(friezeMat, "e", K.z0, K.z1, K.x1 - 2 * W, y1 - 1.6, y1 - 0.6, 6.4);
    band(friezeMat, "n", K.x0, K.x1, KN + 2 * W, y1 - 1.6, y1 - 0.6, 6.4);
    band(friezeMat, "s", K.x0, K.x1, K.z1 - 2 * W, y1 - 1.6, y1 - 0.6, 6.4);
    torch(K.x0 + 8, y0 + 4.2, K.z1, "s");
    torch(K.x1 - 8, y0 + 4.2, K.z1, "s");
    torch(K.x0, y0 + 4.2, -14, "w");
    torch(K.x1, y0 + 4.2, -8, "e");

    // Chests along the west wall (a scarab waits on one).
    const WOOD = 0x5a3a1e;
    const GOLD = 0xe2b043;
    for (const [z, w] of [[-4, 2.4], [-8.4, 2.0], [-12.2, 2.2]] as const) {
      const xa = PX + K.x0 + 0.8;
      paint.box(xa, y0, PZ + z - w / 2, xa + 1.8, y0 + 1.2, PZ + z + w / 2, WOOD);
      paint.box(xa - 0.05, y0 + 0.95, PZ + z - w / 2 - 0.05, xa + 1.85, y0 + 1.25, PZ + z + w / 2 + 0.05, GOLD);
      paint.box(xa - 0.05, y0 + 0.1, PZ + z - 0.15, xa + 1.85, y0 + 1.0, PZ + z + 0.15, GOLD);
      ctx.solid(xa, xa + 1.8, PZ + z - w / 2, PZ + z + w / 2, y0, y0 + 1.2);
    }
    // Spilled coins and heaps round the chests.
    const r = seeded(17);
    for (let i = 0; i < (low ? 24 : 70); i++) {
      const x = PX + K.x0 + 3 + r() * 5;
      const z = PZ + K.z0 + 2 + r() * (K.z1 - K.z0 - 6);
      paint.add(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 8).rotateX((r() - 0.5) * 0.5).translate(x, y0 + 0.04, z), GOLD);
    }
    for (const [x, z, s] of [[-34, -18, 1.1], [-35.5, -2.5, 0.8], [-12, -3, 0.9]] as const) paint.add(new THREE.ConeGeometry(1.1 * s, 0.9 * s, 12).translate(PX + x, y0 + 0.45 * s, PZ + z), GOLD);
    // Urns: lathed, gold and lapis.
    const urn = (x: number, z: number, c: number, s = 1) => {
      const pts = [0, 0.32, 0.44, 0.38, 0.22, 0.2, 0.3].map((rr, i) => new THREE.Vector2(rr * s, i * 0.24 * s));
      paint.add(new THREE.LatheGeometry(pts, 10).translate(PX + x, y0, PZ + z), c);
    };
    urn(-38.8, -16, 0x2c5a9a);
    urn(-38.8, -17.4, GOLD, 1.2);
    urn(-38.8, -19.6, 0x2c5a9a, 1.4);
    urn(-7.2, -2, GOLD, 1.3);
    urn(-8.6, -1.4, 0x2c5a9a);
    // A gold cat on a plinth.
    stone.box(PX - 12.6, y0, PZ - 1.6, PX - 10.6, y0 + 1, PZ - 0.4, 0x6e5a3e);
    paint.add(new THREE.CylinderGeometry(0.34, 0.46, 1.2, 10).translate(PX - 11.6, y0 + 1.6, PZ - 1), GOLD);
    paint.add(new THREE.SphereGeometry(0.34, 10, 8).translate(PX - 11.6, y0 + 2.4, PZ - 1), GOLD);
    for (const e of [-1, 1]) paint.add(new THREE.ConeGeometry(0.1, 0.3, 4).translate(PX - 11.6, y0 + 2.8, PZ - 1 + e * 0.18), GOLD);
    ctx.solid(PX - 12.6, PX - 10.6, PZ - 1.6, PZ - 0.4, y0, y0 + 2.6);
    // The Queen's golden mask on a stand, Vibey's face in gold and lapis.
    stone.box(PX + K.x1 - 3.2, y0, PZ - 11.6, PX + K.x1 - 1.8, y0 + 1.4, PZ - 10.2, 0x3c3226);
    paint.box(PX + K.x1 - 3.0, y0 + 1.4, PZ - 11.6, PX + K.x1 - 2.4, y0 + 2.9, PZ - 10.2, GOLD);
    for (let k = 0; k < 5; k++) paint.box(PX + K.x1 - 3.05, y0 + 1.5 + k * 0.28, PZ - 11.7, PX + K.x1 - 2.35, y0 + 1.64 + k * 0.28, PZ - 10.1, 0x2c5a9a);
    paint.box(PX + K.x1 - 3.1, y0 + 2.0, PZ - 11.3, PX + K.x1 - 3.0, y0 + 2.6, PZ - 10.5, 0x1b2230);
    glow.add(new THREE.SphereGeometry(0.1, 8, 6).translate(PX + K.x1 - 3.12, y0 + 2.3, PZ - 11.08), 0x5fe0ff);
    glow.add(new THREE.SphereGeometry(0.1, 8, 6).translate(PX + K.x1 - 3.12, y0 + 2.3, PZ - 10.72), 0x5fe0ff);
    ctx.solid(PX + K.x1 - 3.2, PX + K.x1 - 1.8, PZ - 11.6, PZ - 10.2, y0, y0 + 2.9);

    // Wrappy's case, standing against the east wall; its door swings into the room.
    const cz0 = PZ + K.z0 + 1.9;
    const cz1 = PZ + K.z0 + 4.6;
    const cx0 = PX + K.x1 - 1.6;
    stone.box(cx0, y0, cz0, PX + K.x1, y0 + 3.4, cz1, 0x4a3420);
    ctx.solid(cx0 + 0.6, PX + K.x1, cz0, cz1, y0, y0 + 3.4);
    caseDoor = new THREE.Group();
    caseDoor.position.set(cx0, y0, cz0);
    const dk = new Kit();
    const dw = cz1 - cz0;
    dk.box(-0.18, 0, 0, 0, 3.4, dw, 0x2c5a9a);
    dk.box(-0.22, 0.3, 0.25, -0.17, 3.1, dw - 0.25, 0xe2b043);
    dk.box(-0.26, 2.2, 0.75, -0.21, 2.9, dw - 0.75, 0xf2e3c0);
    dk.box(-0.3, 2.45, 0.95, -0.25, 2.6, 1.25, 0x1b2230);
    dk.box(-0.3, 2.45, dw - 1.25, -0.25, 2.6, dw - 0.95, 0x1b2230);
    for (let k = 0; k < 6; k++) dk.box(-0.26, 0.5 + k * 0.28, 0.5, -0.21, 0.62 + k * 0.28, dw - 0.5, k % 2 ? 0xa33a2a : 0x2c5a9a);
    const dm = new THREE.Mesh(ctx.geo(dk.build()), ctx.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 })));
    dm.castShadow = true;
    caseDoor.add(dm);
    group.add(caseDoor);

    // Wrappy himself: bandages over a friendly shape, two warm eyes.
    wrappy = new THREE.Group();
    wrappy.position.copy(WRAPPY_HOME);
    wrappy.rotation.y = -Math.PI / 2; // faces west, into the room
    const wk = new Kit();
    const LINEN = 0xe6dcc2;
    const DARKL = 0xc4b693;
    for (const s of [-1, 1]) {
      wk.box(s * 0.12 - 0.11, 0, -0.12, s * 0.12 + 0.11, 0.9, 0.12, LINEN);
      wk.box(s * 0.12 - 0.12, 0.25, -0.13, s * 0.12 + 0.12, 0.32, 0.13, DARKL);
      wk.box(s * 0.12 - 0.12, 0.6, -0.13, s * 0.12 + 0.12, 0.67, 0.13, DARKL);
    }
    wk.box(-0.3, 0.9, -0.17, 0.3, 1.75, 0.17, LINEN);
    for (let k = 0; k < 5; k++) wk.box(-0.31, 0.98 + k * 0.17, -0.18, 0.31, 1.03 + k * 0.17, 0.18, DARKL, new THREE.Matrix4().makeRotationZ((k % 2 ? 1 : -1) * 0.08));
    wk.box(-0.43, 1.25, -0.09, -0.3, 1.72, 0.09, LINEN); // left arm, down
    wk.box(-0.22, 1.75, -0.2, 0.22, 2.2, 0.2, LINEN); // head
    wk.box(-0.23, 1.86, -0.21, 0.23, 1.9, 0.21, DARKL);
    wk.box(-0.23, 2.08, -0.21, 0.23, 2.12, 0.21, DARKL);
    wk.box(0.12, 2.15, -0.22, 0.35, 2.2, -0.16, LINEN, new THREE.Matrix4().makeRotationZ(-0.6)); // a loose end
    const wm = new THREE.Mesh(ctx.geo(wk.build()), ctx.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
    wm.castShadow = true;
    wrappy.add(wm);
    const eyes = new Kit();
    for (const s of [-1, 1]) eyes.add(new THREE.SphereGeometry(0.045, 8, 6).translate(s * 0.085, 1.98, -0.205), 0xffc04a);
    wrappy.add(new THREE.Mesh(ctx.geo(eyes.build()), ctx.glowMat));
    wrappyArm = new THREE.Group();
    wrappyArm.position.set(0.36, 1.68, 0);
    const ak = new Kit();
    ak.box(-0.065, -0.5, -0.09, 0.065, 0, 0.09, LINEN);
    ak.box(-0.07, -0.3, -0.1, 0.07, -0.25, 0.1, DARKL);
    wrappyArm.add(new THREE.Mesh(ctx.geo(ak.build()), wm.material));
    wrappy.add(wrappyArm);
    group.add(wrappy);
  }

  // ---- Merge it all ----------------------------------------------------------------------------
  const paintMat = ctx.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 }));
  const stoneMat = ctx.mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, color: 0x8c7d6a }));
  ctx.addKit(stone, stoneMat, "the-wilds/tomb-stone");
  ctx.addKit(paint, paintMat, "the-wilds/tomb-paint");
  ctx.addKit(glow, ctx.glowMat, "the-wilds/tomb-glow", false);
  for (const [m, list] of batches) {
    const g = mergeGeometries(list, false);
    for (const p of list) p.dispose();
    if (!g) continue;
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(ctx.geo(g), m);
    mesh.name = "the-wilds/tomb-paint-planes";
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- Running ---------------------------------------------------------------------------------
  let woke = -1; // seconds since waking, -1 asleep
  let said = 0;
  const update: Tomb["update"] = (dt, time, near) => {
    if (near) {
      for (const h of halos) {
        const b = h.userData.base as number;
        const f = 1 + Math.sin(time * 9 + h.userData.phase) * 0.07 + Math.sin(time * 23 + h.userData.phase * 2) * 0.05;
        h.scale.setScalar(b * f);
      }
      if (dust) {
        const hgt = dust.userData.h as number;
        for (let i = 0; i < DUST; i++) {
          const ph = dustBase[i * 4 + 3];
          const y = (dustBase[i * 4 + 2] + time * 0.12) % hgt;
          const spread = 0.55 + 0.45 * (y / hgt);
          dustPos[i * 3] = dustBase[i * 4] * spread + Math.sin(time * 0.4 + ph) * 0.25;
          dustPos[i * 3 + 1] = y;
          dustPos[i * 3 + 2] = dustBase[i * 4 + 1] * spread + Math.cos(time * 0.33 + ph) * 0.25;
        }
        (dustGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      }
      if (beam) (beam.material as THREE.MeshBasicMaterial).opacity = 0.075 + Math.sin(time * 0.6) * 0.015;
    }
    if (woke >= 0 && wrappy && caseDoor && wrappyArm) {
      woke += dt;
      // The door swings open, he shuffles out a step and a half, then waves.
      caseDoor.rotation.y = -Math.min(1, woke / 1.4) * 1.9;
      const step = Math.min(1, Math.max(0, (woke - 1.2) / 1.8));
      wrappy.position.set(WRAPPY_HOME.x - step * 1.9, WRAPPY_HOME.y + Math.abs(Math.sin(step * Math.PI * 4)) * 0.05 * (step < 1 ? 1 : 0), WRAPPY_HOME.z);
      wrappy.rotation.z = step < 1 ? Math.sin(woke * 9) * 0.05 : 0;
      wrappyArm.rotation.z = woke > 3 ? 2.6 + Math.sin(woke * 7) * 0.35 : step * 1.4;
    }
  };

  return {
    update,
    wake() {
      if (woke < 0) woke = 0;
    },
    awake: () => woke >= 0,
    nearWrappy(p) {
      if (woke < 2.5 || !wrappy) return false;
      return Math.abs(p.y - wrappy.position.y) < 2 && Math.hypot(p.x - wrappy.position.x, p.z - wrappy.position.z) < 3.4;
    },
    line() {
      const l = WRAPPY_LINES[said % WRAPPY_LINES.length];
      said++;
      return l;
    },
  };
}
