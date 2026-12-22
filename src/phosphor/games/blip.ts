/**
 * BLIP: paddle and ball, one against one. First to 11.
 * Twist: from 4 points in, a drifting "blocker" bar patrols the centre line,
 * and where the ball meets your paddle decides its angle.
 */
import { axisY, clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const TOP = 16;
const BOT = H - 4;
const PH = 18;
const PW = 3;
const WIN = 11;

export const blip: Cart = {
  id: "blip",
  title: "Blip",
  label: "white",
  stripe: "orange",
  blurb: "Paddle and ball, one on one. First to 11.",
  howto: "Up and down (or drag on the screen) move your paddle. The edge of the paddle sends it steep. Two players: W/S and the arrows.",
  twoPlayer: true,
  pointer: true,
  create: (ctx: Ctx): Game => {
    let ly = (TOP + BOT) / 2 - PH / 2;
    let ry = ly;
    let bx = W / 2;
    let by = (TOP + BOT) / 2;
    let vx = 0;
    let vy = 0;
    let serve = 60;
    let toward = ctx.rnd() < 0.5 ? -1 : 1;
    let sl = 0;
    let sr = 0;
    let rallies = 0;
    let blockY = TOP + 20;
    let blockV = 0.4;
    let t = 0;

    const launch = () => {
      bx = W / 2;
      by = TOP + 20 + ctx.rnd() * (BOT - TOP - 40);
      const sp = 1.3;
      vx = sp * toward;
      vy = (ctx.rnd() - 0.5) * 1.4;
      rallies = 0;
    };

    const bounce = (py: number, dir: number) => {
      const rel = clamp((by + 1 - (py + PH / 2)) / (PH / 2), -1, 1);
      const sp = Math.min(3.4, Math.hypot(vx, vy) + 0.08);
      vx = dir * sp * Math.cos(rel * 0.9);
      vy = sp * Math.sin(rel * 0.9);
      rallies++;
      ctx.sfx({ k: "beep", f: 460, d: 0.04 });
    };

    return {
      tick(inp: Input) {
        t++;
        // Left: stick, or pointer when it is being used.
        if (inp.pointer.active && ctx.players === 1) ly += clamp(inp.pointer.y - PH / 2 - ly, -3, 3);
        else ly += axisY(inp.p1) * 2.4;
        if (ctx.players === 2) ry += axisY(inp.p2) * 2.4;
        else {
          // The computer tracks with a lag and a little laziness.
          const target = vx > 0 ? by - PH / 2 + Math.sin(t / 40) * 5 : (TOP + BOT) / 2 - PH / 2;
          ry += clamp(target - ry, -1.55 - sl * 0.02, 1.55 + sl * 0.02);
        }
        ly = clamp(ly, TOP, BOT - PH);
        ry = clamp(ry, TOP, BOT - PH);

        if (sl + sr >= 4) {
          blockY += blockV;
          if (blockY < TOP + 4 || blockY > BOT - 24) blockV = -blockV;
        }

        if (sl >= WIN || sr >= WIN) return;
        if (serve > 0) {
          serve--;
          if (serve === 0) launch();
          return;
        }
        bx += vx;
        by += vy;
        if (by < TOP) { by = TOP; vy = Math.abs(vy); ctx.sfx({ k: "beep", f: 230, d: 0.03 }); }
        if (by > BOT - 2) { by = BOT - 2; vy = -Math.abs(vy); ctx.sfx({ k: "beep", f: 230, d: 0.03 }); }
        if (vx < 0 && bx <= 8 + PW && bx >= 6 && by + 2 >= ly && by <= ly + PH) { bx = 8 + PW; bounce(ly, 1); }
        if (vx > 0 && bx + 2 >= W - 8 - PW && bx <= W - 6 && by + 2 >= ry && by <= ry + PH) { bx = W - 8 - PW - 2; bounce(ry, -1); }
        // The blocker: the ball bounces back the way it came.
        if (sl + sr >= 4 && Math.abs(bx + 1 - W / 2) < 2 + Math.abs(vx) && by + 2 >= blockY && by <= blockY + 20) {
          vx = -vx;
          bx += vx * 2;
          ctx.sfx({ k: "beep", f: 320, d: 0.05 });
        }
        if (bx < -4 || bx > W + 2) {
          if (bx < 0) { sr++; toward = -1; } else { sl++; toward = 1; }
          ctx.sfx({ k: "beep", f: 150, d: 0.25, to: 90 });
          serve = 50;
          bx = W / 2;
          vx = vy = 0;
        }
      },
      draw(fb: Fb) {
        fb.clear("black");
        fb.rect(0, TOP - 2, W, 2, "grey");
        fb.rect(0, BOT, W, 2, "grey");
        for (let y = TOP; y < BOT; y += 8) fb.rect(W / 2 - 1, y, 2, 4, "coal");
        fb.num(sl, W / 2 - 12, 2, "orange");
        fb.text(String(sr), W / 2 + 12, 2, "cyan", 2);
        fb.rect(8, ly, PW, PH, "orange");
        fb.rect(W - 8 - PW, ry, PW, PH, "cyan");
        if (sl + sr >= 4) fb.rect(W / 2 - 1, blockY, 2, 20, "yellow");
        if (serve === 0 && sl < WIN && sr < WIN) fb.rect(bx, by, 2, 2, "white");
        if (rallies >= 8) fb.text("RALLY " + rallies, 4, H - 1 - 8 + 2, "grey");
      },
      score: () => sl,
      over: () => sl >= WIN || sr >= WIN,
      verdict: () => (sl > sr ? (ctx.players === 2 ? "LEFT WINS" : "YOU WIN") : ctx.players === 2 ? "RIGHT WINS" : "CPU WINS"),
    };
  },
};
