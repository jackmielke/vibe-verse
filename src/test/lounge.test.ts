import { describe, expect, it } from "vitest";
import { ROOM, SHOTS, SPOTS, START, BODY, clear, facing, mixFor, nearSpot, settleAt, yawTo } from "@/lounge/layout";
import { score } from "@/lounge/audio";

/** Every point of a 10 cm grid you can walk to from the door. */
function reachable(): Set<string> {
  const step = 0.1, key = (i: number, j: number) => `${i},${j}`;
  const seen = new Set<string>(), q: [number, number][] = [[Math.round(START.x / step), Math.round(START.z / step)]];
  seen.add(key(...q[0]));
  while (q.length) {
    const [i, j] = q.pop()!;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: [number, number] = [i + a, j + b];
      if (seen.has(key(...n)) || !clear(n[0] * step, n[1] * step)) continue;
      seen.add(key(...n));
      q.push(n);
    }
  }
  return seen;
}

describe("the Owner's Lounge", () => {
  it("lets you in without standing in the furniture", () => {
    expect(clear(START.x, START.z)).toBe(true);
  });

  it("can be walked, door to glass and all round the sofa", () => {
    const at = reachable();
    const near = (x: number, z: number, r: number) => [...at].some((k) => { const [i, j] = k.split(",").map(Number); return Math.hypot(i * 0.1 - x, j * 0.1 - z) < r; });
    for (const s of SPOTS) expect(near(s.x, s.z, s.r), s.id).toBe(true);
    expect(near(-5.4, 0, 0.3)).toBe(true);
    expect(near(4, 2, 0.3)).toBe(true);
  });

  it("offers each thing when you stand by it and look at it", () => {
    for (const s of SPOTS) {
      const at = settleAt(s.x, s.z), l = s.look ?? [s.x - 1, 1, s.z];
      expect(nearSpot(at.x, at.z, yawTo(at.x, at.z, l[0], l[2]))?.id, s.id).toBe(s.id);
    }
  });

  it("never leaves a body inside the furniture or outside the room", () => {
    for (let x = ROOM.x0 - 1; x <= ROOM.x1 + 1; x += 0.17) {
      for (let z = ROOM.z0 - 1; z <= ROOM.z1 + 1; z += 0.17) {
        const p = settleAt(x, z);
        expect(p.x).toBeGreaterThan(ROOM.x0 + BODY - 0.01);
        expect(p.x).toBeLessThan(ROOM.x1 - BODY + 0.01);
        expect(clear(p.x, p.z, 0.05), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(true);
      }
    }
  });

  it("turns the way it says it does", () => {
    const f = facing(yawTo(0, 0, 3, -4));
    expect(f.x).toBeCloseTo(0.6);
    expect(f.z).toBeCloseTo(-0.8);
  });

  it("goes from sun to lamps without going dark on the way", () => {
    expect(mixFor(0, 1).blue).toBe(0);
    expect(mixFor(1, 1).golden).toBe(0);
    for (let t = 0; t <= 1; t += 0.1) expect(mixFor(t, 1).lamps).toBeGreaterThan(0.8);
  });

  it("keeps the camera of every slow shot in the room", () => {
    for (const s of SHOTS) for (const e of [s.a, s.b]) {
      expect(Math.abs(e[0])).toBeLessThan(ROOM.x1);
      expect(Math.abs(e[2])).toBeLessThan(ROOM.z1);
      expect(e[1]).toBeLessThan(ROOM.h);
    }
  });

  it("plays only keys a piano has", () => {
    const { notes, length } = score();
    expect(notes.length).toBeGreaterThan(80);
    for (const n of notes) {
      expect(n.n).toBeGreaterThanOrEqual(21);
      expect(n.n).toBeLessThanOrEqual(108);
      expect(n.t + n.d).toBeLessThan(length + 1);
    }
  });
});
