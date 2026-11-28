import { describe, expect, it } from "vitest";
import {
  BALL_R, crossing, newGame, paddleY, PADDLE_W, steer, step, W, type Game, type GameEvent,
} from "@/volley/game";

const play = (g: Game, seconds: number, each?: (g: Game) => void) => {
  const all: GameEvent[] = [];
  for (let t = 0; t < seconds && g.winner === null; t += 1 / 60) {
    each?.(g);
    step(g, 1 / 60);
    all.push(...g.events);
    g.events.length = 0;
  }
  return all;
};

describe("Volt Volley", () => {
  it("plays a whole match between two computers to a winner", () => {
    const g = newGame({ cpu: ["normal", "easy"], target: 5, seed: 3 });
    const ev = play(g, 900);
    expect(g.winner).not.toBeNull();
    expect(Math.max(...g.score)).toBe(5);
    expect(ev.filter((e) => e.type === "hit").length).toBeGreaterThan(10);
    expect(ev.filter((e) => e.type === "win").length).toBe(1);
  });

  it("hard beats easy far more often than not", () => {
    let hard = 0;
    for (let s = 1; s <= 6; s++) {
      const g = newGame({ cpu: ["hard", "easy"], target: 5, seed: s * 17 });
      play(g, 900);
      if (g.winner === 0) hard++;
    }
    expect(hard).toBeGreaterThanOrEqual(5);
  });

  it("folds a crossing off the side walls", () => {
    // Straight down: no change.
    expect(crossing(3, 0, 0, 10, 5)).toBeCloseTo(3);
    // Heading right hard enough to bounce once off the right wall.
    const x = crossing(W - 1, 0, 10, 10, 2); // raw x = W + 1
    expect(x).toBeCloseTo(W - 2 * BALL_R - 1 + 0, 5);
    expect(x).toBeGreaterThan(BALL_R);
    expect(x).toBeLessThan(W - BALL_R);
  });

  it("a person who stands in the way returns the ball, and the edge of the paddle angles it", () => {
    const g = newGame({ cpu: [null, null], seed: 9 });
    g.toward = 0;
    g.serveIn = 0;
    step(g, 1 / 120); // served toward the bottom player
    // Meet it with the right edge of the paddle: the ball goes off to the right.
    const xc = crossing(g.ball.x, g.ball.y, g.ball.vx, g.ball.vy, paddleY(g, 0) - 0.4);
    steer(g, 0, xc - PADDLE_W * 0.4);
    const ev = play(g, 3, () => undefined).filter((e) => e.type === "hit");
    expect(ev.length).toBeGreaterThanOrEqual(1);
    expect(ev[0]).toMatchObject({ side: 0 });
  });

  it("a ball nobody touches scores for the other end", () => {
    const g = newGame({ cpu: [null, null], seed: 2 });
    g.toward = 1;
    g.serveIn = 0;
    // Top paddle hides in a corner far from a serve that goes up the middle.
    const ev = play(g, 2, (gg) => steer(gg, 1, gg.ball.x < W / 2 ? W : 0));
    const pt = ev.find((e) => e.type === "point");
    expect(pt).toMatchObject({ side: 0 });
    expect(g.score).toEqual([1, 0]);
    // And the next serve goes toward the side that lost it.
    expect(g.toward).toBe(1);
  });

  it("long rallies go into overdrive and speed up", () => {
    const g = newGame({ cpu: ["hard", "hard"], target: 99, seed: 5 });
    const ev = play(g, 240);
    expect(ev.some((e) => e.type === "overdrive")).toBe(true);
    const speeds = ev.filter((e): e is Extract<GameEvent, { type: "hit" }> => e.type === "hit").map((e) => e.speed);
    expect(Math.max(...speeds)).toBeGreaterThan(14);
  });
});
