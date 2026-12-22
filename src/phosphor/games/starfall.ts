/**
 * STARFALL: falling stars streak toward six glass domes. Aim the sight and
 * pop a burst in their path; a burst catches anything that flies into it,
 * including other bursts' debris, so chains are the whole game.
 * Twist: some stars split in three on the way down. Spare flak and standing
 * domes pay a bonus at the end of every night.
 */
import { axisX, axisY, clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const GROUND = H - 10;
const DOMES = [14, 36, 58, 102, 124, 146];
const BASE = W / 2;

interface Star { x0: number; y0: number; x: number; y: number; tx: number; ty: number; sp: number; split: boolean }
interface Flak { x: number; y: number; tx: number; ty: number }
interface Burst { x: number; y: number; t: number }

export const starfall: Cart = {
  id: "starfall",
  title: "Starfall",
  label: "blue",
  stripe: "red",
  blurb: "Burst falling stars before they crack the six domes.",
  howto: "Move the sight with the stick (or point at the sky) and fire to send up a burst. Chains score big. Spare flak pays a bonus.",
  pointer: true,
  create: (ctx: Ctx): Game => {
    let domes = DOMES.map(() => true);
    let stars: Star[] = [];
    let flak: Flak[] = [];
    let bursts: Burst[] = [];
    let cx = W / 2, cy = 80;
    let night = 0;
    let toFall = 0;
    let spawnT = 0;
    let ammo = 0;
    let score = 0;
    let between = 0;
    let bonusMsg = "";

    const start = () => {
      night++;
      toFall = 10 + night * 3;
      ammo = 24 + night * 2;
      spawnT = 30;
      bonusMsg = "";
    };
    start();

    const fall = (x0: number, y0: number) => {
      const targets = [...DOMES.filter((_, i) => domes[i]), BASE];
      const tx = targets[Math.floor(ctx.rnd() * targets.length)] + 3;
      stars.push({ x0, y0, x: x0, y: y0, tx, ty: GROUND, sp: 0.18 + night * 0.035 + ctx.rnd() * 0.08, split: y0 < 20 && ctx.rnd() < 0.18 + night * 0.02 });
    };

    return {
      tick(inp: Input) {
        if (!domes.some(Boolean)) return;
        if (inp.pointer.active) { cx += clamp(inp.pointer.x - cx, -5, 5); cy += clamp(inp.pointer.y - cy, -5, 5); }
        cx = clamp(cx + axisX(inp.p1) * 2, 4, W - 4);
        cy = clamp(cy + axisY(inp.p1) * 2, 16, GROUND - 22);
        if (between > 0) {
          between--;
          if (between === 0) start();
          return;
        }
        if ((inp.p1.hit || inp.pointer.hit) && ammo > 0 && flak.length < 5) {
          ammo--;
          flak.push({ x: BASE, y: GROUND - 6, tx: cx, ty: cy });
          ctx.sfx({ k: "beep", f: 700, d: 0.1, to: 1400, v: 0.4 });
        }
        for (let i = flak.length - 1; i >= 0; i--) {
          const f = flak[i];
          const dx = f.tx - f.x, dy = f.ty - f.y;
          const d = Math.hypot(dx, dy);
          if (d < 3.5) { bursts.push({ x: f.tx, y: f.ty, t: 0 }); flak.splice(i, 1); ctx.sfx({ k: "noise", d: 0.25 }); }
          else { f.x += (dx / d) * 3.5; f.y += (dy / d) * 3.5; }
        }
        for (const b of bursts) b.t++;
        bursts = bursts.filter((b) => b.t < 60);
        const rad = (b: Burst) => (b.t < 25 ? b.t * 0.42 : Math.max(0, 10.5 - (b.t - 25) * 0.3));
        // Spawning.
        if (toFall > 0 && --spawnT <= 0) {
          fall(4 + ctx.rnd() * (W - 8), 12);
          toFall--;
          spawnT = Math.max(25, 90 - night * 8) + Math.floor(ctx.rnd() * 40);
        }
        for (let i = stars.length - 1; i >= 0; i--) {
          const s = stars[i];
          const dx = s.tx - s.x0, dy = s.ty - s.y0;
          const d = Math.hypot(dx, dy);
          s.x += (dx / d) * s.sp;
          s.y += (dy / d) * s.sp;
          if (s.split && s.y > 60) {
            s.split = false;
            for (let k = 0; k < 2; k++) fall(s.x, s.y);
            toFall = Math.max(0, toFall);
          }
          const caught = bursts.find((b) => Math.hypot(b.x - s.x, (b.y - s.y) * 1.2) < rad(b) + 1);
          if (caught) {
            stars.splice(i, 1);
            score += 25 * night;
            bursts.push({ x: s.x, y: s.y, t: 4 });
            ctx.sfx({ k: "noise", d: 0.2, lo: true });
            continue;
          }
          if (s.y >= GROUND - 2) {
            stars.splice(i, 1);
            bursts.push({ x: s.x, y: GROUND - 3, t: 8 });
            const di = DOMES.findIndex((dxm, k) => domes[k] && Math.abs(dxm + 3 - s.x) < 7);
            if (di >= 0) { domes[di] = false; ctx.sfx({ k: "noise", d: 0.9, lo: true }); }
            else if (Math.abs(s.x - BASE) < 6) { ammo = Math.max(0, ammo - 6); ctx.sfx({ k: "noise", d: 0.6, lo: true }); }
          }
        }
        if (toFall === 0 && stars.length === 0 && flak.length === 0 && bursts.length === 0) {
          const standing = domes.filter(Boolean).length;
          const bonus = ammo * 5 + standing * 100;
          score += bonus;
          bonusMsg = `BONUS ${bonus}`;
          between = 150;
          ctx.sfx({ k: "beep", f: 440, d: 0.4, to: 880 });
        }
      },
      draw(fb: Fb) {
        fb.clear("navy");
        fb.num(score, 50, 1, "yellow");
        fb.text("FLAK " + ammo, 112, 3, "white");
        fb.rect(0, GROUND, W, H - GROUND, "brown");
        fb.rect(0, GROUND, W, 1, "tan");
        fb.sprite(["..XX..", ".XXXX.", "XXXXXX"], BASE - 3, GROUND - 3, "tan");
        DOMES.forEach((dx, i) => {
          if (domes[i]) fb.sprite(["..XXX..", ".XXXXX.", "XXXXXXX"], dx, GROUND - 3, "cyan");
          else fb.sprite(["X..X..X", "XXXXXXX"], dx, GROUND - 2, "coal");
        });
        for (const s of stars) {
          fb.line(s.x0, s.y0, s.x, s.y, "red");
          fb.rect(s.x - 0.5, s.y - 0.5, 2, 2, "white");
        }
        for (const f of flak) { fb.line(BASE, GROUND - 6, f.x, f.y, "blue"); fb.rect(f.x, f.y, 1, 1, "white"); }
        for (const b of bursts) {
          const r = b.t < 25 ? b.t * 0.42 : Math.max(0, 10.5 - (b.t - 25) * 0.3);
          const col = b.t % 6 < 2 ? "yellow" : b.t % 6 < 4 ? "orange" : "white";
          for (let yy = -Math.floor(r); yy <= r; yy++) {
            const w = Math.sqrt(Math.max(0, r * r - yy * yy)) * 1.2;
            fb.rect(b.x - w, b.y + yy, w * 2, 1, col);
          }
        }
        fb.rect(cx - 3, cy, 7, 1, "white");
        fb.rect(cx, cy - 3, 1, 7, "white");
        if (between > 0) {
          fb.center("NIGHT " + night + " SURVIVED", 70, "white");
          fb.center(bonusMsg, 82, "yellow");
        }
      },
      score: () => score,
      over: () => !domes.some(Boolean),
    };
  },
};
