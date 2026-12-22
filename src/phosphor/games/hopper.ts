/**
 * MOON HOPPER: set a little lander down on a pad, softly and upright.
 * Narrow pads pay more. A crash costs fuel; when the fuel is gone, so is
 * the game. Twist: solar wind gusts push you sideways (watch the pennant),
 * and every moon after the first has its own gravity.
 */
import { clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const TOP = 14;
const START_FUEL = 1200;

interface Pad { x0: number; x1: number; y: number; mult: number }

export const hopper: Cart = {
  id: "hopper",
  title: "Moon Hopper",
  label: "grey",
  stripe: "white",
  blurb: "Land softly and upright on a moon pad. Small pads pay more.",
  howto: "Left and right tilt, up (or fire) fires the engine. Come down slow and straight. Watch the pennant for solar wind.",
  create: (ctx: Ctx): Game => {
    let ground: number[] = [];
    let pads: Pad[] = [];
    let x = 0, y = 0, vx = 0, vy = 0, a = 0;
    let fuel = START_FUEL;
    let score = 0;
    let moon = 0;
    let grav = 0.012;
    let wind = 0;
    let gust = 0;
    let state: "fly" | "landed" | "crashed" = "fly";
    let wait = 0;
    let msg = "";
    let t = 0;
    let flame = false;
    let intro = 120;

    const makeMoon = () => {
      moon++;
      grav = moon === 1 ? 0.012 : 0.009 + ctx.rnd() * 0.01;
      const pts: number[] = [];
      let h = 150;
      for (let i = 0; i <= W; i += 4) {
        h = clamp(h + (ctx.rnd() - 0.5) * 18, 96, H - 8);
        pts.push(h);
      }
      pads = [];
      const specs: Array<[number, number]> = [[24, 1], [14, 2], [8, 4]];
      const used: number[] = [];
      for (const [w, mult] of specs) {
        let px = 0;
        for (let tries = 0; tries < 30; tries++) {
          px = 6 + Math.floor(ctx.rnd() * (W - w - 12));
          if (used.every((u) => Math.abs(u - px) > 34)) break;
        }
        used.push(px);
        const i0 = Math.floor(px / 4), i1 = Math.ceil((px + w) / 4);
        const py = Math.round(pts[i0]);
        for (let i = i0; i <= i1 && i < pts.length; i++) pts[i] = py;
        pads.push({ x0: i0 * 4, x1: i1 * 4, y: py, mult });
      }
      ground = pts;
      x = 20 + ctx.rnd() * (W - 40);
      y = TOP + 8;
      vx = (ctx.rnd() - 0.5) * 0.6;
      vy = 0;
      a = 0;
      state = "fly";
      intro = 120;
    };
    makeMoon();

    const groundAt = (px: number) => {
      const i = clamp(Math.floor(px / 4), 0, ground.length - 2);
      const f = (px - i * 4) / 4;
      return ground[i] * (1 - f) + ground[i + 1] * f;
    };

    return {
      tick(inp: Input) {
        if (fuel <= 0 && state !== "fly" && wait <= 0) return;
        t++;
        if (state !== "fly") {
          if (--wait <= 0) {
            if (fuel <= 0) { fuel = 0; return; }
            if (state === "landed") makeMoon();
            else { x = 20 + ctx.rnd() * (W - 40); y = TOP + 8; vx = vy = a = 0; state = "fly"; }
          }
          return;
        }
        if (intro > 0) intro--;
        const p = inp.p1;
        if (p.left) a = Math.max(-1.4, a - 0.04);
        if (p.right) a = Math.min(1.4, a + 0.04);
        flame = (p.up || p.fire) && fuel > 0;
        if (flame) {
          vx += Math.sin(a) * 0.03;
          vy -= Math.cos(a) * 0.03;
          fuel = Math.max(0, fuel - 1);
          if (t % 4 === 0) ctx.sfx({ k: "noise", d: 0.07, v: 0.3, lo: true });
        }
        if (--gust <= 0) { wind = moon > 1 ? (ctx.rnd() - 0.5) * 0.008 : 0; gust = 180 + Math.floor(ctx.rnd() * 240); }
        vy += grav;
        vx += wind;
        x += vx;
        y += vy;
        if (x < 0) x += W;
        if (x > W) x -= W;
        if (y < TOP + 2) { y = TOP + 2; vy = Math.max(0, vy); }
        // Touchdown: the feet are 4 px below the middle.
        const feet = y + 4;
        const gl = Math.min(groundAt(x - 3), groundAt(x + 3));
        if (feet >= gl) {
          const pad = pads.find((pd) => x - 3 >= pd.x0 && x + 3 <= pd.x1);
          const soft = vy < 0.45 && Math.abs(vx) < 0.35 && Math.abs(a) < 0.25;
          if (pad && soft) {
            state = "landed";
            const pts = 50 * pad.mult * (vy < 0.2 ? 2 : 1);
            score += pts;
            fuel += 50 * pad.mult;
            msg = (vy < 0.2 ? "PERFECT " : "LANDED ") + pts;
            ctx.sfx({ k: "beep", f: 523, d: 0.4, to: 1046 });
          } else {
            state = "crashed";
            fuel = Math.max(0, fuel - 250);
            msg = fuel > 0 ? "CRASHED -250 FUEL" : "OUT OF FUEL";
            ctx.sfx({ k: "noise", d: 0.9, lo: true });
          }
          y = gl - 4;
          wait = 150;
        }
      },
      draw(fb: Fb) {
        fb.clear("black");
        for (let i = 0; i < 30; i++) fb.rect((i * 53) % W, TOP + ((i * 37) % 70), 1, 1, i % 3 ? "coal" : "grey");
        for (let i = 0; i < ground.length - 1; i++) {
          const gx = i * 4;
          const gy = Math.min(ground[i], ground[i + 1]);
          fb.rect(gx, gy, 4, H - gy, "coal");
          fb.line(gx, ground[i], gx + 4, ground[i + 1], "grey");
        }
        for (const pd of pads) {
          fb.rect(pd.x0, pd.y, pd.x1 - pd.x0, 2, pd.mult === 4 ? "yellow" : pd.mult === 2 ? "orange" : "white");
          fb.text("X" + pd.mult, (pd.x0 + pd.x1) / 2 - 3, pd.y + 4, "white");
        }
        // The lander: a body, two legs, and a flame under it when firing.
        const ca = Math.cos(a), sa = Math.sin(a);
        const P = (lx: number, ly: number): [number, number] => [x + lx * ca - ly * sa, y + lx * sa + ly * ca];
        const col = state === "crashed" ? "red" : "white";
        if (state === "crashed") {
          for (let i = 0; i < 6; i++) fb.rect(x + Math.cos(i + t * 0.1) * (8 - wait / 20), y + Math.sin(i * 2) * 4 - 2, 2, 1, i % 2 ? "orange" : "yellow");
        } else {
          const body = [P(-3, -3), P(3, -3), P(3, 1), P(-3, 1)];
          for (let i = 0; i < 4; i++) fb.line(body[i][0], body[i][1], body[(i + 1) % 4][0], body[(i + 1) % 4][1], col);
          const l0 = P(-2, 1), l1 = P(-4, 4), r0 = P(2, 1), r1 = P(4, 4);
          fb.line(l0[0], l0[1], l1[0], l1[1], col);
          fb.line(r0[0], r0[1], r1[0], r1[1], col);
          if (flame && t % 4 < 3) { const f0 = P(0, 2), f1 = P(0, 5 + (t % 3)); fb.line(f0[0], f0[1], f1[0], f1[1], "orange"); }
        }
        fb.rect(0, 0, W, TOP, "black");
        fb.num(score, 40, 1, "white");
        fb.text("FUEL", 48, 4, "grey");
        fb.rect(66, 4, Math.min(50, (fuel / START_FUEL) * 50), 5, fuel < 200 ? "red" : "yellow");
        // Pennant for the wind.
        fb.rect(128, 2, 1, 10, "grey");
        fb.rect(wind < 0 ? 129 - Math.min(10, Math.abs(wind) * 1500) - 1 : 129, 2, Math.max(1, Math.min(10, Math.abs(wind) * 1500)), 3, "red");
        fb.text(`V${Math.round(vy * 100)}`, 136, 4, vy < 0.45 ? "lime" : "red");
        if (state !== "fly") fb.center(msg, 50, state === "landed" ? "yellow" : "red");
        if (state === "fly" && intro > 0) fb.center("MOON " + moon, 50, "cyan");
      },
      score: () => score,
      over: () => fuel <= 0 && state !== "fly" && wait <= 0,
    };
  },
};
