/**
 * BUCKET BRIGADE: a grumpy storm cloud zips along the top of the sky and
 * drops rain faster and faster. Catch it in your stack of three buckets.
 * Miss a drop and you lose a bucket. Twist: gold drops are worth ten, and
 * now and then the cloud drops a spark that you must NOT catch.
 */
import { axisX, clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const CLOUD_Y = 20;
const BY = H - 34;
const BW = 18;

interface Drop { x: number; y: number; kind: "rain" | "gold" | "spark" }

export const bucket: Cart = {
  id: "bucket",
  title: "Bucket Brigade",
  label: "cyan",
  stripe: "navy",
  blurb: "Catch a storm cloud's rain in a stack of buckets.",
  howto: "Left and right (or drag) slide the buckets. Every drop counts, gold ones count ten. Dodge the sparks. Miss one and you lose a bucket.",
  pointer: true,
  create: (ctx: Ctx): Game => {
    let cx = W / 2;
    let cv = 1;
    let bx = W / 2 - BW / 2;
    let buckets = 3;
    let drops: Drop[] = [];
    let round = 1;
    let left = 0;
    let spawnT = 0;
    let score = 0;
    let pause = 90;
    let splash = 0;
    let t = 0;
    let face = 0;

    const startRound = () => { left = 10 + round * 5; spawnT = 30; };
    startRound();
    const fallSpeed = () => 0.8 + round * 0.22;

    return {
      tick(inp: Input) {
        if (buckets <= 0) return;
        t++;
        if (inp.pointer.active) bx += clamp(inp.pointer.x - BW / 2 - bx, -5, 5);
        else bx += axisX(inp.p1) * 3.2;
        bx = clamp(bx, 2, W - BW - 2);
        if (splash > 0) splash--;
        if (pause > 0) { pause--; return; }
        // The cloud zigzags and changes its mind more often each round.
        cx += cv * (0.8 + round * 0.18);
        if (cx < 14 || cx > W - 14 || ctx.rnd() < 0.01 + round * 0.004) cv = cx < 14 ? 1 : cx > W - 14 ? -1 : -cv;
        if (left > 0 && --spawnT <= 0) {
          const r = ctx.rnd();
          drops.push({ x: cx, y: CLOUD_Y + 8, kind: r < 0.07 ? "gold" : r < 0.07 + Math.min(0.12, round * 0.02) ? "spark" : "rain" });
          left--;
          spawnT = Math.max(10, 36 - round * 3);
        }
        const sp = fallSpeed();
        for (const d of drops) d.y += sp * (d.kind === "spark" ? 1.25 : 1);
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i];
          // Each bucket in the stack is a chance to catch it.
          for (let b = 0; b < buckets; b++) {
            const y = BY + b * 9;
            if (d.y + 3 >= y && d.y <= y + 3 && d.x + 2 >= bx && d.x <= bx + BW) {
              drops.splice(i, 1);
              if (d.kind === "spark") {
                buckets--;
                splash = 30;
                drops = [];
                pause = 90;
                face = 60;
                left += 3;
                ctx.sfx({ k: "noise", d: 0.6 });
              } else {
                score += d.kind === "gold" ? 10 : 1;
                ctx.sfx({ k: "beep", f: d.kind === "gold" ? 1200 : 300 + (score % 8) * 60, d: 0.05, v: 0.4 });
              }
              break;
            }
          }
        }
        drops = drops.filter((d) => {
          if (d.y < H - 6) return true;
          if (d.kind === "spark") return false;
          buckets--;
          splash = 30;
          face = 60;
          pause = 90;
          left += 3;
          ctx.sfx({ k: "beep", f: 220, d: 0.5, to: 70 });
          return false;
        });
        if (splash > 0 && drops.length) drops = [];
        if (face > 0) face--;
        if (left === 0 && drops.length === 0) {
          round++;
          score += round * 5;
          startRound();
          pause = 60;
          ctx.sfx({ k: "beep", f: 400, d: 0.3, to: 800 });
        }
      },
      draw(fb: Fb) {
        fb.clear("blue");
        fb.rect(0, H - 6, W, 6, splash > 0 && t % 6 < 3 ? "cyan" : "green");
        // The cloud, with a face that grins when you miss.
        fb.rect(cx - 12, CLOUD_Y, 24, 7, "grey");
        fb.rect(cx - 8, CLOUD_Y - 4, 16, 4, "grey");
        fb.rect(cx - 6, CLOUD_Y + 2, 2, 2, "black");
        fb.rect(cx + 4, CLOUD_Y + 2, 2, 2, "black");
        fb.rect(cx - 4, CLOUD_Y + 5, 8, 1, face > 0 ? "white" : "black");
        for (const d of drops) {
          if (d.kind === "spark") fb.sprite(["X.X", ".X.", "X.X"], d.x - 1, d.y, t % 4 < 2 ? "yellow" : "white");
          else fb.sprite([".X.", "XXX", ".X."], d.x - 1, d.y, d.kind === "gold" ? "yellow" : "cyan");
        }
        for (let b = 0; b < buckets; b++) {
          const y = BY + b * 9;
          fb.rect(bx, y, BW, 6, "tan");
          fb.rect(bx + 2, y + 1, BW - 4, 2, "brown");
        }
        fb.rect(0, 0, W, 12, "navy");
        fb.num(score, 50, 1, "white");
        fb.text("ROUND " + round, 104, 3, "cyan");
        if (pause > 0 && buckets > 0) fb.center("GET READY", 80, "white");
      },
      score: () => score,
      over: () => buckets <= 0,
    };
  },
};
