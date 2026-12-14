import { describe, expect, it } from "vitest";
import {
  EVENTS, FINISH_Z, GATES, KICKERS, LIFT_LINE, MOGULS, PARK_FINISH_Z, PARK_START_Z, SLALOM_FINISH_Z,
  centerX, halfWidth, heightAt, medalFor, offPiste, scoreTrick, trees,
} from "@/ski/layout";
import { NO_INPUT, makeSkier, speedOf, step, steerToward } from "@/ski/physics";

const STEP = 1 / 120;

function ride(kind: "downhill" | "slalom" | "park", popAtLips = false) {
  const ev = EVENTS[kind];
  const s = makeSkier(centerX(ev.startZ) + ev.startDx, ev.startZ);
  let t = 0, gi = 0, missed = 0, crashes = 0, wasJump = false;
  const landings: string[] = [];
  let prevZ = s.z, prevX = s.x;
  while (s.z < ev.finishZ && t < 240) {
    let tx: number, tz: number;
    if (kind === "slalom" && gi < GATES.length) {
      const g = GATES[gi];
      const lead = Math.max(6, speedOf(s) * 0.5);
      if (g.z - s.z > lead) { tx = g.x; tz = g.z; } else { const n = GATES[gi + 1]; tx = n ? n.x : centerX(g.z + 40); tz = n ? n.z : g.z + 40; }
    } else {
      tz = s.z + Math.max(20, speedOf(s) * 1.3);
      tx = centerX(tz) + (kind === "park" ? 13 : 0);
    }
    const steer = steerToward(s, tx, tz);
    const jump = popAtLips && KICKERS.some((k) => s.z > k.z - 8 && s.z < k.z - 0.4);
    step(s, { ...NO_INPUT, steer, tuck: kind === "downhill" && Math.abs(steer) < 0.35, jump }, STEP, undefined, wasJump);
    wasJump = jump;
    if (s.wiped) crashes++;
    if (s.landed) landings.push(s.landed.name);
    if (kind === "slalom" && gi < GATES.length && prevZ < GATES[gi].z && s.z >= GATES[gi].z) {
      const g = GATES[gi];
      const x = prevX + (s.x - prevX) * ((g.z - prevZ) / (s.z - prevZ));
      if (Math.abs(x - g.x) > g.half) missed++;
      gi++;
    }
    prevZ = s.z; prevX = s.x; t += STEP;
  }
  return { t, s, missed, crashes, landings };
}

describe("Snowline mountain", () => {
  it("falls all the way from the start to the base, with no climbs on the centreline", () => {
    let prev = heightAt(centerX(0), 0);
    for (let z = 5; z <= FINISH_Z; z += 5) {
      const kick = KICKERS.some((k) => z > k.z - k.len - 2 && z < k.z + 4);
      const y = heightAt(centerX(z), z);
      if (!kick) expect(y).toBeLessThan(prev + 0.6);
      prev = y;
    }
    expect(heightAt(centerX(0), 0) - heightAt(centerX(FINISH_Z), FINISH_Z)).toBeGreaterThan(400);
  });

  it("keeps every gate, kicker and the mogul field on groomed snow", () => {
    for (const g of GATES) {
      expect(offPiste(g.x - g.half, g.z)).toBe(0);
      expect(offPiste(g.x + g.half, g.z)).toBe(0);
    }
    for (const k of KICKERS) expect(Math.abs(k.dx) + k.half).toBeLessThan(halfWidth(k.z));
    expect(-MOGULS.dx0).toBeLessThanOrEqual(halfWidth(MOGULS.z0));
  });

  it("plants no tree on the piste or under the lift", () => {
    const forest = trees(1);
    expect(forest.length).toBeGreaterThan(2000);
    for (const t of forest) expect(offPiste(t.x, t.z)).toBeGreaterThan(6);
    for (const p of LIFT_LINE.slice(1, -1)) {
      expect(p.y - heightAt(p.x, p.z)).toBeGreaterThan(8);
      for (const t of forest) expect(Math.hypot(t.x - p.x, t.z - p.z)).toBeGreaterThan(4);
    }
  });
});

describe("Snowline skiing", () => {
  it("finishes the Downhill near the gold time, flat out but under control", () => {
    const r = ride("downhill");
    expect(r.crashes).toBe(0);
    expect(r.s.z).toBeGreaterThanOrEqual(FINISH_Z);
    expect(r.t).toBeLessThan(EVENTS.downhill.medals![2]);
    expect(r.s.topSpeed * 3.6).toBeGreaterThan(100);
    expect(r.s.topSpeed * 3.6).toBeLessThan(150);
  });

  it("can thread the Giant Slalom", () => {
    const r = ride("slalom");
    expect(r.s.z).toBeGreaterThanOrEqual(SLALOM_FINISH_Z);
    expect(r.crashes).toBe(0);
    expect(r.missed).toBeLessThanOrEqual(3);
  });

  it("launches off every kicker and lands it when you pop", () => {
    const r = ride("park", true);
    expect(r.s.z).toBeGreaterThanOrEqual(PARK_FINISH_Z);
    expect(r.crashes).toBe(0);
    expect(r.landings.length).toBeGreaterThanOrEqual(KICKERS.length);
    expect(PARK_START_Z).toBeLessThan(KICKERS[0].z - KICKERS[0].len - 20);
  });

  it("carves without losing much speed, and a hockey stop stops you", () => {
    const z = 600;
    const a = makeSkier(centerX(z), z);
    a.vz = 20;
    const b = makeSkier(centerX(z), z);
    b.vz = 20;
    for (let i = 0; i < 120; i++) {
      step(a, { ...NO_INPUT, steer: 0.5 }, STEP);
      step(b, { ...NO_INPUT, brake: true, steer: 1 }, STEP);
    }
    expect(speedOf(a)).toBeGreaterThan(17);
    expect(speedOf(b)).toBeLessThan(speedOf(a) * 0.6);
  });
});

describe("Snowline scoring", () => {
  it("names tricks and pays for rotation, flips and grabs", () => {
    expect(scoreTrick(1.2, Math.PI * 2, 0, 0, 0, false)?.name).toBe("360");
    const flip = scoreTrick(1.5, 0, -Math.PI * 2, 0.6, 1, false)!;
    expect(flip.name).toBe("Backflip Safety");
    expect(flip.points).toBeGreaterThan(scoreTrick(1.5, 0, 0, 0, 0, false)!.points);
    expect(scoreTrick(0.3, 0, 0, 0, 0, false)).toBeNull();
  });

  it("hands out medals the right way round for times and points", () => {
    expect(medalFor(EVENTS.downhill, 50)).toBe(3);
    expect(medalFor(EVENTS.downhill, 999)).toBe(0);
    expect(medalFor(EVENTS.park, 99999)).toBe(3);
    expect(medalFor(EVENTS.park, 0)).toBe(0);
  });
});
