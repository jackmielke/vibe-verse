/**
 * MIDNIGHT MILE: a night drive down a winding road, passing everybody.
 * Reach each checkpoint before the clock runs out for more time.
 * Twist: it is dark. You see the road in your headlight cone and the cars
 * ahead by their tail lights, and a crash spins you to a stop.
 */
import { clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const TOP = 14;
const PY = 156;
const CHECK = 4000;

interface Car { d: number; lane: number; v: number; col: "red" | "pink" | "orange" | "purple" }

const ME = [".XXXX.", "XX..XX", "XXXXXX", ".XXXX.", "XXXXXX", "XX..XX", ".XXXX."];

export const midnight: Cart = {
  id: "midnight",
  title: "Midnight Mile",
  label: "black",
  stripe: "red",
  blurb: "A winding night road, a ticking clock, and tail lights ahead.",
  howto: "Up (or fire) is the gas, down brakes, left and right steer. Pass cars, stay on the road, beat each checkpoint for more time.",
  create: (ctx: Ctx): Game => {
    let dist = 0;
    let speed = 0;
    let x = W / 2 - 3;
    let clock = 60 * 45;
    let nextCheck = CHECK;
    let cars: Car[] = [];
    let passed = 0;
    let spin = 0;
    let t = 0;
    let checkMsg = 0;
    let rumble = 0;

    const centre = (d: number) => W / 2 + Math.sin(d * 0.0035) * 34 + Math.sin(d * 0.0109 + 1) * 10;
    const width = (d: number) => 64 - Math.min(18, d / 2500) + Math.sin(d * 0.002) * 6;
    for (let i = 0; i < 6; i++) cars.push({ d: 200 + i * 260, lane: ctx.rnd() * 2 - 1, v: 1.6 + ctx.rnd() * 1.2, col: (["red", "pink", "orange", "purple"] as const)[i % 4] });

    return {
      tick(inp: Input) {
        if (clock <= 0) return;
        t++;
        clock--;
        const p = inp.p1;
        if (spin > 0) {
          spin--;
          speed *= 0.94;
        } else {
          if (p.up || p.fire) speed += 0.045;
          else speed -= 0.02;
          if (p.down) speed -= 0.12;
          x += ((p.left ? -1 : 0) + (p.right ? 1 : 0)) * (0.6 + speed * 0.35);
        }
        const here = dist + (H - PY);
        const c = centre(here);
        const hw = width(here) / 2;
        // The road bends under you: a curve drifts the car outward.
        x -= (centre(here + 4) - c) * 0.6;
        const off = x + 3 < c - hw || x + 3 > c + hw;
        const top = off ? 1.8 : 4.2;
        speed = clamp(speed, 0, top);
        if (off) { speed = Math.min(speed, top + 0.4); speed *= 0.985; if (t % 8 === 0) ctx.sfx({ k: "noise", d: 0.08, v: 0.3, lo: true }); rumble = 2; }
        else rumble = 0;
        x = clamp(x, 0, W - 6);
        dist += speed;
        // Engine note.
        if (t % 5 === 0 && speed > 0.1) ctx.sfx({ k: "beep", f: 50 + speed * 30, d: 0.09, v: 0.25, wave: "sawtooth" });
        for (const car of cars) {
          car.d += car.v;
          const cy = PY - (car.d - dist);
          const cc = centre(car.d + (H - PY));
          const cx = cc + car.lane * (width(car.d) / 2 - 6) - 3;
          if (spin === 0 && Math.abs(cy - PY) < 7 && Math.abs(cx - x) < 6) {
            spin = 60;
            speed = Math.min(speed, 1);
            car.d += 20;
            ctx.sfx({ k: "noise", d: 0.6, lo: true });
          }
          if (cy > H + 20) {
            passed++;
            car.d = dist + (PY - TOP) + 60 + ctx.rnd() * 200;
            car.lane = ctx.rnd() * 2 - 1;
            car.v = 1.4 + ctx.rnd() * 1.4;
          } else if (cy < TOP - 300) {
            car.d = dist + (PY - TOP) + 20;
            car.v = 1.2;
          }
        }
        if (dist >= nextCheck) {
          nextCheck += CHECK;
          clock += 60 * 30;
          checkMsg = 120;
          ctx.sfx({ k: "beep", f: 660, d: 0.3, to: 990 });
        }
        if (checkMsg > 0) checkMsg--;
      },
      draw(fb: Fb) {
        fb.clear("black");
        const shake = rumble && t % 2 ? 1 : 0;
        for (let y = TOP; y < H; y += 2) {
          const d = dist + (H - y);
          const c = centre(d);
          const hw = width(d) / 2;
          // The headlight cone: rows near the car are lit, far ones are only edges.
          // Lit asphalt close up, a dither where the beams fade, dark beyond.
          const near = y > 74;
          if (y > 104 || (near && (y >> 1) % 2 === 0)) fb.rect(c - hw + shake, y, hw * 2, 2, "coal");
          const stripe = Math.floor(d / 14) % 2 === 0;
          fb.rect(c - hw - 2 + shake, y, 2, 2, stripe ? "white" : "red");
          fb.rect(c + hw + shake, y, 2, 2, stripe ? "white" : "red");
          if (near && Math.floor(d / 10) % 3 === 0) fb.rect(c + shake, y, 1, 2, "yellow");
        }
        for (const car of cars) {
          const cy = PY - (car.d - dist);
          if (cy < TOP || cy > H) continue;
          const cx = centre(car.d + (H - PY)) + car.lane * (width(car.d) / 2 - 6) - 3;
          if (cy > 70) fb.sprite(ME, cx, cy, car.col);
          fb.rect(cx, cy + 6, 2, 1, "red");
          fb.rect(cx + 4, cy + 6, 2, 1, "red");
        }
        fb.sprite(ME, x, PY, spin > 0 && t % 6 < 3 ? "white" : "cyan");
        fb.rect(x, PY - 1, 1, 1, "yellow");
        fb.rect(x + 5, PY - 1, 1, 1, "yellow");
        fb.rect(0, 0, W, TOP, "black");
        fb.num(Math.floor(dist / 10), 50, 1, "white");
        const sec = Math.ceil(clock / 60);
        fb.text("TIME " + sec, 64, 4, sec <= 10 ? "red" : "yellow");
        fb.text(Math.round(speed * 30) + " MPH", 118, 4, "grey");
        if (checkMsg > 0) fb.center("CHECKPOINT +30", 40, "yellow");
      },
      score: () => Math.floor(dist / 10),
      over: () => clock <= 0,
    };
  },
};
