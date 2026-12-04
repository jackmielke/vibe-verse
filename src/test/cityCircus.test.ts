import { describe, expect, it } from "vitest";
import {
  BOOTH,
  CIRCUS_AT,
  CIRCUS_R,
  DAILY_CAP,
  HOOPS,
  KNIVES,
  RING,
  SEATS,
  TENT,
  aimVelocity,
  balloonAt,
  capPay,
  crossedHoop,
  emptySave,
  freshBoard,
  hoopFrame,
  knifeAt,
  parseSave,
  rideable,
} from "@/city/circus/layout";

/** The rectangles other islands own, world x/z. */
const NEIGHBOURS = [
  { name: "zoo", x0: 215, x1: 390, z0: -250, z1: -70 },
  { name: "airport", x0: -300, x1: -60, z0: -660, z1: -210 },
  { name: "radio islet", x0: -300, x1: -175, z0: 170, z1: 285 },
];

describe("the Vibe Circus", () => {
  it("keeps its island clear of the zoo, the airport, the radio islet and the ashram", () => {
    const [cx, cz] = CIRCUS_AT;
    for (const n of NEIGHBOURS) {
      const nx = Math.max(n.x0, Math.min(cx, n.x1));
      const nz = Math.max(n.z0, Math.min(cz, n.z1));
      expect(Math.hypot(cx - nx, cz - nz), n.name).toBeGreaterThan(CIRCUS_R + 15);
    }
    expect(Math.hypot(cx - 140, cz - 252)).toBeGreaterThan(CIRCUS_R + 60);
  });

  it("fits the ring, the seats and the tent inside each other", () => {
    expect(RING.r).toBeLessThan(SEATS.r0 - 2);
    expect(SEATS.r0 + SEATS.depth * SEATS.tiers).toBeLessThan(TENT.r);
    expect(Math.hypot(TENT.x, TENT.z) + TENT.r).toBeLessThan(CIRCUS_R);
  });

  it("only counts a step through the middle of a hoop", () => {
    for (const h of HOOPS) {
      const f = hoopFrame(h);
      // Straight through, either way.
      expect(crossedHoop(h, f.x - f.nx, f.z - f.nz, f.x + f.nx, f.z + f.nz)).toBe(true);
      expect(crossedHoop(h, f.x + f.nx, f.z + f.nz, f.x - f.nx, f.z - f.nz)).toBe(true);
      // Past its edge, or not across it at all.
      const sx = -f.nz * h.r * 1.5;
      const sz = f.nx * h.r * 1.5;
      expect(crossedHoop(h, f.x - f.nx + sx, f.z - f.nz + sz, f.x + f.nx + sx, f.z + f.nz + sz)).toBe(false);
      expect(crossedHoop(h, f.x - f.nx, f.z - f.nz, f.x - f.nx * 0.5, f.z - f.nz * 0.5)).toBe(false);
      // The lap through it is somewhere an animal may run.
      expect(rideable(f.x, f.z)).toBe(true);
    }
  });

  it("lands a thrown knife where it was aimed", () => {
    const from: [number, number, number] = [BOOTH.x + 0.3, 3, BOOTH.counterZ + 0.6];
    const to: [number, number, number] = [BOOTH.x - 2.4, 4.2, BOOTH.boardZ + 0.42];
    const v = aimVelocity(from, to);
    const t = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / 24;
    const p = knifeAt(from, v, t);
    for (let k = 0; k < 3; k++) expect(p[k]).toBeCloseTo(to[k], 5);
  });

  it("deals a board with one golden balloon, all on the board, and enough knives to try", () => {
    for (let g = 0; g < 40; g++) {
      const b = freshBoard(g);
      expect(b.filter((x) => x.golden)).toHaveLength(1);
      expect(KNIVES).toBeLessThan(b.length);
      for (const x of b) {
        for (const t of [0, 7.3, 31]) {
          const p = balloonAt(x, t);
          expect(Math.abs(p.x - BOOTH.x)).toBeLessThan(BOOTH.hw);
          expect(Number.isFinite(p.y)).toBe(true);
        }
      }
    }
  });

  it("pays up to the daily cap and starts again the next day", () => {
    const s = emptySave();
    expect(capPay(s, 100, "2026-12-04")).toBe(100);
    expect(capPay(s, 100, "2026-12-04")).toBe(DAILY_CAP - 100);
    expect(capPay(s, 5, "2026-12-04")).toBe(0);
    expect(capPay(s, 5, "2026-12-05")).toBe(5);
    expect(parseSave("not json").best).toBe(0);
    expect(parseSave(JSON.stringify({ best: 12.7, paid: -3 }))).toMatchObject({ best: 12, paid: 0 });
  });
});
