/**
 * The Vibe Cinema: a two-storey picture palace on Vibe City's south-east
 * corner block (cell 8,8), next door to the Vibe Bowl.
 *
 * Walk in under the marquee on the west side into a double-height lobby:
 * marble floor, a sunburst mural, a chandelier, the concession stand tucked
 * under the balcony, and a grand staircase up the east wall.
 *
 *  - **Downstairs, Screen 1: the Kai Mielke Theater.** The Six-Flag War and
 *    everything else Kai Mielke made, through either arch off the lobby.
 *    Teal velvet, gold, and a made-up map on the walls.
 *  - **Upstairs, Screen 2: the Grand Balcony.** Everything else: Story Mode,
 *    Cannon Chase, trailers, reels and shorts. Red velvet under a ceiling of
 *    stars, reached from the balcony at the top of the stairs.
 *
 * Each screen runs its own programme (`films.ts`, `PROGRAMMES`) on the wall
 * clock, so everybody in a hall is at the same moment of the same film. The
 * curtains part when a film rolls and draw half shut between films. Climb a
 * few rows and press E (or tap the pill) to take a seat: the camera goes to
 * the best seat in that house. Walk off to stand up.
 *
 * Like the arcade: no real lights. The screens are unlit surfaces and every
 * glow is an additive quad, so the city's materials never recompile. One
 * video element, created when you first come near, playing on whichever
 * screen you are on the floor of, and only while you are inside.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { createAvatar, type Avatar } from "@/oni/world/avatars";
import { HALLS, LIBRARY, PROGRAMMES, LIBRARIES, floorOf, nextEpisode, playlistAt, reelAt, showingAt, type Film, type Floor, type Showing } from "./films";

export { nextEpisode } from "./films";
export { FILMS, LIBRARY, LIBRARIES, PROGRAMMES, SHELVES, HALLS, KAI, SAGA, floorOf, type Film, type Floor, type Shelf } from "./films";

/** Cell (8,8) of the 9×9 district: world (160, 160). */
export const CINEMA_AT: [number, number] = [160, 160];
export const CINEMA_RESERVE = { gx: 8, gz: 8, ground: "pave" as const, trees: false };

const CX = CINEMA_AT[0];
const CZ = CINEMA_AT[1];
const HX = 13;
const HZ = 13;
/** Roof line. */
const H = 20;
const T = 0.4;
const DOOR = 2.2; // half width
const DOOR_H = 4.2;
const X0 = CX - HX;
const X1 = CX + HX;
const Z0 = CZ - HZ;
const Z1 = CZ + HZ;
/** Underside and top of the upstairs floor (and the balcony). */
const SLAB = 9;
const F2 = 9.4;
/** The wall between the lobby and both halls. */
const LX = X0 + 9;
/** South edge of the balcony over the north half of the lobby. */
const MZ = 157;
/** The grand staircase, against the lobby side of the partition, rising north to the balcony. */
const SX0 = 152.2;
const SX1 = LX;
const STEPS = 28;
const RUN = 0.42;
const STEP_RISE = F2 / STEPS;
const STAIR_Z1 = MZ + STEPS * RUN;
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
/** The screens, on the inside of the east wall. */
const SCREEN_X = X1 - T - 0.08;
/** Where the seated camera sits, in x. */
const BEST_X = 160.6;
/** How near before the projector is threaded (the video starts loading). */
const WAKE_DIST = 60;
/** How far behind the house clock a film may run after stalling to buffer. */
const MAX_SLIP = 25;

interface HallDef {
  floor: Floor;
  /** Floor and ceiling of the hall. */
  y0: number;
  ceil: number;
  w: number;
  h: number;
  /** Centre of the screen. */
  y: number;
  /** Eye height of the best seat. */
  bestY: number;
}
const HALL_DEFS: Record<Floor, HallDef> = {
  1: { floor: 1, y0: 0, ceil: SLAB, w: 12.8, h: 7.2, y: 4.75, bestY: 3.9 },
  2: { floor: 2, y0: F2, ceil: H, w: 16, h: 9, y: F2 + 5.3, bestY: F2 + 4.2 },
};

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
  /** Which screen's floor you are on. */
  floor: Floor;
  /** That screen's name, e.g. "Screen 1 · The Kai Mielke Theater". */
  hall: string;
  /** Who made the film on screen, when it is credited. */
  by: string;
  /** What is on the other screen, for the lobby's "also showing" line. */
  other: { floor: Floor; hall: string; title: string };
  /** The next episode of the series on screen, for "Next episode". */
  nextEp: { key: string; title: string } | null;
  /** Seconds left on a picked episode's end card before the next one rolls. */
  endCard: number;
  /** The film on your floor is held on a frame (yours only). */
  paused: boolean;
  /** There is a film rolling (or held) that Pause can act on. */
  canPause: boolean;
}

export interface Cinema {
  group: THREE.Group;
  boxes: WorldBox[];
  /** Just inside the door, for "take me to the cinema". */
  entrance: THREE.Vector3;
  /** Halfway up Screen 1's seats, facing the screen, for /city?spawn=cinema. */
  spawn: THREE.Vector3;
  /** Halfway up Screen 2's seats, upstairs, for /city?spawn=cinema2. */
  spawnUpstairs: THREE.Vector3;
  snowMaterials: THREE.Material[];
  contains(p: THREE.Vector3): boolean;
  inAuditorium(p: THREE.Vector3): boolean;
  /** Sit where you stand (in either hall), or stand back up. */
  toggleSeat(p: THREE.Vector3): void;
  /** While seated, the seat's-eye view of the screen; otherwise null. */
  cameraShot(aspect?: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  /**
   * Play a film from the library from the top, on its own screen only (the
   * programme is the shared wall clock; a pick is a private screening). Null
   * goes back to the programme, which a pick also does when it ends.
   */
  pick(key: string | null): void;
  /** Turn the sound on from a click, for browsers that blocked it. */
  unmute(): void;
  /**
   * Hold the film on your floor, or roll it on from where it stopped. The
   * programme is the shared wall clock, so pausing it turns it into a private
   * screening from that frame, exactly like a pick; it rejoins the programme
   * when it ends.
   */
  togglePause(): void;
  /**
   * Show the projector's own video in `host` (the full screen view), or put
   * it back out of sight with null. The same element feeds the 3D screen, so
   * nothing reloads and both stay in step.
   */
  attachScreen(host: HTMLElement | null): void;
  ui(): CinemaUi;
  /** The projector's state, for scripts. */
  debug(): { src: string; paused: boolean; time: number; ready: number; muted: boolean; onScreen: "film" | "card"; floor: Floor; curtains: [number, number] } | null;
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

function fitText(x: CanvasRenderingContext2D, text: string, weight: string, size: number, maxW: number, family = "system-ui, sans-serif") {
  x.font = `${weight} ${size}px ${family}`;
  while (size > 10 && x.measureText(text).width > maxW) {
    size -= 2;
    x.font = `${weight} ${size}px ${family}`;
  }
}

/** A neon word on a dark board. */
function neonTex(text: string, color: string, w = 1024, h = 256, bg = "#1a0509"): THREE.CanvasTexture {
  return canvasTex(w, h, (x) => {
    x.fillStyle = bg;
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

/** The marquee's letter board: black letters on a lit white board, a line per screen. */
function marqueeTex(lines: Array<{ label: string; text: string }>): THREE.CanvasTexture {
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
    x.fillText("NOW SHOWING · TWO SCREENS", w / 2, 38);
    lines.slice(0, 3).forEach((l, i) => {
      const y = 102 + i * 62;
      x.textAlign = "left";
      x.fillStyle = "#b3122a";
      x.font = "900 40px system-ui, sans-serif";
      x.fillText(l.label, 34, y);
      const lw = x.measureText(l.label).width + 58;
      x.fillStyle = "#111111";
      fitText(x, l.text.toUpperCase(), "800", 50, w - lw - 34);
      x.fillText(l.text.toUpperCase(), lw, y);
    });
  });
}

/** What a screen shows when no film is rolling: a title, over its poster. */
function drawCard(x: CanvasRenderingContext2D, w: number, h: number, poster: HTMLImageElement | null, top: string, title: string, bottom: string, credit: string) {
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
  // A dark band behind the words, so a poster's own lettering never fights the title.
  x.fillStyle = "rgba(6,3,4,0.62)";
  x.fillRect(0, h * 0.22, w, h * 0.6);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#ffcf5a";
  x.font = "700 34px system-ui, sans-serif";
  x.fillText(top, w / 2, h * 0.3);
  x.fillStyle = "#ffffff";
  fitText(x, title, "900", 84, w * 0.5);
  x.shadowColor = "#000";
  x.shadowBlur = 18;
  x.fillText(title, w / 2, h * 0.5);
  x.shadowBlur = 0;
  x.fillStyle = "#e8d9c4";
  fitText(x, bottom, "600", 30, w * 0.52);
  x.fillText(bottom, w / 2, h * 0.66);
  if (credit) {
    x.fillStyle = "#9fe3dc";
    x.font = "italic 600 28px Georgia, serif";
    x.fillText(credit, w / 2, h * 0.76);
  }
}

/** A sunburst in gold on burgundy, for the tall lobby wall. */
function sunburstTex(): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#2a0810";
    x.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h * 0.92;
    for (let i = 0; i < 27; i++) {
      const a0 = Math.PI + (i / 27) * Math.PI;
      const a1 = a0 + Math.PI / 27 / 2;
      x.fillStyle = i % 2 ? "rgba(201,162,74,0.55)" : "rgba(201,162,74,0.22)";
      x.beginPath();
      x.moveTo(cx, cy);
      x.lineTo(cx + Math.cos(a0) * h * 1.2, cy + Math.sin(a0) * h * 1.2);
      x.lineTo(cx + Math.cos(a1) * h * 1.2, cy + Math.sin(a1) * h * 1.2);
      x.closePath();
      x.fill();
    }
    x.strokeStyle = "#e9c46a";
    for (let r = 60; r < 420; r += 70) {
      x.lineWidth = 6;
      x.beginPath();
      x.arc(cx, cy, r, Math.PI, 2 * Math.PI);
      x.stroke();
    }
    x.fillStyle = "#e9c46a";
    x.beginPath();
    x.arc(cx, cy, 52, Math.PI, 2 * Math.PI);
    x.fill();
    x.strokeStyle = "#c9a24a";
    x.lineWidth = 14;
    x.strokeRect(10, 10, w - 20, h - 20);
    x.lineWidth = 3;
    x.strokeRect(34, 34, w - 68, h - 68);
  });
}

/** Black and cream marble, for the lobby floor. */
function marbleTex(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const dark = (i + j) % 2 === 0;
      x.fillStyle = dark ? "#121012" : "#e6dccb";
      x.fillRect(i * 128, j * 128, 128, 128);
      x.strokeStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(80,60,40,0.12)";
      x.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        x.beginPath();
        x.moveTo(i * 128 + Math.random() * 128, j * 128);
        x.bezierCurveTo(i * 128 + Math.random() * 128, j * 128 + 40, i * 128 + Math.random() * 128, j * 128 + 90, i * 128 + Math.random() * 128, j * 128 + 128);
        x.stroke();
      }
    }
    x.strokeStyle = "#c9a24a";
    x.lineWidth = 3;
    x.strokeRect(0, 0, 256, 256);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Diamonds of gold on a carpet ground. */
function carpetTex(ground: string, line: string): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x) => {
    x.fillStyle = ground;
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = line;
    x.globalAlpha = 0.55;
    x.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * 64 + 32;
      const cy = j * 64 + 32;
      x.beginPath();
      x.moveTo(cx, cy - 18); x.lineTo(cx + 18, cy); x.lineTo(cx, cy + 18); x.lineTo(cx - 18, cy); x.closePath();
      x.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A coffered deco ceiling: dark panels in gold frames. */
function cofferTex(ground: string): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (x) => {
    x.fillStyle = ground;
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = "#a8853c";
    x.lineWidth = 6;
    x.strokeRect(8, 8, 240, 240);
    x.lineWidth = 2;
    x.strokeRect(30, 30, 196, 196);
    x.beginPath();
    x.moveTo(30, 30); x.lineTo(8, 8);
    x.moveTo(226, 30); x.lineTo(248, 8);
    x.moveTo(30, 226); x.lineTo(8, 248);
    x.moveTo(226, 226); x.lineTo(248, 248);
    x.stroke();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Velvet folds, for the curtains. */
function foldsTex(color: string): THREE.CanvasTexture {
  const t = canvasTex(256, 64, (x) => {
    const g = x.createLinearGradient(0, 0, 256, 0);
    for (let i = 0; i <= 8; i++) {
      g.addColorStop(i / 8, i % 2 ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.12)");
    }
    x.fillStyle = color;
    x.fillRect(0, 0, 256, 64);
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 64);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/**
 * A made-up map on old paper: two lumpy continents carved into six
 * countries. It is a nod to the flag wars on Screen 1, not a copy of any map
 * in them.
 */
function mapTex(seed: number, low: boolean): THREE.CanvasTexture {
  const w = low ? 384 : 640;
  const h = w / 2;
  return canvasTex(w, h, (x) => {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const lands = [
      { cx: w * 0.3, cy: h * 0.5, r: h * 0.36, k: [rnd(), rnd(), rnd()] },
      { cx: w * 0.72, cy: h * 0.48, r: h * 0.32, k: [rnd(), rnd(), rnd()] },
    ];
    const seeds = Array.from({ length: 6 }, (_, i) => {
      const l = lands[i < 3 ? 0 : 1];
      const a = rnd() * Math.PI * 2;
      const d = rnd() * l.r * 0.6;
      return [l.cx + Math.cos(a) * d * 1.4, l.cy + Math.sin(a) * d];
    });
    const tones = [[196, 74, 92], [74, 140, 108], [70, 104, 168], [214, 150, 64], [120, 84, 150], [80, 150, 160]];
    const img = x.createImageData(w, h);
    const radius = (l: (typeof lands)[number], a: number) =>
      l.r * (1 + 0.18 * Math.sin(3 * a + l.k[0] * 6) + 0.1 * Math.sin(5 * a + l.k[1] * 6) + 0.06 * Math.sin(9 * a + l.k[2] * 6));
    const landAt = (px: number, py: number) => {
      for (const l of lands) {
        const dx = (px - l.cx) / 1.4;
        const dy = py - l.cy;
        const d = Math.hypot(dx, dy);
        const r = radius(l, Math.atan2(dy, dx));
        if (d < r) return r - d;
      }
      return -1;
    };
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const i = (py * w + px) * 4;
      const inland = landAt(px, py);
      let r = 233, g = 220, b = 190; // paper
      if (inland >= 0) {
        let best = 1e9, second = 1e9, bi = 0;
        for (let k = 0; k < 6; k++) {
          const d = Math.hypot(px - seeds[k][0], py - seeds[k][1]);
          if (d < best) { second = best; best = d; bi = k; } else if (d < second) second = d;
        }
        const t = tones[bi];
        r = t[0] * 0.5 + 233 * 0.5; g = t[1] * 0.5 + 220 * 0.5; b = t[2] * 0.5 + 190 * 0.5;
        if (second - best < 2.2 || inland < 2.5) { r = 70; g = 52; b = 40; }
      } else if (inland > -10) {
        r = 205; g = 214; b = 200; // shallows
      }
      const n = (Math.sin(px * 0.31) * Math.sin(py * 0.27) + Math.sin(px * 0.07 + py * 0.05)) * 5;
      img.data[i] = r + n; img.data[i + 1] = g + n; img.data[i + 2] = b + n; img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    // A compass rose and a frame.
    x.strokeStyle = "#5a4330";
    x.fillStyle = "#5a4330";
    x.lineWidth = 2;
    const rx = w * 0.92, ry = h * 0.82;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      x.beginPath();
      x.moveTo(rx + Math.cos(a) * 26, ry + Math.sin(a) * 26);
      x.lineTo(rx + Math.cos(a + 0.5) * 6, ry + Math.sin(a + 0.5) * 6);
      x.lineTo(rx + Math.cos(a - 0.5) * 6, ry + Math.sin(a - 0.5) * 6);
      x.closePath();
      x.fill();
    }
    x.setLineDash([5, 6]);
    x.beginPath();
    x.moveTo(lands[0].cx + 40, lands[0].cy + 30);
    x.quadraticCurveTo(w * 0.5, h * 0.9, lands[1].cx - 30, lands[1].cy + 40);
    x.stroke();
    x.setLineDash([]);
    x.lineWidth = 8;
    x.strokeRect(4, 4, w - 8, h - 8);
  });
}

/** The brass plaque by Screen 1's arch. */
function plaqueTex(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  return canvasTex(w, h, (x) => {
    x.fillStyle = "#0e2a30";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#c9a24a";
    x.lineWidth = 12;
    x.strokeRect(14, 14, w - 28, h - 28);
    x.lineWidth = 3;
    x.strokeRect(40, 40, w - 80, h - 80);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#e9c46a";
    x.font = "700 40px system-ui, sans-serif";
    x.fillText("SCREEN 1", w / 2, 104);
    x.fillStyle = "#fff6e0";
    fitText(x, "The Kai Mielke Theater", "italic 700", 76, w * 0.84, "Georgia, serif");
    x.fillText("The Kai Mielke Theater", w / 2, 192);
    x.fillStyle = "#cfe9e4";
    x.font = "500 32px system-ui, sans-serif";
    x.fillText("The Six-Flag War, The Four-Flag War,", w / 2, 290);
    x.fillText("and everything else Kai Mielke made.", w / 2, 336);
    x.fillStyle = "#9fc7c0";
    x.font = "italic 26px Georgia, serif";
    x.fillText("Kai built a lot of Vibe City too.", w / 2, 410);
  });
}

const mmss = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export function buildCinema(opts: { lowDetail?: boolean } = {}): Cinema {
  const low = !!opts.lowDetail;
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
  /** Many boxes of one material as one mesh (collision added per box). */
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const batch = (
    m: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number,
    collide = false,
  ) => {
    const geo = new THREE.BoxGeometry(maxX - minX, top - base, maxZ - minZ);
    geo.translate((minX + maxX) / 2, (base + top) / 2, (minZ + maxZ) / 2);
    let list = batches.get(m);
    if (!list) batches.set(m, (list = []));
    list.push(geo);
    if (collide) boxes.push({ minX, maxX, minZ, maxZ, base, height: top });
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
  const flat = (m: THREE.Material, w: number, d: number, x: number, y: number, z: number, down = false) => {
    const mesh = plane(m, w, d, x, y, z, 0);
    mesh.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
    mesh.receiveShadow = true;
    return mesh;
  };
  /** A wall face at x, spanning z0..z1 and y0..y1, facing +x (dir 1) or -x (dir -1). */
  const faceX = (m: THREE.Material, x: number, z0: number, z1: number, y0: number, y1: number, dir: 1 | -1) =>
    plane(m, z1 - z0, y1 - y0, x, (y0 + y1) / 2, (z0 + z1) / 2, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  /** A wall face at z, spanning x0..x1, facing +z (dir 1) or -z (dir -1). */
  const faceZ = (m: THREE.Material, z: number, x0: number, x1: number, y0: number, y1: number, dir: 1 | -1) =>
    plane(m, x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, z, dir > 0 ? 0 : Math.PI);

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
  const glowM = (color: THREE.ColorRepresentation, opacity: number) =>
    mat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  const basic = (t: THREE.Texture) => mat(new THREE.MeshBasicMaterial({ map: tex(t), toneMapped: false }));

  // ---- Materials -----------------------------------------------------------
  const brick = mat(new THREE.MeshStandardMaterial({ color: 0x6a1a24, roughness: 0.8 }));
  const trimOut = mat(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.7 }));
  const trim = mat(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.7, emissive: 0x2a1c06 }));
  const roofM = mat(new THREE.MeshStandardMaterial({ color: 0x2a2224, roughness: 0.9 }));
  const inner = mat(new THREE.MeshStandardMaterial({ color: 0x2a0d14, roughness: 0.9, emissive: 0x12040a }));
  const teal = mat(new THREE.MeshStandardMaterial({ color: 0x0f3038, roughness: 0.9, emissive: 0x041216 }));
  const black = mat(new THREE.MeshStandardMaterial({ color: 0x0c0a0c, roughness: 0.8 }));
  const velvet = mat(new THREE.MeshStandardMaterial({ color: 0x9a1020, roughness: 0.95, emissive: 0x2a0308 }));
  const stairM = mat(new THREE.MeshStandardMaterial({ color: 0x1a1214, roughness: 0.5, metalness: 0.1, emissive: 0x070304 }));
  const tierM = mat(new THREE.MeshStandardMaterial({ color: 0x1e0e14, roughness: 0.95, emissive: 0x08020a }));
  const tierTeal = mat(new THREE.MeshStandardMaterial({ color: 0x0c1c22, roughness: 0.95, emissive: 0x03090c }));
  const stepLight = mat(new THREE.MeshBasicMaterial({ color: 0xffc46a }));
  const bulbOn = mat(new THREE.MeshBasicMaterial({ color: 0xfff1b0 }));
  const bulbOff = mat(new THREE.MeshBasicMaterial({ color: 0x6d4a2a }));
  const lift = (m: THREE.Material) => {
    // Lifted clear of whatever is under it (the block's paving, a tier).
    m.polygonOffset = true;
    m.polygonOffsetFactor = -4;
    m.polygonOffsetUnits = -8;
    return m;
  };
  const carpetRed = tex(carpetTex("#4a0d18", "#c9a24a"));
  carpetRed.repeat.set(4, 6);
  const carpetTealT = tex(carpetTex("#0d2c33", "#c9a24a"));
  carpetTealT.repeat.set(4, 6);
  const carpet = lift(mat(new THREE.MeshStandardMaterial({ map: carpetRed, roughness: 1, emissive: 0x1a0408 })));
  const carpetTeal = lift(mat(new THREE.MeshStandardMaterial({ map: carpetTealT, roughness: 1, emissive: 0x041418 })));
  const marbleT = tex(marbleTex());
  marbleT.repeat.set(4, 11);
  const marble = lift(mat(new THREE.MeshStandardMaterial({ map: marbleT, roughness: 0.25, metalness: 0.15, emissive: 0x141010 })));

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
  // (A ring, not a slab: a slab's underside fights the lobby's ceiling.)
  solid(trimOut, X0 - 0.15, X1 + 0.15, Z0 - 0.15, Z0 + T, H, H + 0.25, false);
  solid(trimOut, X0 - 0.15, X1 + 0.15, Z1 - T, Z1 + 0.15, H, H + 0.25, false);
  solid(trimOut, X0 - 0.15, X0 + T, Z0 + T, Z1 - T, H, H + 0.25, false);
  solid(trimOut, X1 - T, X1 + 0.15, Z0 + T, Z1 - T, H, H + 0.25, false);
  // Gold pilasters down the long sides.
  for (let x = X0 + 4.3; x < X1 - 1; x += 4.3) {
    batch(trimOut, x - 0.15, x + 0.15, Z0 - 0.12, Z0, 0.6, H);
    batch(trimOut, x - 0.15, x + 0.15, Z1, Z1 + 0.12, 0.6, H);
  }
  solid(roofM, X0, X1, Z0, Z1, H + 0.25, H + 0.55);
  // A gold band where the floors meet, all the way round.
  for (const [x0, x1, z0, z1] of [[X0 - 0.08, X1 + 0.08, Z0 - 0.08, Z0], [X0 - 0.08, X1 + 0.08, Z1, Z1 + 0.08], [X0 - 0.08, X0, Z0, Z1], [X1, X1 + 0.08, Z0, Z1]]) {
    solid(trimOut, x0, x1, z0, z1, SLAB, SLAB + 0.3, false);
  }

  // ---- Floors --------------------------------------------------------------
  // The upstairs floor over both halls' footprint, and the balcony over the
  // north half of the lobby. Both are real floors you stand on.
  solid(black, LX, X1 - T, Z0 + T, Z1 - T, SLAB, F2);
  solid(black, X0 + T, LX, Z0 + T, MZ, SLAB, F2);
  flat(marble, LX - X0 - T, Z1 - Z0 - 2 * T, (X0 + T + LX) / 2, 0.09, CZ);
  flat(carpetTeal, X1 - T - LX - T, Z1 - Z0 - 2 * T, (LX + T + X1 - T) / 2, 0.09, CZ);
  flat(carpet, X1 - T - LX - T, Z1 - Z0 - 2 * T, (LX + T + X1 - T) / 2, F2 + 0.01, CZ);
  flat(carpet, LX - X0 - T, MZ - Z0 - T, (X0 + T + LX) / 2, F2 + 0.01, (Z0 + T + MZ) / 2);
  // Ceilings: coffered over the lobby, the balcony's underside and Screen 1;
  // Screen 2's is a night sky (below).
  const cofferRed = tex(cofferTex("#1a0a0e"));
  cofferRed.repeat.set(3, 5);
  const cofferTeal = tex(cofferTex("#081a1e"));
  cofferTeal.repeat.set(5, 6);
  const cofferRedM = mat(new THREE.MeshStandardMaterial({ map: cofferRed, roughness: 0.9, emissive: 0x0a0406 }));
  flat(cofferRedM, LX - X0 - T, Z1 - Z0 - 2 * T, (X0 + T + LX) / 2, H - 0.05, CZ, true);
  flat(cofferRedM, LX - X0 - T, MZ - Z0 - T, (X0 + T + LX) / 2, SLAB - 0.01, (Z0 + T + MZ) / 2, true);
  flat(mat(new THREE.MeshStandardMaterial({ map: cofferTeal, roughness: 0.9, emissive: 0x03080a })), X1 - T - LX - T, Z1 - Z0 - 2 * T, (LX + T + X1 - T) / 2, SLAB - 0.01, CZ, true);

  // ---- The partition, with an arch at each aisle downstairs and one up ------
  const a0 = Z0 + T + AISLE;
  const a1 = Z1 - T - AISLE;
  {
    solid(inner, LX, LX + T, a0, a1, 0, SLAB);
    solid(inner, LX, LX + T, Z0 + T, a0, ARCH_H, SLAB);
    solid(inner, LX, LX + T, a1, Z1 - T, ARCH_H, SLAB);
    solid(inner, LX, LX + T, a0, Z1 - T, F2, H);
    solid(inner, LX, LX + T, Z0 + T, a0, F2 + ARCH_H, H);
    // Gold arch trim on both sides.
    for (const [z0, z1, y] of [[Z0 + T, a0, ARCH_H], [a1, Z1 - T, ARCH_H], [Z0 + T, a0, F2 + ARCH_H]] as const) {
      solid(trim, LX - 0.06, LX + T + 0.06, z0, z1, y - 0.12, y, false);
      solid(trim, LX - 0.06, LX + T + 0.06, z0, z0 + 0.1, y - ARCH_H, y, false);
      solid(trim, LX - 0.06, LX + T + 0.06, z1 - 0.1, z1, y - ARCH_H, y, false);
    }
  }

  // ---- Wall faces inside, so the rooms read velvet rather than brick --------
  // Lobby: west wall either side of the door (and over it), north, south.
  faceX(inner, X0 + T + 0.01, Z0 + T, CZ - DOOR, 0, H, 1);
  faceX(inner, X0 + T + 0.01, CZ + DOOR, Z1 - T, 0, H, 1);
  faceX(inner, X0 + T + 0.01, CZ - DOOR, CZ + DOOR, DOOR_H, H, 1);
  faceZ(inner, Z0 + T + 0.01, X0 + T, LX, 0, H, 1);
  faceZ(inner, Z1 - T - 0.01, X0 + T, LX, 0, H, -1);
  // Screen 1, teal; Screen 2, red.
  faceZ(teal, Z0 + T + 0.01, LX + T, X1 - T, 0, SLAB, 1);
  faceZ(teal, Z1 - T - 0.01, LX + T, X1 - T, 0, SLAB, -1);
  faceX(teal, LX + T + 0.01, a0, a1, 0, SLAB, 1);
  faceZ(inner, Z0 + T + 0.01, LX + T, X1 - T, F2, H, 1);
  faceZ(inner, Z1 - T - 0.01, LX + T, X1 - T, F2, H, -1);

  // ---- The halls -----------------------------------------------------------
  const seatRed = mat(new THREE.MeshStandardMaterial({ color: 0xb3162a, roughness: 0.8, emissive: 0x2a0408 }));
  const seatTeal = mat(new THREE.MeshStandardMaterial({ color: 0x1d7a80, roughness: 0.8, emissive: 0x062628 }));
  const velvetTeal = mat(new THREE.MeshStandardMaterial({ color: 0x14555c, roughness: 0.95, emissive: 0x05191c }));
  const curtainRedT = tex(foldsTex("#8e0f1e"));
  curtainRedT.repeat.set(4, 1);
  const curtainTealT = tex(foldsTex("#16606a"));
  curtainTealT.repeat.set(4, 1);
  const crowdM = mat(new THREE.MeshStandardMaterial({ color: 0x0b0a0d, roughness: 1 }));
  const seatGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const cushion = new THREE.BoxGeometry(0.5, 0.12, 0.52);
    cushion.translate(0.02, 0.44, 0);
    const back = new THREE.BoxGeometry(0.12, 0.62, 0.52);
    back.translate(-0.24, 0.72, 0);
    const legs = new THREE.BoxGeometry(0.3, 0.38, 0.06);
    legs.translate(0, 0.19, 0.24);
    parts.push(cushion, back, legs);
    const g = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    geos.push(g);
    return g;
  })();
  // Somebody in the row in front: a head and shoulders, seen from behind.
  const crowdGeo = (() => {
    const head = new THREE.SphereGeometry(0.16, 10, 8);
    head.translate(-0.12, 1.32, 0);
    const shoulders = new THREE.BoxGeometry(0.26, 0.5, 0.44);
    shoulders.translate(-0.12, 0.92, 0);
    const g = mergeGeometries([head.toNonIndexed(), shoulders.toNonIndexed()])!;
    head.dispose();
    shoulders.dispose();
    geos.push(g);
    return g;
  })();

  interface HallRt {
    def: HallDef;
    films: Film[];
    library: Film[];
    screenMat: THREE.MeshBasicMaterial;
    cardCanvas: HTMLCanvasElement;
    cardCtx: CanvasRenderingContext2D;
    cardTex: THREE.CanvasTexture;
    lastCard: string;
    spillMat: THREE.MeshBasicMaterial;
    beamMat: THREE.MeshBasicMaterial;
    curtains: THREE.Mesh[];
    open: number;
    /** `pausedAt` set: held on that frame, in seconds into the film. */
    picked: { film: Film; start: number; pausedAt?: number } | null;
    showing: Showing;
  }

  const buildHall = (def: HallDef): HallRt => {
    const kai = def.floor === 1;
    const y0 = def.y0;
    const seats = new THREE.InstancedMesh(seatGeo, kai ? seatTeal : seatRed, 400);
    seats.castShadow = false;
    seats.receiveShadow = true;
    const crowd = low ? null : new THREE.InstancedMesh(crowdGeo, crowdM, 80);
    const m4 = new THREE.Matrix4();
    const pitch = 0.62;
    const perRow = Math.floor((SEAT_Z1 - SEAT_Z0 - 0.3) / pitch);
    let n = 0;
    let c = 0;
    let s = kai ? 7 : 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < ROWS; k++) {
      const xMax = FRONT_X - DEPTH * k;
      const xMin = k === ROWS - 1 ? LX + T : FRONT_X - DEPTH * (k + 1);
      const top = y0 + RISE * (k + 1);
      solid(kai ? tierTeal : tierM, xMin, xMax, SEAT_Z0, SEAT_Z1, y0, top);
      // A warm strip on each step's nose, the aisle lights.
      batch(stepLight, xMax - 0.03, xMax + 0.01, SEAT_Z0, SEAT_Z0 + 0.25, top - 0.06, top - 0.02);
      batch(stepLight, xMax - 0.03, xMax + 0.01, SEAT_Z1 - 0.25, SEAT_Z1, top - 0.06, top - 0.02);
      const sx = FRONT_X - DEPTH * k - DEPTH * 0.55;
      for (let i = 0; i < perRow; i++) {
        const z = SEAT_Z0 + 0.15 + pitch / 2 + i * pitch;
        m4.makeTranslation(sx, top, z);
        seats.setMatrixAt(n++, m4);
        // A few people already in their seats, mostly up front, never in
        // the middle of the row the camera sits in.
        const middle = Math.abs(z - CZ) < 1.6 && k >= 3 && k <= 5;
        if (crowd && c < 80 && !middle && rnd() < (k < 4 ? 0.2 : 0.1)) {
          m4.makeTranslation(sx, top, z);
          crowd.setMatrixAt(c++, m4);
        }
      }
    }
    seats.count = n;
    seats.instanceMatrix.needsUpdate = true;
    group.add(seats);
    if (crowd) {
      crowd.count = c;
      crowd.instanceMatrix.needsUpdate = true;
      group.add(crowd);
    }

    // The screen.
    const cardCanvas = document.createElement("canvas");
    cardCanvas.width = 1024;
    cardCanvas.height = 576;
    const cardCtx = cardCanvas.getContext("2d")!;
    const cardTex = tex(new THREE.CanvasTexture(cardCanvas));
    cardTex.colorSpace = THREE.SRGBColorSpace;
    const screenMat = mat(new THREE.MeshBasicMaterial({ map: cardTex, toneMapped: false }));
    const W = def.w;
    const SH = def.h;
    const SY = def.y;
    plane(screenMat, W, SH, SCREEN_X, SY, CZ, -Math.PI / 2);
    // Black masking round it, a gold proscenium, velvet legs either side.
    const ceil = def.ceil;
    solid(black, SCREEN_X, X1 - T, CZ - W / 2 - 0.5, CZ + W / 2 + 0.5, SY - SH / 2 - 0.4, SY - SH / 2 - 0.02, false);
    solid(black, SCREEN_X, X1 - T, CZ - W / 2 - 0.5, CZ + W / 2 + 0.5, SY + SH / 2 + 0.02, Math.min(ceil, SY + SH / 2 + 0.4), false);
    for (const side of [-1, 1]) {
      const z = CZ + side * (W / 2 + 0.75);
      solid(trim, X1 - T - 1.2, X1 - T - 1.0, z - 0.18, z + 0.18, y0, ceil - 0.6, false);
      const lz = CZ + side * (W / 2 + 2.2);
      solid(kai ? velvetTeal : velvet, X1 - T - 0.9, X1 - T, lz - 1.3, lz + 1.3, y0, ceil - 0.2, false);
    }
    // Velvet pelmet across the top, with a gold fringe.
    solid(kai ? velvetTeal : velvet, X1 - T - 1.0, X1 - T, Z0 + T, Z1 - T, ceil - 0.6, ceil, false);
    solid(trim, X1 - T - 1.04, X1 - T - 0.98, Z0 + T, Z1 - T, ceil - 0.68, ceil - 0.6, false);
    // A low stage in front of the screen.
    solid(black, X1 - T - 3, X1 - T, SEAT_Z0, SEAT_Z1, y0, y0 + 0.5);
    solid(trim, X1 - T - 3.04, X1 - T - 2.98, SEAT_Z0, SEAT_Z1, y0 + 0.44, y0 + 0.5, false);
    // The curtains: two halves that part when the film rolls.
    const curtainM = mat(new THREE.MeshStandardMaterial({ map: kai ? curtainTealT : curtainRedT, roughness: 0.95, emissive: kai ? 0x041a1e : 0x2a0308 }));
    const unit = new THREE.BoxGeometry(0.18, 1, 1);
    geos.push(unit);
    const curtains: THREE.Mesh[] = [];
    for (let side = 0; side < 2; side++) {
      const cm = new THREE.Mesh(unit, curtainM);
      cm.position.set(X1 - T - 0.55, (y0 + 0.5 + SY + SH / 2 + 0.4) / 2, CZ);
      cm.scale.y = SY + SH / 2 + 0.4 - (y0 + 0.5);
      group.add(cm);
      curtains.push(cm);
    }
    // The screen's light thrown back across the room, and the projector's beam.
    const spill = halo("#9ec4ff", 18, 12, X1 - T - 6, y0 + 0.08, CZ, 0, 0.0);
    spill.rotation.set(-Math.PI / 2, 0, 0);
    const spillMat = spill.material as THREE.MeshBasicMaterial;
    const portY = ceil - 1.4;
    halo("#e8f0ff", 1.2, 1.2, LX + T + 0.02, portY, CZ, Math.PI / 2, 0.8);
    const beamLen = SCREEN_X - (LX + T);
    const beamGeo = new THREE.ConeGeometry(SH * 0.42, beamLen, 24, 1, true);
    geos.push(beamGeo);
    const beamMat = glowM("#cfe0ff", 0);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    // Tip at the port, base on the screen.
    beam.position.set((LX + T + SCREEN_X) / 2, (portY + SY) / 2, CZ);
    beam.rotation.z = Math.PI / 2 + Math.atan2(SY - portY, beamLen);
    beam.renderOrder = 3;
    group.add(beam);

    // The walls of each house.
    if (kai) {
      // A made-up map on each side wall in a gold frame, lamps either side.
      const mapM = basic(mapTex(1931, low));
      const mapN = basic(mapTex(4517, low));
      for (const [z, yaw, m] of [[Z0 + T + 0.04, 0, mapM], [Z1 - T - 0.04, Math.PI, mapN]] as const) {
        const f = plane(trim, 10.6, 5.5, 163.5, 5.2, z + (yaw ? 0.01 : -0.01), yaw);
        f.renderOrder = 0;
        plane(m, 10, 5, 163.5, 5.2, z + (yaw ? -0.01 : 0.01), yaw);
        for (const x of [157.6, 169.4]) halo("#ffcf7a", 1.4, 2.0, x, 5.4, z + (yaw ? -0.03 : 0.03), yaw, 0.35);
      }
      // Gold fins up the back corners.
      for (const z of [Z0 + T + 0.05, Z1 - T - 0.05]) for (const x of [157.2, 170.2]) {
        batch(trim, x - 0.06, x + 0.06, z - 0.05, z + 0.05, 0.2, SLAB - 0.4);
      }
    } else {
      // Gold fins with warm light between them down both side walls.
      for (const [z, yaw] of [[Z0 + T + 0.04, 0], [Z1 - T - 0.04, Math.PI]] as const) {
        for (let i = 0; i < 6; i++) {
          const x = 157.6 + i * 2.6;
          batch(trim, x - 0.07, x + 0.07, z - 0.06, z + 0.06, F2 + 1.4, H - 1.2);
          halo("#ff9a4a", 1.4, 6.5, x + 1.3, F2 + 5.6, z + (yaw ? -0.02 : 0.02), yaw, 0.16);
        }
      }
      // The ceiling is a night sky: deep blue with stars that twinkle.
      flat(mat(new THREE.MeshBasicMaterial({ color: 0x0a1030 })), X1 - T - LX - T, Z1 - Z0 - 2 * T, (LX + T + X1 - T) / 2, H - 0.02, CZ, true);
    }
    // Sconces up high in the Grand Balcony.
    if (!kai) for (const x of [158, 163, 168]) {
      halo("#ff9a4a", 1.8, 2.4, x, y0 + 8.4, Z0 + T + 0.03, 0, 0.22);
      halo("#ff9a4a", 1.8, 2.4, x, y0 + 8.4, Z1 - T - 0.03, Math.PI, 0.22);
    }

    const films = PROGRAMMES[def.floor];
    return {
      def,
      films,
      library: LIBRARIES[def.floor],
      screenMat,
      cardCanvas,
      cardCtx,
      cardTex,
      lastCard: "",
      spillMat,
      beamMat,
      curtains,
      open: showingAt(Date.now() / 1000, films).intermission ? 0.6 : 1,
      picked: null,
      showing: showingAt(Date.now() / 1000, films),
    };
  };
  const halls: Record<Floor, HallRt> = { 1: buildHall(HALL_DEFS[1]), 2: buildHall(HALL_DEFS[2]) };

  // Stars over Screen 2.
  const stars: THREE.PointsMaterial[] = [];
  if (!low) {
    for (let layer = 0; layer < 2; layer++) {
      const pts: number[] = [];
      let s = 99 + layer * 31;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 140; i++) {
        pts.push(LX + T + 0.5 + rnd() * (X1 - LX - 2 * T - 1.5), H - 0.06, Z0 + T + 0.3 + rnd() * (Z1 - Z0 - 2 * T - 0.6));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      geos.push(g);
      const m = mat(new THREE.PointsMaterial({ color: layer ? 0xbfd4ff : 0xfff2c8, size: layer ? 0.09 : 0.13, map: blob, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      stars.push(m);
      group.add(new THREE.Points(g, m));
    }
  }

  // ---- The grand staircase -------------------------------------------------
  {
    for (let i = 0; i < STEPS; i++) {
      const top = (i + 1) * STEP_RISE;
      const z0 = MZ + (STEPS - 1 - i) * RUN;
      const z1 = z0 + RUN;
      batch(stairM, SX0, SX1, z0, z1, 0, top);
      // Red runner up the middle and a gold nosing on each tread.
      batch(velvet, SX0 + 0.55, SX1 - 0.45, z0, z1, top, top + 0.02);
      batch(trim, SX0 + 0.55, SX1 - 0.45, z1 - 0.05, z1 + 0.005, top - 0.04, top + 0.025);
      // A warm light in each riser on the open side.
      batch(stepLight, SX0 - 0.005, SX0 + 0.2, z1 - 0.01, z1 + 0.005, top - 0.12, top - 0.06);
    }
    // What you walk on is not the treads but a fine slope through the middle
    // of each one: three thin collision steps to every drawn step. A walker
    // used to pop up 0.34 m every 0.42 m going up (fourteen jolts a second at
    // a run) and drop off every tread going down, flickering into the fall
    // pose all the way to the lobby. Feet stay within half a riser of the
    // carpet, which nobody sees, and the climb reads as one smooth glide.
    {
      const N = STEPS * 3;
      for (let j = 1; j <= N; j++) {
        const h = (j * F2) / N;
        // The slope through the tread centres: y = (STEPS + 0.5 - (z - MZ) / RUN) * STEP_RISE.
        const zHi = Math.min(STAIR_Z1, MZ + (STEPS + 0.5 - h / STEP_RISE) * RUN);
        boxes.push({ minX: SX0, maxX: SX1, minZ: MZ - 0.02, maxZ: zHi, base: 0, height: h });
      }
    }
    // The gold handrail on the open side, on posts.
    const len = Math.hypot(STAIR_Z1 - MZ, F2);
    const rail = solid(trim, SX0 + 0.04, SX0 + 0.12, -len / 2, len / 2, -0.04, 0.04, false);
    rail.position.set(SX0 + 0.08, F2 / 2 + 1.0, (MZ + STAIR_Z1) / 2);
    rail.rotation.x = Math.atan2(F2, STAIR_Z1 - MZ);
    // A gold stringer down the stair's open side, under the treads.
    const str = solid(trim, SX0 - 0.03, SX0 + 0.01, -len / 2, len / 2, -0.06, 0.06, false);
    str.position.set(SX0 - 0.02, F2 / 2 - 0.55, (MZ + STAIR_Z1) / 2);
    str.rotation.x = Math.atan2(F2, STAIR_Z1 - MZ);
    for (let i = 1; i < STEPS; i += 4) {
      const top = (i + 1) * STEP_RISE;
      const z = MZ + (STEPS - 1 - i) * RUN + RUN / 2;
      batch(trim, SX0 + 0.05, SX0 + 0.11, z - 0.03, z + 0.03, top, top + 1.0);
    }
    // Newel posts with a lamp at the foot.
    batch(trim, SX0 + 0.0, SX0 + 0.2, STAIR_Z1 - 0.2, STAIR_Z1, 0, 1.3);
    solid(bulbOn, SX0 + 0.02, SX0 + 0.18, STAIR_Z1 - 0.18, STAIR_Z1 - 0.02, 1.3, 1.55, false);
    halo("#ffe0a0", 1.4, 1.4, SX0 + 0.1, 1.45, STAIR_Z1 - 0.1, -Math.PI / 2, 0.5);
    // The balcony's edge: a gold fascia, a glow under it, and a balustrade
    // you can lean on but not fall over.
    solid(trim, X0 + T, SX0, MZ, MZ + 0.08, SLAB - 0.05, F2 + 0.02, false);
    halo("#ffcf7a", SX0 - X0 - T, 0.8, (X0 + T + SX0) / 2, SLAB - 0.5, MZ + 0.12, 0, 0.25);
    boxes.push({ minX: X0 + T, maxX: SX0, minZ: MZ - 0.14, maxZ: MZ, base: F2, height: F2 + 1.05 });
    batch(trim, X0 + T, SX0, MZ - 0.12, MZ - 0.02, F2 + 0.98, F2 + 1.06);
    for (let x = X0 + T + 0.3; x < SX0; x += 0.5) batch(trim, x - 0.025, x + 0.025, MZ - 0.09, MZ - 0.05, F2, F2 + 1.0);
    const glass = mat(new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    faceZ(glass, MZ - 0.07, X0 + T, SX0, F2 + 0.05, F2 + 0.95, 1);
  }

  // ---- The lobby -----------------------------------------------------------
  const posterLoader = new THREE.TextureLoader();
  const posterFrame = (x: number, y: number, z: number, yaw: number, url: string, w = 3.2, aspect = 16 / 9) => {
    const h = w / aspect;
    const m = mat(new THREE.MeshBasicMaterial({ color: 0x333333, toneMapped: false }));
    const p = plane(m, w, h, x, y, z, yaw);
    const f = plane(trim, w + 0.3, h + 0.3, x, y, z, yaw);
    f.position.add(new THREE.Vector3(-Math.sin(yaw) * 0.02, 0, -Math.cos(yaw) * 0.02));
    halo("#ffe0a0", w + 1.6, h + 1.4, x + Math.sin(yaw) * 0.04, y, z + Math.cos(yaw) * 0.04, yaw, 0.12);
    if (url) {
      posterLoader.load(url, (t) => {
        texs.push(t);
        t.colorSpace = THREE.SRGBColorSpace;
        m.map = t;
        m.color.set(0xffffff);
        m.needsUpdate = true;
      });
    }
    return p;
  };
  const neon = (text: string, color: string, w: number, h: number, x: number, y: number, z: number, yaw: number, bg?: string) => {
    plane(basic(neonTex(text, color, 1024, Math.round((1024 * h) / w), bg)), w, h, x, y, z, yaw);
  };
  const p1 = PROGRAMMES[1];
  const p2 = PROGRAMMES[2];
  {
    // The Kai Mielke wall, on the partition under the balcony, between
    // Screen 1's north arch and the stairs.
    const wz0 = a0 + 0.3;
    const wz1 = MZ - 0.3;
    const wc = (wz0 + wz1) / 2;
    neon("SCREEN 1", "#5ae0d0", 4.6, 0.9, LX - 0.03, 7.7, wc, -Math.PI / 2, "#06181b");
    plane(basic(plaqueTex()), 3.6, 1.8, LX - 0.03, 5.85, wc, -Math.PI / 2);
    posterFrame(LX - 0.03, 2.75, wc - 1.55, -Math.PI / 2, p1[1]?.poster ?? p1[0]?.poster ?? "", 2.7);
    posterFrame(LX - 0.03, 2.75, wc + 1.55, -Math.PI / 2, "/gallery/penguin-legion-charge.jpg", 2.7, 2);
    // Arrows to the arches.
    neon("◂ SCREEN 1", "#5ae0d0", 2.4, 0.55, LX - 0.03, ARCH_H + 0.6, (Z0 + T + a0) / 2, -Math.PI / 2, "#06181b");
    neon("SCREEN 1 ▸", "#5ae0d0", 2.4, 0.55, LX - 0.03, ARCH_H + 0.6, (a1 + Z1 - T) / 2, -Math.PI / 2, "#06181b");

    // The sunburst up the tall west wall, either side of the door.
    const sun = basic(sunburstTex());
    plane(sun, 5.2, 10.4, X0 + T + 0.03, H - 6.4, (CZ + DOOR + Z1 - T) / 2 + 0.3, Math.PI / 2);
    // A tall poster for Screen 2 on the south wall, and one for Screen 1.
    posterFrame((X0 + T + SX0) / 2, 3.0, Z1 - T - 0.03, Math.PI, p2[0]?.poster ?? "", 3.4);
    posterFrame(X0 + T + 0.03, 2.8, (CZ + DOOR + Z1 - T) / 2, Math.PI / 2, p1[0]?.poster ?? "", 3.6);
    // A sign at the foot of the stairs.
    neon("SCREEN 2 · UPSTAIRS", "#ffcf5a", 3.4, 0.6, SX0 - 0.03, 2.7, CZ, -Math.PI / 2);
    posterFrame(SX0 - 0.03, 4.6, CZ - 0.2, -Math.PI / 2, p2[0]?.poster ?? "", 2.6);

    // Concession stand along the north wall, under the balcony.
    const cx0 = X0 + 0.8;
    const cx1 = X0 + 6.2;
    const cz0 = Z0 + T + 0.9;
    const cz1 = Z0 + T + 1.6;
    solid(black, cx0, cx1, cz0, cz1, 0, 1.05);
    solid(trim, cx0 - 0.05, cx1 + 0.05, cz1 - 0.05, cz1 + 0.05, 0, 1.08, false);
    solid(velvet, cx0, cx1, cz1 - 0.01, cz1 + 0.01, 0.1, 0.95, false);
    // Popcorn machine: a lit glass box full of yellow.
    solid(mat(new THREE.MeshBasicMaterial({ color: 0xffd65a })), cx0 + 0.5, cx0 + 1.3, cz0 + 0.05, cz1 - 0.1, 1.05, 1.95, false);
    solid(velvet, cx0 + 0.45, cx0 + 1.35, cz0, cz1 - 0.05, 1.95, 2.15, false);
    halo("#ffd65a", 2.2, 2.2, cx0 + 0.9, 1.5, cz1 + 0.05, 0, 0.35);
    // The back counter against the wall.
    solid(stairM, cx0, cx1, Z0 + T, Z0 + T + 0.45, 0, 0.95, false);
    // A candy case.
    const candy = basic(canvasTex(256, 64, (x) => {
      x.fillStyle = "#1a0a10";
      x.fillRect(0, 0, 256, 64);
      const cols = ["#ff5a7a", "#ffd65a", "#5ae0d0", "#a98bff", "#7aff8a"];
      for (let i = 0; i < 40; i++) {
        x.fillStyle = cols[i % cols.length];
        x.beginPath();
        x.arc(10 + (i % 20) * 12.4, 18 + Math.floor(i / 20) * 26, 5, 0, Math.PI * 2);
        x.fill();
      }
    }));
    plane(candy, 2.4, 0.6, cx0 + 3.0, 0.62, cz1 + 0.06, 0);
    // Soda fountain.
    solid(mat(new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.25, metalness: 0.9 })), cx1 - 1.4, cx1 - 0.3, cz0 + 0.05, cz1 - 0.15, 1.05, 1.75, false);
    neon("POPCORN · SODA · CANDY", "#ff5a4a", 5.4, 0.85, (cx0 + cx1) / 2, 3.4, Z0 + T + 0.03, 0);
    neon("CONCESSIONS", "#ffcf5a", 3.6, 0.6, (cx0 + cx1) / 2, 5.6, Z0 + T + 0.03, 0);

    // The chandelier, hanging in the tall half of the lobby.
    const chx = (X0 + T + SX0) / 2;
    const chz = (MZ + Z1 - T) / 2 + 0.6;
    const chy = 14.2;
    batch(trim, chx - 0.03, chx + 0.03, chz - 0.03, chz + 0.03, chy + 1.0, H);
    for (const [r, y] of [[1.5, chy], [1.0, chy + 0.55], [0.55, chy + 1.0]] as const) {
      const ring = new THREE.TorusGeometry(r, 0.05, 6, 32);
      geos.push(ring);
      const rm = new THREE.Mesh(ring, trim);
      rm.rotation.x = Math.PI / 2;
      rm.position.set(chx, y, chz);
      group.add(rm);
      const nb = low ? 6 : Math.round(r * 12);
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * Math.PI * 2;
        solid(bulbOn, chx + Math.cos(a) * r - 0.05, chx + Math.cos(a) * r + 0.05, chz + Math.sin(a) * r - 0.05, chz + Math.sin(a) * r + 0.05, y - 0.22, y - 0.05, false);
      }
    }
    halo("#ffe6b0", 6, 6, chx, chy + 0.3, chz, 0, 0.32);
    halo("#ffe6b0", 6, 6, chx, chy + 0.3, chz, Math.PI / 2, 0.32);
    halo("#ffe6b0", 6, 6, chx, H - 0.3, chz, 0, 0.18).rotation.set(Math.PI / 2, 0, 0);
    halo("#ffd9a0", 7, 9, chx, 0.12, chz, 0, 0.12).rotation.set(-Math.PI / 2, 0, 0);
    // Light under the balcony.
    for (const x of [X0 + 2.5, X0 + 6.5]) halo("#ffe0a0", 3, 3, x, SLAB - 0.05, Z0 + 5.5, 0, 0.3).rotation.set(Math.PI / 2, 0, 0);

    // Upstairs, on the balcony: Screen 2's sign over its arch, posters and a bench.
    neon("SCREEN 2", "#ffcf5a", 2.4, 0.7, LX - 0.03, F2 + ARCH_H + 0.65, (Z0 + T + a0) / 2, -Math.PI / 2);
    neon("THE GRAND BALCONY", "#ff5a6a", 5.6, 0.9, LX - 0.03, F2 + 6.2, (a0 + MZ) / 2, -Math.PI / 2);
    posterFrame(LX - 0.03, F2 + 2.9, (a0 + MZ) / 2 - 1.6, -Math.PI / 2, p2[1]?.poster ?? "", 2.8);
    posterFrame(LX - 0.03, F2 + 2.9, (a0 + MZ) / 2 + 1.6, -Math.PI / 2, p2[2]?.poster ?? "", 2.8);
    posterFrame(X0 + 2.6, F2 + 2.7, Z0 + T + 0.03, 0, p2[3]?.poster ?? "", 3.0);
    posterFrame(X0 + 6.4, F2 + 2.7, Z0 + T + 0.03, 0, p2[5]?.poster ?? "", 3.0);
    solid(velvet, X0 + T + 0.2, X0 + T + 0.8, Z0 + 3.4, Z0 + 8.2, F2, F2 + 0.45, false);
    solid(trim, X0 + T + 0.2, X0 + T + 0.3, Z0 + 3.4, Z0 + 8.2, F2 + 0.45, F2 + 1.0, false);
    halo("#ffcf7a", 4, 3, X0 + T + 0.04, F2 + 3.2, Z0 + 5.8, Math.PI / 2, 0.18);
  }

  // ---- The front: marquee, blade sign, windows, crown -----------------------
  const bulbs: THREE.Mesh[] = [];
  const beams: THREE.Mesh[] = [];
  {
    // Marquee canopy over the doors.
    const mx0 = X0 - 3.2;
    const mz0 = CZ - 6.5;
    const mz1 = CZ + 6.5;
    solid(brick, mx0, X0, mz0, mz1, DOOR_H + 0.3, DOOR_H + 2.5, false);
    solid(trimOut, mx0 - 0.05, X0, mz0 - 0.05, mz1 + 0.05, DOOR_H + 0.22, DOOR_H + 0.32, false);
    solid(trimOut, mx0 - 0.05, X0, mz0 - 0.05, mz1 + 0.05, DOOR_H + 2.5, DOOR_H + 2.6, false);
    const board = basic(marqueeTex([
      { label: "SCREEN 1", text: "The Six-Flag War, by Kai Mielke" },
      { label: "SCREEN 2", text: p2[0]?.title ?? "" },
      { label: "", text: p2.slice(1, 3).map((f) => f.title).join(" · ") },
    ]));
    plane(board, 12.2, 1.9, mx0 - 0.03, DOOR_H + 1.4, CZ, -Math.PI / 2);
    const side = basic(neonTex("2 SCREENS", "#ffcf5a", 512, 336, "#2a070d"));
    plane(side, 2.9, 1.9, X0 - 1.6, DOOR_H + 1.4, mz0 - 0.03, Math.PI);
    plane(side, 2.9, 1.9, X0 - 1.6, DOOR_H + 1.4, mz1 + 0.03, 0);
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
    // VIBE CINEMA across the facade, between the upstairs windows.
    plane(basic(neonTex("VIBE CINEMA", "#ff4a3a")), 12.6, 3.15, X0 - 0.12, 9.3, CZ, -Math.PI / 2);
    halo("#ff4a3a", 16, 6, X0 - 0.16, 9.3, CZ, -Math.PI / 2, 0.18);
    // Tall lit windows upstairs, three panes each, in gold frames.
    const winM = basic(canvasTex(128, 256, (x) => {
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#ffd48a");
      g.addColorStop(1, "#ff9a4a");
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 256);
      x.fillStyle = "#3a1408";
      for (const px of [0, 41, 82, 123]) x.fillRect(px, 0, 5, 256);
      for (const py of [0, 84, 168, 251]) x.fillRect(0, py, 128, 5);
      x.fillStyle = "rgba(90,30,20,0.35)";
      x.fillRect(0, 150, 128, 106);
    }));
    for (const zc of [Z0 + 3.4, Z1 - 3.4]) {
      plane(winM, 3.4, 7.0, X0 - 0.05, 14.0, zc, -Math.PI / 2);
      solid(trimOut, X0 - 0.2, X0, zc - 1.85, zc + 1.85, 10.3, 10.5, false);
      solid(trimOut, X0 - 0.2, X0, zc - 1.85, zc + 1.85, 17.5, 17.7, false);
      halo("#ffb860", 6, 9, X0 - 0.12, 14.0, zc, -Math.PI / 2, 0.14);
    }
    // Deco pilasters up the front.
    for (const z of [Z0 + 0.3, Z0 + 6.2, Z1 - 6.2, Z1 - 0.3]) solid(trimOut, X0 - 0.25, X0, z - 0.15, z + 0.15, 7.4, H, false);
    // A stepped crown over the middle of the facade, with a sunburst.
    for (const [hw, h0, h1] of [[6, H, H + 1.4], [4.2, H + 1.4, H + 2.8], [2.4, H + 2.8, H + 4.2]] as const) {
      solid(brick, X0, X0 + 2.0, CZ - hw, CZ + hw, h0, h1, false);
      solid(trimOut, X0 - 0.06, X0 + 2.06, CZ - hw - 0.06, CZ + hw + 0.06, h1 - 0.12, h1, false);
    }
    const fan = mat(new THREE.MeshBasicMaterial({ map: tex(sunburstTex()), toneMapped: false }));
    const fp = plane(fan, 4.6, 2.7, X0 - 0.1, H + 2.75, CZ, -Math.PI / 2);
    (fp.material as THREE.MeshBasicMaterial).map!.repeat.set(1, 0.48);
    halo("#ffcf5a", 12, 6, X0 - 0.1, H + 2.2, CZ, -Math.PI / 2, 0.12);
    // A vertical blade sign on the north-west corner, read from both streets.
    const blade = basic(bladeTex("CINEMA"));
    const bx = X0 - 1.6;
    const bz = Z0 + 1.2;
    solid(trimOut, bx - 1.25, bx + 1.25, bz - 0.14, bz + 0.14, 4.6, H + 1.2, false);
    const bh = 13.2;
    plane(blade, 2.2, bh, bx, 4.9 + bh / 2, bz - 0.15, Math.PI);
    plane(blade, 2.2, bh, bx, 4.9 + bh / 2, bz + 0.15, 0);
    halo("#ff4a3a", 5, 15, bx, 11.5, bz - 0.2, Math.PI, 0.16);
    halo("#ff4a3a", 5, 15, bx, 11.5, bz + 0.2, 0, 0.16);
    // Lightbox posters either side of the doors: one for each screen.
    posterFrame(X0 - 0.05, 2.4, CZ - 4.6, -Math.PI / 2, p1[0]?.poster ?? "", 2.6);
    posterFrame(X0 - 0.05, 2.4, CZ + 4.6, -Math.PI / 2, p2[0]?.poster ?? "", 2.6);
    // Door frame and a red carpet out to the kerb.
    solid(trimOut, X0 - 0.1, X0 + T + 0.1, CZ - DOOR - 0.14, CZ - DOOR, 0, DOOR_H, false);
    solid(trimOut, X0 - 0.1, X0 + T + 0.1, CZ + DOOR, CZ + DOOR + 0.14, 0, DOOR_H, false);
    solid(trimOut, X0 - 0.1, X0 + T + 0.1, CZ - DOOR - 0.14, CZ + DOOR + 0.14, DOOR_H, DOOR_H + 0.14, false);
    solid(velvet, X0 - 3.5, X0, CZ - 1.5, CZ + 1.5, 0, 0.04, false);
    // Velvet rope posts.
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      batch(trimOut, X0 - 3.3 + i * 1.4, X0 - 3.1 + i * 1.4, CZ + s * 2.0 - 0.1, CZ + s * 2.0 + 0.1, 0, 1.0);
    }
    // Two premiere searchlights on the roof, sweeping slowly.
    if (!low) {
      const bg = new THREE.ConeGeometry(3.2, 70, 16, 1, true);
      bg.translate(0, -35, 0);
      bg.rotateX(Math.PI);
      geos.push(bg);
      const bm = glowM("#fff2d0", 0.05);
      for (const z of [Z0 + 3, Z1 - 3]) {
        const b = new THREE.Mesh(bg, bm);
        b.position.set(X0 + 3, H + 0.6, z);
        b.renderOrder = 3;
        group.add(b);
        beams.push(b);
        solid(black, X0 + 2.4, X0 + 3.6, z - 0.6, z + 0.6, H + 0.55, H + 1.1, false);
      }
    }
  }

  // Merge the batched boxes into one mesh per material.
  for (const [m, list] of batches) {
    const g = mergeGeometries(list)!;
    list.forEach((x) => x.dispose());
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = !low && m === stairM;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- The regulars --------------------------------------------------------
  interface Regular { avatar: Avatar; yaw: number; emotes: string[]; next: number }
  const regulars: Regular[] = [];
  {
    const cast: Array<{ char: string; at: [number, number, number]; yaw: number; emotes: string[]; keep?: boolean }> = [
      { char: "bolt", at: [X0 + 3.5, 0.05, Z0 + T + 0.6], yaw: 0, emotes: ["🍿", "🥤", "🍬"], keep: true }, // behind the counter
      { char: "eddie", at: [LX - 1.1, 0.05, Z0 + T + 0.6], yaw: -Math.PI / 2 + 0.6, emotes: ["🎟️", "🎬", "👋"] }, // the usher at Screen 1
      { char: "aurora", at: [X0 + 3.2, F2 + 0.05, MZ - 0.6], yaw: 0, emotes: ["🍿", "😮", "✨"] }, // leaning on the balcony
      { char: "sprout", at: [X0 + 2.2, 0.05, CZ + 7.0], yaw: -Math.PI / 2 + 0.3, emotes: ["👀", "🎞️", "😄"] }, // reading the posters
    ];
    for (const [i, c] of cast.entries()) {
      if (low && !c.keep) continue;
      const avatar = createAvatar({ id: `cinema-${i}`, name: "", char: c.char, noTag: true });
      avatar.group.position.set(c.at[0], c.at[1], c.at[2]);
      avatar.group.rotation.y = c.yaw;
      avatar.group.visible = false;
      group.add(avatar.group);
      regulars.push({ avatar, yaw: c.yaw, emotes: c.emotes, next: 4 + i * 2.7 });
    }
  }

  // ---- The projector -------------------------------------------------------
  // Two decks: the one on screen, and a spare that threads the next part of a
  // marathon before it is due, so one part runs into the next with no gap.
  // `video`, `videoTex` and `loadedSrc` always describe the deck on screen.
  // `slip` is how far behind the house clock this deck is allowed to run: a
  // film that stalled to buffer carries on from where it got to, instead of
  // being yanked forward to the clock, which re-buffers it, which leaves it
  // behind again, forever. That loop was the "threading the projector" flicker
  // (Dec 2026). `shown` is true once this deck has put a frame up for `src`,
  // so a stall mid-film holds the last frame rather than flashing the card.
  interface Deck { el: HTMLVideoElement; tex: THREE.VideoTexture | null; src: string; startAt: number; slip: number; shown: boolean; seekedAt: number }
  const decks: Deck[] = [];
  let cur = 0;
  let video: HTMLVideoElement | null = null;
  let videoTex: THREE.VideoTexture | null = null;
  let loadedSrc = "";
  // The decks live in the page (out of sight) so the full screen view can
  // borrow the one on screen: moving a connected <video> does not pause it.
  let holder: HTMLDivElement | null = null;
  let screenHost: HTMLElement | null = null;
  const placeDecks = () => {
    decks.forEach((d, i) => {
      const parent = screenHost ?? holder;
      if (parent && d.el.parentElement !== parent) parent.appendChild(d.el);
      const st = d.el.style;
      if (screenHost) {
        st.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;";
        st.opacity = i === cur ? "1" : "0";
      } else {
        st.cssText = "position:absolute;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;";
      }
    });
  };
  const syncDeck = () => {
    const d = decks[cur];
    video = d?.el ?? null;
    videoTex = d?.tex ?? null;
    loadedSrc = d?.src ?? "";
    if (screenHost) placeDecks();
  };
  let needsTap = false;
  let mutedNow = false;
  const posterImgs = new Map<string, HTMLImageElement>();
  const posterImg = (f: { key: string; poster: string }) => {
    let img = posterImgs.get(f.key);
    if (!img) {
      img = new Image();
      img.src = f.poster;
      img.onload = () => { halls[1].lastCard = ""; halls[2].lastCard = ""; };
      posterImgs.set(f.key, img);
    }
    return img;
  };
  const showCard = (hall: HallRt, top: string, title: string, bottom: string, credit: string, poster: HTMLImageElement | null) => {
    const key = `${top}|${title}|${bottom}|${credit}`;
    if (key !== hall.lastCard) {
      hall.lastCard = key;
      drawCard(hall.cardCtx, hall.cardCanvas.width, hall.cardCanvas.height, poster, top, title, bottom, credit);
      hall.cardTex.needsUpdate = true;
    }
    if (hall.screenMat.map !== hall.cardTex) {
      hall.screenMat.map = hall.cardTex;
      hall.screenMat.needsUpdate = true;
    }
  };
  const credit = (f: Film) => (f.by ? `A film by ${f.by}` : "");
  const makeDeck = (): Deck => {
    const el = document.createElement("video");
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    const d: Deck = { el, tex: null, src: "", startAt: 0, slip: 0, shown: false, seekedAt: -99 };
    if (!holder && typeof document !== "undefined") {
      holder = document.createElement("div");
      holder.setAttribute("data-cinema-decks", "");
      holder.style.cssText = "position:fixed;left:-8px;top:-8px;width:2px;height:2px;overflow:hidden;pointer-events:none;";
      document.body.appendChild(holder);
    }
    holder?.appendChild(el);
    el.addEventListener("loadedmetadata", () => {
      if (d.startAt > 0) {
        try { el.currentTime = d.startAt; } catch { /* not seekable yet */ }
      }
    });
    el.addEventListener("loadeddata", () => {
      if (!d.tex) {
        d.tex = tex(new THREE.VideoTexture(el));
        d.tex.colorSpace = THREE.SRGBColorSpace;
      }
      syncDeck();
    });
    return d;
  };
  const loadDeck = (d: Deck, src: string, at: number) => {
    d.src = src;
    d.startAt = at;
    d.slip = 0;
    d.shown = false;
    d.el.src = src;
    d.el.load();
  };
  /** Put `src` on screen: from the spare deck if it is already threaded there. */
  const thread = (src: string, at = 0) => {
    if (!decks.length) {
      decks.push(makeDeck(), makeDeck());
      placeDecks();
    }
    const a = decks[cur];
    if (a.src === src) return;
    const b = decks[1 - cur];
    // Thread a new reel on the spare deck and leave the one we are leaving
    // loaded, so stepping back (the other floor, the end of a detour) is
    // instant instead of another load from scratch.
    if (b.src !== src) loadDeck(a.src ? b : a, src, at);
    if (a.src && (b.src === src)) {
      a.el.pause();
      cur = 1 - cur;
    }
    syncDeck();
  };
  /** Thread `src` on the spare deck, silent and paused, ready at `at`. */
  const preload = (src: string, at: number) => {
    if (!decks.length || !src) return;
    if (decks[cur].src === src) return;
    const b = decks[1 - cur];
    if (b.src === src) return;
    b.el.muted = true;
    b.el.pause();
    loadDeck(b, src, at);
  };
  const held = () => halls[floor].picked?.pausedAt != null;
  /** Where the projector on your floor is aiming this frame (a full-length
   *  film only, not a reel's loop), so Pause can tell how far behind it is. */
  const aim = { floor: 0 as Floor | 0, src: "", at: 0 };
  const tryPlay = () => {
    const v = video;
    if (!v || !v.paused || held()) return;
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

  const END_CARD = 15;
  let seated = false;
  let seatFloor: Floor = 1;
  const seatAt = new THREE.Vector3();
  const nowShowing = (hall: HallRt): Showing => {
    if (hall.picked?.pausedAt != null) {
      return { film: hall.picked.film, index: -1, at: hall.picked.pausedAt, intermission: false, next: hall.picked.film, nextIn: 0 };
    }
    if (hall.picked) {
      const at = Date.now() / 1000 - hall.picked.start;
      if (at < hall.picked.film.runtime + 1) {
        return { film: hall.picked.film, index: -1, at: Math.max(0, at), intermission: false, next: hall.picked.film, nextIn: 0 };
      }
      // A picked episode ends on a "Next episode" card, then rolls on by itself.
      const nx = nextEpisode(hall.picked.film.key);
      if (nx) {
        const over = at - hall.picked.film.runtime;
        if (over < END_CARD) {
          return { film: hall.picked.film, index: -1, at: hall.picked.film.runtime, intermission: true, next: nx, nextIn: END_CARD - over };
        }
        hall.picked = { film: nx, start: hall.picked.start + hall.picked.film.runtime + END_CARD };
        return nowShowing(hall);
      }
      hall.picked = null;
    }
    return showingAt(Date.now() / 1000, hall.films);
  };
  let inside = false;
  let inAud = false;
  let floor: Floor = 1;
  let clock = 0;

  const containsP = (p: THREE.Vector3) => p.x > X0 && p.x < X1 && p.z > Z0 && p.z < Z1 && p.y < H;
  const floorAt = (p: THREE.Vector3): Floor => (p.y > SLAB - 0.6 ? 2 : 1);
  /** The floor you are on, with a metre of give, so the stairs cannot flip
   *  the projector between halls every frame on the way up. */
  const floorFor = (p: THREE.Vector3, was: Floor): Floor =>
    was === 2 ? (p.y > SLAB - 1.6 ? 2 : 1) : p.y > SLAB - 0.6 ? 2 : 1;
  const audP = (p: THREE.Vector3) => containsP(p) && p.x > LX + T;
  const hallUi = (f: Floor) => halls[f].showing;

  return {
    group,
    boxes,
    entrance: new THREE.Vector3(X0 + 2.5, 0, CZ),
    spawn: new THREE.Vector3(FRONT_X - DEPTH * 4.5, RISE * 5 + 0.05, CZ + 1.2),
    spawnUpstairs: new THREE.Vector3(FRONT_X - DEPTH * 4.5, F2 + RISE * 5 + 0.05, CZ + 1.2),
    snowMaterials: [brick, roofM, trimOut],
    contains: containsP,
    inAuditorium: audP,
    toggleSeat(p) {
      if (seated) {
        seated = false;
        return;
      }
      if (!audP(p)) return;
      seated = true;
      seatFloor = floorAt(p);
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
      // Wherever you sat, the view is from the best seat in that house: dead
      // centre, a third of the way back, eyes a little under the middle of
      // the picture, so the whole screen is framed with a sliver of curtain
      // either side, on a wide laptop and a portrait phone alike.
      const d = HALL_DEFS[seatFloor];
      const eye = new THREE.Vector3(BEST_X, d.bestY, CZ);
      const look = new THREE.Vector3(SCREEN_X, d.y - 0.15, CZ);
      const dist = SCREEN_X - BEST_X;
      const fitH = 2 * Math.atan((d.h * 1.12) / 2 / dist);
      const fitW = 2 * Math.atan((d.w * 1.08) / 2 / dist / Math.max(0.3, aspect));
      const fov = (Math.max(fitH, fitW) * 180) / Math.PI;
      return { eye, look, fov: Math.min(fov, 100) };
    },
    pick(key) {
      if (!key) {
        halls[floor].picked = null;
      } else {
        const f = LIBRARY.find((x) => x.key === key);
        if (f) {
          const hall = halls[floorOf(f)];
          hall.picked = { film: f, start: Date.now() / 1000 };
          hall.showing = nowShowing(hall);
        }
      }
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
        if (!held()) void video.play().catch(() => undefined);
      }
    },
    togglePause() {
      const hall = halls[floor];
      const now = Date.now() / 1000;
      const p = hall.picked;
      if (p?.pausedAt != null) {
        hall.picked = { film: p.film, start: now - p.pausedAt };
      } else {
        const showing = (hall.showing = nowShowing(hall));
        if (showing.intermission) return;
        // Hold the frame you are actually looking at, which is not always the
        // clock's: a deck that stalled to buffer (or is still catching up
        // after a load) runs behind it, so take how far behind from the deck.
        const deck = inside && decks.length ? decks[cur] : null;
        let lag = deck?.slip ?? 0;
        if (deck && video && aim.floor === floor && aim.src === loadedSrc && video.readyState >= 1) {
          const behind = aim.at - video.currentTime;
          if (Math.abs(behind) < 600) lag = behind;
        }
        const at = Math.max(0, Math.min(showing.film.runtime, showing.at - lag));
        if (deck) deck.slip = 0;
        hall.picked = { film: showing.film, start: now - at, pausedAt: at };
        if (video && !video.paused) video.pause();
      }
      hall.showing = nowShowing(hall);
      // A click: the moment to ask for sound.
      if (video && video.muted && !mutedNow) {
        video.muted = false;
        needsTap = false;
      }
    },
    attachScreen(host) {
      screenHost = host;
      placeDecks();
    },
    ui() {
      const showing = hallUi(floor);
      const otherF: Floor = floor === 1 ? 2 : 1;
      const other = hallUi(otherF);
      return {
        inside,
        inAuditorium: inAud,
        seated,
        canSit: inAud && !seated,
        title: (() => {
          const m = !showing.intermission ? playlistAt(showing.film, showing.at) : null;
          return m ? `${showing.film.title} · now ${m.part.title.replace(/^The Six-Flag War,?\s*/, "")}` : showing.film.title;
        })(),
        blurb: showing.film.blurb,
        at: showing.at,
        runtime: showing.film.runtime,
        intermission: showing.intermission,
        next: showing.next.title,
        nextIn: showing.nextIn,
        needsTap: needsTap && inside,
        key: showing.film.key,
        picked: !!halls[floor].picked,
        floor,
        hall: HALLS[floor].name,
        by: (showing.intermission ? showing.next.by : showing.film.by) ?? "",
        other: { floor: otherF, hall: HALLS[otherF].name, title: other.intermission ? other.next.title : other.film.title },
        nextEp: (() => {
          const playing = !showing.intermission ? playlistAt(showing.film, showing.at)?.part ?? showing.film : showing.film;
          const nx = nextEpisode(playing.key);
          return nx ? { key: nx.key, title: nx.title } : null;
        })(),
        endCard: halls[floor].picked && showing.intermission ? showing.nextIn : 0,
        paused: halls[floor].picked?.pausedAt != null,
        canPause: !showing.intermission,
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
        slip: decks[cur]?.slip ?? 0,
        onScreen: halls[floor].screenMat.map === halls[floor].cardTex ? "card" : "film",
        floor,
        curtains: [halls[1].open, halls[2].open],
      };
    },
    update(dt, player, muted) {
      mutedNow = muted;
      inside = containsP(player);
      floor = inside ? floorFor(player, floor) : 1;
      inAud = audP(player);
      if (seated && (!inAud || floorAt(player) !== seatFloor || Math.hypot(player.x - seatAt.x, player.z - seatAt.z) > 0.6)) seated = false;
      clock += dt;
      const dist = Math.hypot(player.x - CX, player.z - CZ);

      // Chase the marquee bulbs.
      const step = Math.floor(clock * 6);
      for (let i = 0; i < bulbs.length; i++) {
        bulbs[i].material = (Math.floor(i / 2) + step) % 3 === 0 ? bulbOff : bulbOn;
      }
      // Sweep the searchlights, twinkle the stars.
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        b.rotation.set(Math.sin(clock * 0.21 + i * 2.1) * 0.45, 0, -0.35 + Math.cos(clock * 0.17 + i * 1.3) * 0.3);
      }
      if (inside && floor === 2) {
        stars.forEach((m, i) => { m.opacity = 0.55 + 0.45 * Math.sin(clock * (1.3 + i * 0.7) + i * 2); });
      }

      for (const f of [1, 2] as const) {
        const hall = halls[f];
        const showing = (hall.showing = nowShowing(hall));
        const active = inside && f === floor;
        // A reel plays one world's loop at a time, after a title card.
        const moment = showing.intermission ? null : reelAt(showing.film, showing.at);
        // A marathon plays its parts back to back; a part may start partway
        // into a file it shares with the part before it.
        const part = showing.intermission ? null : playlistAt(showing.film, showing.at);
        const piece = part ? part.part : showing.film;
        const filmSrc = moment ? moment.src : piece.src;
        const filmAt = moment ? moment.at : part ? part.fileAt : (piece.offset ?? 0) + showing.at;
        const startOf = (x: Film) => (x.reel ? reelAt(x, 0)?.src ?? x.src : x.playlist ? x.playlist[0].src : x.src);
        const nextFilm = showing.next.playlist ? showing.next.playlist[0] : showing.next;
        const nextSrc = startOf(showing.next);
        // The projector serves the screen on your floor; outside, Screen 1.
        if (dist < WAKE_DIST && (active || (!inside && f === 1))) {
          // Thread the next film during the intermission so it starts on time.
          thread(showing.intermission ? nextSrc : filmSrc, showing.intermission ? (nextFilm.offset ?? 0) : filmAt);
          // Near the end of a marathon's part, thread the next part on the spare deck.
          const after = part ? showing.film.playlist![part.index + 1] : undefined;
          if (active && part && after && part.part.runtime - part.at < 20) preload(after.src, after.offset ?? 0);
        }
        const v = active ? video : null;
        if (v) v.loop = !!moment;
        const deck = v ? decks[cur] : null;
        if (deck && v && loadedSrc === filmSrc && v.readyState >= 2 && !v.seeking) deck.shown = true;
        const rolling = !!v && !showing.intermission && !moment?.card && loadedSrc === filmSrc && videoTex !== null && (v.readyState >= 2 || !!deck?.shown);
        if (moment?.card) {
          const s = moment.scene;
          posterImg({ key: `scene:${s.clip}`, poster: moment.poster });
          showCard(hall, showing.film.title.toUpperCase(), s.title, s.line, "", posterImgs.get(`scene:${s.clip}`) ?? null);
          if (v && !v.paused) v.pause();
          if (v && v.readyState >= 1 && loadedSrc === filmSrc && v.currentTime > 0.05) {
            try { v.currentTime = 0; } catch { /* not seekable yet */ }
          }
        } else if (showing.intermission) {
          posterImg(showing.next);
          showCard(hall, "NEXT UP", showing.next.title, `Starts in ${mmss(showing.nextIn)}`, credit(showing.next), posterImgs.get(showing.next.key) ?? null);
          if (v && !v.paused) v.pause();
        } else if (!rolling) {
          posterImg(showing.film);
          posterImg(piece);
          showCard(hall, "NOW SHOWING", piece.title, active ? "Threading the projector..." : piece.blurb, credit(piece), posterImgs.get(piece.key) ?? null);
        }

        if (active) {
          aim.floor = moment || showing.intermission ? 0 : f;
          aim.src = filmSrc;
          aim.at = filmAt;
        }
        const hold = hall.picked?.pausedAt != null;
        if (v && hold && !showing.intermission && loadedSrc === filmSrc) {
          // Paused: hold the frame, and only move it if it is not the one
          // the pause asked for (paused before the reel had caught up).
          if (!v.paused) v.pause();
          if (!moment && v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - filmAt) > 1.5 && clock - (deck?.seekedAt ?? -99) > 2) {
            if (deck) deck.seekedAt = clock;
            try { v.currentTime = filmAt; } catch { /* not seekable yet */ }
          }
          if (!needsTap) v.muted = muted;
        } else if (v && !showing.intermission && !moment?.card && loadedSrc === filmSrc) {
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
          } else if (v.readyState >= 1 && deck && !v.seeking) {
            // Behind is fine (we stalled to buffer: absorb it into the slip
            // and play on); far behind, or ahead, is a jump to the clock. At
            // most one jump every few seconds, so a slow connection cannot
            // be seeked into a standstill.
            const late = filmAt - deck.slip - v.currentTime;
            // A film you picked is a private screening: a stall pushes its
            // clock back instead of running up slip, so the end is never cut
            // off and the next episode waits for this one to really finish
            // (Kai, Dec 20: Part 2 "just cutting" and jumping back).
            if (late > 1.5 && late <= MAX_SLIP && hall.picked && deck.shown && !v.ended) hall.picked.start += late;
            else if (late > 1.5 && deck.slip + late <= MAX_SLIP) deck.slip += late;
            else if ((late > 1.5 || late < -1.5) && clock - deck.seekedAt > 4) {
              deck.slip = 0;
              deck.seekedAt = clock;
              try { v.currentTime = filmAt; } catch { /* not seekable yet */ }
            }
          }
          if (!needsTap) v.muted = muted;
          v.volume = inAud || screenHost ? 1 : 0.3;
          // play() on a video that has ended starts it again from 0, which
          // is how the end of a film replayed the start of the saga. Hold the
          // last frame until the programme moves on instead.
          if (!v.ended) tryPlay();
        }
        if (rolling && videoTex && hall.screenMat.map !== videoTex) {
          hall.screenMat.map = videoTex;
          hall.screenMat.needsUpdate = true;
        }
        // The curtains part for a film and draw half shut between films.
        const want = showing.intermission ? 0.6 : 1;
        hall.open += (want - hall.open) * (1 - Math.exp(-dt * 1.6));
        const W = hall.def.w;
        const edge = W / 2 + 0.6;
        const closed = edge;
        const openW = 1.1;
        const width = closed + (openW - closed) * hall.open;
        hall.curtains.forEach((c, i) => {
          const sgn = i === 0 ? -1 : 1;
          c.scale.z = width;
          c.position.z = CZ + sgn * (edge - width / 2);
        });
        // The room is lit by the picture while it plays, through the beam.
        const lit = rolling && v && !v.paused ? 1 : 0;
        const k = 1 - Math.exp(-dt * 3);
        hall.spillMat.opacity = THREE.MathUtils.lerp(hall.spillMat.opacity, lit ? 0.16 : 0.04, k);
        hall.beamMat.opacity = THREE.MathUtils.lerp(hall.beamMat.opacity, lit ? 0.035 : 0, k);
      }
      // Nobody on any floor: stop the film.
      if (!inside && video && !video.paused) video.pause();

      // The regulars.
      for (const r of regulars) {
        const g = r.avatar.group;
        g.visible = inside || dist < 18;
        if (!g.visible) continue;
        r.next -= dt;
        if (r.next <= 0) {
          r.next = 7 + Math.random() * 8;
          r.avatar.emote(r.emotes[Math.floor(Math.random() * r.emotes.length)]);
        }
        r.avatar.update(dt, 0, false);
      }
    },
    dispose() {
      for (const d of decks) {
        d.el.pause();
        d.el.removeAttribute("src");
        d.el.load();
      }
      decks.length = 0;
      video = null;
      holder?.remove();
      holder = null;
      screenHost = null;
      for (const r of regulars) {
        group.remove(r.avatar.group);
        r.avatar.dispose();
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

/** Exported for tests: the shape of the building. */
export const CINEMA_LAYOUT = { X0, X1, Z0, Z1, H, SLAB, F2, LX, MZ, SX0, SX1, STEPS, RUN, STEP_RISE, STAIR_Z1, KAI_FLOOR: 1 as Floor } as const;
