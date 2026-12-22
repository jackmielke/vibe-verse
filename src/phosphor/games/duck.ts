/**
 * DUCK CROSSING: walk a mother duck across five lanes of traffic and over a
 * river of drifting logs and turtles to the five nests on the far bank.
 * Twist: a lost duckling waits on the verge; carry it home for a big bonus.
 * Turtles dive now and then. Fill all five nests for a faster day.
 */
import { type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const L = 12; // lane height
const TOP = 14;
// Rows top to bottom: 0 nests, 1-5 river, 6 verge, 7-11 road, 12 start.
const ROWS = 13;
const NESTS = [12, 44, 76, 108, 140];

interface Thing { x: number; w: number; kind: "car" | "truck" | "log" | "turtle"; dive?: number }
interface Lane { row: number; v: number; things: Thing[] }

const CAR = ["..XXXX..", "XXXXXXXX", "XXXXXXXX", ".X....X."];
const DUCK = ["..XX.", ".XXXO", "XXXX.", ".XXX.", ".X.X."];

export const duck: Cart = {
  id: "duck",
  title: "Duck Crossing",
  label: "yellow",
  stripe: "teal",
  blurb: "Get a mother duck over the road and the river to her nests.",
  howto: "Each tap of the stick is one hop. Ride logs and turtles over the water, but turtles dive. Pick up the lost duckling for a bonus.",
  create: (ctx: Ctx): Game => {
    let day = 0;
    let lanes: Lane[] = [];
    let nests = NESTS.map(() => false);
    let dx = W / 2 - 3, row = 12;
    let maxRow = 12;
    let score = 0;
    let lives = 4;
    let clock = 0;
    let dead = 0;
    let carrying = false;
    let duckling: { x: number; v: number } | null = null;
    let prev = { up: false, down: false, left: false, right: false };

    const yOf = (r: number) => TOP + r * L;
    const build = () => {
      day++;
      const f = 1 + (day - 1) * 0.18;
      const mk = (r: number, v: number, kind: Thing["kind"], w: number, gap: number, n: number): Lane => {
        const things: Thing[] = [];
        for (let i = 0; i < n; i++) things.push({ x: i * (w + gap) + ctx.rnd() * 6, w, kind, dive: kind === "turtle" && i === 0 ? 0 : undefined });
        return { row: r, v: v * f, things };
      };
      lanes = [
        mk(1, 0.45, "log", 40, 30, 3),
        mk(2, -0.6, "turtle", 24, 28, 4),
        mk(3, 0.8, "log", 56, 40, 2),
        mk(4, 0.35, "log", 30, 24, 4),
        mk(5, -0.7, "turtle", 18, 26, 4),
        mk(7, -0.9, "truck", 22, 50, 3),
        mk(8, 0.7, "car", 8, 44, 4),
        mk(9, -0.55, "car", 8, 30, 4),
        mk(10, 1.1, "car", 8, 60, 3),
        mk(11, -0.5, "car", 8, 36, 4),
      ];
      nests = NESTS.map(() => false);
      reset();
    };
    const reset = () => {
      dx = W / 2 - 3;
      row = 12;
      maxRow = 12;
      clock = 60 * 40;
      carrying = false;
      duckling = { x: ctx.rnd() * (W - 8), v: 0.25 };
    };
    build();

    const die = () => {
      lives--;
      dead = 70;
      ctx.sfx({ k: "beep", f: 500, d: 0.6, to: 70 });
    };

    return {
      tick(inp: Input) {
        if (lives <= 0) return;
        if (dead > 0) { dead--; if (dead === 0 && lives > 0) reset(); return; }
        const p = inp.p1;
        const tap = (k: "up" | "down" | "left" | "right") => p[k] && !prev[k];
        let hopped = false;
        if (tap("up") && row > 0) { row--; hopped = true; }
        else if (tap("down") && row < 12) { row++; hopped = true; }
        else if (tap("left")) { dx = Math.max(0, dx - 8); hopped = true; }
        else if (tap("right")) { dx = Math.min(W - 6, dx + 8); hopped = true; }
        prev = { up: p.up, down: p.down, left: p.left, right: p.right };
        if (hopped) ctx.sfx({ k: "beep", f: 330 + (12 - row) * 30, d: 0.03, v: 0.35 });
        if (row < maxRow) { maxRow = row; score += 10; }

        for (const ln of lanes) {
          for (const th of ln.things) {
            th.x += ln.v;
            if (ln.v > 0 && th.x > W + 4) th.x -= W + th.w + 30;
            if (ln.v < 0 && th.x + th.w < -4) th.x += W + th.w + 30;
            if (th.dive !== undefined) th.dive = (th.dive + 1) % 360;
          }
        }
        if (duckling) {
          duckling.x += duckling.v;
          if (duckling.x < 0 || duckling.x > W - 6) duckling.v = -duckling.v;
          if (row === 6 && Math.abs(duckling.x - dx) < 6) { carrying = true; duckling = null; ctx.sfx({ k: "beep", f: 900, d: 0.1, to: 1300 }); }
        }

        const lane = lanes.find((l) => l.row === row);
        if (row >= 7 && row <= 11 && lane) {
          if (lane.things.some((th) => dx + 5 > th.x + 1 && dx < th.x + th.w - 1)) return die();
        }
        if (row >= 1 && row <= 5 && lane) {
          const on = lane.things.find((th) => dx + 4 > th.x && dx + 1 < th.x + th.w && !(th.dive !== undefined && th.dive > 250));
          if (!on) { ctx.sfx({ k: "noise", d: 0.4 }); return die(); }
          dx += lane.v;
          if (dx < -2 || dx > W - 4) return die();
        }
        if (row === 0) {
          const n = NESTS.findIndex((nx, i) => !nests[i] && Math.abs(nx - dx) < 7);
          if (n < 0) return die();
          nests[n] = true;
          score += 50 + Math.floor(clock / 6) + (carrying ? 200 : 0);
          ctx.sfx({ k: "beep", f: 523, d: 0.25, to: 784 });
          if (nests.every(Boolean)) { score += 1000; build(); } else reset();
          return;
        }
        if (--clock <= 0) die();
      },
      draw(fb: Fb) {
        fb.clear("black");
        fb.num(score, 50, 1, "yellow");
        for (let i = 0; i < lives - 1; i++) fb.sprite(DUCK, 104 + i * 7, 2, "yellow");
        fb.text("DAY " + day, 128, 3, "grey");
        // Bank, river, verge, road, start.
        fb.rect(0, yOf(0), W, L, "green");
        fb.rect(0, yOf(1), W, L * 5, "navy");
        fb.rect(0, yOf(6), W, L, "lime");
        fb.rect(0, yOf(7), W, L * 5, "coal");
        for (let r = 8; r <= 11; r++) for (let x = 4; x < W; x += 16) fb.rect(x, yOf(r) - 1, 8, 1, "grey");
        fb.rect(0, yOf(12), W, L, "lime");
        NESTS.forEach((nx, i) => {
          fb.rect(nx - 2, yOf(0) + 2, 10, L - 3, "brown");
          if (nests[i]) fb.sprite(DUCK, nx, yOf(0) + 4, "yellow");
        });
        for (const ln of lanes) {
          const y = yOf(ln.row);
          for (const th of ln.things) {
            if (th.kind === "log") { fb.rect(th.x, y + 2, th.w, L - 4, "brown"); fb.rect(th.x + 2, y + 4, th.w - 4, 1, "tan"); }
            else if (th.kind === "turtle") {
              if (th.dive !== undefined && th.dive > 250) { if (th.dive < 300) for (let k = 0; k < th.w; k += 8) fb.rect(th.x + k + 1, y + 5, 5, 2, "teal"); continue; }
              for (let k = 0; k < th.w; k += 8) { fb.rect(th.x + k, y + 3, 7, 6, "teal"); fb.rect(th.x + k + 2, y + 4, 3, 3, "green"); }
            } else if (th.kind === "truck") { fb.rect(th.x, y + 2, th.w, L - 4, "white"); fb.rect(ln.v < 0 ? th.x : th.x + th.w - 5, y + 2, 5, L - 4, "red"); }
            else fb.sprite(CAR, th.x, y + 4, (["red", "pink", "cyan", "orange", "purple"] as const)[ln.row - 7], ln.v < 0);
          }
        }
        if (duckling) fb.sprite(["XX.", "XXX", "X.X"], duckling.x, yOf(6) + 5, "orange");
        if (dead === 0 || dead % 8 < 4) {
          fb.sprite(DUCK, dx, yOf(row) + 3, dead > 0 ? "red" : "white");
          if (carrying) fb.rect(dx - 2, yOf(row) + 6, 2, 2, "orange");
        }
        // Time bar.
        const tw = Math.max(0, (clock / (60 * 40)) * 60);
        fb.rect(W - 4 - tw, H - 6, tw, 3, clock < 600 ? "red" : "lime");
      },
      score: () => score,
      over: () => lives <= 0,
    };
  },
};
