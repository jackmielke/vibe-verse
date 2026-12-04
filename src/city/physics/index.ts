/**
 * The Vibe Science Center: a walled courtyard under a geodesic dome on Vibe
 * City's block (7,6). Albert Einstein and Richard Feynman stand inside the
 * gate as life-size figures you can talk to (they are folk, see ./folk.ts);
 * everything else is drawn here:
 *
 * - four marble statues on pedestals (Newton, Curie, Hawking, Faraday) and a
 *   lesson card for all six physicists (walk up, E, arrows page through);
 * - a portrait wall of public-domain photographs and a chalk blackboard;
 * - a gravity well where marbles orbit in curved space (E drops another);
 * - a pair of light clocks, one at rest and one moving at 87% of light speed,
 *   counting ticks so you can watch time dilation happen;
 * - Feynman's bongos (E to play), synthesised, nothing to download;
 * - a big glowing atom in the middle.
 *
 * No real lights, only unlit and additive materials, so the city's shaders
 * never recompile (CLAUDE.md, Glitch Guard). The whole group is hidden past
 * 160 m. The pill and the lesson card are plain DOM owned by this module.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { PHYSICISTS, EXHIBITS, type Physicist } from "./lessons";
import { EINSTEIN_AT, FEYNMAN_AT } from "./folk";
import einsteinPortrait from "@/assets/science/portrait-einstein.jpg";
import curiePortrait from "@/assets/science/portrait-curie.jpg";
import faradayPortrait from "@/assets/science/portrait-faraday.jpg";
import newtonPortrait from "@/assets/science/portrait-newton.jpg";
import hawkingPortrait from "@/assets/science/portrait-hawking.jpg";

export const PHYSICS_AT: [number, number] = [120, 80];
export const PHYSICS_RESERVE = { gx: 7, gz: 6, ground: "pave" as const, trees: false };

const CX = PHYSICS_AT[0];
const CZ = PHYSICS_AT[1];
const HALF = 13;
const WALL_H = 3.4;
const T = 0.5;
const GATE = 3;
const NEAR = 2.6;
const DAIS_H = 0.3;

const ATOM: [number, number] = [116.5, 80];
const WELL: [number, number] = [127.6, 70.6];
const CLOCKS: [number, number] = [127.4, 89.6];
const BONGOS: [number, number] = [126.9, 86.9];
const PEDESTALS: Record<string, [number, number]> = {
  newton: [111.6, 71.8],
  curie: [111.6, 88.2],
  hawking: [119, 70.4],
  faraday: [119, 89.6],
  // Big ideas without a photograph: the idea is the picture, the name is small.
  deutsch: [115.3, 69.8],
  rubin: [122.2, 69.8],
  noether: [115.3, 90.2],
};

/** Public-domain portraits, credited in src/assets/glb/CREDITS.md. Aspect is height / width. */
const PORTRAITS: Record<string, { url: string; aspect: number }> = {
  newton: { url: newtonPortrait, aspect: 719 / 512 },
  curie: { url: curiePortrait, aspect: 696 / 512 },
  hawking: { url: hawkingPortrait, aspect: 359 / 250 },
  faraday: { url: faradayPortrait, aspect: 662 / 512 },
};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function fitText(g: CanvasRenderingContext2D, text: string, weight: string, size: number, maxW: number, family = "system-ui, sans-serif") {
  g.font = `${weight} ${size}px ${family}`;
  while (size > 12 && g.measureText(text).width > maxW) {
    size -= 2;
    g.font = `${weight} ${size}px ${family}`;
  }
}

/** Wrap text into lines that fit maxW at the current font. */
function wrap(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? line + " " + word : word;
    if (g.measureText(next).width > maxW && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/**
 * An idea card for a lightbox: the idea in big type, a little diagram, and
 * who had it in small type at the bottom. For the exhibits that are about
 * an idea more than a face.
 */
function ideaCard(headline: string, who: string, color: string, diagram: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const w = 512, h = 666;
  return canvasTex(w, h, (g) => {
    g.fillStyle = "#0c0f22";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = color;
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = color;
    g.font = "700 22px ui-monospace, monospace";
    g.fillText("BIG IDEA", 36, 56);
    g.fillStyle = "#ffffff";
    g.font = "800 46px Georgia, serif";
    wrap(g, headline, w - 72).forEach((l, i) => g.fillText(l, 36, 112 + i * 52));
    g.save();
    diagram(g);
    g.restore();
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.font = "600 24px system-ui, sans-serif";
    g.fillText(who, 36, h - 40);
  });
}

const IDEA_ART: Record<string, () => THREE.CanvasTexture> = {
  noether: () =>
    ideaCard("Every symmetry saves something", "Emmy Noether, 1918", "#ff8ad8", (g) => {
      const rows: Array<[string, string]> = [
        ["Same rules tomorrow", "energy is saved"],
        ["Same rules over there", "momentum is saved"],
        ["Same rules turned round", "spin is saved"],
      ];
      rows.forEach(([a, b], i) => {
        const y = 330 + i * 92;
        g.strokeStyle = "#ff8ad8";
        g.lineWidth = 3;
        g.beginPath();
        g.arc(66, y - 8, 22, 0.3, Math.PI * 1.8);
        g.stroke();
        g.fillStyle = "#ffffff";
        g.font = "600 27px system-ui, sans-serif";
        g.fillText(a, 104, y - 14);
        g.fillStyle = "#ff8ad8";
        g.font = "800 27px system-ui, sans-serif";
        g.fillText("→ " + b, 104, y + 20);
      });
    }),
  rubin: () =>
    ideaCard("Galaxies spin too fast", "Vera Rubin and Kent Ford, 1970s", "#9fe0ff", (g) => {
      const x0 = 70, y0 = 560, x1 = 470, y1 = 300;
      g.strokeStyle = "rgba(255,255,255,0.7)";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x0, y1 - 10);
      g.lineTo(x0, y0);
      g.lineTo(x1, y0);
      g.stroke();
      g.setLineDash([10, 8]);
      g.strokeStyle = "rgba(255,255,255,0.55)";
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const r = i / 40;
        const v = r < 0.15 ? r / 0.15 : Math.sqrt(0.15 / r);
        const x = x0 + r * (x1 - x0), y = y0 - v * (y0 - y1) * 0.9;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = "#9fe0ff";
      g.lineWidth = 6;
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const r = i / 40;
        const v = r < 0.15 ? r / 0.15 : 1;
        const x = x0 + r * (x1 - x0), y = y0 - v * (y0 - y1) * 0.9;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      g.font = "700 22px system-ui, sans-serif";
      g.fillStyle = "#9fe0ff";
      g.fillText("measured", 330, y1 + 10);
      g.fillStyle = "rgba(255,255,255,0.7)";
      g.fillText("expected", 330, 500);
      g.font = "500 20px system-ui, sans-serif";
      g.fillText("star speed", x0 + 8, y1 - 18);
      g.fillText("distance from the middle →", x0 + 60, y0 + 30);
    }),
  deutsch: () =>
    ideaCard("Good explanations are hard to vary", "David Deutsch", "#b6ff6a", (g) => {
      const cx = 256, cy = 440, r = 92;
      g.strokeStyle = "rgba(182,255,106,0.85)";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.ellipse(cx, cy, r, r * 0.32, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + 52, cy - 70);
      g.stroke();
      g.fillStyle = "#ffffff";
      g.font = "700 26px ui-monospace, monospace";
      g.fillText("|0⟩", cx - 20, cy - r - 14);
      g.fillText("|1⟩", cx - 20, cy + r + 34);
      g.fillStyle = "#b6ff6a";
      g.font = "600 22px system-ui, sans-serif";
      g.fillText("1985: the universal quantum computer", 36, cy + r + 76);
    }),
};

function label(text: string, sub: string, color: string, w = 512, h = 160): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#0b0d18";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = color;
    x.lineWidth = 6;
    x.strokeRect(3, 3, w - 6, h - 6);
    x.textAlign = "center";
    x.fillStyle = "#fff";
    fitText(x, text, "800", Math.round(h * 0.36), w - 40);
    x.fillText(text, w / 2, h * 0.5);
    x.fillStyle = color;
    fitText(x, sub, "600", Math.round(h * 0.17), w - 40);
    x.fillText(sub, w / 2, h * 0.82);
  });
}

/** A museum caption: title, a line or two, and a credit in small type. */
function caption(title: string, lines: string[], credit: string, color: string): THREE.CanvasTexture {
  const w = 512, h = 220;
  return canvasTex(w, h, (g) => {
    g.fillStyle = "#f4efe4";
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.fillRect(0, 0, 10, h);
    g.fillStyle = "#1a1a22";
    fitText(g, title, "800", 40, w - 50, "Georgia, 'Times New Roman', serif");
    g.fillText(title, 28, 52);
    g.fillStyle = "#3a3a46";
    lines.forEach((l, i) => {
      fitText(g, l, "500", 24, w - 50, "Georgia, serif");
      g.fillText(l, 28, 96 + i * 32);
    });
    g.fillStyle = "#77737a";
    fitText(g, credit, "500", 17, w - 50);
    g.fillText(credit, 28, h - 18);
  });
}

function floorTexture(): THREE.CanvasTexture {
  const S = 1024;
  return canvasTex(S, S, (g) => {
    g.fillStyle = "#1b2038";
    g.fillRect(0, 0, S, S);
    // Tiles.
    const n = 13;
    const tile = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 26 + ((i * 7 + j * 13) % 5) * 2;
        g.fillStyle = `rgb(${v},${v + 4},${v + 26})`;
        g.fillRect(i * tile + 2, j * tile + 2, tile - 4, tile - 4);
      }
    // A brass star map in the middle: rings, spokes, little stars.
    const cx = S / 2, cy = S / 2;
    g.strokeStyle = "rgba(255,206,120,0.85)";
    for (const [r, wdt] of [[430, 6], [400, 2], [300, 3], [180, 2], [90, 4]] as const) {
      g.lineWidth = wdt;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.lineWidth = 2;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
      g.lineTo(cx + Math.cos(a) * (k % 2 ? 400 : 430), cy + Math.sin(a) * (k % 2 ? 400 : 430));
      g.stroke();
    }
    g.fillStyle = "rgba(255,230,170,0.9)";
    for (let k = 0; k < 90; k++) {
      const a = k * 2.399;
      const r = 100 + ((k * 37) % 290);
      g.beginPath();
      g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.5 + (k % 3), 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(255,206,120,0.9)";
    g.font = "italic 700 34px Georgia, serif";
    g.textAlign = "center";
    const words = ["E = mc²", "F = ma", "ΔE·Δt ≥ ħ/2", "∇·B = 0"];
    words.forEach((w, i) => {
      const a = (i / words.length) * Math.PI * 2 + Math.PI / 4;
      g.save();
      g.translate(cx + Math.cos(a) * 352, cy + Math.sin(a) * 352);
      g.rotate(a + Math.PI / 2);
      g.fillText(w, 0, 12);
      g.restore();
    });
  });
}

function blackboardTexture(): THREE.CanvasTexture {
  const w = 1024, h = 512;
  return canvasTex(w, h, (g) => {
    g.fillStyle = "#1f3a2c";
    g.fillRect(0, 0, w, h);
    // Smudges.
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,255,255,${0.015 + (i % 4) * 0.008})`;
      g.beginPath();
      g.ellipse((i * 211) % w, (i * 97) % h, 60 + (i % 5) * 20, 20 + (i % 3) * 10, i, 0, Math.PI * 2);
      g.fill();
    }
    const chalk = "rgba(245,245,235,0.92)";
    g.fillStyle = chalk;
    g.strokeStyle = chalk;
    g.font = "italic 700 92px 'Comic Sans MS', 'Chalkboard SE', cursive";
    g.fillText("E = mc²", 60, 130);
    g.font = "italic 600 40px 'Comic Sans MS', 'Chalkboard SE', cursive";
    g.fillText("Gμν = 8πG Tμν", 60, 210);
    g.fillText("t' = t / √(1 − v²/c²)", 60, 270);
    g.fillText("F = ma", 60, 330);
    g.fillText("everything is made of atoms!", 60, 460);
    // A Feynman diagram: two electrons trade a photon.
    g.lineWidth = 5;
    const L = (x0: number, y0: number, x1: number, y1: number) => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      // Arrowhead halfway.
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, a = Math.atan2(y1 - y0, x1 - x0);
      g.beginPath();
      g.moveTo(mx + Math.cos(a) * 14, my + Math.sin(a) * 14);
      g.lineTo(mx + Math.cos(a + 2.5) * 14, my + Math.sin(a + 2.5) * 14);
      g.lineTo(mx + Math.cos(a - 2.5) * 14, my + Math.sin(a - 2.5) * 14);
      g.closePath();
      g.fill();
    };
    L(600, 400, 700, 300);
    L(700, 300, 600, 120);
    L(900, 400, 800, 300);
    L(800, 300, 900, 120);
    g.beginPath();
    for (let x = 700; x <= 800; x += 2) {
      const y = 300 + Math.sin((x - 700) / 6) * 10;
      if (x === 700) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.font = "italic 600 32px 'Comic Sans MS', cursive";
    g.fillText("e⁻", 560, 440);
    g.fillText("e⁻", 905, 440);
    g.fillText("γ", 740, 280);
    g.font = "500 22px system-ui, sans-serif";
    g.fillStyle = "rgba(245,245,235,0.6)";
    g.fillText("Feynman diagram: two electrons push apart by trading a photon", 560, 490);
  });
}

function burstTexture(color: string): THREE.CanvasTexture {
  return canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.25, color);
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
}

export interface PhysicsCenter {
  group: THREE.Group;
  boxes: WorldBox[];
  entrance: THREE.Vector3;
  near(): Physicist | null;
  open(key?: string): void;
  close(): void;
  isOpen(): boolean;
  update(dt: number, player: THREE.Vector3): void;
  dispose(): void;
}

interface Spot {
  x: number;
  z: number;
  r: number;
  pill: string;
  act(): void;
  lesson?: Physicist;
}

export function buildPhysicsCenter(opts: { muted?: () => boolean } = {}): PhysicsCenter {
  const muted = opts.muted ?? (() => false);
  const group = new THREE.Group();
  group.name = "vibe-science-center";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const tex = <X extends THREE.Texture>(t: X) => (texs.push(t), t);
  const add = <O extends THREE.Object3D>(o: O, x: number, y: number, z: number) => {
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };

  const wallM = mat(new THREE.MeshStandardMaterial({ color: 0x232842, roughness: 0.75, emissive: 0x0c0e1c }));
  const floorTex = tex(floorTexture());
  const floorM = mat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.1, emissive: 0xffffff, emissiveMap: floorTex, emissiveIntensity: 0.18 }));
  floorM.polygonOffset = true;
  floorM.polygonOffsetFactor = -4;
  floorM.polygonOffsetUnits = -8;
  const marbleM = mat(new THREE.MeshStandardMaterial({ color: 0xeeeae2, roughness: 0.45, emissive: 0x2c2a26 }));
  const darkM = mat(new THREE.MeshStandardMaterial({ color: 0x15161f, roughness: 0.5, metalness: 0.4 }));
  const brassM = mat(new THREE.MeshStandardMaterial({ color: 0xd8a64a, roughness: 0.35, metalness: 0.8, emissive: 0x3a2808 }));
  const glowBlueM = mat(new THREE.MeshBasicMaterial({ color: 0x7fc4ff }));

  const solid = (m: THREE.Material, x0: number, x1: number, z0: number, z1: number, base: number, top: number, collide = true) => {
    const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(x1 - x0, top - base, z1 - z0)), m);
    mesh.position.set((x0 + x1) / 2, (base + top) / 2, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base, height: top });
    return mesh;
  };
  const X0 = CX - HALF, X1 = CX + HALF, Z0 = CZ - HALF, Z1 = CZ + HALF;

  // ---- Walls, a glowing trim along their tops, the floor ---------------------
  solid(wallM, X0, X1, Z0, Z0 + T, 0, WALL_H);
  solid(wallM, X0, X1, Z1 - T, Z1, 0, WALL_H);
  solid(wallM, X0, X0 + T, Z0, Z1, 0, WALL_H);
  solid(wallM, X1 - T, X1, Z0, CZ - GATE, 0, WALL_H);
  solid(wallM, X1 - T, X1, CZ + GATE, Z1, 0, WALL_H);
  const trim = 0.08;
  solid(glowBlueM, X0 - 0.02, X1 + 0.02, Z0 - 0.02, Z0 + T + 0.02, WALL_H, WALL_H + trim, false);
  solid(glowBlueM, X0 - 0.02, X1 + 0.02, Z1 - T - 0.02, Z1 + 0.02, WALL_H, WALL_H + trim, false);
  solid(glowBlueM, X0 - 0.02, X0 + T + 0.02, Z0, Z1, WALL_H, WALL_H + trim, false);
  solid(glowBlueM, X1 - T - 0.02, X1 + 0.02, Z0, Z1, WALL_H, WALL_H + trim, false);
  // Gate posts, taller, with brass caps.
  for (const s of [-1, 1]) {
    solid(wallM, X1 - 0.8, X1 + 0.3, CZ + s * GATE - 0.55, CZ + s * GATE + 0.55, 0, WALL_H + 1.2);
    solid(brassM, X1 - 0.9, X1 + 0.4, CZ + s * GATE - 0.65, CZ + s * GATE + 0.65, WALL_H + 1.2, WALL_H + 1.45, false);
  }
  const floor = new THREE.Mesh(geo(new THREE.PlaneGeometry(2 * HALF - 2 * T, 2 * HALF - 2 * T)), floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  add(floor, CX, 0.05, CZ);

  // ---- The dome: a geodesic frame of lines over the courtyard ----------------
  {
    const R = 17.2;
    const ico = new THREE.IcosahedronGeometry(R, 3);
    const edges = new THREE.EdgesGeometry(ico, 1);
    ico.dispose();
    const src = edges.getAttribute("position");
    const keep: number[] = [];
    const lift = -5.2; // centre below the floor, so the frame meets the walls
    for (let i = 0; i < src.count; i += 2) {
      const y0 = src.getY(i) + lift, y1 = src.getY(i + 1) + lift;
      if (y0 < WALL_H + 0.2 || y1 < WALL_H + 0.2) continue;
      keep.push(src.getX(i), y0, src.getZ(i), src.getX(i + 1), y1, src.getZ(i + 1));
    }
    edges.dispose();
    const dg = geo(new THREE.BufferGeometry());
    dg.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3));
    const dome = new THREE.LineSegments(dg, mat(new THREE.LineBasicMaterial({ color: 0xa8d4ff, transparent: true, opacity: 0.45, depthWrite: false })));
    add(dome, CX, 0, CZ);
    // A beacon at the crown.
    const crown = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(140,200,255,0.7)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    crown.scale.setScalar(3.2);
    crown.userData.alwaysDraw = true;
    add(crown, CX, R + lift + 0.2, CZ);
  }

  // ---- Sign over the gate -----------------------------------------------------
  const signTex = tex(label("VIBE SCIENCE CENTER", "meet Einstein and Feynman inside", "#7fc4ff", 1024, 220));
  const signM = mat(new THREE.MeshBasicMaterial({ map: signTex }));
  const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(8, 1.72)), signM);
  sign.rotation.y = Math.PI / 2;
  sign.userData.alwaysDraw = true;
  add(sign, X1 + 0.32, WALL_H + 2.2, CZ);
  const signBar = solid(darkM, X1 + 0.05, X1 + 0.28, CZ - 4.2, CZ + 4.2, WALL_H + 1.25, WALL_H + 3.15, false);
  signBar.castShadow = false;

  // ---- The atom ---------------------------------------------------------------
  const atom = new THREE.Group();
  add(atom, ATOM[0], 4.1, ATOM[1]);
  {
    const plinth = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.0, 1.25, 1.4, 24)), marbleM);
    add(plinth, ATOM[0], 0.7, ATOM[1]);
    boxes.push({ minX: ATOM[0] - 1.1, maxX: ATOM[0] + 1.1, minZ: ATOM[1] - 1.1, maxZ: ATOM[1] + 1.1, base: 0, height: 1.4 });
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(1.12, 0.06, 8, 40)), brassM);
    ring.rotation.x = Math.PI / 2;
    add(ring, ATOM[0], 1.4, ATOM[1]);
    const pM = mat(new THREE.MeshBasicMaterial({ color: 0xff6a5a }));
    const nM = mat(new THREE.MeshBasicMaterial({ color: 0x7aa6ff }));
    const ballG = geo(new THREE.SphereGeometry(0.22, 14, 10));
    const nucleus = new THREE.Group();
    atom.add(nucleus);
    for (let i = 0; i < 12; i++) {
      // Points on a small sphere (golden spiral) make a lumpy nucleus.
      const y = 1 - (i / 11) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399;
      const b = new THREE.Mesh(ballG, i % 2 ? pM : nM);
      b.position.set(Math.cos(a) * r * 0.28, y * 0.28, Math.sin(a) * r * 0.28);
      nucleus.add(b);
    }
    const glow = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(255,190,110,0.6)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    glow.scale.setScalar(2.4);
    atom.add(glow);
  }
  const ringM = mat(new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.6 }));
  const ringG = geo(new THREE.TorusGeometry(2.1, 0.03, 6, 80));
  const elG = geo(new THREE.SphereGeometry(0.16, 12, 10));
  const elM = mat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const elGlowM = mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(120,200,255,0.8)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const electrons: Array<{ el: THREE.Object3D; speed: number; phase: number }> = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.set(Math.PI / 2 + (i - 1) * 1.05, 0, i * 0.5);
    pivot.add(new THREE.Mesh(ringG, ringM));
    const el = new THREE.Group();
    el.add(new THREE.Mesh(elG, elM));
    const sp = new THREE.Sprite(elGlowM);
    sp.scale.setScalar(0.9);
    el.add(sp);
    pivot.add(el);
    atom.add(pivot);
    electrons.push({ el, speed: 1.6 + i * 0.45, phase: i * 2.1 });
  }

  // ---- Daises for Einstein and Feynman (they are folk; see ./folk.ts) ---------
  const daisM = mat(new THREE.MeshStandardMaterial({ color: 0x2a2f4c, roughness: 0.4, metalness: 0.3, emissive: 0x10142a }));
  const haloTexB = tex(burstTexture("rgba(127,196,255,0.55)"));
  const haloTexO = tex(burstTexture("rgba(255,179,71,0.55)"));
  const daisG = geo(new THREE.CylinderGeometry(1.15, 1.25, DAIS_H, 32));
  const daisRingG = geo(new THREE.TorusGeometry(1.2, 0.04, 6, 48));
  const haloG = geo(new THREE.PlaneGeometry(4, 4));
  const dais = (at: [number, number], color: number, haloT: THREE.Texture, p: Physicist) => {
    add(new THREE.Mesh(daisG, daisM), at[0], DAIS_H / 2, at[1]);
    boxes.push({ minX: at[0] - 0.9, maxX: at[0] + 0.9, minZ: at[1] - 0.9, maxZ: at[1] + 0.9, base: 0, height: DAIS_H });
    const r = new THREE.Mesh(daisRingG, mat(new THREE.MeshBasicMaterial({ color })));
    r.rotation.x = Math.PI / 2;
    add(r, at[0], DAIS_H + 0.01, at[1]);
    const h = new THREE.Mesh(haloG, mat(new THREE.MeshBasicMaterial({ map: haloT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    h.rotation.x = -Math.PI / 2;
    h.renderOrder = 2;
    add(h, at[0], 0.07, at[1]);
    // A lectern plaque in front, facing the gate.
    const stand = new THREE.Mesh(geo(new THREE.BoxGeometry(0.12, 0.9, 0.12)), brassM);
    add(stand, at[0] + 1.75, 0.45, at[1]);
    const pl = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.3, 0.56)), mat(new THREE.MeshBasicMaterial({ map: tex(caption(p.name, [p.years, p.tagline], "E for lessons · T to talk", "#" + color.toString(16).padStart(6, "0"))) })));
    pl.rotation.set(-0.5, Math.PI / 2, 0, "YXZ");
    pl.userData.alwaysDraw = true;
    add(pl, at[0] + 1.8, 1.0, at[1]);
  };
  const byKey = (k: string) => PHYSICISTS.find((p) => p.key === k)!;
  dais(EINSTEIN_AT, 0x7fc4ff, haloTexB, byKey("einstein"));
  dais(FEYNMAN_AT, 0xffb347, haloTexO, byKey("feynman"));

  // ---- Four portrait lightboxes on marble pedestals -------------------------------
  // Each physicist who is not here in person: their public-domain portrait,
  // lit from behind on both faces, and the thing they are known for turning
  // slowly above it.
  const loader = new THREE.TextureLoader();
  const plinthG = geo(new THREE.CylinderGeometry(0.62, 0.72, 0.9, 6));
  const stands: Array<{ p: Physicist; x: number; z: number; prop: THREE.Object3D | null }> = [];
  for (const [key, [x, z]] of Object.entries(PEDESTALS)) {
    const p = byKey(key);
    const col = new THREE.Color(p.color);
    add(new THREE.Mesh(plinthG, marbleM), x, 0.45, z);
    boxes.push({ minX: x - 0.65, maxX: x + 0.65, minZ: z - 0.65, maxZ: z + 0.65, base: 0, height: 0.9 });
    const box = new THREE.Group();
    add(box, x, 0.9, z);
    box.rotation.y = Math.atan2(ATOM[0] - x, ATOM[1] - z);
    const art = PORTRAITS[key];
    const idea = IDEA_ART[key];
    const W = 1.05, H = W * (art?.aspect ?? (idea ? 666 / 512 : 1.3));
    const frame = new THREE.Mesh(geo(new THREE.BoxGeometry(W + 0.14, H + 0.14, 0.12)), brassM);
    frame.position.y = H / 2 + 0.12;
    frame.castShadow = true;
    box.add(frame);
    const backlight = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture(`rgba(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0},0.5)`)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    backlight.scale.set(W * 2.6, H * 2.2, 1);
    backlight.position.set(0, H / 2 + 0.12, -0.2);
    box.add(backlight);
    if (art || idea) {
      const t = art ? tex(loader.load(art.url)) : tex(idea());
      t.colorSpace = THREE.SRGBColorSpace;
      const picM = mat(new THREE.MeshBasicMaterial({ map: t, color: 0xf4f0e8 }));
      for (const side of [1, -1]) {
        const pic = new THREE.Mesh(geo(new THREE.PlaneGeometry(W, H)), picM);
        pic.position.set(0, H / 2 + 0.12, side * 0.065);
        if (side < 0) pic.rotation.y = Math.PI;
        pic.userData.alwaysDraw = true;
        box.add(pic);
      }
    }
    let prop: THREE.Object3D | null = null;
    const top = 0.12 + H + 0.55;
    if (key === "newton") {
      prop = new THREE.Group();
      const apple = new THREE.Mesh(geo(new THREE.SphereGeometry(0.16, 16, 12)), mat(new THREE.MeshStandardMaterial({ color: 0xd42a20, roughness: 0.35, emissive: 0x3a0604 })));
      apple.scale.y = 0.9;
      const stalk = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6)), darkM);
      stalk.position.y = 0.17;
      const leaf = new THREE.Mesh(geo(new THREE.SphereGeometry(0.05, 8, 6)), mat(new THREE.MeshBasicMaterial({ color: 0x3fa34d })));
      leaf.scale.set(1.4, 0.3, 0.7);
      leaf.position.set(0.05, 0.2, 0);
      prop.add(apple, stalk, leaf);
    } else if (key === "curie") {
      prop = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 12)), mat(new THREE.MeshBasicMaterial({ color: 0x7dffb0 })));
      const g = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(125,255,176,0.85)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
      g.scale.setScalar(1.1);
      prop.add(g);
    } else if (key === "hawking") {
      prop = new THREE.Group();
      prop.add(new THREE.Mesh(geo(new THREE.SphereGeometry(0.17, 16, 12)), mat(new THREE.MeshBasicMaterial({ color: 0x000000 }))));
      const disc = new THREE.Mesh(geo(new THREE.RingGeometry(0.22, 0.46, 40)), mat(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })));
      disc.rotation.x = -Math.PI / 2.4;
      prop.add(disc);
    } else if (key === "faraday") {
      prop = new THREE.Group();
      prop.add(new THREE.Mesh(geo(new THREE.TorusKnotGeometry(0.12, 0.03, 64, 6, 1, 7)), mat(new THREE.MeshStandardMaterial({ color: 0xc8743a, metalness: 0.8, roughness: 0.35, emissive: 0x3a1a08 }))));
      const spark = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(255,225,77,0.8)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
      spark.scale.setScalar(0.7);
      prop.add(spark);
    } else if (key === "noether") {
      // A spinning top: turned round it looks the same, so its spin is saved.
      prop = new THREE.Group();
      const topM = mat(new THREE.MeshStandardMaterial({ color: 0xff8ad8, metalness: 0.5, roughness: 0.3, emissive: 0x3a0e2c }));
      const cone = new THREE.Mesh(geo(new THREE.ConeGeometry(0.2, 0.32, 24)), topM);
      cone.rotation.x = Math.PI;
      const cap = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 24)), topM);
      cap.position.y = 0.18;
      const stem = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8)), brassM);
      stem.position.y = 0.28;
      const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(0.34, 0.012, 6, 48)), mat(new THREE.MeshBasicMaterial({ color: 0xff8ad8, transparent: true, opacity: 0.7 })));
      ring.rotation.x = Math.PI / 2;
      prop.add(cone, cap, stem, ring);
    } else if (key === "rubin") {
      // A spiral galaxy, turning.
      prop = new THREE.Group();
      const gt = tex(
        canvasTex(256, 256, (g) => {
          const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
          grd.addColorStop(0, "rgba(255,240,210,1)");
          grd.addColorStop(0.18, "rgba(200,225,255,0.6)");
          grd.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = grd;
          g.fillRect(0, 0, 256, 256);
          g.fillStyle = "rgba(170,215,255,0.8)";
          for (let arm = 0; arm < 2; arm++)
            for (let i = 0; i < 160; i++) {
              const a = (i / 160) * Math.PI * 3 + arm * Math.PI;
              const r = 10 + i * 0.72;
              g.beginPath();
              g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.2 - i / 110, 0, Math.PI * 2);
              g.fill();
            }
        }),
      );
      const disc = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.9, 0.9)), mat(new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })));
      disc.rotation.x = -Math.PI / 2.6;
      disc.userData.spin = true;
      prop.add(disc);
    } else if (key === "deutsch") {
      // A qubit on its sphere: 0 at the top, 1 at the bottom, everything in between.
      prop = new THREE.Group();
      prop.add(new THREE.Mesh(geo(new THREE.SphereGeometry(0.3, 16, 10)), mat(new THREE.MeshBasicMaterial({ color: 0xb6ff6a, wireframe: true, transparent: true, opacity: 0.45 }))));
      const eq = new THREE.Mesh(geo(new THREE.TorusGeometry(0.3, 0.01, 6, 48)), mat(new THREE.MeshBasicMaterial({ color: 0xb6ff6a })));
      eq.rotation.x = Math.PI / 2;
      prop.add(eq);
      const arrow = new THREE.Group();
      const shaft = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8)), mat(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      shaft.position.y = 0.13;
      const head = new THREE.Mesh(geo(new THREE.ConeGeometry(0.04, 0.08, 12)), mat(new THREE.MeshBasicMaterial({ color: 0xffffff })));
      head.position.y = 0.29;
      arrow.add(shaft, head);
      arrow.rotation.z = 0.7;
      arrow.userData.spin = true;
      const pivot = new THREE.Group();
      pivot.add(arrow);
      pivot.userData.spin = true;
      prop.add(pivot);
    }
    if (prop) {
      prop.position.y = top;
      box.add(prop);
    }
    // Name plaque on the plinth's front.
    const pl = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.0, 0.31)), mat(new THREE.MeshBasicMaterial({ map: tex(label(p.name, p.years, p.color, 512, 160)) })));
    const dx = ATOM[0] - x, dz = ATOM[1] - z, d = Math.hypot(dx, dz);
    pl.rotation.y = Math.atan2(dx, dz);
    pl.userData.alwaysDraw = true;
    add(pl, x + (dx / d) * 0.62, 0.48, z + (dz / d) * 0.62);
    const h = new THREE.Mesh(haloG, mat(new THREE.MeshBasicMaterial({ map: tex(burstTexture(`rgba(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0},0.45)`)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    h.rotation.x = -Math.PI / 2;
    h.scale.setScalar(0.8);
    h.renderOrder = 2;
    add(h, x, 0.07, z);
    stands.push({ p, x, z, prop });
  }

  // ---- West wall: portraits and the blackboard --------------------------------
  const wallX = X0 + T + 0.03;
  const frameM = brassM;
  const portrait = (url: string, z: number, aspect: number, title: string, lines: string[], credit: string, color: string) => {
    const H = 1.9, W = H / aspect;
    const fr = new THREE.Mesh(geo(new THREE.BoxGeometry(0.08, H + 0.22, W + 0.22)), frameM);
    add(fr, wallX + 0.04, 2.05, z);
    const t = tex(loader.load(url));
    t.colorSpace = THREE.SRGBColorSpace;
    const pic = new THREE.Mesh(geo(new THREE.PlaneGeometry(W, H)), mat(new THREE.MeshBasicMaterial({ map: t, color: 0xf2efe8 })));
    pic.rotation.y = Math.PI / 2;
    pic.userData.alwaysDraw = true;
    add(pic, wallX + 0.09, 2.05, z);
    const cap = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.5, 0.64)), mat(new THREE.MeshBasicMaterial({ map: tex(caption(title, lines, credit, color)) })));
    cap.rotation.y = Math.PI / 2;
    cap.userData.alwaysDraw = true;
    add(cap, wallX + 0.06, 0.62, z);
  };
  {
    // A timeline of the big ideas, left of the blackboard.
    const W = 5.6, H = 2.6;
    const t = tex(
      canvasTex(1400, 650, (g) => {
        g.fillStyle = "#11142a";
        g.fillRect(0, 0, 1400, 650);
        g.strokeStyle = "#d8a64a";
        g.lineWidth = 6;
        g.strokeRect(6, 6, 1388, 638);
        g.fillStyle = "#ffffff";
        g.font = "800 46px Georgia, serif";
        g.fillText("Four centuries of big ideas", 40, 72);
        const items: Array<[string, string, string]> = [
          ["1687", "Newton: one gravity for apples and planets", "#ff7a7a"],
          ["1831", "Faraday: moving magnets make electricity", "#ffe14d"],
          ["1898", "Curie: polonium, radium, radioactivity", "#7dffb0"],
          ["1905", "Einstein: E = mc\u00b2, light quanta, relativity", "#7fc4ff"],
          ["1915", "Einstein: gravity is curved spacetime", "#7fc4ff"],
          ["1918", "Noether: every symmetry saves something", "#ff8ad8"],
          ["1948", "Feynman: QED and his little diagrams", "#ffb347"],
          ["1970", "Rubin: galaxies spin too fast, dark matter", "#9fe0ff"],
          ["1974", "Hawking: black holes glow and evaporate", "#c28bff"],
          ["1985", "Deutsch: the universal quantum computer", "#b6ff6a"],
          ["2015", "Gravitational waves heard for the first time", "#ffffff"],
        ];
        g.strokeStyle = "rgba(216,166,74,0.7)";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(60, 110);
        g.lineTo(60, 610);
        g.stroke();
        items.forEach(([yr, text, c], i) => {
          const y = 140 + i * 43;
          g.fillStyle = c;
          g.beginPath();
          g.arc(60, y - 10, 9, 0, Math.PI * 2);
          g.fill();
          g.font = "800 34px ui-monospace, monospace";
          g.fillText(yr, 90, y);
          g.fillStyle = "rgba(255,255,255,0.9)";
          g.font = "500 31px Georgia, serif";
          g.fillText(text, 210, y);
        });
      }),
    );
    const fr = new THREE.Mesh(geo(new THREE.BoxGeometry(0.08, H + 0.16, W + 0.16)), frameM);
    add(fr, wallX + 0.04, 1.95, 72.2);
    const pic = new THREE.Mesh(geo(new THREE.PlaneGeometry(W, H)), mat(new THREE.MeshBasicMaterial({ map: t })));
    pic.rotation.y = Math.PI / 2;
    pic.userData.alwaysDraw = true;
    add(pic, wallX + 0.09, 1.95, 72.2);
  }
  portrait(einsteinPortrait, 86.1, 682 / 512, "Albert Einstein", ["1879 to 1955", "relativity, light quanta"], "Orren Jack Turner, 1947, Library of Congress · public domain", "#7fc4ff");
  {
    const W = 6.2, H = 3.1;
    const fr = new THREE.Mesh(geo(new THREE.BoxGeometry(0.1, H + 0.2, W + 0.2)), mat(new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.7 })));
    add(fr, wallX + 0.05, 1.85, CZ);
    const bb = new THREE.Mesh(geo(new THREE.PlaneGeometry(W, H)), mat(new THREE.MeshBasicMaterial({ map: tex(blackboardTexture()) })));
    bb.rotation.y = Math.PI / 2;
    bb.userData.alwaysDraw = true;
    add(bb, wallX + 0.11, 1.85, CZ);
    const tray = solid(fr.material as THREE.Material, wallX, wallX + 0.3, CZ - W / 2, CZ + W / 2, 0.24, 0.3, false);
    tray.castShadow = false;
  }
  // A slate for the photograph Feynman does not have here: his own words.
  {
    const t = tex(
      canvasTex(512, 640, (g) => {
        g.fillStyle = "#1c1f2e";
        g.fillRect(0, 0, 512, 640);
        g.strokeStyle = "#ffb347";
        g.lineWidth = 8;
        g.strokeRect(10, 10, 492, 620);
        g.fillStyle = "#ffb347";
        g.font = "800 40px Georgia, serif";
        g.fillText("Richard Feynman", 40, 90);
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.font = "500 26px Georgia, serif";
        g.fillText("1918 to 1988", 40, 132);
        g.font = "italic 500 30px Georgia, serif";
        const quote = ["“The first principle", "is that you must not", "fool yourself, and", "you are the easiest", "person to fool.”"];
        quote.forEach((l, i) => g.fillText(l, 40, 230 + i * 46));
        g.font = "500 22px system-ui, sans-serif";
        g.fillStyle = "rgba(255,255,255,0.6)";
        g.fillText("Caltech commencement address, 1974", 40, 500);
        g.fillText("Nobel Prize in Physics, 1965", 40, 540);
      }),
    );
    const fr = new THREE.Mesh(geo(new THREE.BoxGeometry(0.08, 2.1, 1.7)), frameM);
    add(fr, wallX + 0.04, 2.05, 89.5);
    const pic = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.52, 1.9)), mat(new THREE.MeshBasicMaterial({ map: t })));
    pic.rotation.y = Math.PI / 2;
    pic.userData.alwaysDraw = true;
    add(pic, wallX + 0.09, 2.05, 89.5);
  }

  // ---- The gravity well --------------------------------------------------------
  const WELL_R = 2.4, RIM_Y = 1.0;
  const wellDepth = (r: number) => -1.1 / (1 + (r / 0.45) ** 2) + 1.1 / (1 + (WELL_R / 0.45) ** 2);
  {
    const rim = new THREE.Mesh(geo(new THREE.CylinderGeometry(WELL_R + 0.25, WELL_R + 0.4, RIM_Y, 40, 1, true)), darkM);
    add(rim, WELL[0], RIM_Y / 2, WELL[1]);
    const lip = new THREE.Mesh(geo(new THREE.TorusGeometry(WELL_R + 0.25, 0.08, 8, 64)), brassM);
    lip.rotation.x = Math.PI / 2;
    add(lip, WELL[0], RIM_Y, WELL[1]);
    boxes.push({ minX: WELL[0] - WELL_R - 0.3, maxX: WELL[0] + WELL_R + 0.3, minZ: WELL[1] - WELL_R - 0.3, maxZ: WELL[1] + WELL_R + 0.3, base: 0, height: RIM_Y });
    // The curved grid: rings and spokes on the funnel.
    const pts: number[] = [];
    const P = (r: number, a: number) => [Math.cos(a) * r, RIM_Y + wellDepth(r), Math.sin(a) * r];
    for (let i = 1; i <= 12; i++) {
      const r = (i / 12) * WELL_R;
      for (let k = 0; k < 48; k++) pts.push(...P(r, (k / 48) * Math.PI * 2), ...P(r, ((k + 1) / 48) * Math.PI * 2));
    }
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      for (let i = 0; i < 24; i++) pts.push(...P(0.12 + (i / 24) * (WELL_R - 0.12), a), ...P(0.12 + ((i + 1) / 24) * (WELL_R - 0.12), a));
    }
    const gg = geo(new THREE.BufferGeometry());
    gg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    add(new THREE.LineSegments(gg, mat(new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.8 }))), WELL[0], 0, WELL[1]);
    const disc = new THREE.Mesh(geo(new THREE.CircleGeometry(WELL_R + 0.25, 40)), mat(new THREE.MeshBasicMaterial({ color: 0x070914 })));
    disc.rotation.x = -Math.PI / 2;
    add(disc, WELL[0], RIM_Y - 1.08, WELL[1]);
    const sun = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(255,200,90,0.9)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    sun.scale.setScalar(1.3);
    add(sun, WELL[0], RIM_Y + wellDepth(0) + 0.15, WELL[1]);
    const sunCore = new THREE.Mesh(geo(new THREE.SphereGeometry(0.2, 16, 12)), mat(new THREE.MeshBasicMaterial({ color: 0xffd36a })));
    add(sunCore, WELL[0], RIM_Y + wellDepth(0) + 0.15, WELL[1]);
    const pl = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.6, 0.69)), mat(new THREE.MeshBasicMaterial({ map: tex(caption("Gravity well", ["Mass curves space. Marbles roll", "along the curve: that is an orbit."], "E drops a marble", "#7fc4ff")) })));
    pl.rotation.y = -Math.PI / 2 + 0.6;
    pl.userData.alwaysDraw = true;
    add(pl, WELL[0] - 2.2, 1.25, WELL[1] + 2.2);
  }
  const marbleG = geo(new THREE.SphereGeometry(0.11, 12, 10));
  const marbleMats = [0x5ab0ff, 0xff8a5a, 0x9dff7a, 0xff6ad5].map((c) => mat(new THREE.MeshBasicMaterial({ color: c })));
  interface Marble { m: THREE.Mesh; r: number; a: number; fall: number }
  const marbles: Marble[] = [];
  const addMarble = (r: number, a: number, fall: number) => {
    const m = new THREE.Mesh(marbleG, marbleMats[marbles.length % marbleMats.length]);
    group.add(m);
    marbles.push({ m, r, a, fall });
  };
  addMarble(0.8, 0, 0);
  addMarble(1.35, 2, 0);
  addMarble(2.0, 4, 0);

  // ---- The light clocks ----------------------------------------------------------
  // Two clocks side by side. A photon bounces between two mirrors; on the
  // moving clock it has to travel a diagonal, so each tick takes longer.
  const GAMMA = 2; // v = 0.866c
  const clockH = 1.6, clockBase = 0.9;
  const clockScreens: Array<{ tex: THREE.CanvasTexture; ticks: number; drawn: number; title: string }> = [];
  const mirrorG = geo(new THREE.BoxGeometry(0.7, 0.06, 0.7));
  const photonG = geo(new THREE.SphereGeometry(0.07, 10, 8));
  const photonM = mat(new THREE.MeshBasicMaterial({ color: 0xfff27a }));
  const photonGlowM = mat(new THREE.SpriteMaterial({ map: tex(burstTexture("rgba(255,240,120,0.9)")), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const clockParts: Array<{ rig: THREE.Group; photon: THREE.Object3D; trail: THREE.Line; moving: boolean }> = [];
  {
    const benchG = geo(new THREE.BoxGeometry(1.4, clockBase, 5.6));
    add(new THREE.Mesh(benchG, darkM), CLOCKS[0], clockBase / 2, CLOCKS[1] - 0.2);
    boxes.push({ minX: CLOCKS[0] - 0.7, maxX: CLOCKS[0] + 0.7, minZ: CLOCKS[1] - 3, maxZ: CLOCKS[1] + 2.6, base: 0, height: clockBase });
    const rail = solid(brassM, CLOCKS[0] + 0.2, CLOCKS[0] + 0.28, CLOCKS[1] - 2.9, CLOCKS[1] + 2.5, clockBase, clockBase + 0.04, false);
    rail.castShadow = false;
    for (const [i, moving] of [[0, false], [1, true]] as const) {
      const rig = new THREE.Group();
      add(rig, CLOCKS[0] - 0.15 + i * 0.4, clockBase, CLOCKS[1] + (moving ? -1.2 : 1.6));
      const lo = new THREE.Mesh(mirrorG, mat(new THREE.MeshBasicMaterial({ color: 0xcfe6ff })));
      lo.position.y = 0.05;
      const hi = lo.clone();
      hi.position.y = clockH;
      const post = new THREE.Mesh(geo(new THREE.BoxGeometry(0.05, clockH, 0.05)), brassM);
      post.position.set(-0.3, clockH / 2, -0.3);
      rig.add(lo, hi, post);
      const ph = new THREE.Group();
      ph.add(new THREE.Mesh(photonG, photonM));
      const sp = new THREE.Sprite(photonGlowM);
      sp.scale.setScalar(0.5);
      ph.add(sp);
      group.add(ph);
      const tg = geo(new THREE.BufferGeometry());
      tg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(64 * 3), 3));
      const trail = new THREE.Line(tg, mat(new THREE.LineBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.7 })));
      trail.frustumCulled = false;
      group.add(trail);
      clockParts.push({ rig, photon: ph, trail, moving });
      // Its tick counter, on a little screen facing the courtyard.
      const title = moving ? "MOVING at 87% of light" : "AT REST";
      const t = tex(canvasTex(256, 128, () => {}));
      const sc = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.0, 0.5)), mat(new THREE.MeshBasicMaterial({ map: t })));
      sc.rotation.y = -Math.PI / 2;
      sc.userData.alwaysDraw = true;
      add(sc, CLOCKS[0] - 0.72, clockBase - 0.35, CLOCKS[1] + (moving ? -1.2 : 1.6));
      clockScreens.push({ tex: t, ticks: 0, drawn: -1, title });
    }
    const pl = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.25, 0.54)), mat(new THREE.MeshBasicMaterial({ map: tex(caption("Light clocks", ["The moving clock's light has", "further to go, so it ticks slower."], "Einstein, special relativity, 1905", "#7fc4ff")) })));
    pl.rotation.y = -Math.PI / 2;
    pl.userData.alwaysDraw = true;
    add(pl, CLOCKS[0] - 0.72, clockBase + 1.75, CLOCKS[1] + 0.2);
  }
  const drawScreen = (s: (typeof clockScreens)[number]) => {
    const c = s.tex.image as HTMLCanvasElement;
    const g = c.getContext("2d")!;
    g.fillStyle = "#06080f";
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = "#fff27a";
    g.lineWidth = 4;
    g.strokeRect(2, 2, 252, 124);
    g.fillStyle = "#fff27a";
    g.font = "700 20px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText(s.title, 128, 34);
    g.font = "800 56px ui-monospace, monospace";
    g.fillText(String(s.ticks % 1000), 128, 98);
    g.font = "500 15px system-ui, sans-serif";
    g.fillText("ticks", 128, 118);
    s.tex.needsUpdate = true;
    s.drawn = s.ticks;
  };

  // ---- Feynman's bongos ------------------------------------------------------------
  const drums: Array<{ head: THREE.Object3D; hit: number; pitch: number }> = [];
  {
    const shellM = mat(new THREE.MeshStandardMaterial({ color: 0x8a4b22, roughness: 0.5, emissive: 0x24110a }));
    const skinM = mat(new THREE.MeshStandardMaterial({ color: 0xf1e2c2, roughness: 0.8, emissive: 0x3a3226 }));
    const stand = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 8)), darkM);
    add(stand, BONGOS[0], 0.375, BONGOS[1]);
    const bar = new THREE.Mesh(geo(new THREE.BoxGeometry(0.1, 0.06, 0.5)), brassM);
    add(bar, BONGOS[0], 0.76, BONGOS[1]);
    for (const [i, r, pitch] of [[-1, 0.17, 1], [1, 0.21, 0.72]] as const) {
      const shell = new THREE.Mesh(geo(new THREE.CylinderGeometry(r, r * 0.8, 0.32, 20)), shellM);
      add(shell, BONGOS[0], 0.93, BONGOS[1] + i * 0.22);
      const head = new THREE.Mesh(geo(new THREE.CylinderGeometry(r + 0.01, r + 0.01, 0.025, 20)), skinM);
      add(head, BONGOS[0], 1.1, BONGOS[1] + i * 0.22);
      drums.push({ head, hit: 0, pitch });
    }
  }
  let audio: AudioContext | null = null;
  let nextDrum = 0;
  const bongo = () => {
    const d = drums[nextDrum];
    nextDrum = (nextDrum + 1) % drums.length;
    d.hit = 1;
    if (muted()) return;
    try {
      audio ??= new AudioContext();
      const ac = audio;
      if (ac.state === "suspended") void ac.resume();
      const t0 = ac.currentTime;
      const f = 340 * d.pitch;
      const osc = ac.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f * 1.5, t0);
      osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.05);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.6, t0 + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      osc.connect(gain).connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.3);
      // A slap of noise for the skin.
      const n = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.05), ac.sampleRate);
      const ch = n.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length) ** 3;
      const src = ac.createBufferSource();
      src.buffer = n;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2200;
      const ng = ac.createGain();
      ng.gain.value = 0.25;
      src.connect(bp).connect(ng).connect(ac.destination);
      src.start(t0);
    } catch {
      /* no audio, the drum still bounces */
    }
  };

  // ---- Interactive spots ---------------------------------------------------------------
  const spots: Spot[] = [];
  for (const s of stands) spots.push({ x: s.x, z: s.z, r: NEAR, pill: `⚛ ${s.p.name}`, lesson: s.p, act: () => show(s.p, 0) });
  spots.push({ x: EINSTEIN_AT[0] + 1.6, z: EINSTEIN_AT[1], r: 2.2, pill: "⚛ Einstein's lessons", lesson: byKey("einstein"), act: () => show(byKey("einstein"), 0) });
  spots.push({ x: FEYNMAN_AT[0] + 1.6, z: FEYNMAN_AT[1] - 0.6, r: 1.6, pill: "⚛ Feynman's lessons", lesson: byKey("feynman"), act: () => show(byKey("feynman"), 0) });
  spots.push({ x: BONGOS[0] + 0.4, z: BONGOS[1], r: 1.5, pill: "🥁 Play Feynman's bongos", act: bongo });
  spots.push({
    x: WELL[0] - 2.2,
    z: WELL[1] + 2.2,
    r: 2.4,
    pill: "🌀 Drop a marble in the gravity well",
    act: () => {
      if (marbles.length < 10) addMarble(WELL_R - 0.1, Math.random() * Math.PI * 2, 1);
    },
  });
  spots.push({ x: CLOCKS[0] - 1.6, z: CLOCKS[1], r: 2.4, pill: "⏱ How the light clocks work", lesson: EXHIBITS.clocks, act: () => show(EXHIBITS.clocks, 0) });

  // ---- DOM: pill and lesson card ------------------------------------------------------
  const root = document.createElement("div");
  root.dataset.physicsHud = "";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;font-family:system-ui,sans-serif;";
  const pill = document.createElement("button");
  pill.type = "button";
  pill.style.cssText = [
    "position:absolute;left:50%;bottom:31%;transform:translateX(-50%);pointer-events:auto;display:none",
    "padding:10px 18px;border-radius:999px;border:2px solid rgba(127,196,255,0.7);color:#fff;font-size:14px;cursor:pointer",
    "background:rgba(10,14,30,0.7);backdrop-filter:blur(10px);box-shadow:0 0 24px rgba(127,196,255,0.4);max-width:86vw",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
  ].join(";");
  root.appendChild(pill);
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;inset:0;display:none;pointer-events:auto;background:radial-gradient(ellipse at center, rgba(16,22,44,0.95), rgba(4,6,14,0.97));flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;color:#fff;text-align:center";
  const hName = document.createElement("div");
  hName.style.cssText = "font-weight:800;font-size:28px;font-family:Georgia,serif";
  const hTag = document.createElement("div");
  hTag.style.cssText = "opacity:0.7;font-style:italic;font-size:15px;max-width:min(640px,88vw)";
  const lTitle = document.createElement("div");
  lTitle.style.cssText = "font-weight:800;font-size:22px;margin-top:14px";
  const lText = document.createElement("div");
  lText.style.cssText = "max-width:min(640px,88vw);font-size:17px;line-height:1.55;opacity:0.92";
  const count = document.createElement("div");
  count.style.cssText = "font-size:12px;letter-spacing:0.2em;text-transform:uppercase;opacity:0.6;margin-top:10px";
  const btn = (txt: string, css: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.style.cssText = `position:absolute;${css};width:48px;height:48px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.08);color:#fff;font-size:22px;cursor:pointer`;
    return b;
  };
  const closeB = btn("✕", "top:16px;right:16px");
  const prevB = btn("‹", "left:12px;top:50%;transform:translateY(-50%)");
  const nextB = btn("›", "right:12px;top:50%;transform:translateY(-50%)");
  box.append(hName, hTag, lTitle, lText, count, closeB, prevB, nextB);
  root.appendChild(box);
  document.body.appendChild(root);

  let cur: Physicist | null = null;
  let idx = 0;
  function show(p: Physicist, i: number) {
    cur = p;
    idx = ((i % p.lessons.length) + p.lessons.length) % p.lessons.length;
    const l = p.lessons[idx];
    hName.textContent = p.name;
    hName.style.color = p.color;
    hTag.textContent = p.tagline;
    lTitle.textContent = l.title;
    lText.textContent = l.text;
    count.textContent = `⚛ Vibe Science Center · ${idx + 1} of ${p.lessons.length}`;
    box.style.display = "flex";
    pill.style.display = "none";
    pillKey = "";
    if (document.pointerLockElement) document.exitPointerLock();
  }
  const close = () => {
    cur = null;
    box.style.display = "none";
  };
  let nearS: Spot | null = null;
  pill.addEventListener("click", (e) => {
    e.stopPropagation();
    nearS?.act();
  });
  closeB.addEventListener("click", (e) => {
    e.stopPropagation();
    close();
  });
  prevB.addEventListener("click", (e) => {
    e.stopPropagation();
    if (cur) show(cur, idx - 1);
  });
  nextB.addEventListener("click", (e) => {
    e.stopPropagation();
    if (cur) show(cur, idx + 1);
  });
  box.addEventListener("click", (e) => {
    if (e.target === box) close();
  });
  for (const ev of ["pointerdown", "mousedown", "touchstart", "wheel"] as const) {
    box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  const onKey = (e: KeyboardEvent) => {
    if (cur) {
      if (e.code === "Escape" || (e.code === "KeyE" && !e.repeat)) close();
      else if (e.code === "ArrowLeft" || e.code === "KeyA") show(cur, idx - 1);
      else if (e.code === "ArrowRight" || e.code === "KeyD") show(cur, idx + 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.code === "KeyE" && nearS && (!e.repeat || !nearS.lesson)) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.repeat) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      nearS.act();
    }
  };
  window.addEventListener("keydown", onKey, true);

  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  let pillKey = "";
  let t = 0;
  const trailPts = clockParts.map(() => [] as THREE.Vector3[]);
  const V = new THREE.Vector3();
  return {
    group,
    boxes,
    entrance: new THREE.Vector3(X1 - 2.5, 0, CZ),
    near: () => nearS?.lesson ?? null,
    open(key) {
      const p = key ? PHYSICISTS.find((q) => q.key === key) : nearS?.lesson;
      if (p) show(p, 0);
    },
    close,
    isOpen: () => cur !== null,
    update(dt, player) {
      const far = Math.hypot(player.x - CX, player.z - CZ);
      group.visible = far < 160;
      if (far > 120) {
        if (nearS) {
          nearS = null;
          pill.style.display = "none";
          pillKey = "";
        }
        return;
      }
      t += dt;
      // Atom.
      atom.rotation.y = t * 0.35;
      atom.position.y = 4.1 + Math.sin(t * 0.8) * 0.12;
      for (const e of electrons) {
        const a = t * e.speed + e.phase;
        e.el.position.set(Math.cos(a) * 2.1, Math.sin(a) * 2.1, 0);
      }
      // Statues' props.
      for (const s of stands) {
        if (!s.prop) continue;
        if (s.p.key === "hawking") s.prop.rotation.y = t * 1.6;
        else if (s.p.key === "noether") s.prop.rotation.y = t * 5;
        else if (s.p.key === "rubin") s.prop.children[0].rotation.z = t * 0.5;
        else if (s.p.key === "deutsch") {
          const pivot = s.prop.children[2];
          pivot.rotation.y = t * 1.1;
          pivot.children[0].rotation.z = 0.7 + Math.sin(t * 0.7) * 0.6;
        }
      }
      // Gravity well: Kepler-ish orbits; dropped marbles spiral in and vanish.
      for (let i = marbles.length - 1; i >= 0; i--) {
        const m = marbles[i];
        const w = 1.4 / Math.pow(Math.max(0.25, m.r), 1.5);
        m.a += w * dt;
        if (m.fall) {
          m.r -= dt * (0.16 + (WELL_R - m.r) * 0.12);
          if (m.r < 0.2) {
            group.remove(m.m);
            marbles.splice(i, 1);
            continue;
          }
        }
        m.m.position.set(WELL[0] + Math.cos(m.a) * m.r, RIM_Y + wellDepth(m.r) + 0.1, WELL[1] + Math.sin(m.a) * m.r);
      }
      // Light clocks. One photon trip up or down is half a tick.
      const period = 1.4;
      clockParts.forEach((c, i) => {
        const T = c.moving ? period * GAMMA : period;
        const phase = (t / T) % 2;
        const up = phase < 1 ? phase : 2 - phase;
        if (c.moving) c.rig.position.z = CLOCKS[1] - 1.2 + Math.sin(t * 0.5) * 1.15;
        V.set(c.rig.position.x, c.rig.position.y + 0.1 + up * (clockH - 0.15), c.rig.position.z);
        c.photon.position.copy(V);
        const pts = trailPts[i];
        pts.push(V.clone());
        if (pts.length > 64) pts.shift();
        const attr = c.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let k = 0; k < 64; k++) {
          const p = pts[Math.max(0, pts.length - 64 + k)] ?? V;
          attr.setXYZ(k, p.x, p.y, p.z);
        }
        attr.needsUpdate = true;
        const s = clockScreens[i];
        s.ticks = Math.floor(t / (T * 2));
        if (s.ticks !== s.drawn) drawScreen(s);
      });
      // Bongos.
      for (const d of drums) {
        d.hit = Math.max(0, d.hit - dt * 6);
        d.head.scale.y = 1 + d.hit * 3;
      }
      // Who is near.
      let best: Spot | null = null;
      let bd = Infinity;
      for (const s of spots) {
        const d = Math.hypot(player.x - s.x, player.z - s.z);
        if (d < s.r && d < bd) {
          bd = d;
          best = s;
        }
      }
      nearS = best;
      const k = best && !cur ? best.pill : "";
      if (k !== pillKey) {
        pillKey = k;
        if (best && !cur) {
          pill.textContent = `${best.pill}${touch ? " · tap" : " · E"}`;
          pill.style.display = "block";
        } else pill.style.display = "none";
      }
    },
    dispose() {
      window.removeEventListener("keydown", onKey, true);
      root.remove();
      void audio?.close();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((x) => x.dispose());
    },
  };
}
