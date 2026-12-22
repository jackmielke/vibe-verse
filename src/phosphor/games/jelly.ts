/**
 * JELLY ARMADA: a fleet of space jellyfish drifts side to side and sinks a
 * step at every wall. Hold them off from behind three coral reefs.
 * Twist: jellies sting with zigzag bolts, the fleet speeds up as it thins,
 * and a big whale sometimes glides over the top for bonus points.
 */
import { axisX, clamp, hit, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const COLS = 8;
const ROWS = 5;
const GY = H - 14;

const JELLY = [
  [".XXXX.", "XX.XXX", "XXXXXX", "X.X.X.", ".X.X.X"],
  [".XXXX.", "XXX.XX", "XXXXXX", ".X.X.X", "X.X.X."],
];
const CANNON = ["...X...", "..XXX..", "XXXXXXX", "XXXXXXX"];
const WHALE = ["..XXXXXX...", ".XXXXXXXXX.X", "XXXXXXXXXXXX", ".XXXXXXXXX.X"];
const ROW_COL = ["pink", "purple", "cyan", "teal", "lime"] as const;

export const jelly: Cart = {
  id: "jelly",
  title: "Jelly Armada",
  label: "purple",
  stripe: "pink",
  blurb: "Hold off a sinking fleet of space jellies.",
  howto: "Left and right move, fire shoots (one shot at a time). Hide behind the coral. Hit the whale for a bonus.",
  create: (ctx: Ctx): Game => {
    let alive: boolean[] = [];
    let fx = 0, fy = 0, dir = 1;
    let marchT = 0;
    let frame = 0;
    let px = W / 2 - 3;
    let shot: { x: number; y: number } | null = null;
    let bolts: Array<{ x: number; y: number; t: number }> = [];
    let reefs: Set<string> = new Set();
    let score = 0;
    let lives = 3;
    let wave = 0;
    let dead = 0;
    let whale: { x: number; v: number } | null = null;
    let whaleIn = 600;
    let note = 0;

    const reset = () => {
      wave++;
      alive = new Array(COLS * ROWS).fill(true);
      fx = 12;
      fy = 22 + Math.min(4, wave - 1) * 6;
      dir = 1;
      bolts = [];
      reefs = new Set();
      for (let k = 0; k < 3; k++) {
        const ox = 22 + k * 50;
        for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) {
          if (j > 5 && i > 4 && i < 11) continue;
          if ((j === 0 && (i < 2 || i > 13)) || (j === 1 && (i < 1 || i > 14))) continue;
          reefs.add(`${ox + i},${GY - 22 + j}`);
        }
      }
    };
    reset();
    const count = () => alive.filter(Boolean).length;
    const reefHit = (x: number, y: number) => {
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 2; dy++) {
        const k = `${Math.round(x) + dx},${Math.round(y) + dy}`;
        if (reefs.has(k)) {
          for (let ex = -2; ex <= 2; ex++) for (let ey = -2; ey <= 2; ey++) if (ctx.rnd() < 0.7) reefs.delete(`${Math.round(x) + dx + ex},${Math.round(y) + dy + ey}`);
          return true;
        }
      }
      return false;
    };

    return {
      tick(inp: Input) {
        if (lives <= 0) return;
        if (dead > 0) { dead--; return; }
        px = clamp(px + axisX(inp.p1) * 1.4, 2, W - 9);
        if ((inp.p1.hit || inp.pointer.hit) && !shot) {
          shot = { x: px + 3, y: GY - 2 };
          ctx.sfx({ k: "beep", f: 900, d: 0.06, to: 300 });
        }
        if (shot) {
          shot.y -= 4;
          if (shot.y < 12 || reefHit(shot.x, shot.y)) shot = null;
        }
        // The march: one step per beat; fewer jellies, faster beat.
        const n = count();
        marchT++;
        if (marchT >= Math.max(3, Math.floor(n * 1.1) + 4 - wave)) {
          marchT = 0;
          frame ^= 1;
          note = (note + 1) % 4;
          ctx.sfx({ k: "beep", f: [98, 87, 78, 73][note], d: 0.08, v: 0.5 });
          let minC = COLS, maxC = -1;
          for (let i = 0; i < alive.length; i++) if (alive[i]) { minC = Math.min(minC, i % COLS); maxC = Math.max(maxC, i % COLS); }
          const left = fx + minC * 16;
          const right = fx + maxC * 16 + 6;
          if ((dir > 0 && right + 2 > W - 2) || (dir < 0 && left - 2 < 2)) { dir = -dir; fy += 5; }
          else fx += dir * 2;
        }
        // Shots into jellies.
        if (shot) {
          for (let i = 0; i < alive.length; i++) {
            if (!alive[i]) continue;
            const jx = fx + (i % COLS) * 16, jy = fy + Math.floor(i / COLS) * 11;
            if (hit(shot.x, shot.y, 1, 4, jx, jy, 6, 5)) {
              alive[i] = false;
              shot = null;
              score += (ROWS - Math.floor(i / COLS)) * 10;
              ctx.sfx({ k: "noise", d: 0.12 });
              break;
            }
          }
        }
        // Stings from the lowest jelly of a random column.
        if (ctx.rnd() < 0.012 + wave * 0.004 && bolts.length < 3) {
          const c = Math.floor(ctx.rnd() * COLS);
          for (let r = ROWS - 1; r >= 0; r--) {
            if (alive[r * COLS + c]) { bolts.push({ x: fx + c * 16 + 3, y: fy + r * 11 + 6, t: 0 }); break; }
          }
        }
        for (const b of bolts) { b.y += 1.6; b.t++; }
        bolts = bolts.filter((b) => {
          if (b.y > GY + 4) return false;
          if (reefHit(b.x, b.y)) return false;
          if (hit(b.x - 1, b.y, 3, 3, px, GY, 7, 4)) {
            lives--;
            dead = 80;
            ctx.sfx({ k: "noise", d: 0.7, lo: true });
            return false;
          }
          return true;
        });
        // Whale.
        if (whale) {
          whale.x += whale.v;
          if (shot && hit(shot.x, shot.y, 1, 4, whale.x, 14, 12, 4)) {
            score += [100, 150, 200, 300][Math.floor(ctx.rnd() * 4)];
            whale = null;
            shot = null;
            ctx.sfx({ k: "beep", f: 300, d: 0.4, to: 1200 });
          } else if (whale.x < -14 || whale.x > W + 2) whale = null;
        } else if (--whaleIn <= 0) {
          whaleIn = 900 + Math.floor(ctx.rnd() * 600);
          whale = ctx.rnd() < 0.5 ? { x: -12, v: 0.6 } : { x: W, v: -0.6 };
        }
        // Reached the reefs: they eat the coral, and the ground means game over.
        for (let i = 0; i < alive.length; i++) {
          if (!alive[i]) continue;
          const jy = fy + Math.floor(i / COLS) * 11;
          const jx = fx + (i % COLS) * 16;
          if (jy + 5 >= GY - 22) for (let ex = 0; ex < 6; ex++) for (let ey = 0; ey < 5; ey++) reefs.delete(`${jx + ex},${jy + ey}`);
          if (jy + 5 >= GY) { lives = 0; ctx.sfx({ k: "noise", d: 1, lo: true }); }
        }
        if (count() === 0) { score += 200; reset(); }
      },
      draw(fb: Fb) {
        fb.clear("black");
        fb.num(score, 50, 1, "pink");
        fb.text("LIVES " + Math.max(0, lives), 112, 3, "grey");
        fb.rect(0, GY + 5, W, 1, "lime");
        for (let i = 0; i < alive.length; i++) {
          if (!alive[i]) continue;
          const r = Math.floor(i / COLS);
          fb.sprite(JELLY[frame], fx + (i % COLS) * 16, fy + r * 11, ROW_COL[r]);
        }
        fb.x.fillStyle = "#348c3c";
        for (const k of reefs) {
          const [a, b] = k.split(",");
          fb.x.fillRect(+a, +b, 1, 1);
        }
        if (whale) fb.sprite(WHALE, whale.x, 14, "red", whale.v < 0);
        if (dead === 0 || dead % 8 < 4) fb.sprite(CANNON, px, GY, dead > 0 ? "red" : "yellow");
        if (shot) fb.rect(shot.x, shot.y, 1, 4, "white");
        for (const b of bolts) fb.rect(b.x + (b.t % 8 < 4 ? -1 : 1), b.y, 1, 3, "white");
      },
      score: () => score,
      over: () => lives <= 0,
    };
  },
};
