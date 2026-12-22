/**
 * PHOSPHOR 77: the console every cartridge plugs into.
 *
 * An original woodgrain home console of our own, built as a tribute to the
 * late 1970s machines the Vibe Verse grew up on. Nothing here is copied from
 * one: the palette, the font, the sprites and every game are ours. What is
 * borrowed is the spirit: a tiny screen, a handful of colours, chunky
 * pixels, square-wave beeps and one button.
 *
 * The screen is 160 by 192 pixels and is shown at 4:3, so a pixel is wider
 * than it is tall, the way a TV of the period drew it. Games draw only
 * through `Fb` (rectangles, sprites, a 3 by 5 font) in the sixteen colours
 * of `PAL`, and run at a fixed 60 ticks a second, so everything is
 * deterministic and a test can step it without a frame rate.
 */

export const W = 160;
export const H = 192;
export const TICK = 1 / 60;

/** Sixteen colours. Index them by name through `C`. */
export const C = {
  black: "#000000",
  coal: "#343434",
  grey: "#848484",
  white: "#ececec",
  red: "#c8402c",
  orange: "#d87a2c",
  yellow: "#e8c848",
  lime: "#94d04c",
  green: "#348c3c",
  teal: "#2c9c94",
  cyan: "#6cc4e4",
  blue: "#3854c4",
  navy: "#18206c",
  purple: "#8444b4",
  pink: "#e07ca4",
  brown: "#74502c",
  tan: "#c49c68",
} as const;
export type Col = keyof typeof C;

/** One player's controller: a stick, one button, and (for paddle games) a pointer on the screen. */
export interface Pad {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  /** True on the one tick the button went down. */
  hit: boolean;
}

export interface Pointer {
  /** Screen pixels, 0..W and 0..H. */
  x: number;
  y: number;
  /** A finger or mouse is over the screen and has moved since the cart started. */
  active: boolean;
  /** Pressed this tick (a tap or a click). */
  hit: boolean;
}

export interface Input {
  p1: Pad;
  p2: Pad;
  pointer: Pointer;
}

export const emptyPad = (): Pad => ({ left: false, right: false, up: false, down: false, fire: false, hit: false });
export const emptyInput = (): Input => ({ p1: emptyPad(), p2: emptyPad(), pointer: { x: W / 2, y: H / 2, active: false, hit: false } });

/** What a cartridge can ask for a sound. The console turns it into beeps. */
export type Sfx =
  | { k: "beep"; f: number; d: number; to?: number; wave?: OscillatorType; v?: number }
  | { k: "noise"; d: number; v?: number; lo?: boolean };

/** Everything a cartridge is handed when it starts. */
export interface Ctx {
  players: 1 | 2;
  /** Seeded random, 0..1. */
  rnd: () => number;
  sfx: (s: Sfx) => void;
}

/** A running cartridge. One `tick` is one sixtieth of a second. */
export interface Game {
  tick(input: Input): void;
  draw(fb: Fb): void;
  /** The score this run is judged on (the left player in two-player games). */
  score(): number;
  /** The run has ended; the console shows GAME OVER and fire starts again. */
  over(): boolean;
  /** For two-player cartridges, who won, shown under GAME OVER. */
  verdict?(): string;
}

export interface Cart {
  id: string;
  title: string;
  /** The label's colour and its stripe. */
  label: Col;
  stripe: Col;
  /** One line for the shelf. */
  blurb: string;
  /** How to play, shown on the shelf card. */
  howto: string;
  /** Offers a two-player game on one keyboard. */
  twoPlayer?: boolean;
  /** Plays with the pointer as a paddle or a crosshair. */
  pointer?: boolean;
  create(ctx: Ctx): Game;
}

// ---------------------------------------------------------------------------
// The framebuffer
// ---------------------------------------------------------------------------

/** A 3 by 5 font, our own. Each glyph is five rows of three bits. */
const FONT: Record<string, number[]> = {
  "0": [7, 5, 5, 5, 7], "1": [2, 6, 2, 2, 7], "2": [7, 1, 7, 4, 7], "3": [7, 1, 3, 1, 7], "4": [5, 5, 7, 1, 1],
  "5": [7, 4, 7, 1, 7], "6": [7, 4, 7, 5, 7], "7": [7, 1, 2, 2, 2], "8": [7, 5, 7, 5, 7], "9": [7, 5, 7, 1, 7],
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2],
  K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2],
  Z: [7, 1, 2, 4, 7], " ": [0, 0, 0, 0, 0], ".": [0, 0, 0, 0, 2], ",": [0, 0, 0, 2, 4], "!": [2, 2, 2, 0, 2],
  "?": [6, 1, 2, 0, 2], "-": [0, 0, 7, 0, 0], ":": [0, 2, 0, 2, 0], "'": [2, 2, 0, 0, 0], "/": [1, 1, 2, 4, 4],
  "+": [0, 2, 7, 2, 0], "=": [0, 7, 0, 7, 0], "<": [1, 2, 4, 2, 1], ">": [4, 2, 1, 2, 4], "*": [5, 2, 7, 2, 5],
  "#": [5, 7, 5, 7, 5], "(": [1, 2, 2, 2, 1], ")": [4, 2, 2, 2, 4],
};

export class Fb {
  readonly x: CanvasRenderingContext2D;
  constructor(readonly canvas: HTMLCanvasElement) {
    canvas.width = W;
    canvas.height = H;
    this.x = canvas.getContext("2d")!;
    this.x.imageSmoothingEnabled = false;
  }
  clear(c: Col = "black") {
    this.x.fillStyle = C[c];
    this.x.fillRect(0, 0, W, H);
  }
  rect(x: number, y: number, w: number, h: number, c: Col) {
    if (w <= 0 || h <= 0) return;
    this.x.fillStyle = C[c];
    this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  /** A one-pixel line (Bresenham), for the vector-ish games. */
  line(x0: number, y0: number, x1: number, y1: number, c: Col) {
    this.x.fillStyle = C[c];
    let ax = Math.round(x0), ay = Math.round(y0);
    const bx = Math.round(x1), by = Math.round(y1);
    const dx = Math.abs(bx - ax), dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 400; n++) {
      this.x.fillRect(ax, ay, 1, 1);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ax += sx; }
      if (e2 <= dx) { err += dx; ay += sy; }
    }
  }
  /** A sprite from rows of "X" (set) and anything else (clear). */
  sprite(rows: readonly string[], x: number, y: number, c: Col, flip = false, scale = 1) {
    this.x.fillStyle = C[c];
    const rx = Math.round(x);
    const ry = Math.round(y);
    for (let j = 0; j < rows.length; j++) {
      const r = rows[j];
      for (let i = 0; i < r.length; i++) {
        if (r[i] !== "X") continue;
        const ix = flip ? r.length - 1 - i : i;
        this.x.fillRect(rx + ix * scale, ry + j * scale, scale, scale);
      }
    }
  }
  /** Text in the console's font. Returns the width in pixels. */
  text(s: string, x: number, y: number, c: Col, scale = 1): number {
    this.x.fillStyle = C[c];
    let cx = Math.round(x);
    const cy = Math.round(y);
    for (const ch of s.toUpperCase()) {
      const g = FONT[ch] ?? FONT["?"];
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 3; i++) if (g[j] & (4 >> i)) this.x.fillRect(cx + i * scale, cy + j * scale, scale, scale);
      }
      cx += 4 * scale;
    }
    return s.length * 4 * scale - scale;
  }
  center(s: string, y: number, c: Col, scale = 1) {
    const w = s.length * 4 * scale - scale;
    this.text(s, Math.floor((W - w) / 2), y, c, scale);
  }
  /** A number right-aligned on x, the way scores sat in the corners. */
  num(n: number, xRight: number, y: number, c: Col, scale = 2) {
    const s = String(Math.max(0, Math.floor(n)));
    const w = s.length * 4 * scale - scale;
    this.text(s, xRight - w, y, c, scale);
  }
}

export const textWidth = (s: string, scale = 1) => s.length * 4 * scale - scale;

// ---------------------------------------------------------------------------
// Helpers every cartridge uses
// ---------------------------------------------------------------------------

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Axis-aligned boxes overlap. */
export const hit = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

/** Mulberry32: a small seeded random. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stick as -1, 0 or 1. */
export const axisX = (p: Pad) => (p.left ? -1 : 0) + (p.right ? 1 : 0);
export const axisY = (p: Pad) => (p.up ? -1 : 0) + (p.down ? 1 : 0);
