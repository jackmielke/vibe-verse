/**
 * GLOWWORM: a little worm eats its way round a garden maze while three
 * beetles hunt it. A lantern turns the tables for a few seconds.
 * Twist: every second garden is after dark, and you only see what your own
 * glow lights up. The side tunnel wraps round.
 */
import { type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const MAZE = [
  "####################",
  "#o.......##.......o#",
  "#.##.###.##.###.##.#",
  "#..................#",
  "#.##.#.######.#.##.#",
  "#....#...##...#....#",
  "####.###.##.###.####",
  "   #.#........#.#   ",
  "####.#.##--##.#.####",
  "    ...#GGGG#...    ",
  "####.#.######.#.####",
  "   #.#........#.#   ",
  "####.#.######.#.####",
  "#........##........#",
  "#.##.###.##.###.##.#",
  "#o.#............#.o#",
  "##.#.#.######.#.#.##",
  "#....#...##...#....#",
  "#.######.##.######.#",
  "#..................#",
  "####################",
];
const T = 8;
const OY = 14;
const COLS = 20;
const ROWS = MAZE.length;
const DIRS = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const; // up, left, down, right

interface Mob { x: number; y: number; d: number; acc: number }
interface Beetle extends Mob { mode: "home" | "out" | "eaten"; wait: number; kind: number }

export const glowworm: Cart = {
  id: "glowworm",
  title: "Glowworm",
  label: "lime",
  stripe: "green",
  blurb: "Eat the garden maze clean while three beetles hunt you.",
  howto: "The stick steers (you can turn early). Lanterns in the corners scare the beetles so you can eat them. Every second garden is in the dark.",
  create: (ctx: Ctx): Game => {
    let dots = new Set<number>();
    let lanterns = new Set<number>();
    let level = 0;
    let score = 0;
    let lives = 3;
    let scared = 0;
    let combo = 0;
    let pause = 0;
    let want = 1;
    let worm: Mob = { x: 0, y: 0, d: 1, acc: 0 };
    let beetles: Beetle[] = [];
    let chomp = 0;
    let t = 0;
    let deathT = 0;

    const cell = (c: number, r: number) => {
      if (r === 9 && (c < 0 || c >= COLS)) return " ";
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return "#";
      return MAZE[r][c];
    };
    const open = (c: number, r: number, beetle = false) => {
      const ch = cell(c, r);
      if (ch === "#") return false;
      if ((ch === "-" || ch === "G") && !beetle) return false;
      return true;
    };
    const place = () => {
      worm = { x: 10 * T, y: 15 * T + T / 2, d: 1, acc: 0 };
      want = 1;
      beetles = [0, 1, 2].map((k) => ({
        x: k === 0 ? 10 * T : (8.5 + k) * T + T / 2, y: (k === 0 ? 7 : 9) * T + T / 2, d: 1, acc: 0,
        mode: k === 0 ? "out" : "home", wait: k * 240, kind: k,
      }));
      scared = 0;
      pause = 60;
    };
    const fill = () => {
      level++;
      dots = new Set();
      lanterns = new Set();
      MAZE.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === ".") dots.add(r * COLS + c);
        if (ch === "o") lanterns.add(r * COLS + c);
      }));
      place();
    };
    fill();

    const centred = (m: Mob) => (m.x - T / 2) % T === 0 && (m.y - T / 2) % T === 0;
    const tileOf = (m: Mob) => [Math.floor(m.x / T), Math.floor(m.y / T)] as const;
    const stepPx = (m: Mob) => {
      m.x += DIRS[m.d][0];
      m.y += DIRS[m.d][1];
      if (m.x < -T / 2) m.x += COLS * T;
      if (m.x > COLS * T + T / 2) m.x -= COLS * T;
    };

    const beetleTarget = (b: Beetle): [number, number] => {
      const [wc, wr] = tileOf(worm);
      if (b.mode === "eaten") return [9, 7];
      if (scared > 0) return [Math.floor(ctx.rnd() * COLS), Math.floor(ctx.rnd() * ROWS)];
      if (b.kind === 0) return [wc, wr];
      if (b.kind === 1) return [wc + DIRS[worm.d][0] * 4, wr + DIRS[worm.d][1] * 4];
      const [bc, br] = tileOf(b);
      return Math.hypot(bc - wc, br - wr) > 7 ? [wc, wr] : [1, 19];
    };

    const moveBeetle = (b: Beetle) => {
      if (b.mode === "home") {
        b.wait--;
        if (b.wait > 0) return;
        // Walk to the gate column, then up out of the door.
        const gx = 10 * T;
        if (Math.abs(b.x - gx) > 0.5) { b.x += Math.sign(gx - b.x) * 0.5; return; }
        b.x = 10 * T;
        b.y -= 0.5;
        if (b.y <= 7 * T + T / 2) { b.y = 7 * T + T / 2; b.mode = "out"; b.d = ctx.rnd() < 0.5 ? 1 : 3; }
        return;
      }
      const sp = b.mode === "eaten" ? 2 : scared > 0 ? 0.5 : 0.8 + Math.min(0.2, level * 0.03);
      b.acc += sp;
      while (b.acc >= 1) {
        b.acc -= 1;
        if (centred(b)) {
          const [c, r] = tileOf(b);
          if (b.mode === "eaten" && c === 9 && r === 7) {
            b.mode = "home";
            b.wait = 30;
            b.x = 10 * T;
            b.y = 9 * T + T / 2;
            return;
          }
          const [tc, tr] = beetleTarget(b);
          let best = -1, bestD = Infinity;
          for (let d = 0; d < 4; d++) {
            if (d === (b.d + 2) % 4) continue;
            const nc = c + DIRS[d][0], nr = r + DIRS[d][1];
            if (!open(nc, nr, false)) continue;
            const dd = Math.hypot(nc - tc, nr - tr);
            if (dd < bestD) { bestD = dd; best = d; }
          }
          if (best < 0) best = (b.d + 2) % 4;
          b.d = best;
        }
        stepPx(b);
      }
    };

    return {
      tick(inp: Input) {
        if (lives <= 0) return;
        t++;
        if (deathT > 0) {
          deathT--;
          if (deathT === 0) { if (lives > 0) place(); }
          return;
        }
        if (pause > 0) { pause--; return; }
        const p = inp.p1;
        if (p.up) want = 0; else if (p.left) want = 1; else if (p.down) want = 2; else if (p.right) want = 3;
        // The worm: reverse at once, otherwise turn at a tile centre.
        if (want === (worm.d + 2) % 4) worm.d = want;
        worm.acc += 0.95 + Math.min(0.15, level * 0.02);
        while (worm.acc >= 1) {
          worm.acc -= 1;
          if (centred(worm)) {
            const [c, r] = tileOf(worm);
            const k = r * COLS + c;
            if (dots.delete(k)) {
              score += 10;
              chomp ^= 1;
              ctx.sfx({ k: "beep", f: chomp ? 520 : 390, d: 0.035, v: 0.35 });
            }
            if (lanterns.delete(k)) {
              score += 50;
              scared = 420;
              combo = 0;
              for (const b of beetles) if (b.mode === "out") b.d = (b.d + 2) % 4;
              ctx.sfx({ k: "beep", f: 200, d: 0.3, to: 800 });
            }
            if (open(c + DIRS[want][0], r + DIRS[want][1])) worm.d = want;
            if (!open(c + DIRS[worm.d][0], r + DIRS[worm.d][1])) break;
          }
          stepPx(worm);
        }
        if (scared > 0) { scared--; if (scared % 20 === 0) ctx.sfx({ k: "beep", f: 160, d: 0.05, v: 0.25 }); }
        for (const b of beetles) moveBeetle(b);
        for (const b of beetles) {
          if (b.mode !== "out") continue;
          if (Math.abs(b.x - worm.x) < 5 && Math.abs(b.y - worm.y) < 5) {
            if (scared > 0) {
              b.mode = "eaten";
              combo++;
              score += 200 * combo;
              ctx.sfx({ k: "beep", f: 400, d: 0.25, to: 1600 });
            } else {
              lives--;
              deathT = 100;
              ctx.sfx({ k: "beep", f: 700, d: 0.9, to: 80 });
              return;
            }
          }
        }
        if (dots.size === 0 && lanterns.size === 0) { score += 500; fill(); ctx.sfx({ k: "beep", f: 523, d: 0.5, to: 1046 }); }
      },
      draw(fb: Fb) {
        fb.clear("black");
        fb.num(score, 50, 1, "lime");
        for (let i = 0; i < lives; i++) fb.rect(110 + i * 8, 4, 5, 3, "lime");
        fb.text("L" + level, 145, 3, "grey");
        const dark = level % 2 === 0;
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const ch = MAZE[r][c];
            const x = c * T, y = OY + r * T;
            if (ch === "#") fb.rect(x + 1, y + 1, T - 2, T - 2, "green");
            else if (ch === "-") fb.rect(x, y + 3, T, 2, "tan");
            const k = r * COLS + c;
            if (dots.has(k)) fb.rect(x + 3, y + 3, 2, 2, "tan");
            if (lanterns.has(k) && t % 30 < 20) fb.rect(x + 2, y + 2, 4, 4, "yellow");
          }
        }
        for (const b of beetles) {
          const col = b.mode === "eaten" ? "coal" : scared > 0 ? (scared < 90 && t % 16 < 8 ? "white" : "blue") : (["red", "pink", "orange"] as const)[b.kind];
          fb.sprite([".X.X.", "XXXXX", "X.X.X", "XXXXX", "X...X"], b.x - 2.5, OY + b.y - 2.5, col);
        }
        if (deathT === 0 || deathT % 10 < 5) {
          const horiz = worm.d % 2 === 1;
          const bodyCol = "yellow";
          fb.rect(worm.x - 3, OY + worm.y - 3, 6, 6, bodyCol);
          // The head's eye looks where it is going.
          fb.rect(worm.x - 1 + DIRS[worm.d][0] * 2, OY + worm.y - 1 + DIRS[worm.d][1] * 2, horiz ? 1 : 2, horiz ? 2 : 1, "black");
        }
        if (dark) {
          // Only the worm's own glow lights the garden.
          for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            const d = Math.hypot(c * T + 4 - worm.x, r * T + 4 - worm.y);
            if (d > 30) fb.rect(c * T, OY + r * T, T, T, "black");
          }
        }
        if (pause > 0) fb.center(dark ? "GARDEN " + level + " AFTER DARK" : "GARDEN " + level, OY + 9 * T + 2, "yellow");
      },
      score: () => score,
      over: () => lives <= 0,
    };
  },
};
