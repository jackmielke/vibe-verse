/**
 * DRIFT: a little ship in a field of tumbling rocks, and no brakes.
 * Rocks split in two when hit, and the screen wraps at every edge.
 * Twist: a gold comet crosses now and then; shoot it for a shield that
 * soaks up one hit. Down hops to a random spot (risky).
 */
import { type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const TOP = 12;
const FH = H - TOP;

interface Rock { x: number; y: number; vx: number; vy: number; r: number; pts: number[]; spin: number; a: number }
interface Shot { x: number; y: number; vx: number; vy: number; life: number }

const wrapX = (x: number) => ((x % W) + W) % W;
const wrapY = (y: number) => ((((y - TOP) % FH) + FH) % FH) + TOP;

export const drift: Cart = {
  id: "drift",
  title: "Drift",
  label: "navy",
  stripe: "cyan",
  blurb: "Thrust, spin and shoot through a field of splitting rocks.",
  howto: "Left and right spin, up thrusts, fire shoots, down hops somewhere else. Shoot the gold comet for a shield.",
  create: (ctx: Ctx): Game => {
    let x = W / 2, y = TOP + FH / 2, vx = 0, vy = 0, a = -Math.PI / 2;
    let rocks: Rock[] = [];
    let shots: Shot[] = [];
    let lives = 3;
    let score = 0;
    let wave = 0;
    let dead = 0;
    let safe = 90;
    let cool = 0;
    let shield = false;
    let comet: { x: number; y: number; vx: number } | null = null;
    let cometIn = 900;
    let hop = 0;
    let beat = 0;
    let t = 0;

    const rock = (rx: number, ry: number, r: number): Rock => {
      const pts: number[] = [];
      for (let i = 0; i < 8; i++) pts.push(r * (0.75 + ctx.rnd() * 0.35));
      const ang = ctx.rnd() * Math.PI * 2;
      const sp = (0.25 + ctx.rnd() * 0.35) * (r < 6 ? 1.6 : r < 10 ? 1.25 : 1) * (1 + wave * 0.08);
      return { x: rx, y: ry, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r, pts, spin: (ctx.rnd() - 0.5) * 0.04, a: 0 };
    };
    const newWave = () => {
      wave++;
      rocks = [];
      for (let i = 0; i < 3 + wave; i++) {
        const edge = ctx.rnd() < 0.5;
        rocks.push(rock(edge ? 0 : ctx.rnd() * W, edge ? TOP + ctx.rnd() * FH : TOP, 13));
      }
    };
    newWave();

    const split = (i: number) => {
      const r = rocks[i];
      rocks.splice(i, 1);
      score += r.r > 10 ? 20 : r.r > 6 ? 50 : 100;
      ctx.sfx({ k: "noise", d: r.r > 10 ? 0.3 : 0.15, lo: r.r > 6 });
      if (r.r > 6) for (let k = 0; k < 2; k++) rocks.push(rock(r.x, r.y, r.r > 10 ? 8 : 4.5));
    };

    return {
      tick(inp: Input) {
        if (lives <= 0) return;
        t++;
        const p = inp.p1;
        if (dead > 0) {
          dead--;
          if (dead === 0) { x = W / 2; y = TOP + FH / 2; vx = vy = 0; a = -Math.PI / 2; safe = 120; }
        } else {
          if (p.left) a -= 0.075;
          if (p.right) a += 0.075;
          if (p.up) {
            vx += Math.cos(a) * 0.045;
            vy += Math.sin(a) * 0.045;
            if (t % 6 === 0) ctx.sfx({ k: "noise", d: 0.06, v: 0.25, lo: true });
          }
          vx *= 0.992;
          vy *= 0.992;
          x = wrapX(x + vx);
          y = wrapY(y + vy);
          if (cool > 0) cool--;
          if (p.hit && cool === 0 && shots.length < 4) {
            shots.push({ x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 5, vx: Math.cos(a) * 3 + vx, vy: Math.sin(a) * 3 + vy, life: 50 });
            cool = 6;
            ctx.sfx({ k: "beep", f: 1200, d: 0.05, to: 500 });
          }
          if (p.down && hop === 0) {
            x = ctx.rnd() * W;
            y = TOP + ctx.rnd() * FH;
            vx = vy = 0;
            hop = 60;
            ctx.sfx({ k: "beep", f: 200, d: 0.12, to: 1600 });
          }
          if (safe > 0) safe--;
        }
        if (hop > 0) hop--;
        for (const s of shots) { s.x = wrapX(s.x + s.vx); s.y = wrapY(s.y + s.vy); s.life--; }
        shots = shots.filter((s) => s.life > 0);
        for (const r of rocks) { r.x = wrapX(r.x + r.vx); r.y = wrapY(r.y + r.vy); r.a += r.spin; }
        for (let i = rocks.length - 1; i >= 0; i--) {
          const r = rocks[i];
          const si = shots.findIndex((s) => Math.hypot(s.x - r.x, s.y - r.y) < r.r);
          if (si >= 0) { shots.splice(si, 1); split(i); continue; }
          if (dead === 0 && safe === 0 && Math.hypot(x - r.x, (y - r.y) * 1.2) < r.r + 2) {
            if (shield) { shield = false; split(i); safe = 40; ctx.sfx({ k: "beep", f: 800, d: 0.2, to: 200 }); continue; }
            lives--;
            dead = 90;
            ctx.sfx({ k: "noise", d: 0.8, lo: true });
            split(i);
          }
        }
        // The comet.
        if (comet) {
          comet.x += comet.vx;
          if (comet.x < -10 || comet.x > W + 10) comet = null;
          else {
            const ci = shots.findIndex((s) => comet && Math.abs(s.x - comet.x) < 5 && Math.abs(s.y - comet.y) < 4);
            if (ci >= 0) {
              shots.splice(ci, 1);
              comet = null;
              shield = true;
              score += 250;
              ctx.sfx({ k: "beep", f: 660, d: 0.25, to: 1320 });
            }
          }
        } else if (--cometIn <= 0) {
          const fromLeft = ctx.rnd() < 0.5;
          comet = { x: fromLeft ? -8 : W + 8, y: TOP + 16 + ctx.rnd() * (FH - 32), vx: fromLeft ? 0.9 : -0.9 };
          cometIn = 1200 + Math.floor(ctx.rnd() * 900);
        }
        // The heartbeat, quicker as the field thins.
        beat++;
        const gap = Math.max(14, 20 + rocks.length * 3);
        if (beat >= gap) { beat = 0; ctx.sfx({ k: "beep", f: t % 2 ? 55 : 62, d: 0.07, v: 0.35 }); }
        if (rocks.length === 0) newWave();
      },
      draw(fb: Fb) {
        fb.clear("black");
        fb.num(score, 50, 1, "cyan");
        for (let i = 0; i < lives; i++) fb.sprite(["..X..", ".X.X.", "X...X"], 120 + i * 7, 3, "white");
        if (shield) fb.text("SHIELD", 64, 3, "yellow");
        for (const r of rocks) {
          for (let i = 0; i < 8; i++) {
            const a0 = r.a + (i / 8) * Math.PI * 2;
            const a1 = r.a + ((i + 1) / 8) * Math.PI * 2;
            const r0 = r.pts[i], r1 = r.pts[(i + 1) % 8];
            fb.line(r.x + Math.cos(a0) * r0, r.y + Math.sin(a0) * r0 * 0.85, r.x + Math.cos(a1) * r1, r.y + Math.sin(a1) * r1 * 0.85, "grey");
          }
        }
        for (const s of shots) fb.rect(s.x, s.y, 1, 1, "white");
        if (comet) {
          fb.rect(comet.x - 1, comet.y - 1, 3, 3, "yellow");
          fb.line(comet.x - comet.vx * 8, comet.y, comet.x, comet.y, "orange");
        }
        if (dead === 0 && lives > 0 && (safe === 0 || safe % 8 < 5)) {
          const tip = [x + Math.cos(a) * 6, y + Math.sin(a) * 6];
          const l = [x + Math.cos(a + 2.5) * 4, y + Math.sin(a + 2.5) * 4];
          const r = [x + Math.cos(a - 2.5) * 4, y + Math.sin(a - 2.5) * 4];
          const c = shield ? "yellow" : "white";
          fb.line(tip[0], tip[1], l[0], l[1], c);
          fb.line(tip[0], tip[1], r[0], r[1], c);
          fb.line(l[0], l[1], r[0], r[1], c);
        }
        if (wave > 0 && t < 90) fb.center("WAVE " + wave, 30, "cyan");
      },
      score: () => score,
      over: () => lives <= 0,
    };
  },
};
