/**
 * The Vibe Cinema: a picture house on Vibe City's south-east corner block
 * (cell 8,8), next door to the Vibe Bowl.
 *
 * Walk in through the marquee on the west side (facing the town), past the
 * concession stand, through either side door into the auditorium, and the
 * film is on the big screen with its sound. Eight stepped rows of red seats
 * rise toward the back; climb a few rows and press E (or tap the pill) to
 * take a seat, which hands the camera to a seat's-eye view of the screen.
 * Walk off to stand up.
 *
 * The programme (`films.ts`) runs on the wall clock, back to back with a
 * short intermission card between films, so everybody in the room is
 * watching the same moment. Adding a film is one entry there.
 *
 * Like the arcade: no real lights. The screen is an unlit surface, every
 * glow an additive quad, so the city's materials never recompile. One video
 * element, created when you first come near, playing only while you are
 * inside the building.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { FILMS, LIBRARY, reelAt, showingAt, type Film, type Showing } from "./films";

export { FILMS, LIBRARY, SHELVES, type Film, type Shelf } from "./films";

/** Cell (8,8) of the 9×9 district: world (160, 160). */
export const CINEMA_AT: [number, number] = [160, 160];
export const CINEMA_RESERVE = { gx: 8, gz: 8, ground: "pave" as const, trees: false };

const CX = CINEMA_AT[0];
const CZ = CINEMA_AT[1];
const HX = 13;
const HZ = 13;
const H = 12;
const T = 0.4;
const DOOR = 2.2; // half width
const DOOR_H = 4.2;
const X0 = CX - HX;
const X1 = CX + HX;
const Z0 = CZ - HZ;
const Z1 = CZ + HZ;
/** The wall between the lobby and the auditorium. */
const LX = X0 + 9;
/** Side aisles, at floor level, either side of the seats. */
const AISLE = 2.6;
const ARCH_H = 3.6;
const ROWS = 8;
const RISE = 0.32;
const DEPTH = 1.2;
/** Front edge of the front row. */
const FRONT_X = 166.2;
const SEAT_Z0 = Z0 + T + AISLE;
const SEAT_Z1 = Z1 - T - AISLE;
/** The screen, on the inside of the east wall. */
const SCREEN_X = X1 - T - 0.08;
const SCREEN_W = 16;
const SCREEN_H = 9;
const SCREEN_Y = 6.1;
/** The best seat in the house, where the seated camera sits. */
const BEST_X = 160.6;
const BEST_Y = 4.2;
/** How near before the projector is threaded (the video starts loading). */
const WAKE_DIST = 60;

export interface CinemaUi {
  inside: boolean;
  inAuditorium: boolean;
  seated: boolean;
  canSit: boolean;
  title: string;
  blurb: string;
  at: number;
  runtime: number;
  intermission: boolean;
  next: string;
  nextIn: number;
  /** The browser refused sound until a tap. */
  needsTap: boolean;
  /** The film on screen, by key. */
  key: string;
  /** True while a film you picked from the library is playing (just for you). */
  picked: boolean;
}

export interface Cinema {
  group: THREE.Group;
  boxes: WorldBox[];
  /** Just inside the door, for "take me to the cinema". */
  entrance: THREE.Vector3;
  /** Halfway up the seats, facing the screen, for /city?spawn=cinema. */
  spawn: THREE.Vector3;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  inAuditorium(p: THREE.Vector3): boolean;
  /** Sit where you stand (in the auditorium), or stand back up. */
  toggleSeat(p: THREE.Vector3): void;
  /** While seated, the seat's-eye view of the screen; otherwise null. */
  cameraShot(aspect?: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  /**
   * Play a film from the library from the top, on this screen only (the
   * programme is the shared wall clock; a pick is a private screening). Null
   * goes back to the programme, which a pick also does when it ends.
   */
  pick(key: string | null): void;
  /** Turn the sound on from a click, for browsers that blocked it. */
  unmute(): void;
  ui(): CinemaUi;
  /** The projector's state, for scripts. */
  debug(): { src: string; paused: boolean; time: number; ready: number; muted: boolean; onScreen: "film" | "card" } | null;
  update(dt: number, player: THREE.Vector3, muted: boolean): void;
  dispose(): void;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function fitText(x: CanvasRenderingContext2D, text: string, weight: string, size: number, maxW: number) {
  x.font = `${weight} ${size}px system-ui, sans-serif`;
  while (size > 10 && x.measureText(text).width > maxW) {
    size -= 2;
    x.font = `${weight} ${size}px system-ui, sans-serif`;
  }
}

/** A neon word on the dark facade. */
function neonTex(text: string, color: string, w = 1024, h = 256): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#1a0509";
    x.fillRect(0, 0, w, h);
    fitText(x, text, "900", Math.round(h * 0.62), w * 0.9);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = color;
    for (const blur of [h * 0.35, h * 0.16, h * 0.05]) {
      x.shadowBlur = blur;
      x.strokeStyle = color;
      x.lineWidth = h * 0.05;
      x.strokeText(text, w / 2, h / 2 + h * 0.03);
    }
    x.shadowBlur = h * 0.04;
    x.fillStyle = "#fff6e0";
    x.fillText(text, w / 2, h / 2 + h * 0.03);
  });
}

/** The vertical blade sign: one letter per cell. */
function bladeTex(word: string): THREE.CanvasTexture {
  const w = 160;
  const h = 160 * word.length;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#2a070d";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#ffcf5a";
    x.lineWidth = 8;
    x.strokeRect(6, 6, w - 12, h - 12);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "900 118px system-ui, sans-serif";
    for (let i = 0; i < word.length; i++) {
      x.shadowColor = "#ff4a3a";
      x.shadowBlur = 26;
      x.fillStyle = "#fff1c4";
      x.fillText(word[i], w / 2, 160 * i + 86);
    }
  });
}

/** The marquee's letter board: black letters on a lit white board. */
function marqueeTex(films: Film[]): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  return canvasTex(w, h, (x) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#fffaf0");
    g.addColorStop(1, "#f1e6cf");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#c8a24a";
    x.lineWidth = 3;
    for (let y = 70; y < h; y += 62) {
      x.beginPath(); x.moveTo(20, y); x.lineTo(w - 20, y); x.stroke();
    }
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#b3122a";
    x.font = "900 44px system-ui, sans-serif";
    x.fillText("NOW SHOWING", w / 2, 38);
    x.fillStyle = "#111111";
    const lines = films.slice(0, 3).map((f) => f.title.toUpperCase());
    lines.forEach((line, i) => {
      fitText(x, line, "800", lines.length === 1 ? 92 : 52, w * 0.9);
      x.fillText(line, w / 2, lines.length === 1 ? 160 : 102 + i * 62);
    });
  });
}

/** What the screen shows when no film is rolling: the next title, over its poster. */
function drawCard(x: CanvasRenderingContext2D, w: number, h: number, poster: HTMLImageElement | null, top: string, title: string, bottom: string) {
  x.fillStyle = "#0b0608";
  x.fillRect(0, 0, w, h);
  if (poster && poster.complete && poster.naturalWidth) {
    x.globalAlpha = 0.35;
    x.drawImage(poster, 0, 0, w, h);
    x.globalAlpha = 1;
  }
  const v = x.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.75)");
  x.fillStyle = v;
  x.fillRect(0, 0, w, h);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#ffcf5a";
  x.font = "700 34px system-ui, sans-serif";
  x.fillText(top, w / 2, h * 0.3);
  x.fillStyle = "#ffffff";
  fitText(x, title, "900", 84, w * 0.86);
  x.shadowColor = "#000";
  x.shadowBlur = 18;
  x.fillText(title, w / 2, h * 0.5);
  x.shadowBlur = 0;
  x.fillStyle = "#e8d9c4";
  x.font = "600 30px system-ui, sans-serif";
  x.fillText(bottom, w / 2, h * 0.7);
}

const mmss = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function buildCinema(opts: { lowDetail?: boolean; films?: Film[]; library?: Film[] } = {}): Cinema {
  const low = !!opts.lowDetail;
  const films = opts.films ?? FILMS;
  const library = opts.library ?? (opts.films ? films : LIBRARY);
  const group = new THREE.Group();
  group.name = "vibe-cinema";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const tex = <X extends THREE.Texture>(t: X) => (texs.push(t), t);

  const solid = (
    m: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number,
    collide = true,
  ) => {
    const geo = new THREE.BoxGeometry(maxX - minX, top - base, maxZ - minZ);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set((minX + maxX) / 2, (base + top) / 2, (minZ + maxZ) / 2);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) boxes.push({ minX, maxX, minZ, maxZ, base, height: top });
    return mesh;
  };
  const plane = (m: THREE.Material, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const geo = new THREE.PlaneGeometry(w, h);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  };
  const flat = (m: THREE.Material, w: number, d: number, x: number, y: number, z: number) => {
    const mesh = plane(m, w, d, x, y, z, 0);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  };

  const blob = tex(canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  }));
  const halo = (color: THREE.ColorRepresentation, w: number, h: number, x: number, y: number, z: number, yaw: number, opacity = 0.3) => {
    const m = plane(
      mat(new THREE.MeshBasicMaterial({ color, map: blob, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
      w, h, x, y, z, yaw,
    );
    m.renderOrder = 2;
    return m;
  };

  // ---- Materials -----------------------------------------------------------
  const brick = mat(new THREE.MeshStandardMaterial({ color: 0x6a1a24, roughness: 0.8 }));
  const trim = mat(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.7 }));
  const roofM = mat(new THREE.MeshStandardMaterial({ color: 0x2a2224, roughness: 0.9 }));
  const inner = mat(new THREE.MeshStandardMaterial({ color: 0x2a0d14, roughness: 0.9, emissive: 0x12040a }));
  const black = mat(new THREE.MeshStandardMaterial({ color: 0x0c0a0c, roughness: 0.8 }));
  const velvet = mat(new THREE.MeshStandardMaterial({ color: 0x9a1020, roughness: 0.95, emissive: 0x2a0308 }));
  const seatM = mat(new THREE.MeshStandardMaterial({ color: 0xb3162a, roughness: 0.8, emissive: 0x2a0408 }));
  const tierM = mat(new THREE.MeshStandardMaterial({ color: 0x1e0e14, roughness: 0.95, emissive: 0x08020a }));
  const carpetTex = tex(canvasTex(256, 256, (x) => {
    x.fillStyle = "#4a0d18";
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = "#c9a24a";
    x.globalAlpha = 0.55;
    x.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * 64 + 32;
      const cy = j * 64 + 32;
      x.beginPath();
      x.moveTo(cx, cy - 18); x.lineTo(cx + 18, cy); x.lineTo(cx, cy + 18); x.lineTo(cx - 18, cy); x.closePath();
      x.stroke();
    }
  }));
  carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
  carpetTex.repeat.set(5, 5);
  const carpet = mat(new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 1, emissive: 0x1a0408 }));
  const stepLight = mat(new THREE.MeshBasicMaterial({ color: 0xffc46a }));
  const bulbOn = mat(new THREE.MeshBasicMaterial({ color: 0xfff1b0 }));
  const bulbOff = mat(new THREE.MeshBasicMaterial({ color: 0x6d4a2a }));

  // ---- The shell -----------------------------------------------------------
  // West wall, with the doors in the middle.
  solid(brick, X0, X0 + T, Z0, CZ - DOOR, 0, H);
  solid(brick, X0, X0 + T, CZ + DOOR, Z1, 0, H);
  solid(brick, X0, X0 + T, CZ - DOOR, CZ + DOOR, DOOR_H, H);
  // North, south, east.
  solid(brick, X0, X1, Z0, Z0 + T, 0, H);
  solid(brick, X0, X1, Z1 - T, Z1, 0, H);
  solid(brick, X1 - T, X1, Z0, Z1, 0, H);
  // A gold cornice, and the roof.
  solid(trim, X0 - 0.15, X1 + 0.15, Z0 - 0.15, Z1 + 0.15, H, H + 0.25, false);
  solid(roofM, X0, X1, Z0, Z1, H + 0.25, H + 0.55);
  // Inside faces, so the room reads dark velvet rather than brick.
  plane(inner, Z1 - Z0 - 2 * T, H, X0 + T + 0.01, H / 2, CZ, Math.PI / 2).material = inner;
  plane(inner, X1 - X0 - 2 * T, H, CX, H / 2, Z0 + T + 0.01, 0);
  plane(inner, X1 - X0 - 2 * T, H, CX, H / 2, Z1 - T - 0.01, Math.PI);
  // Ceiling, facing down.
  {
    const c = plane(black, X1 - X0 - 2 * T, Z1 - Z0 - 2 * T, CX, H - 0.01, CZ, 0);
    c.rotation.x = Math.PI / 2;
  }
  // Carpet everywhere inside.
  // Lifted clear of the block's paving, which otherwise shows through.
  carpet.polygonOffset = true;
  carpet.polygonOffsetFactor = -4;
  carpet.polygonOffsetUnits = -8;
  flat(carpet, X1 - X0 - 2 * T, Z1 - Z0 - 2 * T, CX, 0.09, CZ);

  // The wall between lobby and auditorium, with an arch at each aisle.
  {
    const a0 = Z0 + T + AISLE;
    const a1 = Z1 - T - AISLE;
    solid(inner, LX, LX + T, a0, a1, 0, H);
    solid(inner, LX, LX + T, Z0 + T, a0, ARCH_H, H);
    solid(inner, LX, LX + T, a1, Z1 - T, ARCH_H, H);
    // Gold arch trim, and an EXIT-style glow over each.
    for (const [z0, z1] of [[Z0 + T, a0], [a1, Z1 - T]] as const) {
      solid(trim, LX - 0.06, LX + T + 0.06, z0, z1, ARCH_H - 0.12, ARCH_H, false);
      halo("#ffb04a", (z1 - z0) * 1.4, 1.2, LX - 0.08, ARCH_H + 0.3, (z0 + z1) / 2, -Math.PI / 2, 0.25);
    }
  }

  // ---- The auditorium: stepped rows of seats ------------------------------
  {
    const seatGeos: THREE.BufferGeometry[] = [];
    const cushion = new THREE.BoxGeometry(0.5, 0.12, 0.52);
    cushion.translate(0.02, 0.44, 0);
    const back = new THREE.BoxGeometry(0.12, 0.62, 0.52);
    back.translate(-0.24, 0.72, 0);
    const legs = new THREE.BoxGeometry(0.3, 0.38, 0.06);
    legs.translate(0, 0.19, 0.24);
    seatGeos.push(cushion, back, legs);
    const seatGeo = mergeGeometries(seatGeos)!;
    seatGeos.forEach((g) => g.dispose());
    geos.push(seatGeo);
    const pitch = 0.62;
    const perRow = Math.floor((SEAT_Z1 - SEAT_Z0 - 0.3) / pitch);
    const seats = new THREE.InstancedMesh(seatGeo, seatM, perRow * ROWS);
    seats.castShadow = false;
    seats.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (let k = 0; k < ROWS; k++) {
      const xMax = FRONT_X - DEPTH * k;
      const xMin = k === ROWS - 1 ? LX + T : FRONT_X - DEPTH * (k + 1);
      const top = RISE * (k + 1);
      solid(tierM, xMin, xMax, SEAT_Z0, SEAT_Z1, 0, top);
      // A warm strip on each step's nose, the aisle lights.
      solid(stepLight, xMax - 0.03, xMax + 0.01, SEAT_Z0, SEAT_Z0 + 0.25, top - 0.06, top - 0.02, false);
      solid(stepLight, xMax - 0.03, xMax + 0.01, SEAT_Z1 - 0.25, SEAT_Z1, top - 0.06, top - 0.02, false);
      const sx = FRONT_X - DEPTH * k - DEPTH * 0.55;
      for (let i = 0; i < perRow; i++) {
        const z = SEAT_Z0 + 0.15 + pitch / 2 + i * pitch;
        m4.makeTranslation(sx, top, z);
        seats.setMatrixAt(n++, m4);
      }
    }
    seats.count = n;
    seats.instanceMatrix.needsUpdate = true;
    group.add(seats);
  }

  // ---- The screen ----------------------------------------------------------
  const cardCanvas = document.createElement("canvas");
  cardCanvas.width = 1024;
  cardCanvas.height = 576;
  const cardCtx = cardCanvas.getContext("2d")!;
  const cardTex = tex(new THREE.CanvasTexture(cardCanvas));
  cardTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = mat(new THREE.MeshBasicMaterial({ map: cardTex, toneMapped: false }));
  plane(screenMat, SCREEN_W, SCREEN_H, SCREEN_X, SCREEN_Y, CZ, -Math.PI / 2);
  // Black masking round it, and a red velvet curtain either side.
  solid(black, SCREEN_X, X1 - T, CZ - SCREEN_W / 2 - 0.5, CZ + SCREEN_W / 2 + 0.5, SCREEN_Y - SCREEN_H / 2 - 0.4, SCREEN_Y - SCREEN_H / 2 - 0.02, false);
  solid(black, SCREEN_X, X1 - T, CZ - SCREEN_W / 2 - 0.5, CZ + SCREEN_W / 2 + 0.5, SCREEN_Y + SCREEN_H / 2 + 0.02, Math.min(H, SCREEN_Y + SCREEN_H / 2 + 0.4), false);
  for (const side of [-1, 1]) {
    const z = CZ + side * (SCREEN_W / 2 + 1.6);
    solid(velvet, X1 - T - 0.9, X1 - T, z - 1.3, z + 1.3, 0, H - 0.2, false);
  }
  // Velvet pelmet across the top.
  solid(velvet, X1 - T - 1.0, X1 - T, Z0 + T, Z1 - T, H - 0.8, H, false);
  // A low stage in front of the screen.
  solid(black, X1 - T - 3, X1 - T, SEAT_Z0, SEAT_Z1, 0, 0.5);
  solid(trim, X1 - T - 3.04, X1 - T - 2.98, SEAT_Z0, SEAT_Z1, 0.44, 0.5, false);
  // The screen's light thrown back across the room.
  const spill = halo("#9ec4ff", 18, 12, X1 - T - 6, 0.08, CZ, 0, 0.0);
  spill.rotation.set(-Math.PI / 2, 0, 0);
  const spillMat = spill.material as THREE.MeshBasicMaterial;
  // The projector port at the back.
  {
    halo("#e8f0ff", 1.2, 1.2, LX + T + 0.02, H - 1.4, CZ, Math.PI / 2, 0.8);
  }
  // Sconces down the side walls.
  for (const x of [158, 163, 168]) {
    halo("#ff9a4a", 1.8, 2.4, x, 6.5, Z0 + T + 0.03, 0, 0.3);
    halo("#ff9a4a", 1.8, 2.4, x, 6.5, Z1 - T - 0.03, Math.PI, 0.3);
  }

  // ---- The lobby -----------------------------------------------------------
  const posterLoader = new THREE.TextureLoader();
  const posterMats: THREE.MeshBasicMaterial[] = [];
  const posterFrame = (x: number, y: number, z: number, yaw: number, film: Film, w = 3.2) => {
    const h = (w * 9) / 16;
    const m = mat(new THREE.MeshBasicMaterial({ color: 0x333333, toneMapped: false }));
    posterMats.push(m);
    const p = plane(m, w, h, x, y, z, yaw);
    p.userData.poster = film.poster;
    // Gold frame behind it.
    const f = plane(trim, w + 0.3, h + 0.3, x, y, z, yaw);
    f.position.add(new THREE.Vector3(-Math.sin(yaw) * 0.02, 0, -Math.cos(yaw) * 0.02));
    halo("#ffe0a0", w + 1.6, h + 1.4, x + Math.sin(yaw) * 0.04, y, z + Math.cos(yaw) * 0.04, yaw, 0.12);
    return p;
  };
  const posters: THREE.Mesh[] = [];
  {
    // Lobby side of the partition: NOW SHOWING over the main poster.
    posters.push(posterFrame(LX - 0.03, 2.9, CZ, -Math.PI / 2, films[0], 4.2));
    const ns = mat(new THREE.MeshBasicMaterial({ map: tex(neonTex("NOW SHOWING", "#ffcf5a", 1024, 160)), toneMapped: false }));
    plane(ns, 4.4, 0.7, LX - 0.03, 4.75, CZ, -Math.PI / 2);
    // South wall of the lobby: the rest of the programme (or the same one again).
    for (let i = 0; i < 2; i++) {
      posters.push(posterFrame(X0 + 2.6 + i * 3.9, 2.7, Z1 - T - 0.03, Math.PI, films[(i + 1) % films.length], 3.0));
    }
    // Concession stand along the north wall.
    solid(black, X0 + 1.5, X0 + 7.5, Z0 + T, Z0 + T + 1.3, 0, 1.05);
    solid(trim, X0 + 1.45, X0 + 7.55, Z0 + T + 1.25, Z0 + T + 1.35, 0, 1.08, false);
    solid(velvet, X0 + 1.5, X0 + 7.5, Z0 + T + 1.29, Z0 + T + 1.31, 0.1, 0.95, false);
    // Popcorn machine: a lit glass box full of yellow.
    solid(mat(new THREE.MeshBasicMaterial({ color: 0xffd65a })), X0 + 2.0, X0 + 2.9, Z0 + T + 0.2, Z0 + T + 1.0, 1.05, 1.95, false);
    solid(velvet, X0 + 1.95, X0 + 2.95, Z0 + T + 0.15, Z0 + T + 1.05, 1.95, 2.15, false);
    halo("#ffd65a", 2.2, 2.2, X0 + 2.45, 1.5, Z0 + T + 1.1, 0, 0.35);
    // Soda fountain.
    solid(mat(new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.25, metalness: 0.9 })), X0 + 5.6, X0 + 6.8, Z0 + T + 0.2, Z0 + T + 0.8, 1.05, 1.75, false);
    // Menu board over it.
    const menu = mat(new THREE.MeshBasicMaterial({ map: tex(neonTex("POPCORN · SODA · CANDY", "#ff5a4a", 1024, 160)), toneMapped: false }));
    plane(menu, 5.6, 0.88, X0 + 4.5, 3.4, Z0 + T + 0.03, 0);
    // Lobby chandelier glow.
    halo("#ffe6b0", 5, 5, X0 + 4.5, H - 0.3, CZ, 0, 0.35).rotation.set(Math.PI / 2, 0, 0);
  }
  for (const p of posters) {
    const url = p.userData.poster as string;
    posterLoader.load(url, (t) => {
      texs.push(t);
      t.colorSpace = THREE.SRGBColorSpace;
      const m = p.material as THREE.MeshBasicMaterial;
      m.map = t;
      m.color.set(0xffffff);
      m.needsUpdate = true;
    });
  }

  // ---- The front: marquee, blade sign, bulbs --------------------------------
  const bulbs: THREE.Mesh[] = [];
  {
    // Marquee canopy over the doors.
    const mx0 = X0 - 3.2;
    const mz0 = CZ - 6.5;
    const mz1 = CZ + 6.5;
    solid(brick, mx0, X0, mz0, mz1, DOOR_H + 0.3, DOOR_H + 2.5, false);
    solid(trim, mx0 - 0.05, X0, mz0 - 0.05, mz1 + 0.05, DOOR_H + 0.22, DOOR_H + 0.32, false);
    solid(trim, mx0 - 0.05, X0, mz0 - 0.05, mz1 + 0.05, DOOR_H + 2.5, DOOR_H + 2.6, false);
    const board = mat(new THREE.MeshBasicMaterial({ map: tex(marqueeTex(films)), toneMapped: false }));
    plane(board, 12.2, 1.9, mx0 - 0.03, DOOR_H + 1.4, CZ, -Math.PI / 2);
    plane(board, 2.9, 1.9, X0 - 1.6, DOOR_H + 1.4, mz0 - 0.03, Math.PI);
    plane(board, 2.9, 1.9, X0 - 1.6, DOOR_H + 1.4, mz1 + 0.03, 0);
    const bulbGeo = new THREE.SphereGeometry(0.08, 8, 6);
    geos.push(bulbGeo);
    const n = low ? 18 : 30;
    for (let i = 0; i < n; i++) {
      const z = mz0 + 0.3 + ((mz1 - mz0 - 0.6) * i) / (n - 1);
      for (const y of [DOOR_H + 0.18, DOOR_H + 2.66]) {
        const b = new THREE.Mesh(bulbGeo, bulbOn);
        b.position.set(mx0 - 0.1, y, z);
        group.add(b);
        bulbs.push(b);
      }
    }
    // The canopy's light on the pavement.
    halo("#ffd9a0", 4, 13, X0 - 1.8, 0.08, CZ, 0, 0.18).rotation.set(-Math.PI / 2, 0, 0);
    // VIBE CINEMA across the top of the facade.
    const signM = mat(new THREE.MeshBasicMaterial({ map: tex(neonTex("VIBE CINEMA", "#ff4a3a")), toneMapped: false }));
    plane(signM, 14, 3.5, X0 - 0.06, H - 2.6, CZ, -Math.PI / 2);
    halo("#ff4a3a", 18, 6, X0 - 0.1, H - 2.6, CZ, -Math.PI / 2, 0.18);
    // A vertical blade sign on the north-west corner, read from both streets.
    const blade = mat(new THREE.MeshBasicMaterial({ map: tex(bladeTex("CINEMA")), toneMapped: false }));
    const bx = X0 - 1.6;
    const bz = Z0 + 1.2;
    solid(trim, bx - 1.25, bx + 1.25, bz - 0.14, bz + 0.14, 4.6, H + 2.2, false);
    plane(blade, 2.2, 8.1, bx, 4.75 + (H + 2.05 - 4.75) / 2, bz - 0.15, Math.PI);
    plane(blade, 2.2, 8.1, bx, 4.75 + (H + 2.05 - 4.75) / 2, bz + 0.15, 0);
    halo("#ff4a3a", 5, 10, bx, 8.5, bz - 0.2, Math.PI, 0.16);
    halo("#ff4a3a", 5, 10, bx, 8.5, bz + 0.2, 0, 0.16);
    // Lightbox posters either side of the doors.
    for (const side of [-1, 1]) {
      const p = posterFrame(X0 - 0.05, 2.4, CZ + side * 4.6, -Math.PI / 2, films[side < 0 ? 0 : (1 % films.length)], 2.6);
      posterLoader.load(p.userData.poster as string, (t) => {
        texs.push(t);
        t.colorSpace = THREE.SRGBColorSpace;
        const m = p.material as THREE.MeshBasicMaterial;
        m.map = t;
        m.color.set(0xffffff);
        m.needsUpdate = true;
      });
    }
    // Door frame and a red carpet out to the kerb.
    solid(trim, X0 - 0.1, X0 + T + 0.1, CZ - DOOR - 0.14, CZ - DOOR, 0, DOOR_H, false);
    solid(trim, X0 - 0.1, X0 + T + 0.1, CZ + DOOR, CZ + DOOR + 0.14, 0, DOOR_H, false);
    solid(trim, X0 - 0.1, X0 + T + 0.1, CZ - DOOR - 0.14, CZ + DOOR + 0.14, DOOR_H, DOOR_H + 0.14, false);
    solid(velvet, X0 - 3.5, X0, CZ - 1.5, CZ + 1.5, 0, 0.04, false);
    // Velvet rope posts.
    const post = mat(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.8 }));
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      solid(post, X0 - 3.3 + i * 1.4, X0 - 3.1 + i * 1.4, CZ + side * 2.0 - 0.1, CZ + side * 2.0 + 0.1, 0, 1.0, false);
    }
  }

  // ---- The projector -------------------------------------------------------
  let video: HTMLVideoElement | null = null;
  let videoTex: THREE.VideoTexture | null = null;
  let loadedSrc = "";
  let needsTap = false;
  let mutedNow = false;
  const posterImgs = new Map<string, HTMLImageElement>();
  const posterImg = (f: { key: string; poster: string }) => {
    let img = posterImgs.get(f.key);
    if (!img) {
      img = new Image();
      img.src = f.poster;
      img.onload = () => { lastCard = ""; };
      posterImgs.set(f.key, img);
    }
    return img;
  };
  let lastCard = "";
  const showCard = (top: string, title: string, bottom: string, poster: HTMLImageElement | null) => {
    const key = `${top}|${title}|${bottom}`;
    if (key !== lastCard) {
      lastCard = key;
      drawCard(cardCtx, cardCanvas.width, cardCanvas.height, poster, top, title, bottom);
      cardTex.needsUpdate = true;
    }
    if (screenMat.map !== cardTex) {
      screenMat.map = cardTex;
      screenMat.needsUpdate = true;
    }
  };
  const thread = (src: string) => {
    if (!video) {
      video = document.createElement("video");
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.preload = "auto";
      video.crossOrigin = "anonymous";
      video.addEventListener("loadeddata", () => {
        if (!video) return;
        if (!videoTex) {
          videoTex = tex(new THREE.VideoTexture(video));
          videoTex.colorSpace = THREE.SRGBColorSpace;
        }
      });
    }
    if (loadedSrc !== src) {
      loadedSrc = src;
      video.src = src;
      video.load();
    }
  };
  const tryPlay = () => {
    const v = video;
    if (!v || !v.paused) return;
    v.play().catch((e: unknown) => {
      // No sound without a gesture: play silently and offer a tap. Any other
      // rejection (a pause() landing first, say) is not about sound.
      if ((e as { name?: string } | null)?.name !== "NotAllowedError") return;
      if (!v.muted) {
        v.muted = true;
        needsTap = true;
        void v.play().catch(() => undefined);
      }
    });
  };

  let seated = false;
  const seatAt = new THREE.Vector3();
  let showing: Showing = showingAt(Date.now() / 1000, films);
  let picked: { film: Film; start: number } | null = null;
  const nowShowing = (): Showing => {
    if (picked) {
      const at = Date.now() / 1000 - picked.start;
      if (at < picked.film.runtime + 1) {
        return { film: picked.film, index: -1, at: Math.max(0, at), intermission: false, next: picked.film, nextIn: 0 };
      }
      picked = null;
    }
    return showingAt(Date.now() / 1000, films);
  };
  let inside = false;
  let inAud = false;
  let bulbClock = 0;

  const containsP = (p: THREE.Vector3) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y < H;
  const audP = (p: THREE.Vector3) => containsP(p) && p.x > LX + T;

  return {
    group,
    boxes,
    entrance: new THREE.Vector3(X0 + 2.5, 0, CZ),
    spawn: new THREE.Vector3(FRONT_X - DEPTH * 4.5, RISE * 5 + 0.05, CZ + 1.2),
    snowMaterials: [brick, roofM, trim],
    contains: containsP,
    inAuditorium: audP,
    toggleSeat(p) {
      if (seated) {
        seated = false;
        return;
      }
      if (!audP(p)) return;
      seated = true;
      seatAt.copy(p);
      // A seat is also a gesture: the moment to ask for sound.
      if (video && video.muted && !mutedNow) {
        video.muted = false;
        needsTap = false;
        if (video.paused) tryPlay();
      }
    },
    cameraShot(aspect = 16 / 9) {
      if (!seated) return null;
      // Wherever you sat, the view is from the best seat in the house: dead
      // centre, a third of the way back, eyes a little under the middle of
      // the picture, so the whole screen is framed with a sliver of curtain
      // either side, on a wide laptop and a portrait phone alike.
      const eye = new THREE.Vector3(BEST_X, BEST_Y, CZ);
      const look = new THREE.Vector3(SCREEN_X, SCREEN_Y - 0.15, CZ);
      const dist = SCREEN_X - BEST_X;
      const fitH = 2 * Math.atan((SCREEN_H * 1.12) / 2 / dist);
      const fitW = 2 * Math.atan((SCREEN_W * 1.08) / 2 / dist / Math.max(0.3, aspect));
      const fov = (Math.max(fitH, fitW) * 180) / Math.PI;
      return { eye, look, fov: Math.min(fov, 100) };
    },
    pick(key) {
      const f = key ? library.find((x) => x.key === key) : undefined;
      picked = f ? { film: f, start: Date.now() / 1000 } : null;
      showing = nowShowing();
      // Picking is a click: the moment to ask for sound.
      if (video && video.muted && !mutedNow) {
        video.muted = false;
        needsTap = false;
      }
    },
    unmute() {
      needsTap = false;
      if (video) {
        video.muted = mutedNow;
        void video.play().catch(() => undefined);
      }
    },
    ui() {
      return {
        inside,
        inAuditorium: inAud,
        seated,
        canSit: inAud && !seated,
        title: showing.film.title,
        blurb: showing.film.blurb,
        at: showing.at,
        runtime: showing.film.runtime,
        intermission: showing.intermission,
        next: showing.next.title,
        nextIn: showing.nextIn,
        needsTap: needsTap && inside,
        key: showing.film.key,
        picked: !!picked,
      };
    },
    debug() {
      if (!video) return null;
      return {
        src: loadedSrc,
        paused: video.paused,
        time: video.currentTime,
        ready: video.readyState,
        muted: video.muted,
        onScreen: screenMat.map === cardTex ? "card" : "film",
      };
    },
    update(dt, player, muted) {
      mutedNow = muted;
      inside = containsP(player);
      inAud = audP(player);
      if (seated && (!inAud || Math.hypot(player.x - seatAt.x, player.z - seatAt.z) > 0.6)) seated = false;

      // Chase the marquee bulbs.
      bulbClock += dt;
      const step = Math.floor(bulbClock * 6);
      for (let i = 0; i < bulbs.length; i++) {
        bulbs[i].material = (Math.floor(i / 2) + step) % 3 === 0 ? bulbOff : bulbOn;
      }

      showing = nowShowing();
      // A reel plays one world's loop at a time, after a title card.
      const moment = showing.intermission ? null : reelAt(showing.film, showing.at);
      const filmSrc = moment ? moment.src : showing.film.src;
      const filmAt = moment ? moment.at : showing.at;
      const nextSrc = showing.next.reel ? (reelAt(showing.next, 0)?.src ?? showing.next.src) : showing.next.src;
      const dist = Math.hypot(player.x - CX, player.z - CZ);
      if (dist < WAKE_DIST) {
        // Thread the next film during the intermission so it starts on time.
        thread(showing.intermission ? nextSrc : filmSrc);
      }
      const v = video;
      if (v) v.loop = !!moment;
      const rolling = !showing.intermission && !moment?.card && v !== null && loadedSrc === filmSrc && v.readyState >= 2 && videoTex !== null;
      if (moment?.card) {
        const s = moment.scene;
        posterImg({ key: `scene:${s.clip}`, poster: moment.poster });
        showCard(showing.film.title.toUpperCase(), s.title, s.line, posterImgs.get(`scene:${s.clip}`) ?? null);
        if (v && !v.paused) v.pause();
        if (v && v.readyState >= 1 && loadedSrc === filmSrc && v.currentTime > 0.05) {
          try { v.currentTime = 0; } catch { /* not seekable yet */ }
        }
      } else if (showing.intermission) {
        posterImg(showing.next);
        showCard("NEXT UP", showing.next.title, `Starts in ${mmss(showing.nextIn)}`, posterImgs.get(showing.next.key) ?? null);
        if (v && !v.paused) v.pause();
      } else if (!rolling) {
        posterImg(showing.film);
        showCard("NOW SHOWING", showing.film.title, inside ? "Threading the projector..." : showing.film.blurb, posterImgs.get(showing.film.key) ?? null);
      }

      if (v && !showing.intermission && !moment?.card && loadedSrc === filmSrc) {
        if (inside) {
          if (moment) {
            // The loop is a few seconds long: keep it in step, wrapping round.
            const d = v.duration;
            if (v.readyState >= 1 && Number.isFinite(d) && d > 0) {
              const want = filmAt % d;
              const off = Math.abs(v.currentTime - want);
              if (Math.min(off, d - off) > 0.6) {
                try { v.currentTime = want; } catch { /* not seekable yet */ }
              }
            }
          } else if (v.readyState >= 1 && Math.abs(v.currentTime - showing.at) > 1.5) {
            try { v.currentTime = showing.at; } catch { /* not seekable yet */ }
          }
          if (!needsTap) v.muted = muted;
          v.volume = inAud ? 1 : 0.3;
          tryPlay();
        } else if (!v.paused) v.pause();
      }
      if (rolling && videoTex && screenMat.map !== videoTex) {
        screenMat.map = videoTex;
        screenMat.needsUpdate = true;
      }
      // The room is lit by the picture while it plays.
      spillMat.opacity = THREE.MathUtils.lerp(spillMat.opacity, rolling && v && !v.paused ? 0.16 : 0.04, 1 - Math.exp(-dt * 3));
    },
    dispose() {
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        video = null;
      }
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry && !geos.includes(m.geometry)) geos.push(m.geometry);
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
