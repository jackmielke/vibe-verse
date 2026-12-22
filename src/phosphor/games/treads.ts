/**
 * TREADS: two little tanks, one walled yard, two minutes.
 * Twist: every shell bounces once off a wall, so bank shots round cover are
 * the trick, and a hit tank spins out for a moment. Most hits wins.
 */
import { hit, type Cart, type Ctx, type Fb, type Game, type Input, type Pad, H, W } from "../core";

const TOP = 14;
const WALLS: Array<[number, number, number, number]> = [
  [0, TOP, W, 3], [0, H - 3, W, 3], [0, TOP, 3, H - TOP], [W - 3, TOP, 3, H - TOP],
  [36, 44, 6, 30], [118, 44, 6, 30], [36, 132, 6, 30], [118, 132, 6, 30],
  [64, 98, 32, 6], [76, 60, 8, 18], [76, 124, 8, 18], [14, 98, 12, 6], [134, 98, 12, 6],
];
const DIRS = 16;
const LENGTH = 60 * 120;

interface Tank { x: number; y: number; a: number; cool: number; spin: number; hits: number; col: "orange" | "cyan" }
interface Shell { x: number; y: number; vx: number; vy: number; bounces: number; life: number; owner: number }

const ang = (a: number) => (a / DIRS) * Math.PI * 2;
const blocked = (x: number, y: number, r: number) => WALLS.some(([wx, wy, ww, wh]) => hit(x - r, y - r, r * 2, r * 2, wx, wy, ww, wh));

export const treads: Cart = {
  id: "treads",
  title: "Treads",
  label: "green",
  stripe: "orange",
  blurb: "Tank duel in a walled yard. Shells bounce once.",
  howto: "Left and right turn, up drives, down reverses, fire shoots. Bank shots off the walls. Two players: WASD and Space, arrows and Enter.",
  twoPlayer: true,
  create: (ctx: Ctx): Game => {
    const tanks: Tank[] = [
      { x: 16, y: TOP + 20, a: 4, cool: 0, spin: 0, hits: 0, col: "orange" },
      { x: W - 16, y: H - 20, a: 12, cool: 0, spin: 0, hits: 0, col: "cyan" },
    ];
    let shells: Shell[] = [];
    let clock = LENGTH;
    let t = 0;
    let think = 0;
    let aiTurn = 0;

    const drive = (tk: Tank, p: Pad, idx: number) => {
      if (tk.spin > 0) {
        tk.spin--;
        if (tk.spin % 3 === 0) tk.a = (tk.a + 1) % DIRS;
        return;
      }
      if (t % 4 === 0) {
        if (p.left) tk.a = (tk.a + DIRS - 1) % DIRS;
        if (p.right) tk.a = (tk.a + 1) % DIRS;
      }
      const sp = p.up ? 0.7 : p.down ? -0.45 : 0;
      if (sp) {
        const nx = tk.x + Math.cos(ang(tk.a)) * sp;
        const ny = tk.y + Math.sin(ang(tk.a)) * sp;
        if (!blocked(nx, tk.y, 4)) tk.x = nx;
        if (!blocked(tk.x, ny, 4)) tk.y = ny;
        if (t % 10 === 0) ctx.sfx({ k: "noise", d: 0.05, v: 0.15, lo: true });
      }
      if (tk.cool > 0) tk.cool--;
      if (p.hit && tk.cool === 0 && shells.filter((s) => s.owner === idx).length < 2) {
        tk.cool = 30;
        shells.push({ x: tk.x + Math.cos(ang(tk.a)) * 6, y: tk.y + Math.sin(ang(tk.a)) * 6, vx: Math.cos(ang(tk.a)) * 1.8, vy: Math.sin(ang(tk.a)) * 1.8, bounces: 1, life: 200, owner: idx });
        ctx.sfx({ k: "noise", d: 0.15, lo: true });
      }
    };

    // The computer: turn toward you, drive, and fire when lined up. When a
    // wall is in the way it backs off and swings round for a moment.
    let lastX = 0, lastY = 0, stuck = 0;
    const ai = (): Pad => {
      const me = tanks[1], you = tanks[0];
      const p: Pad = { left: false, right: false, up: false, down: false, fire: false, hit: false };
      const want = Math.round((Math.atan2(you.y - me.y, you.x - me.x) / (Math.PI * 2)) * DIRS + DIRS) % DIRS;
      let diff = (want - me.a + DIRS) % DIRS;
      if (diff > DIRS / 2) diff -= DIRS;
      const moved = Math.hypot(me.x - lastX, me.y - lastY);
      lastX = me.x;
      lastY = me.y;
      if (aiTurn > 0) {
        aiTurn--;
        if (aiTurn > 30) p.down = true;
        else { p.right = think % 2 === 0; p.left = !p.right; p.up = aiTurn < 16; }
        return p;
      }
      if (diff < 0) p.left = true; else if (diff > 0) p.right = true;
      const dist = Math.hypot(you.x - me.x, you.y - me.y);
      p.up = dist > 30 && Math.abs(diff) <= 2;
      stuck = p.up && moved < 0.2 ? stuck + 1 : 0;
      if (stuck > 12) { stuck = 0; think++; aiTurn = 50; }
      if (diff === 0 && ctx.rnd() < 0.06) p.hit = true;
      else if (ctx.rnd() < 0.004) p.hit = true; // a hopeful bank shot
      return p;
    };

    return {
      tick(inp: Input) {
        if (clock <= 0) return;
        t++;
        clock--;
        drive(tanks[0], inp.p1, 0);
        drive(tanks[1], ctx.players === 2 ? inp.p2 : ai(), 1);
        for (const s of shells) {
          s.life--;
          const nx = s.x + s.vx, ny = s.y + s.vy;
          if (blocked(nx, ny, 0.5)) {
            if (s.bounces-- <= 0) { s.life = 0; continue; }
            if (blocked(nx, s.y, 0.5)) s.vx = -s.vx;
            if (blocked(s.x, ny, 0.5)) s.vy = -s.vy;
            ctx.sfx({ k: "beep", f: 900, d: 0.03, v: 0.3 });
          } else { s.x = nx; s.y = ny; }
          tanks.forEach((tk, i) => {
            if (s.life <= 0 || i === s.owner) return; // your own shells pass you by
            if (Math.abs(s.x - tk.x) < 4 && Math.abs(s.y - tk.y) < 4) {
              s.life = 0;
              if (tk.spin > 0) return;
              tanks[1 - i].hits++;
              tk.spin = 60;
              ctx.sfx({ k: "beep", f: 300, d: 0.5, to: 50 });
            }
          });
        }
        shells = shells.filter((s) => s.life > 0);
        if (clock < 600 && clock % 60 === 0) ctx.sfx({ k: "beep", f: 880, d: 0.05 });
      },
      draw(fb: Fb) {
        fb.clear("tan");
        const sec = Math.ceil(clock / 60);
        fb.rect(0, 0, W, TOP, "black");
        fb.num(tanks[0].hits, 30, 1, "orange");
        fb.num(tanks[1].hits, W - 6, 1, "cyan");
        fb.center(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`, 4, clock < 600 ? "red" : "white");
        for (const [x, y, w, h] of WALLS) fb.rect(x, y, w, h, "brown");
        for (const tk of tanks) {
          const a = ang(tk.a);
          const c = tk.spin > 0 && t % 6 < 3 ? "white" : tk.col;
          // Body: a square of treads, then the barrel toward the aim.
          fb.rect(tk.x - 4, tk.y - 4, 8, 8, "black");
          fb.rect(tk.x - 3, tk.y - 3, 6, 6, c);
          fb.line(tk.x, tk.y, tk.x + Math.cos(a) * 6, tk.y + Math.sin(a) * 6, "black");
        }
        for (const s of shells) fb.rect(s.x - 0.5, s.y - 0.5, 2, 2, "black");
      },
      score: () => tanks[0].hits,
      over: () => clock <= 0,
      verdict: () => {
        const [a, b] = [tanks[0].hits, tanks[1].hits];
        if (a === b) return "A DRAW";
        if (ctx.players === 2) return a > b ? "ORANGE WINS" : "BLUE WINS";
        return a > b ? "YOU WIN" : "CPU WINS";
      },
    };
  },
};
