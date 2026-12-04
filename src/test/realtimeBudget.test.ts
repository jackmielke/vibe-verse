/**
 * The project's Realtime ceiling (Pro: 500 events a second, counted as one per
 * message sent plus one per client it is delivered to) disconnects everybody
 * when a crowd crosses it. These pin Vibe City's position budget to it: the
 * old fixed 8 Hz broke at eight people walking together, the budgeted rate
 * holds about twenty-five walking together and forty in an ordinary hangout.
 */
import { describe, expect, it } from "vitest";
import {
  fanoutHz,
  heartbeatSec,
  PROJECT_EVENTS_PER_SEC,
  roomEventsPerSec,
  WORLD_POSITION_BUDGET,
} from "@/lib/realtimeBudget";

/** Events a second for a room of `n`, `moving` of whom are walking. */
function before(n: number, moving: number) {
  const hz = [...Array(n)].map((_, i) => (i < moving ? 8 : 1 / 1.5));
  return roomEventsPerSec(n, hz);
}
function after(n: number, moving: number) {
  const hz = [...Array(n)].map((_, i) =>
    i < moving ? Math.min(8, fanoutHz(n, { movers: Math.max(1, moving) })) : 1 / heartbeatSec(n),
  );
  return roomEventsPerSec(n, hz);
}
const breaksAt = (f: (n: number, m: number) => number, share: number) => {
  for (let n = 2; n <= 200; n++) if (f(n, Math.ceil(n * share)) > PROJECT_EVENTS_PER_SEC) return n;
  return Infinity;
};

describe("realtime position budget", () => {
  it("is 8 Hz for a small group", () => {
    expect(fanoutHz(1)).toBe(8);
    expect(fanoutHz(4)).toBe(8);
    expect(fanoutHz(5)).toBe(8);
  });

  it("slows down as the room grows, never past the floor", () => {
    expect(fanoutHz(10)).toBeCloseTo(2.6, 5);
    expect(fanoutHz(10)).toBeLessThan(fanoutHz(8));
    expect(fanoutHz(200)).toBe(0.75);
  });

  it("gives movers more when most of the room is standing still", () => {
    expect(fanoutHz(20, { movers: 4 })).toBeGreaterThan(fanoutHz(20));
  });

  it("keeps everyone-walking rooms under the world budget until the floor", () => {
    for (let n = 2; n <= 18; n++) expect(after(n, n)).toBeLessThanOrEqual(WORLD_POSITION_BUDGET + 1e-9);
  });

  it("idle rooms stay cheap however big", () => {
    for (const n of [5, 20, 40, 50]) expect(after(n, 0)).toBeLessThanOrEqual(WORLD_POSITION_BUDGET);
  });

  it("the old fixed rate broke the project at eight walkers; the budget holds far more", () => {
    expect(breaksAt(before, 1)).toBe(8);
    expect(breaksAt(after, 1)).toBeGreaterThanOrEqual(25);
    // A realistic hangout: a quarter of the room walking at any moment.
    expect(breaksAt(before, 0.25)).toBeLessThanOrEqual(16);
    expect(breaksAt(after, 0.25)).toBeGreaterThanOrEqual(40);
  });
});
