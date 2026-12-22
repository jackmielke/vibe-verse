/**
 * CHISEL: knock a wall down a brick at a time.
 * Twist: the wall creeps down toward you every twenty seconds, and the gold
 * row is hard (two hits). Clear it for the next, faster wall. Three balls.
 */
import { axisX, clamp, type Cart, type Col, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const COLS = 14;
const BW = 10;
const BH = 5;
const LEFT = (W - COLS * BW) / 2;
const TOP = 30;
const PY = H - 14;
const ROWS: Col[] = ["yellow", "red", "orange", "pink", "lime", "cyan", "blue"];

export const chisel: Cart = {
  id: "chisel",
  title: "Chisel",
  label: "orange",
  stripe: "yellow",
  blurb: "Chip away a creeping wall with one ball.",
  howto: "Left and right (or drag) move the paddle. Fire serves. Gold bricks take two hits. The wall creeps down, so be quick.",
  pointer: true,
  create: (ctx: Ctx): Game => {
    let bricks: number[] = [];
    let drop = 0;
    let level = 0;
    let px = W / 2 - 12;
    let pw = 24;
    let bx = 0;
    let by = 0;
    let vx = 0;
    let vy = 0;
    let stuck = true;
    let balls = 3;
    let score = 0;
    let creep = 0;
    let flash = 0;

    const build = () => {
      bricks = [];
      for (let r = 0; r < ROWS.length; r++) for (let c = 0; c < COLS; c++) bricks.push(r === 0 ? 2 : 1);
      drop = 0;
      creep = 0;
      stuck = true;
    };
    build();
    const speed = () => 1.6 + level * 0.25;

    return {
      tick(inp: Input) {
        if (balls <= 0) return;
        if (flash > 0) flash--;
        if (inp.pointer.active) px += clamp(inp.pointer.x - pw / 2 - px, -4, 4);
        else px += axisX(inp.p1) * 2.8;
        px = clamp(px, 2, W - 2 - pw);
        if (stuck) {
          bx = px + pw / 2 - 1;
          by = PY - 3;
          if (inp.p1.hit || inp.pointer.hit) {
            stuck = false;
            vx = (bx < W / 2 ? 1 : -1) * 0.7;
            vy = -speed();
            ctx.sfx({ k: "beep", f: 600, d: 0.04 });
          }
          return;
        }
        creep++;
        if (creep >= 60 * Math.max(8, 20 - level * 3)) {
          creep = 0;
          drop++;
          ctx.sfx({ k: "beep", f: 120, d: 0.15, to: 80 });
        }
        // Move in two half steps so a fast ball does not jump a brick.
        for (let s = 0; s < 2; s++) {
          bx += vx / 2;
          by += vy / 2;
          if (bx < 2) { bx = 2; vx = Math.abs(vx); }
          if (bx > W - 4) { bx = W - 4; vx = -Math.abs(vx); }
          if (by < 14) { by = 14; vy = Math.abs(vy); }
          const c = Math.floor((bx + 1 - LEFT) / BW);
          const r = Math.floor((by + 1 - TOP - drop * BH) / BH);
          if (c >= 0 && c < COLS && r >= 0 && r < ROWS.length) {
            const i = r * COLS + c;
            if (bricks[i] > 0) {
              bricks[i]--;
              vy = -vy;
              by += vy / 2;
              if (bricks[i] === 0) {
                score += (ROWS.length - r) * 10 + level * 5;
                ctx.sfx({ k: "beep", f: 300 + (ROWS.length - r) * 80, d: 0.05 });
              } else ctx.sfx({ k: "beep", f: 900, d: 0.04 });
              break;
            }
          }
        }
        if (vy > 0 && by + 2 >= PY && by <= PY + 3 && bx + 2 >= px && bx <= px + pw) {
          const rel = clamp((bx + 1 - (px + pw / 2)) / (pw / 2), -1, 1);
          const sp = speed() + Math.min(1, score / 4000);
          vx = sp * Math.sin(rel * 1.05);
          vy = -sp * Math.cos(rel * 1.05);
          by = PY - 2;
          ctx.sfx({ k: "beep", f: 240, d: 0.04 });
        }
        if (by > H) {
          balls--;
          stuck = true;
          flash = 30;
          ctx.sfx({ k: "beep", f: 200, d: 0.4, to: 60 });
        }
        // The wall reached the paddle: game over.
        if (TOP + (drop + ROWS.length) * BH >= PY) {
          for (let r = ROWS.length - 1; r >= 0; r--) {
            if (bricks.slice(r * COLS, r * COLS + COLS).some((b) => b > 0)) {
              if (TOP + (drop + r + 1) * BH >= PY) { balls = 0; ctx.sfx({ k: "noise", d: 0.6, lo: true }); }
              break;
            }
          }
        }
        if (bricks.every((b) => b === 0)) {
          level++;
          score += 500;
          pw = Math.max(16, 24 - level * 2);
          build();
          ctx.sfx({ k: "beep", f: 520, d: 0.3, to: 1040 });
        }
      },
      draw(fb: Fb) {
        fb.clear(flash > 0 && flash % 8 < 4 ? "navy" : "black");
        fb.rect(0, 12, W, 2, "grey");
        fb.rect(0, 12, 2, H, "grey");
        fb.rect(W - 2, 12, 2, H, "grey");
        fb.num(score, 60, 1, "orange");
        fb.text("BALLS " + Math.max(0, balls), 104, 3, "grey");
        for (let r = 0; r < ROWS.length; r++) {
          for (let c = 0; c < COLS; c++) {
            const b = bricks[r * COLS + c];
            if (!b) continue;
            fb.rect(LEFT + c * BW, TOP + (drop + r) * BH, BW - 1, BH - 1, r === 0 && b === 1 ? "tan" : ROWS[r]);
          }
        }
        fb.rect(px, PY, pw, 3, "white");
        if (balls > 0) fb.rect(bx, by, 2, 2, "white");
        if (stuck && balls > 0) fb.center("FIRE TO SERVE", 120, "grey");
      },
      score: () => score,
      over: () => balls <= 0,
    };
  },
};
