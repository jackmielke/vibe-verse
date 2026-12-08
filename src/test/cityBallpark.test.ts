import { describe, expect, it } from "vitest";
import {
  BALLPARK_AT,
  BALLPARK_R,
  BOARD,
  CHAMP,
  FENCE,
  MOUND,
  OUTS,
  PAY,
  PLATE,
  STANDS,
  WINDOW,
  contact,
  fenceAt,
  judge,
  pitchAt,
  pitchFor,
  roundPay,
  sprayDir,
  standsOuter,
} from "@/city/ballpark/layout";
import { SEA_ISLANDS } from "@/city/ocean";
import { OBSTACLES } from "@/city/sealife/waters";

/** The rectangles other things own, world x/z. */
const NEIGHBOURS = [
  { name: "airport", x0: -300, x1: -60, z0: -660, z1: -210 },
  { name: "Placida", x0: 94, x1: 186, z0: -446, z1: -354 },
];

describe("the Vibe Ballpark", () => {
  it("keeps its island off the city plate and clear of its neighbours", () => {
    const [cx, cz] = BALLPARK_AT;
    expect(cz + BALLPARK_R).toBeLessThan(-180);
    for (const n of NEIGHBOURS) {
      const nx = Math.max(n.x0, Math.min(cx, n.x1));
      const nz = Math.max(n.z0, Math.min(cz, n.z1));
      expect(Math.hypot(cx - nx, cz - nz), n.name).toBeGreaterThan(BALLPARK_R + 14);
    }
    for (const o of OBSTACLES) {
      if (o.name === "Vibe Ballpark") continue;
      expect(Math.hypot(cx - o.x, cz - o.z), o.name).toBeGreaterThan(BALLPARK_R + o.r * 0.5);
    }
  });

  it("is a shoal in the sea and an obstacle to the whales", () => {
    const s = SEA_ISLANDS.find((i) => i.name === "Vibe Ballpark");
    expect(s?.x).toBe(BALLPARK_AT[0]);
    expect(s?.z).toBe(BALLPARK_AT[1]);
    expect(OBSTACLES.some((o) => o.name === "Vibe Ballpark")).toBe(true);
  });

  it("fits the field, the stands and the scoreboard on the island", () => {
    for (const phi of [-Math.PI / 4, -0.3, 0, 0.3, Math.PI / 4]) {
      const [dx, dz] = sprayDir(phi);
      const d = fenceAt(phi);
      expect(Math.hypot(PLATE.x + dx * d, PLATE.z + dz * d), `fence at ${phi}`).toBeLessThan(BALLPARK_R - 2);
    }
    for (let a = STANDS.from; a <= STANDS.to; a += 0.05) {
      for (const s of [1, -1]) {
        const [dx, dz] = sprayDir(a * s);
        const r = standsOuter();
        expect(Math.hypot(PLATE.x + dx * r, PLATE.z + dz * r)).toBeLessThan(BALLPARK_R - 1);
      }
    }
    expect(Math.hypot(BOARD.x - BOARD.w / 2, BOARD.z)).toBeLessThan(BALLPARK_R);
    expect(Math.hypot(BOARD.x + BOARD.w / 2, BOARD.z)).toBeLessThan(BALLPARK_R);
    expect(FENCE.rf).toBeLessThan(FENCE.cf);
  });

  it("brings the pitch from the mound into the zone", () => {
    const p = pitchFor(1, 0);
    const a = pitchAt(p, 0);
    const b = pitchAt(p, p.flight);
    expect(a[2]).toBeCloseTo(MOUND.z, 5);
    expect(b[2]).toBeCloseTo(PLATE.z, 5);
    expect(b[1]).toBeGreaterThan(0.6);
    expect(b[1]).toBeLessThan(1.1);
    for (let n = 0; n < 40; n++) expect(pitchFor(9, n).flight).toBeGreaterThan(0.6);
  });

  it("sends a square swing over the fence and a slightly early one into the bay", () => {
    const square = judge(contact(0)!);
    expect(["homer", "splash"]).toContain(square.verdict);
    expect(square.feet).toBeGreaterThan(380);
    const pulled = judge(contact(-0.03)!);
    expect(judge(contact(0.03)!).verdict).toBe("homer");
    expect(pulled.verdict).toBe("splash");
    expect(Math.atan2(pulled.land[0], -(pulled.land[1] - PLATE.z))).toBeGreaterThan(0);
  });

  it("whiffs outside the window, fouls the very early and late ones, and catches the weak ones", () => {
    expect(contact(WINDOW + 0.01)).toBeNull();
    expect(contact(-WINDOW - 0.01)).toBeNull();
    expect(judge(contact(-0.15)!).verdict).toBe("foul");
    expect(judge(contact(0.15)!).verdict).toBe("foul");
    expect(judge(contact(0.1, [0.2, 0.5])!).verdict).toBe("out");
  });

  it("pays per homer, more for splashes and moonshots, and a purse for beating the champ", () => {
    expect(roundPay([{ verdict: "out", feet: 200 }])).toBe(0);
    expect(roundPay([{ verdict: "homer", feet: 360 }])).toBe(PAY.homer);
    expect(roundPay([{ verdict: "splash", feet: 430 }])).toBe(PAY.homer + PAY.splash + PAY.moonshot);
    const champ = Array.from({ length: CHAMP + 1 }, () => ({ verdict: "homer" as const, feet: 380 }));
    expect(roundPay(champ)).toBe((CHAMP + 1) * PAY.homer + PAY.champ);
    // A perfect round of splash moonshots still fits under the daily cap twice over at most.
    const best = Array.from({ length: 30 }, () => ({ verdict: "splash" as const, feet: 450 }));
    expect(roundPay(best)).toBeLessThan(PAY.dayCap * 2);
    expect(OUTS).toBe(10);
  });
});
