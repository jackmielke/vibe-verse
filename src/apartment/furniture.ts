/**
 * Every piece of furniture, built from primitives in code.
 *
 * No model files: forty kinds as GLBs would be a download before you could
 * move in, and a hand-built set shares one look (soft, slightly chunky,
 * matte) the way a shop full of Meshy exports never would.
 *
 * Each builder returns a `Built`: the group, an optional per-frame `tick`
 * for the things that move (the fish, the clock's hands, the lava, the cat
 * breathing, a TV picture), the glow point a light should sit on when it is
 * switched on, and `setOn` for anything with a switch.
 */
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { kindOf } from "./catalog";

export interface Built {
  group: THREE.Group;
  tick?(t: number, dt: number): void;
  /** Local position a room light should sit at while this is on, and its colour. */
  glow?: { at: THREE.Vector3; color: THREE.Color; power: number };
  setOn?(on: boolean): void;
  dispose(): void;
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g as T;
}
const box = (w: number, h: number, d: number) => geo(`b${w},${h},${d}`, () => new RoundedBox(w, h, d));
const cyl = (rt: number, rb: number, h: number, s = 20) => geo(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sph = (r: number, ws = 20, hs = 14) => geo(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));

/** Mirror texture width: the engine lowers it on phones (`setMirrorQuality`). */
let mirrorPx = 384;
export function setMirrorQuality(px: number) { mirrorPx = px; }

/** A box with softly bevelled edges, which is most of what makes furniture read as furniture. */
class RoundedBox extends THREE.BufferGeometry {
  constructor(w: number, h: number, d: number) {
    super();
    const r = Math.min(0.04, w / 4, h / 4, d / 4);
    const shape = new THREE.Shape();
    const x = w / 2 - r, y = h / 2 - r;
    shape.moveTo(-x, -h / 2);
    shape.lineTo(x, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -y);
    shape.lineTo(w / 2, y);
    shape.quadraticCurveTo(w / 2, h / 2, x, h / 2);
    shape.lineTo(-x, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, y);
    shape.lineTo(-w / 2, -y);
    shape.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, d - 2 * r), bevelEnabled: true, bevelSize: r * 0.999, bevelThickness: r, bevelSegments: 2, curveSegments: 3 });
    g.translate(0, 0, -(d - 2 * r) / 2);
    g.computeVertexNormals();
    this.copy(g);
    g.dispose();
  }
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, rough = 0.75, metal = 0, emissive?: string, ei = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${rough}|${metal}|${emissive ?? ""}|${ei}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = ei; }
    matCache.set(key, m);
  }
  return m;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
}

const shade = (hex: string, k: number) => "#" + new THREE.Color(hex).multiplyScalar(k).getHexString();
const tint = (hex: string, toward: string, k: number) => "#" + new THREE.Color(hex).lerp(new THREE.Color(toward), k).getHexString();

/** Materials that belong to one item (a screen, a switchable bulb) and must be freed with it. */
class Own {
  list: Array<{ dispose(): void }> = [];
  add<T extends { dispose(): void }>(x: T): T { this.list.push(x); return x; }
  dispose() { for (const x of this.list) x.dispose(); this.list = []; }
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ------------------------------------------------------------------ */
/* Builders                                                            */
/* ------------------------------------------------------------------ */

type Builder = (color: string, c: number, own: Own) => Omit<Built, "dispose">;

function legs(g: THREE.Group, w: number, d: number, h: number, color: string, inset = 0.06, r = 0.025) {
  const m = mat(color, 0.6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(mesh(cyl(r, r * 0.8, h, 8), m, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)));
}

const B: Record<string, Builder> = {
  sofa(color) {
    const g = new THREE.Group();
    const f = mat(color, 0.95), dark = mat(shade(color, 0.82), 0.95);
    g.add(mesh(box(2.2, 0.28, 0.95), dark, 0, 0.26, 0));
    g.add(mesh(box(2.2, 0.55, 0.22), f, 0, 0.6, -0.36));
    for (const sx of [-1, 1]) g.add(mesh(box(0.2, 0.32, 0.95), f, sx * 1.0, 0.52, 0));
    for (const sx of [-0.45, 0.45]) g.add(mesh(box(0.88, 0.14, 0.7), f, sx, 0.46, 0.08));
    for (const sx of [-0.62, 0.62]) {
      const p = mesh(box(0.42, 0.36, 0.12), mat(tint(color, "#ffffff", 0.35), 0.95), sx, 0.68, -0.18);
      p.rotation.x = -0.25; p.rotation.z = sx * 0.12;
      g.add(p);
    }
    legs(g, 2.1, 0.85, 0.12, "#3a2a1e");
    return { group: g };
  },
  armchair(color) {
    const g = new THREE.Group();
    const f = mat(color, 0.95);
    g.add(mesh(box(0.95, 0.3, 0.9), mat(shade(color, 0.82), 0.95), 0, 0.27, 0));
    g.add(mesh(box(0.95, 0.55, 0.2), f, 0, 0.62, -0.35));
    for (const sx of [-1, 1]) g.add(mesh(box(0.16, 0.3, 0.9), f, sx * 0.4, 0.55, 0));
    g.add(mesh(box(0.62, 0.13, 0.66), f, 0, 0.47, 0.08));
    legs(g, 0.85, 0.8, 0.12, "#3a2a1e");
    return { group: g };
  },
  beanbag(color) {
    const g = new THREE.Group();
    const b = mesh(sph(0.45, 24, 16), mat(color, 0.9), 0, 0.28, 0);
    b.scale.set(1, 0.62, 1);
    const dent = mesh(sph(0.3, 18, 12), mat(shade(color, 0.9), 0.9), 0, 0.5, 0.05);
    dent.scale.set(1, 0.35, 1);
    g.add(b, dent);
    return { group: g };
  },
  chair(color) {
    const g = new THREE.Group();
    const w = mat(color, 0.6);
    g.add(mesh(box(0.46, 0.05, 0.46), w, 0, 0.46, 0));
    g.add(mesh(box(0.46, 0.4, 0.04), w, 0, 0.7, -0.21));
    legs(g, 0.44, 0.44, 0.44, color, 0.04, 0.02);
    return { group: g };
  },
  gaming_chair(color) {
    const g = new THREE.Group();
    const accent = mat(color, 0.5), black = mat("#1b1b1f", 0.6);
    g.add(mesh(box(0.55, 0.12, 0.55), black, 0, 0.5, 0));
    const back = mesh(box(0.55, 0.8, 0.12), black, 0, 0.95, -0.25);
    back.rotation.x = -0.12;
    g.add(back);
    const stripe = mesh(box(0.14, 0.78, 0.13), accent, 0, 0.95, -0.245);
    stripe.rotation.x = -0.12;
    g.add(stripe);
    g.add(mesh(box(0.34, 0.18, 0.13), accent, 0, 1.33, -0.29));
    for (const sx of [-1, 1]) g.add(mesh(box(0.06, 0.06, 0.38), black, sx * 0.3, 0.72, 0));
    g.add(mesh(cyl(0.035, 0.035, 0.4, 10), mat("#888", 0.3, 0.8), 0, 0.25, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leg = mesh(box(0.3, 0.04, 0.05), black, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15);
      leg.rotation.y = -a;
      g.add(leg);
    }
    return { group: g };
  },
  stool(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.2, 0.2, 0.06, 20), mat(color, 0.6), 0, 0.73, 0));
    g.add(mesh(cyl(0.03, 0.03, 0.7, 8), mat("#999", 0.3, 0.8), 0, 0.36, 0));
    g.add(mesh(cyl(0.18, 0.2, 0.03, 20), mat("#999", 0.3, 0.8), 0, 0.015, 0));
    g.add(mesh(geo("ring-stool", () => new THREE.TorusGeometry(0.14, 0.012, 6, 20).rotateX(Math.PI / 2)), mat("#999", 0.3, 0.8), 0, 0.3, 0));
    return { group: g };
  },
  coffee_table(color) {
    const g = new THREE.Group();
    g.add(mesh(box(1.2, 0.06, 0.6), mat(color, 0.55), 0, 0.39, 0));
    g.add(mesh(box(1.05, 0.03, 0.5), mat(shade(color, 0.85), 0.6), 0, 0.12, 0));
    legs(g, 1.2, 0.6, 0.38, shade(color, 0.7), 0.08, 0.025);
    // A couple of magazines.
    g.add(mesh(box(0.3, 0.015, 0.22), mat("#e9e3d5", 0.9), 0.3, 0.43, 0.08));
    g.add(mesh(box(0.28, 0.015, 0.2), mat("#ef8354", 0.9), 0.33, 0.445, 0.06));
    return { group: g };
  },
  dining_table(color) {
    const g = new THREE.Group();
    g.add(mesh(box(1.8, 0.06, 0.9), mat(color, 0.55), 0, 0.73, 0));
    legs(g, 1.8, 0.9, 0.72, shade(color, 0.8), 0.1, 0.035);
    return { group: g };
  },
  desk(color) {
    const g = new THREE.Group();
    const w = mat(color, 0.55);
    g.add(mesh(box(1.4, 0.05, 0.7), w, 0, 0.725, 0));
    g.add(mesh(box(0.4, 0.68, 0.64), mat(shade(color, 0.9), 0.6), 0.47, 0.35, 0));
    for (const y of [0.18, 0.45]) g.add(mesh(box(0.3, 0.02, 0.02), mat("#c9c9c9", 0.3, 0.8), 0.47, y, 0.33));
    legs(g, 1.4, 0.7, 0.7, shade(color, 0.7), 0.06, 0.02);
    // A monitor and keyboard.
    g.add(mesh(box(0.62, 0.36, 0.03), mat("#16161a", 0.4), -0.15, 1.02, -0.2));
    g.add(mesh(box(0.58, 0.32, 0.01), mat("#2b3a67", 0.3, 0, "#4f6df5", 0.6), -0.15, 1.02, -0.18, false));
    g.add(mesh(cyl(0.02, 0.02, 0.12, 8), mat("#333", 0.4), -0.15, 0.8, -0.2));
    g.add(mesh(box(0.42, 0.02, 0.14), mat("#2d2d33", 0.5), -0.15, 0.76, 0.05));
    return { group: g };
  },
  side_table(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.25, 0.25, 0.04, 24), mat(color, 0.55), 0, 0.53, 0));
    g.add(mesh(cyl(0.03, 0.05, 0.5, 10), mat(shade(color, 0.75), 0.6), 0, 0.26, 0));
    g.add(mesh(cyl(0.18, 0.2, 0.03, 24), mat(shade(color, 0.75), 0.6), 0, 0.015, 0));
    return { group: g };
  },
  bookshelf(color) {
    const g = new THREE.Group();
    const w = mat(color, 0.6);
    for (const sx of [-1, 1]) g.add(mesh(box(0.04, 1.9, 0.35), w, sx * 0.48, 0.95, 0));
    g.add(mesh(box(1.0, 1.9, 0.02), mat(shade(color, 0.8), 0.7), 0, 0.95, -0.165));
    const shelves = [0.04, 0.5, 0.96, 1.42, 1.88];
    for (const y of shelves) g.add(mesh(box(0.96, 0.04, 0.33), w, 0, y, 0));
    const spines = ["#d1495b", "#edae49", "#00798c", "#30638e", "#003d5b", "#8e7dbe", "#f4f1de", "#81b29a", "#e07a5f"];
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let row = 0; row < 4; row++) {
      let x = -0.44;
      const y0 = shelves[row] + 0.02;
      while (x < 0.36) {
        const bw = 0.03 + rnd() * 0.04, bh = 0.26 + rnd() * 0.14;
        if (rnd() < 0.12) { x += 0.08; continue; }
        const b = mesh(box(bw, bh, 0.24), mat(spines[Math.floor(rnd() * spines.length)], 0.85), x + bw / 2, y0 + bh / 2, 0.02);
        if (rnd() < 0.1) { b.rotation.z = 0.25; b.position.x += 0.03; }
        g.add(b);
        x += bw + 0.004;
      }
    }
    return { group: g };
  },
  dresser(color) {
    const g = new THREE.Group();
    g.add(mesh(box(1.2, 0.78, 0.5), mat(color, 0.6), 0, 0.45, 0));
    for (let r = 0; r < 3; r++) for (const sx of [-0.29, 0.29]) {
      g.add(mesh(box(0.54, 0.2, 0.02), mat(shade(color, 1.08), 0.6), sx, 0.2 + r * 0.25, 0.25));
      g.add(mesh(sph(0.018, 8, 6), mat("#d4af37", 0.3, 0.9), sx, 0.2 + r * 0.25, 0.27));
    }
    legs(g, 1.1, 0.42, 0.06, shade(color, 0.6));
    return { group: g };
  },
  tv_stand(color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(box(1.6, 0.45, 0.45), mat(color, 0.6), 0, 0.3, 0));
    for (const sx of [-0.4, 0.4]) g.add(mesh(box(0.76, 0.36, 0.02), mat(shade(color, 1.1), 0.6), sx, 0.3, 0.225));
    legs(g, 1.5, 0.4, 0.08, "#222");
    g.add(mesh(box(1.3, 0.76, 0.06), mat("#111114", 0.35), 0, 0.98, -0.05));
    // The picture: an animated canvas, dark when off.
    const c = document.createElement("canvas");
    c.width = 256; c.height = 144;
    const tex = own.add(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const screen = own.add(new THREE.MeshBasicMaterial({ color: "#0b0c10" }));
    const s = mesh(own.add(new THREE.PlaneGeometry(1.22, 0.68)), screen, 0, 0.98, -0.015, false);
    g.add(s);
    g.add(mesh(box(0.3, 0.04, 0.2), mat("#222", 0.4), 0, 0.57, -0.05));
    let on = false;
    const gctx = c.getContext("2d")!;
    let last = -1;
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, 1, 0.5), color: new THREE.Color("#7fb2ff"), power: 0.7 },
      setOn(v) {
        on = v;
        screen.map = v ? tex : null;
        screen.color.set(v ? "#ffffff" : "#0b0c10");
        screen.needsUpdate = true;
      },
      tick(t) {
        if (!on || t - last < 1 / 12) return;
        last = t;
        // Vibe TV: a looping cartoon sunset over the sea with a bouncing title.
        const W = 256, H = 144;
        const sky = gctx.createLinearGradient(0, 0, 0, H);
        const hue = (t * 12) % 360;
        sky.addColorStop(0, `hsl(${(hue + 260) % 360},70%,35%)`);
        sky.addColorStop(0.6, `hsl(${(hue + 330) % 360},80%,62%)`);
        sky.addColorStop(1, `hsl(${(hue + 30) % 360},90%,70%)`);
        gctx.fillStyle = sky; gctx.fillRect(0, 0, W, H);
        gctx.fillStyle = "#ffe08a";
        gctx.beginPath(); gctx.arc(W / 2, 92 + Math.sin(t * 0.5) * 6, 26, 0, Math.PI * 2); gctx.fill();
        gctx.fillStyle = "#1e3a5f"; gctx.fillRect(0, 98, W, H - 98);
        gctx.fillStyle = "rgba(255,255,255,0.5)";
        for (let i = 0; i < 6; i++) gctx.fillRect(((i * 53 + t * 30) % (W + 40)) - 40, 106 + i * 6, 30, 2);
        gctx.font = "bold 22px system-ui, sans-serif";
        gctx.textAlign = "center";
        gctx.fillStyle = "#fff";
        gctx.fillText("VIBE TV", W / 2 + Math.sin(t * 1.3) * 40, 34 + Math.abs(Math.sin(t * 2.6)) * -10 + 10);
        tex.needsUpdate = true;
      },
    };
  },
  kitchen(color) {
    const g = new THREE.Group();
    g.add(mesh(box(2.4, 0.86, 0.62), mat(color, 0.55), 0, 0.45, 0));
    g.add(mesh(box(2.44, 0.05, 0.66), mat("#e8e4dc", 0.35), 0, 0.9, 0));
    for (let i = 0; i < 4; i++) {
      g.add(mesh(box(0.56, 0.7, 0.02), mat(shade(color, 1.06), 0.55), -0.9 + i * 0.6, 0.45, 0.31));
      g.add(mesh(box(0.14, 0.015, 0.02), mat("#c9c9c9", 0.3, 0.8), -0.9 + i * 0.6, 0.74, 0.33));
    }
    // A sink, a stove, a kettle and a bowl of fruit.
    g.add(mesh(box(0.5, 0.02, 0.38), mat("#9aa0a6", 0.25, 0.9), -0.55, 0.93, 0));
    g.add(mesh(cyl(0.015, 0.015, 0.28, 8), mat("#c9c9c9", 0.2, 0.9), -0.55, 1.06, -0.2));
    for (const [sx, sz] of [[0.45, -0.1], [0.75, -0.1], [0.45, 0.14], [0.75, 0.14]]) g.add(mesh(cyl(0.09, 0.09, 0.01, 18), mat("#222", 0.5), sx, 0.93, sz));
    g.add(mesh(cyl(0.08, 0.1, 0.18, 14), mat("#e63946", 0.4, 0.2), 0.45, 1.02, -0.1));
    g.add(mesh(cyl(0.14, 0.09, 0.07, 16), mat("#f4f1de", 0.6), 0.05, 0.96, 0.05));
    for (const [fx, fz, fc] of [[0.02, 0.05, "#ff9f1c"], [0.09, 0.02, "#e71d36"], [0.05, 0.1, "#9bc53d"]] as const) g.add(mesh(sph(0.04, 10, 8), mat(fc, 0.6), fx, 1.0, fz));
    return { group: g };
  },
  fridge(color) {
    const g = new THREE.Group();
    g.add(mesh(box(0.75, 1.85, 0.7), mat(color, 0.35, 0.1), 0, 0.925, 0));
    g.add(mesh(box(0.74, 0.01, 0.01), mat(shade(color, 0.7), 0.5), 0, 1.25, 0.351));
    for (const y of [0.85, 1.55]) g.add(mesh(box(0.03, 0.3, 0.04), mat("#bbb", 0.2, 0.9), -0.3, y, 0.37));
    // Magnets.
    for (const [mx, my, mc] of [[0.1, 1.5, "#ff006e"], [0.2, 1.4, "#3a86ff"], [0.05, 1.35, "#ffbe0b"]] as const) g.add(mesh(box(0.06, 0.06, 0.015), mat(mc, 0.5), mx, my, 0.355));
    return { group: g };
  },
  bed(color) {
    const g = new THREE.Group();
    const wood = mat("#7a5233", 0.6);
    g.add(mesh(box(1.6, 0.28, 2.1), wood, 0, 0.2, 0));
    g.add(mesh(box(1.6, 0.9, 0.08), wood, 0, 0.55, -1.01));
    g.add(mesh(box(1.52, 0.22, 2.0), mat("#f6f4ef", 0.95), 0, 0.44, 0.02));
    const duvet = mesh(box(1.58, 0.12, 1.45), mat(color, 0.95), 0, 0.56, 0.3);
    g.add(duvet);
    g.add(mesh(box(1.58, 0.13, 0.25), mat(tint(color, "#ffffff", 0.5), 0.95), 0, 0.565, -0.36));
    for (const sx of [-0.38, 0.38]) {
      const p = mesh(box(0.6, 0.14, 0.36), mat("#ffffff", 0.95), sx, 0.62, -0.72);
      p.rotation.x = -0.2;
      g.add(p);
    }
    return { group: g };
  },
  rug_rect(color, _c, own) {
    const g = new THREE.Group();
    const tex = own.add(canvasTex(256, 176, (x) => {
      x.fillStyle = color; x.fillRect(0, 0, 256, 176);
      x.strokeStyle = tint(color, "#ffffff", 0.45); x.lineWidth = 6;
      x.strokeRect(14, 14, 228, 148);
      x.strokeStyle = shade(color, 0.7); x.lineWidth = 3;
      x.strokeRect(26, 26, 204, 124);
      x.fillStyle = tint(color, "#ffffff", 0.3);
      for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(64 + i * 32, 88, 7, 0, Math.PI * 2); x.fill(); }
    }));
    const r = mesh(own.add(new THREE.PlaneGeometry(2.6, 1.8)), own.add(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })), 0, 0.012, 0, false);
    r.rotation.x = -Math.PI / 2;
    g.add(r);
    return { group: g };
  },
  rug_round(color, _c, own) {
    const g = new THREE.Group();
    const tex = own.add(canvasTex(256, 256, (x) => {
      for (let i = 0; i < 6; i++) {
        x.fillStyle = i % 2 ? tint(color, "#ffffff", 0.4) : color;
        x.beginPath(); x.arc(128, 128, 128 - i * 20, 0, Math.PI * 2); x.fill();
      }
    }));
    const r = mesh(own.add(new THREE.CircleGeometry(1, 40)), own.add(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })), 0, 0.012, 0, false);
    r.rotation.x = -Math.PI / 2;
    g.add(r);
    return { group: g };
  },
  wardrobe(color) {
    const g = new THREE.Group();
    g.add(mesh(box(1.2, 2.0, 0.6), mat(color, 0.6), 0, 1.04, 0));
    for (const sx of [-0.3, 0.3]) {
      g.add(mesh(box(0.57, 1.9, 0.02), mat(shade(color, 1.07), 0.6), sx, 1.04, 0.3));
      g.add(mesh(box(0.02, 0.3, 0.03), mat("#c9c9c9", 0.3, 0.8), sx > 0 ? 0.04 : -0.04, 1.1, 0.33));
    }
    legs(g, 1.1, 0.5, 0.05, shade(color, 0.6));
    return { group: g };
  },
  floor_lamp(color, _c, own) {
    const g = new THREE.Group();
    const metal = mat("#2b2b2b", 0.4, 0.6);
    g.add(mesh(cyl(0.16, 0.18, 0.03, 20), metal, 0, 0.015, 0));
    g.add(mesh(cyl(0.015, 0.015, 1.45, 8), metal, 0, 0.74, 0));
    const shadeMat = own.add(new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive: new THREE.Color(color), emissiveIntensity: 0, side: THREE.DoubleSide }));
    g.add(mesh(own.add(new THREE.CylinderGeometry(0.14, 0.22, 0.3, 24, 1, true)), shadeMat, 0, 1.55, 0));
    return lamp(g, shadeMat, new THREE.Vector3(0, 1.5, 0), color, 1);
  },
  table_lamp(color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(sph(0.1, 16, 12), mat("#d9cbb5", 0.5), 0, 0.1, 0));
    g.add(mesh(cyl(0.01, 0.01, 0.14, 6), mat("#555", 0.4, 0.6), 0, 0.25, 0));
    const shadeMat = own.add(new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive: new THREE.Color(color), emissiveIntensity: 0, side: THREE.DoubleSide }));
    g.add(mesh(own.add(new THREE.CylinderGeometry(0.09, 0.14, 0.18, 20, 1, true)), shadeMat, 0, 0.39, 0));
    return lamp(g, shadeMat, new THREE.Vector3(0, 0.4, 0), color, 0.6);
  },
  lava_lamp(color, _c, own) {
    const g = new THREE.Group();
    const metal = mat("#c0c0c0", 0.25, 0.9);
    g.add(mesh(cyl(0.05, 0.08, 0.12, 16), metal, 0, 0.06, 0));
    const glass = own.add(new THREE.MeshStandardMaterial({ color: tint(color, "#ffffff", 0.6), roughness: 0.2, transparent: true, opacity: 0.45, emissive: new THREE.Color(color), emissiveIntensity: 0 }));
    g.add(mesh(own.add(new THREE.CylinderGeometry(0.035, 0.06, 0.24, 16)), glass, 0, 0.24, 0, false));
    g.add(mesh(cyl(0.03, 0.035, 0.06, 16), metal, 0, 0.39, 0));
    const blobMat = own.add(new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: new THREE.Color(color), emissiveIntensity: 0 }));
    const blobs = [0, 1, 2].map((i) => { const b = mesh(sph(0.022 - i * 0.003, 10, 8), blobMat, 0, 0.18, 0, false); g.add(b); return b; });
    const base = lamp(g, glass, new THREE.Vector3(0, 0.3, 0), color, 0.35);
    let on = false;
    return {
      ...base,
      setOn(v) { on = v; base.setOn!(v); blobMat.emissiveIntensity = v ? 1.2 : 0.05; },
      tick(t) {
        blobs.forEach((b, i) => {
          const k = on ? 1 : 0.15;
          b.position.y = 0.24 + Math.sin(t * 0.6 * k + i * 2.1) * 0.07;
          b.scale.y = 1 + Math.sin(t * 1.1 + i) * 0.25;
        });
      },
    };
  },
  neon(color, c, own) {
    const g = new THREE.Group();
    const word = ["VIBE", "♥", "☾ ✦", "GG", "HOME"][c] ?? "VIBE";
    const make = (lit: boolean) => canvasTex(512, 240, (x) => {
      x.clearRect(0, 0, 512, 240);
      x.font = `${word.length <= 2 ? 190 : 150}px "Pacifico", "Brush Script MT", cursive, system-ui`;
      x.textAlign = "center"; x.textBaseline = "middle";
      if (lit) { x.shadowColor = color; x.shadowBlur = 36; }
      x.lineWidth = 10;
      x.strokeStyle = lit ? color : shade(color, 0.35);
      x.strokeText(word, 256, 128);
      if (lit) { x.shadowBlur = 0; x.lineWidth = 4; x.strokeStyle = "#ffffff"; x.strokeText(word, 256, 128); }
    });
    const texOn = own.add(make(true)), texOff = own.add(make(false));
    const back = mesh(box(1.3, 0.6, 0.03), own.add(new THREE.MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.08, roughness: 0.2 })), 0, 0, 0, false);
    g.add(back);
    const m = own.add(new THREE.MeshBasicMaterial({ map: texOff, transparent: true, depthWrite: false, toneMapped: false }));
    g.add(mesh(own.add(new THREE.PlaneGeometry(1.3, 0.61)), m, 0, 0, 0.02, false));
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, 0, 0.6), color: new THREE.Color(color), power: 0.8 },
      setOn(v) { m.map = v ? texOn : texOff; m.needsUpdate = true; },
    };
  },
  string_lights(color, _c, own) {
    const g = new THREE.Group();
    const wire = mat("#333", 0.6);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const x = -1.2 + (i / 24) * 2.4;
      const sag = Math.sin((i / 24) * Math.PI * 3) * 0.08 + Math.sin((i / 24) * Math.PI) * 0.12;
      pts.push(new THREE.Vector3(x, -sag, 0.03));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    g.add(mesh(own.add(new THREE.TubeGeometry(curve, 48, 0.006, 4)), wire, 0, 0, 0, false));
    const bulbMat = own.add(new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0, roughness: 0.3 }));
    for (let i = 1; i < 24; i += 2) g.add(mesh(sph(0.025, 8, 6), bulbMat, pts[i].x, pts[i].y - 0.03, 0.04, false));
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, -0.1, 0.5), color: new THREE.Color(color), power: 0.5 },
      setOn(v) { bulbMat.emissiveIntensity = v ? 2.2 : 0; },
    };
  },
  disco(_color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.006, 0.006, 0.75, 4), mat("#888", 0.3, 0.8), 0, 0.6, 0, false));
    const tex = own.add(canvasTex(128, 64, (x) => {
      for (let i = 0; i < 32; i++) for (let j = 0; j < 16; j++) {
        const v = 150 + Math.floor(Math.random() * 105);
        x.fillStyle = `rgb(${v},${v},${v + 10})`;
        x.fillRect(i * 4, j * 4, 3, 3);
      }
    }));
    const ballMat = own.add(new THREE.MeshStandardMaterial({ map: tex, metalness: 0.9, roughness: 0.15, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0, emissiveMap: tex }));
    const ball = mesh(sph(0.22, 20, 14), ballMat, 0, 0, 0, false);
    g.add(ball);
    let on = false;
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, -0.4, 0), color: new THREE.Color("#ff6bd6"), power: 1.2 },
      setOn(v) { on = v; ballMat.emissiveIntensity = v ? 0.6 : 0; },
      tick(t, dt) { ball.rotation.y += dt * (on ? 1.2 : 0.1); void t; },
    };
  },
  monstera(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.22, 0.17, 0.38, 20), mat(color, 0.7), 0, 0.19, 0));
    g.add(mesh(cyl(0.2, 0.2, 0.02, 20), mat("#4a3426", 1), 0, 0.37, 0));
    const leaf = geo("monstera-leaf", () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.bezierCurveTo(0.22, 0.08, 0.26, 0.36, 0, 0.5);
      s.bezierCurveTo(-0.26, 0.36, -0.22, 0.08, 0, 0);
      const h = new THREE.Path();
      h.absellipse(0.09, 0.25, 0.03, 0.06, 0, Math.PI * 2, false, 0);
      s.holes.push(h);
      const h2 = new THREE.Path();
      h2.absellipse(-0.09, 0.22, 0.03, 0.05, 0, Math.PI * 2, false, 0);
      s.holes.push(h2);
      return new THREE.ShapeGeometry(s, 6);
    });
    const greens = [mat("#2d6a4f", 0.7), mat("#40916c", 0.7), mat("#1b4332", 0.7)];
    greens.forEach((m) => { m.side = THREE.DoubleSide; });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + i * 0.4;
      const stem = new THREE.Group();
      stem.position.set(0, 0.38, 0);
      stem.rotation.y = a;
      const l = mesh(leaf, greens[i % 3], 0, 0.25 + (i % 3) * 0.12, 0.12 + (i % 2) * 0.08);
      l.rotation.x = -0.9 + (i % 3) * 0.25;
      stem.add(l);
      g.add(stem);
    }
    return { group: g };
  },
  fiddle(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.2, 0.16, 0.4, 20), mat(color, 0.7), 0, 0.2, 0));
    g.add(mesh(cyl(0.025, 0.035, 1.0, 8), mat("#6b4f3a", 0.9), 0, 0.85, 0));
    const leafMats = [mat("#2d6a4f", 0.7), mat("#52b788", 0.7), mat("#1b4332", 0.7)];
    for (let i = 0; i < 26; i++) {
      const y = 0.9 + (i / 26) * 0.95;
      const a = i * 2.4;
      const r = 0.12 + Math.sin((i / 26) * Math.PI) * 0.18;
      const l = mesh(sph(0.11, 8, 6), leafMats[i % 3], Math.cos(a) * r, y, Math.sin(a) * r);
      l.scale.set(1, 0.35, 0.8);
      l.rotation.set(0.5, a, 0.3);
      g.add(l);
    }
    return { group: g };
  },
  cactus(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.08, 0.06, 0.1, 14), mat(color, 0.7), 0, 0.05, 0));
    const green = mat("#4f9d69", 0.8);
    g.add(mesh(cyl(0.045, 0.05, 0.22, 10), green, 0, 0.2, 0));
    g.add(mesh(sph(0.045, 10, 6), green, 0, 0.31, 0));
    const arm = mesh(cyl(0.025, 0.025, 0.08, 8), green, 0.06, 0.22, 0);
    g.add(arm);
    g.add(mesh(sph(0.012, 6, 4), mat("#ff5d8f", 0.6), 0, 0.36, 0));
    return { group: g };
  },
  flowers(color) {
    const g = new THREE.Group();
    g.add(mesh(cyl(0.06, 0.08, 0.2, 14), mat("#e8f1f2", 0.2), 0, 0.1, 0));
    const stem = mat("#40916c", 0.8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const s = mesh(cyl(0.005, 0.005, 0.22, 4), stem, Math.cos(a) * 0.03, 0.3, Math.sin(a) * 0.03, false);
      s.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
      g.add(s);
      g.add(mesh(sph(0.035, 8, 6), mat(i % 3 === 0 ? "#fff3b0" : color, 0.7), Math.cos(a) * 0.07, 0.42, Math.sin(a) * 0.07));
    }
    return { group: g };
  },
  record_player(color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(box(0.45, 0.1, 0.38), mat(color, 0.5), 0, 0.05, 0));
    const vinyl = mesh(own.add(new THREE.CylinderGeometry(0.15, 0.15, 0.008, 32)), mat("#111", 0.3), -0.04, 0.105, 0, false);
    g.add(vinyl);
    vinyl.add(mesh(cyl(0.05, 0.05, 0.01, 20), mat("#e63946", 0.6), 0, 0.001, 0, false));
    const arm = mesh(box(0.02, 0.015, 0.2), mat("#c0c0c0", 0.3, 0.8), 0.16, 0.12, 0.02, false);
    g.add(arm);
    let on = false;
    return {
      group: g,
      setOn(v) { on = v; arm.rotation.y = v ? 0.35 : 0; },
      tick(_t, dt) { if (on) vinyl.rotation.y -= dt * 3.5; },
    };
  },
  arcade(color, _c, own) {
    const g = new THREE.Group();
    const body = mat(color, 0.5);
    g.add(mesh(box(0.7, 1.75, 0.7), body, 0, 0.875, 0));
    g.add(mesh(box(0.66, 0.2, 0.25), mat("#111", 0.5), 0, 1.0, 0.4));
    g.add(mesh(cyl(0.02, 0.02, 0.08, 8), mat("#222", 0.5), -0.15, 1.14, 0.42));
    g.add(mesh(sph(0.035, 10, 8), mat("#e63946", 0.4), -0.15, 1.19, 0.42));
    for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.025, 0.025, 0.02, 12), mat(["#ffd166", "#06d6a0", "#118ab2"][i], 0.4), 0.05 + i * 0.08, 1.11, 0.42));
    const c = document.createElement("canvas");
    c.width = 128; c.height = 112;
    const tex = own.add(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const sm = own.add(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const scr = mesh(own.add(new THREE.PlaneGeometry(0.52, 0.45)), sm, 0, 1.38, 0.352, false);
    scr.rotation.x = -0.15;
    g.add(scr);
    const marquee = own.add(canvasTex(256, 64, (x) => {
      x.fillStyle = "#111"; x.fillRect(0, 0, 256, 64);
      x.font = "bold 40px system-ui"; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = "#ffd166"; x.fillText("VIBE-MAN", 128, 34);
    }));
    g.add(mesh(own.add(new THREE.PlaneGeometry(0.66, 0.16)), own.add(new THREE.MeshBasicMaterial({ map: marquee, toneMapped: false })), 0, 1.66, 0.352, false));
    const x = c.getContext("2d")!;
    let last = -1;
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, 1.4, 0.6), color: new THREE.Color("#a78bfa"), power: 0.4 },
      tick(t) {
        if (t - last < 1 / 10) return;
        last = t;
        x.fillStyle = "#05060f"; x.fillRect(0, 0, 128, 112);
        x.fillStyle = "#2f3dff";
        for (let i = 0; i < 5; i++) x.fillRect(8, 12 + i * 20, 112, 3);
        x.fillStyle = "#ffe066";
        for (let i = 0; i < 14; i++) x.fillRect(12 + i * 8, 20 + ((i * 7) % 4) * 20, 3, 3);
        const px = 8 + ((t * 40) % 112);
        x.beginPath();
        const mouth = Math.abs(Math.sin(t * 8)) * 0.8;
        x.moveTo(px, 50); x.arc(px, 50, 8, mouth * 0.5, Math.PI * 2 - mouth * 0.5); x.fill();
        x.fillStyle = "#ff4d6d";
        x.fillRect(((px + 50) % 112) + 4, 42, 14, 14);
        tex.needsUpdate = true;
      },
    };
  },
  fish_tank(color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(box(1.1, 0.7, 0.45), mat(color, 0.6), 0, 0.35, 0));
    const water = own.add(new THREE.MeshStandardMaterial({ color: "#7fd3ff", transparent: true, opacity: 0.35, roughness: 0.1, emissive: new THREE.Color("#1d6fa5"), emissiveIntensity: 0.4 }));
    g.add(mesh(own.add(new THREE.BoxGeometry(1.06, 0.5, 0.41)), water, 0, 0.96, 0, false));
    g.add(mesh(box(1.1, 0.05, 0.45), mat("#1d1d1d", 0.5), 0, 1.23, 0));
    g.add(mesh(box(1.04, 0.05, 0.39), mat("#e9d8a6", 1), 0, 0.73, 0, false));
    for (let i = 0; i < 4; i++) {
      const w = mesh(cyl(0.01, 0.015, 0.25 + i * 0.05, 5), mat("#2d6a4f", 0.8), -0.4 + i * 0.25, 0.85 + i * 0.02, -0.1 + (i % 2) * 0.15, false);
      g.add(w);
    }
    const fishCols = ["#ff7b00", "#ffd000", "#ff006e", "#3a86ff", "#ffffff"];
    const fish = fishCols.map((fc, i) => {
      const f = new THREE.Group();
      const bodyM = mesh(sph(0.035, 10, 8), mat(fc, 0.5), 0, 0, 0, false);
      bodyM.scale.set(1.6, 1, 0.6);
      const tail = mesh(geo("fish-tail", () => new THREE.ConeGeometry(0.03, 0.05, 4).rotateZ(Math.PI / 2)), mat(fc, 0.5), -0.07, 0, 0, false);
      f.add(bodyM, tail);
      g.add(f);
      return { f, ph: i * 1.7, sp: 0.4 + i * 0.09, y: 0.82 + (i % 3) * 0.1 };
    });
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, 1, 0.5), color: new THREE.Color("#5ec8ff"), power: 0.35 },
      tick(t) {
        for (const o of fish) {
          const a = t * o.sp + o.ph;
          o.f.position.set(Math.sin(a) * 0.42, o.y + Math.sin(a * 2.3) * 0.03, Math.cos(a * 0.7) * 0.12);
          o.f.rotation.y = Math.cos(a) > 0 ? 0 : Math.PI;
        }
      },
    };
  },
  fireplace(color, _c, own) {
    const g = new THREE.Group();
    const stone = mat(color, 0.95);
    g.add(mesh(box(1.5, 1.1, 0.5), stone, 0, 0.55, 0));
    g.add(mesh(box(1.7, 0.08, 0.6), mat(shade(color, 0.8), 0.8), 0, 1.12, 0.02));
    g.add(mesh(box(0.8, 0.6, 0.1), mat("#1a1210", 1), 0, 0.42, 0.21, false));
    for (const sx of [-0.15, 0.15]) {
      const log = mesh(cyl(0.05, 0.05, 0.5, 8), mat("#5a3a22", 0.9), sx * 0.3, 0.2, 0.18);
      log.rotation.z = Math.PI / 2; log.rotation.y = sx * 2;
      g.add(log);
    }
    const fireMat = own.add(new THREE.MeshBasicMaterial({ color: "#ff8a1f", transparent: true, opacity: 0.9, toneMapped: false }));
    const fireMat2 = own.add(new THREE.MeshBasicMaterial({ color: "#ffd166", transparent: true, opacity: 0.9, toneMapped: false }));
    const flames = [0, 1, 2, 3, 4].map((i) => {
      const f = mesh(geo("flame", () => new THREE.ConeGeometry(0.08, 0.34, 8)), i % 2 ? fireMat2 : fireMat, -0.16 + i * 0.08, 0.36, 0.2, false);
      g.add(f);
      return f;
    });
    let on = false;
    const setOn = (v: boolean) => { on = v; flames.forEach((f) => (f.visible = v)); };
    setOn(false);
    return {
      group: g,
      glow: { at: new THREE.Vector3(0, 0.5, 0.7), color: new THREE.Color("#ff8a3c"), power: 1.1 },
      setOn,
      tick(t) {
        if (!on) return;
        flames.forEach((f, i) => {
          const s = 0.8 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.6;
          f.scale.set(1, s, 1);
          f.position.y = 0.3 + s * 0.1;
        });
      },
    };
  },
  piano(color) {
    const g = new THREE.Group();
    const body = mat(color, 0.25, 0.1);
    g.add(mesh(box(1.5, 1.2, 0.35), body, 0, 0.62, -0.12));
    g.add(mesh(box(1.5, 0.08, 0.3), body, 0, 0.72, 0.15));
    g.add(mesh(box(1.4, 0.03, 0.16), mat("#fbfbf8", 0.4), 0, 0.775, 0.18));
    for (let i = 0; i < 20; i++) if (i % 7 !== 2 && i % 7 !== 6) g.add(mesh(box(0.035, 0.03, 0.09), mat("#111", 0.4), -0.63 + i * 0.066 + 0.033, 0.795, 0.14, false));
    for (const sx of [-0.68, 0.68]) g.add(mesh(box(0.08, 0.7, 0.08), body, sx, 0.35, 0.2));
    return { group: g };
  },
  cat(color, c) {
    const g = new THREE.Group();
    const fur = mat(color, 0.95);
    const belly = mat(c === 1 ? "#3a3a3a" : tint(color, "#ffffff", 0.55), 0.95);
    // A cushion, and a cat asleep on it, breathing.
    g.add(mesh(cyl(0.3, 0.32, 0.08, 24), mat("#c44569", 0.95), 0, 0.04, 0));
    const body = mesh(sph(0.16, 16, 12), fur, 0, 0.17, 0);
    body.scale.set(1.3, 0.75, 1);
    const chest = mesh(sph(0.1, 12, 10), belly, 0.1, 0.15, 0.06);
    const head = mesh(sph(0.095, 16, 12), fur, 0.19, 0.2, 0.08);
    head.scale.set(1, 0.9, 1);
    const earG = geo("cat-ear", () => new THREE.ConeGeometry(0.035, 0.07, 4));
    const e1 = mesh(earG, fur, 0.2, 0.29, 0.03); e1.rotation.z = -0.2;
    const e2 = mesh(earG, fur, 0.22, 0.28, 0.13); e2.rotation.z = -0.2;
    const tail = mesh(geo("cat-tail", () => new THREE.TorusGeometry(0.15, 0.025, 6, 16, Math.PI)), fur, -0.05, 0.1, 0.05);
    tail.rotation.x = Math.PI / 2;
    const eyes = mat("#2b2b2b", 0.5);
    const eye1 = mesh(box(0.025, 0.006, 0.006), eyes, 0.275, 0.21, 0.05, false);
    const eye2 = mesh(box(0.025, 0.006, 0.006), eyes, 0.275, 0.21, 0.11, false);
    eye1.rotation.y = eye2.rotation.y = Math.PI / 2;
    const sleeper = new THREE.Group();
    sleeper.add(body, chest, head, e1, e2, tail, eye1, eye2);
    g.add(sleeper);
    return {
      group: g,
      tick(t) {
        const b = 1 + Math.sin(t * 2.2) * 0.035;
        body.scale.set(1.3, 0.75 * b, 1 * b);
        tail.rotation.z = Math.sin(t * 0.7) * 0.15;
      },
    };
  },
  trophy(color) {
    const g = new THREE.Group();
    const gold = mat(color, 0.25, 0.9);
    g.add(mesh(box(0.14, 0.06, 0.14), mat("#2b2b2b", 0.5), 0, 0.03, 0));
    g.add(mesh(cyl(0.015, 0.03, 0.1, 10), gold, 0, 0.11, 0));
    g.add(mesh(geo("cup", () => new THREE.CylinderGeometry(0.075, 0.035, 0.13, 18, 1, true)), gold, 0, 0.225, 0));
    for (const sx of [-1, 1]) {
      const h = mesh(geo("cup-handle", () => new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI)), gold, sx * 0.075, 0.23, 0);
      h.rotation.z = sx * -Math.PI / 2;
      g.add(h);
    }
    return { group: g };
  },
  guitar(color) {
    const g = new THREE.Group();
    const stand = mat("#222", 0.5, 0.4);
    g.add(mesh(box(0.35, 0.03, 0.3), stand, 0, 0.015, 0));
    const tilt = new THREE.Group();
    tilt.position.set(0, 0.05, -0.05);
    tilt.rotation.x = -0.18;
    const body = mesh(sph(0.17, 18, 12), mat(color, 0.35, 0.1), 0, 0.22, 0);
    body.scale.set(1, 1.25, 0.32);
    const upper = mesh(sph(0.13, 18, 12), mat(color, 0.35, 0.1), 0, 0.46, 0);
    upper.scale.set(1, 1.0, 0.32);
    tilt.add(body, upper);
    tilt.add(mesh(cyl(0.045, 0.045, 0.01, 16).clone().rotateX(Math.PI / 2), mat("#111", 0.5), 0, 0.36, 0.045, false));
    tilt.add(mesh(box(0.05, 0.45, 0.025), mat("#4a2f1d", 0.6), 0, 0.78, 0));
    tilt.add(mesh(box(0.07, 0.11, 0.03), mat("#1d1d1d", 0.6), 0, 1.04, 0));
    g.add(tilt);
    return { group: g };
  },
  poster(color, c, own) {
    const g = new THREE.Group();
    const tex = own.add(canvasTex(256, 352, (x) => posterArt(x, c, color)));
    g.add(mesh(box(0.8, 1.1, 0.03), mat("#1d1d1d", 0.6), 0, 0, 0));
    g.add(mesh(own.add(new THREE.PlaneGeometry(0.72, 1.02)), own.add(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 })), 0, 0, 0.017, false));
    return { group: g };
  },
  painting(color, c, own) {
    const g = new THREE.Group();
    const tex = own.add(canvasTex(384, 256, (x) => paintingArt(x, c, color)));
    g.add(mesh(box(1.4, 0.95, 0.05), mat("#c9a227", 0.4, 0.6), 0, 0, 0));
    g.add(mesh(own.add(new THREE.PlaneGeometry(1.28, 0.83)), own.add(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })), 0, 0, 0.027, false));
    return { group: g };
  },
  clock(color, _c, own) {
    const g = new THREE.Group();
    const faceTex = own.add(canvasTex(256, 256, (x) => {
      x.fillStyle = color; x.beginPath(); x.arc(128, 128, 124, 0, Math.PI * 2); x.fill();
      const ink = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? "#1d1d1d" : "#f1faee";
      x.fillStyle = ink;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        x.beginPath(); x.arc(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100, i % 3 ? 4 : 8, 0, Math.PI * 2); x.fill();
      }
    }));
    g.add(mesh(cyl(0.25, 0.25, 0.04, 32).clone().rotateX(Math.PI / 2), mat("#1d1d1d", 0.5), 0, 0, 0));
    g.add(mesh(own.add(new THREE.CircleGeometry(0.23, 32)), own.add(new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.6 })), 0, 0, 0.021, false));
    const light = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
    const handM = mat(light ? "#1d1d1d" : "#f1faee", 0.5);
    const mk = (len: number, w: number) => {
      const p = new THREE.Group();
      p.position.z = 0.03;
      const h = mesh(box(w, len, 0.006), handM, 0, len / 2 - 0.02, 0, false);
      p.add(h);
      g.add(p);
      return p;
    };
    const hr = mk(0.12, 0.018), mn = mk(0.18, 0.012), sc = mk(0.19, 0.005);
    return {
      group: g,
      tick() {
        // The real time where you are.
        const d = new Date();
        const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
        sc.rotation.z = -(s / 60) * Math.PI * 2;
        mn.rotation.z = -(m / 60) * Math.PI * 2;
        hr.rotation.z = -(h / 12) * Math.PI * 2;
      },
    };
  },
  shelf(color) {
    const g = new THREE.Group();
    g.add(mesh(box(1.2, 0.04, 0.25), mat(color, 0.6), 0, -0.23, 0));
    for (const sx of [-0.45, 0.45]) g.add(mesh(box(0.03, 0.12, 0.2), mat("#222", 0.5, 0.5), sx, -0.29, -0.02));
    return { group: g };
  },
  mirror(color, _c, own) {
    const g = new THREE.Group();
    g.add(mesh(box(0.7, 1.4, 0.04), mat(color, 0.35, 0.6), 0, 0, 0));
    // A real mirror (Jack, Dec 5: "it'd be super funny if the mirror actually
    // reflected"). three's Reflector draws the room again from behind the
    // glass, only while the mirror faces the camera, at a small texture.
    const glass = new Reflector(own.add(new THREE.PlaneGeometry(0.6, 1.3)), {
      textureWidth: mirrorPx, textureHeight: Math.round(mirrorPx * 2.1), color: 0xc9d3d8, clipBias: 0.003,
    });
    own.add(glass);
    glass.position.set(0, 0, 0.022);
    g.add(glass);
    return { group: g };
  },
};

function lamp(g: THREE.Group, glowMat: THREE.MeshStandardMaterial, at: THREE.Vector3, color: string, power: number): Omit<Built, "dispose"> {
  return {
    group: g,
    glow: { at, color: new THREE.Color(color).lerp(new THREE.Color("#ffd29a"), 0.5), power },
    setOn(v) { glowMat.emissiveIntensity = v ? 1.4 : 0; },
  };
}

/* ------------------------------------------------------------------ */
/* Wall art, drawn                                                     */
/* ------------------------------------------------------------------ */

function posterArt(x: CanvasRenderingContext2D, c: number, color: string) {
  const W = 256, H = 352;
  x.fillStyle = "#f6f1e7"; x.fillRect(0, 0, W, H);
  if (c === 0) { // Sunset
    const gr = x.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#ff9a8b"); gr.addColorStop(0.55, "#ff6a88"); gr.addColorStop(1, "#4b2c5e");
    x.fillStyle = gr; x.fillRect(16, 16, W - 32, H - 80);
    x.fillStyle = "#ffe29a"; x.beginPath(); x.arc(W / 2, 190, 52, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#3b1f4a"; x.fillRect(16, 200, W - 32, H - 264);
    for (let i = 0; i < 6; i++) { x.fillStyle = "rgba(255,226,154,0.6)"; x.fillRect(W / 2 - 40 + i * 4, 212 + i * 10, 80 - i * 8, 3); }
  } else if (c === 1) { // Vibe Island
    x.fillStyle = "#8fd3fe"; x.fillRect(16, 16, W - 32, H - 80);
    x.fillStyle = "#2e86c1"; x.fillRect(16, 180, W - 32, H - 244);
    x.fillStyle = "#f9e79f"; x.beginPath(); x.ellipse(W / 2, 190, 80, 22, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#27ae60"; x.beginPath(); x.ellipse(W / 2, 176, 54, 30, 0, Math.PI, Math.PI * 2); x.fill();
    x.strokeStyle = "#6e4b2a"; x.lineWidth = 6; x.beginPath(); x.moveTo(W / 2 + 20, 170); x.quadraticCurveTo(W / 2 + 30, 120, W / 2 + 10, 90); x.stroke();
    x.fillStyle = "#1e8449"; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(W / 2 + 10 + Math.cos(i * 1.3) * 22, 92 + Math.sin(i * 1.3) * 8, 26, 7, i * 1.3, 0, Math.PI * 2); x.fill(); }
  } else if (c === 2) { // Rocket
    x.fillStyle = "#14213d"; x.fillRect(16, 16, W - 32, H - 80);
    x.fillStyle = "#fff"; for (let i = 0; i < 40; i++) x.fillRect(20 + ((i * 97) % (W - 40)), 20 + ((i * 61) % (H - 90)), 2, 2);
    x.fillStyle = "#e5e5e5"; x.beginPath(); x.moveTo(W / 2, 60); x.quadraticCurveTo(W / 2 + 30, 110, W / 2 + 24, 200); x.lineTo(W / 2 - 24, 200); x.quadraticCurveTo(W / 2 - 30, 110, W / 2, 60); x.fill();
    x.fillStyle = "#fca311"; x.beginPath(); x.moveTo(W / 2 - 18, 200); x.lineTo(W / 2, 250); x.lineTo(W / 2 + 18, 200); x.fill();
    x.fillStyle = "#4cc9f0"; x.beginPath(); x.arc(W / 2, 120, 10, 0, Math.PI * 2); x.fill();
  } else if (c === 3) { // Mountains
    x.fillStyle = "#dceefb"; x.fillRect(16, 16, W - 32, H - 80);
    x.fillStyle = "#5b7c99"; x.beginPath(); x.moveTo(16, 260); x.lineTo(90, 120); x.lineTo(150, 220); x.lineTo(190, 150); x.lineTo(W - 16, 260); x.fill();
    x.fillStyle = "#fff"; x.beginPath(); x.moveTo(90, 120); x.lineTo(70, 158); x.lineTo(110, 158); x.fill();
    x.fillStyle = "#2d6a4f"; x.fillRect(16, 250, W - 32, 22);
  } else { // Kart GP
    x.fillStyle = color; x.fillRect(16, 16, W - 32, H - 80);
    x.fillStyle = "#111"; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) x.fillRect(16 + i * 28, 30 + j * 14, 28, 14);
    x.fillStyle = "#fff"; x.font = "bold 46px system-ui"; x.textAlign = "center"; x.fillText("KART", W / 2, 140); x.fillText("GP", W / 2, 190);
    x.fillStyle = "#ffd166"; x.beginPath(); x.arc(W / 2, 236, 20, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = "#2b2b2b"; x.font = "600 22px system-ui"; x.textAlign = "center";
  x.fillText(["SUNSET", "VIBE ISLAND", "TO MARS", "VIBE SUMMIT", "VIBE KART"][c] ?? "VIBE", W / 2, H - 28);
}

function paintingArt(x: CanvasRenderingContext2D, c: number, color: string) {
  const W = 384, H = 256;
  x.fillStyle = "#f4efe4"; x.fillRect(0, 0, W, H);
  if (c === 0) { // Waves
    for (let i = 0; i < 9; i++) {
      x.strokeStyle = i % 2 ? color : tint(color, "#ffffff", 0.5); x.lineWidth = 14;
      x.beginPath();
      for (let px = 0; px <= W; px += 8) x.lineTo(px, 40 + i * 24 + Math.sin(px / 30 + i) * 10);
      x.stroke();
    }
  } else if (c === 1) { // Blocks
    const cols = [color, "#e9c46a", "#264653", "#f4a261", "#e76f51"];
    for (let i = 0; i < 7; i++) { x.fillStyle = cols[i % 5]; x.fillRect((i * 71) % 300, (i * 53) % 160, 90 + (i % 3) * 20, 70 + (i % 2) * 30); }
  } else if (c === 2) { // Hills
    x.fillStyle = "#fde2c8"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 4; i++) { x.fillStyle = shade(color, 1 - i * 0.18); x.beginPath(); x.ellipse(60 + i * 100, H, 180, 140 - i * 20, 0, Math.PI, Math.PI * 2); x.fill(); }
  } else { // Sun
    x.fillStyle = color; x.fillRect(0, 0, W, H);
    x.fillStyle = "#ffe8a3"; x.beginPath(); x.arc(W / 2, H / 2, 70, 0, Math.PI * 2); x.fill();
    x.strokeStyle = "#ffe8a3"; x.lineWidth = 6;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; x.beginPath(); x.moveTo(W / 2 + Math.cos(a) * 85, H / 2 + Math.sin(a) * 85); x.lineTo(W / 2 + Math.cos(a) * 115, H / 2 + Math.sin(a) * 115); x.stroke(); }
  }
}

/* ------------------------------------------------------------------ */

export function build(kindId: string, c: number): Built {
  const kind = kindOf(kindId);
  const own = new Own();
  const make = kind ? B[kind.id] : undefined;
  const color = kind?.colors[c] ?? kind?.colors[0] ?? "#cccccc";
  const made = make ? make(color, c, own) : { group: new THREE.Group() };
  made.group.traverse((o) => { o.userData.aptKind = kindId; });
  return { ...made, dispose: () => own.dispose() };
}

/** Every kind has a builder (the test checks this, so a new catalog entry cannot ship invisible). */
export const BUILT_KINDS = Object.keys(B);
