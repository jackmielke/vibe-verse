import { describe, expect, it } from "vitest";
import { makeCourse, waveH, RING_Y } from "@/glowtide/course";
import { MOUNTS, autopilot, makeRider, step, NO_INPUT, SWIM_Y } from "@/glowtide/physics";
import { finalScore, newGame, stepGame } from "@/glowtide/game";

const DT = 1 / 60;

function play(mount: "orca" | "dolphin", seconds: number, seed = 7) {
  const g = newGame(MOUNTS[mount], "free", seed);
  const kinds = { surface: [0, 0], air: [0, 0], deep: [0, 0] } as Record<string, [number, number]>;
  for (let i = 0; i < seconds * 60; i++) {
    const ring = g.course.ring(g.next);
    const ev = stepGame(g, autopilot(g.rider, ring, g.course.ring(g.next + 1)), DT);
    for (const e of ev) {
      if (e.k === "ring") kinds[e.ring.kind][0]++;
      if (e.k === "miss") kinds[e.ring.kind][1]++;
    }
  }
  return { g, kinds };
}

describe("Glowtide", () => {
  it("the course turns but never doubles back", () => {
    const c = makeCourse(7);
    let prev = c.ring(0);
    for (let i = 1; i < 300; i++) {
      const r = c.ring(i);
      expect(Math.hypot(r.x - prev.x, r.z - prev.z)).toBeGreaterThan(60);
      expect(r.nz).toBeGreaterThan(-0.2);
      prev = r;
    }
  });

  it("an orca left alone cruises at the surface", () => {
    const m = MOUNTS.orca;
    const r = makeRider(m);
    for (let i = 0; i < 600; i++) step(r, NO_INPUT, DT, i * DT, m);
    expect(Math.abs(r.y - (waveH(r.x, r.z, 10) + SWIM_Y))).toBeLessThan(0.6);
    expect(r.speed).toBeCloseTo(m.cruise, 0);
  });

  it("a breach from deep goes higher than a hop", () => {
    const m = MOUNTS.orca;
    const apex = (dive: boolean) => {
      const r = makeRider(m);
      let top = -9;
      for (let i = 0; i < 360; i++) {
        const t = i * DT;
        const inp = { ...NO_INPUT, dive: dive && i < 150, jump: !dive && i === 150 };
        step(r, inp, DT, t, m);
        if (i > 150) top = Math.max(top, r.y);
      }
      return top;
    };
    const hop = apex(false);
    const breach = apex(true);
    expect(hop).toBeGreaterThan(2.5);
    expect(breach).toBeGreaterThan(RING_Y.air);
    expect(breach).toBeGreaterThan(hop + 3);
  });

  for (const mount of ["orca", "dolphin"] as const) {
    it(`the ${mount} autopilot clears most rings of every kind`, () => {
      const { g, kinds } = play(mount, 150);
      for (const k of ["surface", "air", "deep"]) {
        const [hit, miss] = kinds[k];
        expect(hit, `${k} rings hit`).toBeGreaterThan(2);
        expect(hit / (hit + miss), `${k} rings`).toBeGreaterThan(0.75);
      }
      expect(g.rings).toBeGreaterThan(40);
    });
  }

  it("a timed run ends, and rings keep the clock alive past the start", () => {
    const g = newGame(MOUNTS.orca, "run");
    let i = 0;
    while (!g.over && i < 60 * 400) {
      stepGame(g, autopilot(g.rider, g.course.ring(g.next), g.course.ring(g.next + 1)), DT);
      i++;
    }
    expect(g.over).toBe(true);
    expect(g.t).toBeGreaterThan(60);
    expect(finalScore(g)).toBeGreaterThan(2000);
  });
});

describe("Big Air", () => {
  it("the giant swell launches a boosting rider into massive air, and the session ends", async () => {
    const { newGame, stepGame, AIR_TIME } = await import("@/glowtide/game");
    const { MOUNTS } = await import("@/glowtide/physics");
    const { setBigSwell, waveH } = await import("@/glowtide/course");
    const g = newGame(MOUNTS.orca, "air");
    let best = 0;
    let launches = 0;
    let wasAir = false;
    let apex = -Infinity;
    for (let i = 0; i < (AIR_TIME + 5) * 60 && !g.over; i++) {
      const r = g.rider;
      stepGame(g, { steer: 0, pitch: 0, boost: !r.air, dive: false, jump: false }, 1 / 60);
      if (r.air) apex = Math.max(apex, r.y);
      if (r.air && !wasAir) launches++;
      if (!r.air && wasAir) { best = Math.max(best, apex - r.y); apex = -Infinity; }
      wasAir = r.air;
    }
    expect(g.over).toBe(true);
    expect(launches).toBeGreaterThan(5);
    expect(best).toBeGreaterThan(12);
    expect(g.score).toBeGreaterThan(1000);
    // Leaving Big Air flattens the sea again.
    newGame(MOUNTS.orca, "run");
    setBigSwell(0);
    expect(Math.abs(waveH(10, 10, 3))).toBeLessThan(1);
  });
});
