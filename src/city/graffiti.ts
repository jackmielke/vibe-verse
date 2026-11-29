/**
 * Graffiti: spray your tag on any wall in Vibe City.
 *
 * Stand facing a wall (anything solid in the city's collision boxes, which is
 * every building, kiosk and fence) and a "Tag this wall" pill appears. Press
 * it (or N) and a piece goes up where you are looking: your name in bubble
 * letters, in your colour, with an outline, a highlight and a couple of drips,
 * in one of four styles. Spray again and it goes up beside the last one.
 *
 * This device only: tags are kept in localStorage (the newest MAX_TAGS) and
 * put back where they were next visit. Nobody else sees them, so nobody can
 * write anything on somebody else's screen.
 *
 * The walls are axis-aligned boxes, so finding the face you are looking at
 * is a slab test, and a tag is one transparent quad nudged off that face with
 * a polygon offset so it never fights the wall.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";

export const GRAFFITI_COLORS = ["#ff3d7f", "#ffd23f", "#3ee07a", "#3fa4ff", "#b36bff", "#ff8a2a", "#ffffff", "#111318"] as const;
export const GRAFFITI_STYLES = ["bubble", "wild", "drip", "stencil"] as const;
export type GraffitiStyle = (typeof GRAFFITI_STYLES)[number];

export interface GraffitiPrefs {
  text: string;
  color: string;
  style: GraffitiStyle;
}

interface Tag {
  x: number;
  y: number;
  z: number;
  /** Face normal: one of ±x, ±z. */
  nx: number;
  nz: number;
  w: number;
  h: number;
  text: string;
  color: string;
  style: GraffitiStyle;
  seed: number;
}

export interface WallHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  /** How much face there is round the hit, along the wall and up it. */
  span: number;
  room: number;
  /** The face's ends along the wall (z for an x-facing wall, x otherwise), and its bottom and top. */
  a0: number;
  a1: number;
  y0: number;
  y1: number;
}

export interface Graffiti {
  group: THREE.Group;
  /** The wall face in front of you, if one is close enough to tag. */
  wallAhead(p: THREE.Vector3, yaw: number): WallHit | null;
  spray(hit: WallHit, prefs: GraffitiPrefs): void;
  /** Take the newest tag back off the wall. */
  undo(): boolean;
  count(): number;
  prefs(): GraffitiPrefs;
  setPrefs(p: GraffitiPrefs): void;
  dispose(): void;
}

const KEY = "vibe.city.graffiti";
const PREFS_KEY = "vibe.city.graffiti.prefs";
const MAX_TAGS = 40;
const REACH = 3.6;
const TAG_W = 2.2;
const TAG_H = 1.1;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  if (k < 0) c.multiplyScalar(1 + k);
  else c.lerp(new THREE.Color(0xffffff), k);
  return `#${c.getHexString()}`;
}

/** Paint one piece onto a canvas. Pure 2D, so it is the same every time for a seed. */
export function paintTag(c: HTMLCanvasElement, t: Pick<Tag, "text" | "color" | "style" | "seed">) {
  const x = c.getContext("2d")!;
  const W = c.width;
  const H = c.height;
  x.clearRect(0, 0, W, H);
  const r = rng(t.seed);
  const text = (t.text || "VIBE").toUpperCase().slice(0, 12);
  const dark = t.color === "#111318";
  const outline = dark ? "#ffffff" : "#15121c";
  const hi = shade(t.color, dark ? 0.35 : 0.22);
  const lo = shade(t.color, -0.35);

  // A soft overspray cloud behind the letters.
  for (let i = 0; i < 260; i++) {
    const px = W * (0.08 + r() * 0.84);
    const py = H * (0.18 + r() * 0.64);
    x.globalAlpha = 0.05 + r() * 0.08;
    x.fillStyle = r() < 0.5 ? t.color : hi;
    x.beginPath();
    x.arc(px, py, 1 + r() * 3.5, 0, Math.PI * 2);
    x.fill();
  }
  x.globalAlpha = 1;

  let size = H * 0.5;
  const fonts: Record<GraffitiStyle, string> = {
    bubble: "900 SIZEpx 'Arial Rounded MT Bold', 'Comic Sans MS', system-ui, sans-serif",
    wild: "italic 900 SIZEpx Impact, 'Arial Black', system-ui, sans-serif",
    drip: "900 SIZEpx 'Arial Black', Impact, system-ui, sans-serif",
    stencil: "700 SIZEpx 'Courier New', monospace",
  };
  const font = (s: number) => fonts[t.style].replace("SIZE", String(Math.round(s)));
  x.font = font(size);
  while (x.measureText(text).width > W * 0.84 && size > 12) {
    size *= 0.92;
    x.font = font(size);
  }
  x.textAlign = "center";
  x.textBaseline = "middle";
  const cx = W / 2;
  const cy = H * 0.5;

  // Letters one at a time, so "wild" can bounce and tilt them.
  const letters = [...text];
  const widths = letters.map((ch) => x.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let pen = cx - total / 2;
  const placed = letters.map((ch, i) => {
    const w = widths[i];
    const lx = pen + w / 2;
    pen += w;
    const wild = t.style === "wild";
    return {
      ch,
      x: lx,
      y: cy + (wild ? (r() - 0.5) * size * 0.28 : t.style === "bubble" ? Math.sin(i * 1.3) * size * 0.06 : 0),
      a: wild ? (r() - 0.5) * 0.5 : t.style === "bubble" ? (r() - 0.5) * 0.12 : 0,
    };
  });
  const each = (fn: (l: (typeof placed)[number]) => void) =>
    placed.forEach((l) => {
      x.save();
      x.translate(l.x, l.y);
      x.rotate(l.a);
      fn(l);
      x.restore();
    });

  if (t.style === "stencil") {
    // A flat stencil: one colour, a sprayed edge, a little bleed.
    x.fillStyle = t.color;
    each((l) => x.fillText(l.ch, 0, 0));
    x.globalAlpha = 0.35;
    each((l) => x.fillText(l.ch, 1.5, 1.5));
    x.globalAlpha = 1;
  } else {
    // 3D block shadow, a thick outline, the fill with a gradient, a highlight.
    x.lineJoin = "round";
    x.fillStyle = outline;
    for (let d = 1; d <= Math.max(3, size * 0.09); d++) each((l) => x.fillText(l.ch, d, d));
    x.strokeStyle = outline;
    x.lineWidth = size * (t.style === "bubble" ? 0.2 : 0.14);
    each((l) => x.strokeText(l.ch, 0, 0));
    const grad = x.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
    grad.addColorStop(0, hi);
    grad.addColorStop(0.55, t.color);
    grad.addColorStop(1, lo);
    x.fillStyle = grad;
    each((l) => x.fillText(l.ch, 0, 0));
    // A white shine across the top of the letters.
    x.save();
    x.beginPath();
    x.rect(0, 0, W, cy - size * 0.12);
    x.clip();
    x.globalAlpha = 0.16;
    x.fillStyle = "#ffffff";
    each((l) => x.fillText(l.ch, -size * 0.03, -size * 0.04));
    x.restore();
  }

  // Drips: a few for every style, lots for "drip".
  const drips = t.style === "drip" ? 9 : 2 + Math.floor(r() * 2);
  x.fillStyle = t.color;
  for (let i = 0; i < drips; i++) {
    const dx = cx - total / 2 + r() * total;
    const top = cy + size * 0.3;
    const len = size * (0.2 + r() * (t.style === "drip" ? 0.9 : 0.4));
    const w = 2 + r() * size * 0.05;
    x.fillRect(dx - w / 2, top, w, Math.min(len, H - top - 6));
    x.beginPath();
    x.arc(dx, top + Math.min(len, H - top - 6), w * 0.8, 0, Math.PI * 2);
    x.fill();
  }
  // A star or a crown beside some pieces.
  if (t.style !== "stencil" && r() < 0.6) {
    x.fillStyle = hi;
    x.strokeStyle = outline;
    x.lineWidth = 3;
    const sx = cx + total / 2 + size * 0.15;
    const sy = cy - size * 0.45;
    x.beginPath();
    for (let k = 0; k < 10; k++) {
      const rad = k % 2 ? size * 0.08 : size * 0.18;
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
      x.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
    }
    x.closePath();
    x.fill();
    x.stroke();
  }
}

export function createGraffiti(o: { boxes: WorldBox[]; playerName: () => string }): Graffiti {
  const group = new THREE.Group();
  group.name = "graffiti";
  const geo = new THREE.PlaneGeometry(1, 1);
  const tags: Tag[] = [];
  const meshes: THREE.Mesh[] = [];

  const loadPrefs = (): GraffitiPrefs => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
      if (p && typeof p.text === "string") return { text: p.text.slice(0, 12), color: p.color ?? GRAFFITI_COLORS[0], style: GRAFFITI_STYLES.includes(p.style) ? p.style : "bubble" };
    } catch {
      /* private window */
    }
    return { text: (o.playerName() || "VIBE").replace(/[^\p{L}\p{N} !?&*+]/gu, "").slice(0, 12) || "VIBE", color: GRAFFITI_COLORS[0], style: "bubble" };
  };
  let prefs = loadPrefs();

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(tags));
    } catch {
      /* full or blocked: they last this visit */
    }
  };

  const draw = (t: Tag) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    paintTag(c, t);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.8,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    mat.userData.noSnow = true;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(t.x + t.nx * 0.03, t.y, t.z + t.nz * 0.03);
    m.rotation.y = Math.atan2(t.nx, t.nz);
    m.scale.set(t.w, t.h, 1);
    m.renderOrder = 2;
    group.add(m);
    meshes.push(m);
  };

  const drop = (m: THREE.Mesh) => {
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.map?.dispose();
    mat.dispose();
    m.removeFromParent();
  };

  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(saved)) for (const t of saved.slice(-MAX_TAGS)) if (typeof t?.x === "number" && typeof t?.text === "string") (tags.push(t), draw(t));
  } catch {
    /* nothing saved */
  }

  return {
    group,
    wallAhead(p, yaw) {
      const ox = p.x;
      const oy = p.y + 1.3;
      const oz = p.z;
      const dx = Math.sin(yaw);
      const dz = Math.cos(yaw);
      let best: WallHit | null = null;
      let bt = REACH;
      for (const b of o.boxes) {
        if (oy < b.base + 0.3 || oy > b.height) continue;
        // Slab test in x and z; y is already inside.
        let t0 = 0;
        let t1 = bt;
        let nx = 0;
        let nz = 0;
        if (Math.abs(dx) < 1e-6) {
          if (ox < b.minX || ox > b.maxX) continue;
        } else {
          let a = (b.minX - ox) / dx;
          let c = (b.maxX - ox) / dx;
          let n = -1;
          if (a > c) ([a, c] = [c, a]), (n = 1);
          if (a > t0) (t0 = a), (nx = n), (nz = 0);
          t1 = Math.min(t1, c);
        }
        if (Math.abs(dz) < 1e-6) {
          if (oz < b.minZ || oz > b.maxZ) continue;
        } else {
          let a = (b.minZ - oz) / dz;
          let c = (b.maxZ - oz) / dz;
          let n = -1;
          if (a > c) ([a, c] = [c, a]), (n = 1);
          if (a > t0) (t0 = a), (nx = 0), (nz = n);
          t1 = Math.min(t1, c);
        }
        if (t0 > t1 || t0 <= 0.05 || (nx === 0 && nz === 0)) continue;
        // The face must be big enough to hold a tag and face you.
        const span = nx !== 0 ? b.maxZ - b.minZ : b.maxX - b.minX;
        const room = b.height - b.base;
        if (span < 1 || room < 1) continue;
        bt = t0;
        best = {
          x: ox + dx * t0, y: THREE.MathUtils.clamp(oy, b.base + 0.75, b.height - 0.7), z: oz + dz * t0, nx, nz, span, room,
          a0: nx !== 0 ? b.minZ : b.minX, a1: nx !== 0 ? b.maxZ : b.maxX, y0: b.base, y1: b.height,
        };
        // Keep the tag on the face: slide it in from the corners.
        const half = Math.min(TAG_W, span * 0.9) / 2;
        if (nx !== 0) best.z = THREE.MathUtils.clamp(best.z, b.minZ + half, b.maxZ - half);
        else best.x = THREE.MathUtils.clamp(best.x, b.minX + half, b.maxX - half);
      }
      return best;
    },
    spray(hit, p) {
      // Spraying the same wall again finds the nearest clear patch of that
      // face: a slot along the wall, then a row higher or lower, then the
      // same again a size smaller. A face that is full just takes the overlap.
      const along = hit.nx !== 0 ? hit.z : hit.x;
      const across = hit.nx !== 0 ? hit.x : hit.z;
      const free = (a: number, y: number, w: number, h: number) =>
        !tags.some(
          (t) =>
            t.nx === hit.nx &&
            t.nz === hit.nz &&
            Math.abs((hit.nx !== 0 ? t.x : t.z) - across) < 0.2 &&
            Math.abs((hit.nx !== 0 ? t.z : t.x) - a) < (t.w + w) * 0.48 &&
            Math.abs(t.y - y) < (t.h + h) * 0.48,
        );
      const w0 = Math.min(TAG_W, hit.span * 0.9);
      let w = w0;
      let h = Math.min(TAG_H, w / 2, hit.room * 0.8);
      let a = THREE.MathUtils.clamp(along, hit.a0 + w / 2, hit.a1 - w / 2);
      let y = hit.y;
      search: for (const k of [1, 0.7, 0.5]) {
        const ww = w0 * k;
        const hh = Math.min(TAG_H * k, ww / 2, hit.room * 0.8);
        const n = Math.max(1, Math.floor((hit.a1 - hit.a0) / (ww * 1.04)));
        const slots = Array.from({ length: n }, (_, i) => hit.a0 + ((i + 0.5) * (hit.a1 - hit.a0)) / n).sort((p, q) => Math.abs(p - along) - Math.abs(q - along));
        // One row up or down clears a full-size piece in this row.
        const step = (Math.min(TAG_H, w0 / 2) + hh) / 2 + 0.02;
        for (const dy of [0, step, -step, step * 2]) {
          const yy = hit.y + dy;
          if (yy - hh / 2 < hit.y0 + 0.1 || yy + hh / 2 > hit.y1 - 0.05) continue;
          for (const aa of slots) {
            if (free(aa, yy, ww, hh)) {
              [a, y, w, h] = [aa, yy, ww, hh];
              break search;
            }
          }
        }
      }
      const x = hit.nx !== 0 ? hit.x : a;
      const z = hit.nx !== 0 ? a : hit.z;
      const t: Tag = { x, y, z, nx: hit.nx, nz: hit.nz, w, h, text: p.text, color: p.color, style: p.style, seed: (Math.random() * 1e9) | 0 };
      tags.push(t);
      draw(t);
      while (tags.length > MAX_TAGS) {
        tags.shift();
        drop(meshes.shift()!);
      }
      save();
    },
    undo() {
      if (!tags.length) return false;
      tags.pop();
      drop(meshes.pop()!);
      save();
      return true;
    },
    count: () => tags.length,
    prefs: () => prefs,
    setPrefs(p) {
      prefs = { text: p.text.slice(0, 12), color: p.color, style: p.style };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      } catch {
        /* fine */
      }
    },
    dispose() {
      meshes.forEach(drop);
      geo.dispose();
      group.removeFromParent();
    },
  };
}
