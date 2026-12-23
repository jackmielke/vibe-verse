/**
 * Vibey Pinball: the physics and the rules, played in node.
 *
 * The autopilot plays whole games here, which is what catches a ball that
 * gets stuck, tunnels through a wall or loops forever between the slings
 * (all three happened while the table was being built).
 */
import { describe, expect, it } from "vitest";
import {
  BALLS_PER_GAME, BOOST_HITS, DUNK_MASTER, DUNK_TIME, EXTRA_AT, SPEEDS, newGame, pullPlunger, speedScale, ratingFor, setFlipper, step, summary, type Game,
} from "@/pinball/game";
import { BALL_R, DISC, DUNK, H, LANES, TARGETS, VIBEY, W } from "@/pinball/table";

const run = (g: Game, seconds: number, each?: (g: Game) => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    step(g, 1 / 60);
    each?.(g);
    g.events.length = 0;
  }
};

const launch = (g: Game, power: number) => {
  pullPlunger(g, true);
  g.pull = power;
  pullPlunger(g, false);
};

describe("Vibey Pinball", () => {
  it("serves the first ball into the shooter lane, where it waits", () => {
    const g = newGame({ seed: 1 });
    run(g, 2);
    expect(g.balls).toHaveLength(1);
    expect(g.balls[0].x).toBeGreaterThan(505);
    expect(Math.abs(g.balls[0].vy)).toBeLessThan(5);
    expect(summary(g).inLane).toBe(true);
  });

  it("a weak shot falls back to the plunger and a strong one reaches the top lanes", () => {
    const weak = newGame({ seed: 2 });
    launch(weak, 0.1);
    run(weak, 3);
    expect(summary(weak).inLane).toBe(true);

    const strong = newGame({ seed: 2 });
    launch(strong, 0.7);
    let top = Infinity;
    run(strong, 1.5, (g) => { if (g.balls[0]) top = Math.min(top, g.balls[0].y); });
    expect(top).toBeLessThan(160);
    expect(summary(strong).inLane).toBe(false);
  });

  it("autopilot games finish, keep every ball on the table and never get stuck", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = newGame({ seed });
      g.auto = true;
      let still = 0;
      let worst = 0;
      let off = 0;
      let t = 0;
      while (g.phase !== "over" && t < 600) {
        step(g, 1 / 60);
        t += 1 / 60;
        for (const b of g.balls) {
          if (b.x < -BALL_R || b.x > W + BALL_R || b.y < -BALL_R || b.y > H + 60) off++;
        }
        const b = g.balls[0];
        if (b && b.x < 505 && Math.hypot(b.vx, b.vy) < 20) still++;
        else still = 0;
        worst = Math.max(worst, still); // ten seconds without moving is stuck
        g.events.length = 0;
      }
      expect(off).toBe(0);
      expect(worst).toBeLessThan(600);
      expect(g.phase).toBe("over");
      expect(g.players[0].score).toBeGreaterThan(10_000);
    }
  }, 60_000);

  it("a flipper sends a ball resting on it back up the table", () => {
    const g = newGame({ seed: 3 });
    const f = g.flippers[0].def;
    g.balls[0] = { id: 99, x: f.pivot.x + 50, y: f.pivot.y + 12, vx: 0, vy: 0, inside: new Set() };
    run(g, 0.1);
    setFlipper(g, "L", true);
    let minVy = 0;
    run(g, 0.15, (gg) => { if (gg.balls[0]) minVy = Math.min(minVy, gg.balls[0].vy); });
    expect(minVy).toBeLessThan(-1200);
  });

  it("all four VIBE lanes pay 25,000, light both kickbacks and overdrive the bumpers", () => {
    const g = newGame({ seed: 4 });
    g.balls[0].x = 200; g.balls[0].y = 400;
    const before = g.players[0].score;
    for (const l of LANES) {
      g.balls[0].x = l.c.x; g.balls[0].y = l.c.y; g.balls[0].vx = 0; g.balls[0].vy = 1;
      step(g, 1 / 720);
      g.balls[0].x = 200; g.balls[0].y = 420;
      step(g, 1 / 720);
    }
    const s = summary(g);
    expect(g.players[0].score - before).toBeGreaterThanOrEqual(25_000 + 4 * 1000);
    expect(s.kick).toEqual({ kL: true, kR: true });
    expect(s.overdrive).toBe(true);
    expect(s.lanes).toEqual([false, false, false, false]);
  });

  it("targets 1 and 2 make double bonus and Vibey then makes it triple", () => {
    const g = newGame({ seed: 5 });
    const hit = (x: number, y: number, vx: number, vy: number) => {
      g.balls[0] = { id: 1, x, y, vx, vy, inside: new Set() };
      step(g, 1 / 60);
    };
    for (const t of TARGETS) {
      // Come at the face from the playfield side.
      const mx = (t.a.x + t.b.x) / 2, my = (t.a.y + t.b.y) / 2;
      let nx = -(t.b.y - t.a.y), ny = t.b.x - t.a.x;
      const l = Math.hypot(nx, ny);
      nx /= l; ny /= l;
      if (nx * (262 - mx) < 0) { nx = -nx; ny = -ny; }
      hit(mx + nx * 20, my + ny * 20, -nx * 900, -ny * 900);
    }
    expect(g.mult).toBe(2);
    hit(VIBEY.c.x, VIBEY.c.y + VIBEY.r + 20, 0, -900);
    expect(g.mult).toBe(3);
  });

  it(`hitting Vibey ${BOOST_HITS} times starts a two-ball multiball, with jackpots`, () => {
    const g = newGame({ seed: 6 });
    for (let i = 0; i < BOOST_HITS; i++) {
      g.balls[0] = { id: 1, x: VIBEY.c.x, y: VIBEY.c.y + VIBEY.r + 20, vx: 0, vy: -900, inside: new Set() };
      g.t += 1;
      step(g, 1 / 60);
    }
    expect(g.multiball).toBe(true);
    expect(g.balls.length).toBe(2);
    const before = g.players[0].score;
    g.balls[0] = { ...g.balls[0], x: VIBEY.c.x, y: VIBEY.c.y + VIBEY.r + 20, vx: 0, vy: -900 };
    g.t += 1;
    step(g, 1 / 60);
    expect(g.players[0].score - before).toBeGreaterThanOrEqual(10_000);
  });

  it("collects the bonus times the multiplier, awards extra balls and ends after five balls", () => {
    const g = newGame({ seed: 7 });
    g.charge = 6;
    g.mult = 2;
    g.saveUntil = 0;
    g.balls[0] = { id: 1, x: 262, y: 990, vx: 0, vy: 400, inside: new Set() };
    const before = g.players[0].score;
    run(g, 4);
    expect(g.players[0].score - before).toBe(12_000);
    expect(g.players[0].ball).toBe(2);

    g.players[0].score = EXTRA_AT[0] - 10;
    g.balls[0] = { id: 2, x: 262, y: 400, vx: 0, vy: 0, inside: new Set() };
    g.t += 1;
    g.balls[0].x = VIBEY.c.x; g.balls[0].y = VIBEY.c.y + VIBEY.r + 20; g.balls[0].vy = -900;
    step(g, 1 / 60);
    expect(g.players[0].extraBalls).toBe(1);

    // Drain every ball from here on: one extra, then the remaining four.
    let drains = 0;
    for (let i = 0; i < 40 && g.phase !== "over"; i++) {
      if (g.phase === "play" && g.balls[0]) {
        g.saveUntil = 0;
        g.balls = [{ id: 100 + i, x: 262, y: 1000, vx: 0, vy: 500, inside: new Set() }];
        drains++;
      }
      run(g, 3);
    }
    expect(g.phase).toBe("over");
    expect(drains).toBe(BALLS_PER_GAME - 1 + 1);
  });

  it("takes turns between players", () => {
    const g = newGame({ seed: 8, players: 2 });
    g.saveUntil = 0;
    g.balls = [{ id: 1, x: 262, y: 1000, vx: 0, vy: 500, inside: new Set() }];
    run(g, 2);
    expect(g.cur).toBe(1);
    expect(g.players[0].ball).toBe(2);
    expect(g.players[1].ball).toBe(1);
  });

  it("rates scores from Spare Parts to VIBEY", () => {
    expect(ratingFor(0)).toBe("Spare Parts");
    expect(ratingFor(45_000)).toBe("Tinkerer");
    expect(ratingFor(10_000_000)).toBe("VIBEY");
  });

  it("the DUNK bullseye drops Vibey in the tank, and three dunks make a DUNK MASTER", () => {
    const g = newGame({ seed: 9 });
    const shoot = () => {
      g.balls = [{ id: 99, x: DUNK.c.x + 60, y: DUNK.c.y + 60, vx: -500, vy: -500, inside: new Set() }];
      run(g, 0.25);
    };
    shoot();
    let s = summary(g);
    expect(s.dunked).toBe(true);
    expect(s.dunks).toBe(1);
    expect(s.scores[0]).toBeGreaterThanOrEqual(5000);
    // While he is in the tank the bullseye only splashes.
    shoot();
    expect(summary(g).dunks).toBe(1);
    // He climbs back out, and two more dunks are a master.
    for (let i = 0; i < 2; i++) {
      run(g, DUNK_TIME + 0.1, (gg) => { gg.balls = [{ id: 98, x: 300, y: 700, vx: 0, vy: 0, inside: new Set() }]; });
      expect(summary(g).dunked).toBe(false);
      shoot();
    }
    s = summary(g);
    expect(s.dunks).toBe(DUNK_MASTER);
    expect(s.kick).toEqual({ kL: true, kR: true });
  });

  it("the autopilot can reach the dunk bullseye", () => {
    let dunks = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = newGame({ seed });
      g.auto = true;
      let t = 0;
      while (g.phase !== "over" && t < 600) {
        step(g, 1 / 60);
        for (const e of g.events) if (e.k === "dunk") dunks++;
        g.events.length = 0;
        t += 1 / 60;
      }
    }
    expect(dunks).toBeGreaterThan(0);
  }, 60_000);

  it("the Vortex scores, swings a ball round and throws it off, never holding it", () => {
    const g = newGame({ seed: 12 });
    g.balls[0] = { id: 1, x: DISC.c.x + 4, y: DISC.c.y, vx: 0, vy: 0, inside: new Set() };
    const before = g.players[0].score;
    let inside = 0;
    run(g, 1, (gg) => {
      const b = gg.balls[0];
      if (b && Math.hypot(b.x - DISC.c.x, b.y - DISC.c.y) < DISC.r) inside += 1 / 60;
    });
    expect(g.players[0].score - before).toBeGreaterThanOrEqual(100);
    expect(inside).toBeLessThan(0.5);
  });

  it("a slower table runs the same shot in slow motion and stays playable", () => {
    expect(speedScale("turbo")).toBe(1);
    expect(speedScale("chill")).toBeLessThan(0.7);
    const travel = (speed: number) => {
      const g = newGame({ seed: 2, speed });
      launch(g, 0.7);
      const y0 = g.balls[0].y;
      run(g, 0.2);
      return y0 - g.balls[0].y;
    };
    const fast = travel(1);
    const slow = travel(speedScale("chill"));
    expect(slow).toBeLessThan(fast * 0.8);
    expect(slow).toBeGreaterThan(0);
    // A full launch at Chill still reaches the top lanes.
    const g = newGame({ seed: 2, speed: speedScale("chill") });
    launch(g, 0.7);
    let top = Infinity;
    run(g, 2.5, (x) => { if (x.balls[0]) top = Math.min(top, x.balls[0].y); });
    expect(top).toBeLessThan(160);
    expect(SPEEDS.map((s) => s.key)).toEqual(["chill", "classic", "turbo"]);
  });
});
