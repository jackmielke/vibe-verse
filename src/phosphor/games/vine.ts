/**
 * VINE DASH: an explorer crosses a jungle one screen at a time, hunting
 * golden idols before the three minutes run out.
 * Screens come in four kinds: open trail, a pit with a swinging vine, a
 * river of bobbing stepping stones, and a slope that rolls boulders at you.
 * Twist: the jungle is a ring of 16 screens with 8 idols, and a parrot on
 * an idol screen shrieks when you are close, so you can hunt by ear.
 */
import { axisX, clamp, type Cart, type Ctx, type Fb, type Game, type Input, H, W } from "../core";

const GROUND = 140;
const SCREENS = 16;
const PIVOT = { x: 80, y: 34 };
const ROPE = 78;
const TIME = 60 * 180;

type Kind = "trail" | "pit" | "river" | "boulders";
interface Screen { kind: Kind; idol: boolean; trees: number[] }

const MAN = [
  ["..XX..", "..XX..", ".XXXX.", "X.XX.X", "..XX..", "..XX..", ".X..X.", ".X..X."],
  ["..XX..", "..XX..", ".XXXX.", ".XXX.X", "..XX..", ".X.X..", "X...X.", "....X."],
];
const IDOL = [".XXX.", "XX.XX", ".XXX.", "XXXXX", ".X.X."];

export const vine: Cart = {
  id: "vine",
  title: "Vine Dash",
  label: "teal",
  stripe: "lime",
  blurb: "Swing, jump and hop through a jungle for eight golden idols.",
  howto: "Left and right run, fire (or up) jumps. Jump at a swinging vine to grab it, fire again to let go. Stones in the river sink, so time your hops.",
  create: (ctx: Ctx): Game => {
    const kinds: Kind[] = ["trail", "pit", "river", "boulders"];
    const screens: Screen[] = [];
    for (let i = 0; i < SCREENS; i++) {
      const trees: number[] = [];
      for (let k = 0; k < 4; k++) trees.push(Math.floor(ctx.rnd() * (W - 12)));
      screens.push({ kind: i === 0 ? "trail" : kinds[Math.floor(ctx.rnd() * 4)], idol: false, trees });
    }
    // Eight idols on eight different screens, never the first.
    const order = [...Array(SCREENS - 1).keys()].map((k) => k + 1).sort(() => ctx.rnd() - 0.5);
    for (let k = 0; k < 8; k++) screens[order[k]].idol = true;

    let room = 0;
    let x = 20, y = GROUND - 8, vx = 0, vy = 0;
    let ground = true;
    let onVine = false;
    let face = 1;
    let lives = 3;
    let idols = 0;
    let score = 0;
    let clock = TIME;
    let t = 0;
    let dead = 0;
    let stun = 0;
    let boulders: Array<{ x: number; y: number; vy: number }> = [];
    let entry = 20;

    const sc = () => screens[room];
    const vineTip = (tt: number) => {
      const a = Math.sin(tt * 0.035) * 0.85;
      return { x: PIVOT.x + Math.sin(a) * ROPE, y: PIVOT.y + Math.cos(a) * ROPE, a };
    };
    const stoneUp = (k: number) => Math.sin(t * 0.025 + k * 2.1) > -0.35;
    const stones = [58, 78, 98];

    const lose = () => {
      lives--;
      dead = 80;
      ctx.sfx({ k: "beep", f: 600, d: 0.8, to: 60 });
    };
    const enter = (dir: number) => {
      room = (room + dir + SCREENS) % SCREENS;
      x = dir > 0 ? 2 : W - 8;
      entry = x;
      boulders = [];
      onVine = false;
    };

    return {
      tick(inp: Input) {
        if (lives <= 0 || clock <= 0) return;
        t++;
        clock--;
        if (dead > 0) {
          dead--;
          if (dead === 0 && lives > 0) { x = entry; y = GROUND - 8; vx = vy = 0; ground = true; onVine = false; }
          return;
        }
        const p = inp.p1;
        const jump = p.hit || (p.up && ground);
        const s = sc();
        if (onVine) {
          const tip = vineTip(t);
          x = tip.x - 3;
          y = tip.y - 2;
          if (jump || p.down) {
            onVine = false;
            const nxt = vineTip(t + 1);
            vx = clamp((nxt.x - tip.x) * 1.6, -2, 2);
            vy = -1.6;
            ground = false;
            ctx.sfx({ k: "beep", f: 500, d: 0.06 });
          }
        } else {
          if (stun > 0) stun--;
          const want = stun > 0 ? 0 : axisX(p);
          if (want) face = want;
          if (ground) vx = want * 1.1;
          if (jump && ground && stun === 0) {
            vy = -3.1;
            ground = false;
            ctx.sfx({ k: "beep", f: 260, d: 0.12, to: 520, v: 0.4 });
          }
          vy += 0.17;
          x += vx;
          y += vy;
          // What is under the feet here.
          const mid = x + 3;
          let floor = GROUND;
          if (s.kind === "pit" && mid > 48 && mid < 112) floor = H + 20;
          if (s.kind === "river" && mid > 48 && mid < 112) {
            floor = H + 20;
            stones.forEach((sx, k) => { if (mid > sx - 1 && mid < sx + 11 && stoneUp(k)) floor = GROUND; });
          }
          if (y + 8 >= floor && vy >= 0 && y + 8 - vy <= floor + 1) { y = floor - 8; vy = 0; ground = true; }
          else if (y + 8 < floor - 0.5) ground = false;
          if (y > GROUND + 10) {
            if (s.kind === "river") ctx.sfx({ k: "noise", d: 0.4 });
            return lose();
          }
          // Grab the vine in the air.
          if (s.kind === "pit" && !ground) {
            const tip = vineTip(t);
            if (Math.abs(tip.x - (x + 3)) < 5 && Math.abs(tip.y - (y + 2)) < 7) { onVine = true; ctx.sfx({ k: "beep", f: 700, d: 0.05 }); }
          }
        }
        if (x < -3) enter(-1);
        else if (x > W - 3) enter(1);
        // Boulders.
        if (s.kind === "boulders") {
          if (t % 110 === 0) boulders.push({ x: W + 4, y: GROUND - 7, vy: 0 });
          for (const b of boulders) {
            b.x -= 1.3;
            b.vy += 0.15;
            b.y += b.vy;
            if (b.y > GROUND - 7) { b.y = GROUND - 7; b.vy = -1.6; }
            if (stun === 0 && Math.abs(b.x + 3 - (x + 3)) < 5 && Math.abs(b.y + 3 - (y + 4)) < 6) {
              stun = 50;
              vx = -1.5;
              score = Math.max(0, score - 100);
              ctx.sfx({ k: "noise", d: 0.3, lo: true });
            }
          }
          boulders = boulders.filter((b) => b.x > -10);
        }
        // Idols.
        if (s.idol && Math.abs(x + 3 - 136) < 6 && y > GROUND - 20) {
          s.idol = false;
          idols++;
          score += 2000;
          ctx.sfx({ k: "beep", f: 523, d: 0.4, to: 1568 });
        }
        if (s.idol && t % 50 === 0) ctx.sfx({ k: "beep", f: 2200, d: 0.04, v: 0.15 });
        if (idols === 8) { score += Math.floor(clock / 6); clock = 0; }
      },
      draw(fb: Fb) {
        const s = sc();
        fb.clear("green");
        fb.rect(0, 0, W, 14, "black");
        fb.num(score, 50, 1, "yellow");
        const sec = Math.ceil(clock / 60);
        fb.text(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`, 70, 4, "white");
        for (let i = 0; i < 8; i++) fb.rect(100 + i * 6, 5, 4, 4, i < idols ? "yellow" : "coal");
        // Canopy and trunks.
        fb.rect(0, 14, W, 14, "lime");
        for (const tx of s.trees) { fb.rect(tx, 28, 6, GROUND - 28, "brown"); fb.rect(tx - 4, 26, 14, 4, "lime"); }
        // Ground.
        fb.rect(0, GROUND, W, H - GROUND, "brown");
        fb.rect(0, GROUND, W, 2, "tan");
        fb.rect(0, GROUND + 20, W, 2, "coal");
        if (s.kind === "pit") {
          fb.rect(48, GROUND, 64, H - GROUND, "black");
          const tip = vineTip(t);
          fb.line(PIVOT.x, PIVOT.y, tip.x, tip.y, "tan");
        }
        if (s.kind === "river") {
          fb.rect(48, GROUND, 64, H - GROUND, "blue");
          for (let i = 0; i < 6; i++) fb.rect(50 + ((t / 2 + i * 13) % 60), GROUND + 6 + (i % 3) * 8, 4, 1, "cyan");
          stones.forEach((sx, k) => { if (stoneUp(k)) fb.rect(sx, GROUND - 1, 10, 4, "grey"); else fb.rect(sx + 2, GROUND + 2, 6, 1, "navy"); });
        }
        if (s.kind === "boulders") for (const b of boulders) fb.sprite([".XXXX.", "XXXXXX", "XX.XXX", "XXXXXX", "XXX.XX", "XXXXXX", ".XXXX."], b.x, b.y, "grey");
        if (s.idol) {
          fb.sprite(IDOL, 134, GROUND - 6, t % 20 < 10 ? "yellow" : "orange");
          fb.sprite([".XX", "XXX", ".X."], 140, GROUND - 40, "red");
        }
        if (dead === 0 || dead % 8 < 4) {
          const run = !onVine && ground && Math.abs(vx) > 0.1 ? Math.floor(t / 6) % 2 : 0;
          fb.sprite(MAN[run], x, y, stun > 0 && t % 4 < 2 ? "white" : "pink", face < 0);
        }
        fb.text("SCREEN " + (room + 1), 4, H - 8, "tan");
        for (let i = 0; i < lives; i++) fb.rect(W - 8 - i * 6, H - 8, 4, 4, "pink");
      },
      score: () => score,
      over: () => lives <= 0 || clock <= 0,
    };
  },
};
