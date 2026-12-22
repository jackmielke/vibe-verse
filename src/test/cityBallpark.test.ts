import { describe, expect, it } from "vitest";
import {
  BALLPARK_AT,
  BALLPARK_R,
  FIELD_Y,
  LIFT,
  SKY_LIFT,
  skyLiftAt,
  BOARD,
  CHAMP,
  FENCE,
  MOUND,
  OUTS,
  PAY,
  PLATE,
  REACH,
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
  UPPER,
  upperOuter,
  sweetFor,
  ASSIST,
  G,
  FLY_MAX,
  fly,
  flightPos,
  flightEnd,
  fenceHeightAt,
} from "@/city/ballpark/layout";
import { SEA_ISLANDS } from "@/city/ocean";
import { hillHeightAt } from "@/city/cableCar/layout";
import { OBSTACLES } from "@/city/sealife/waters";

/** The lower bowl's back row, above the field: the upper deck has to clear it. */
const GY_TOP_OF_LOWER = () => STANDS.rise * STANDS.tiers + 0.5;

/** The rectangles other things own, world x/z. */
const NEIGHBOURS = [
  { name: "airport", x0: -300, x1: -60, z0: -660, z1: -210 },
  { name: "Placida", x0: 94, x1: 186, z0: -446, z1: -354 },
];

describe("the Vibe Ballpark", () => {
  it("keeps its island off the city plate and clear of its neighbours", () => {
    const [cx, cz] = BALLPARK_AT;
    // South-west of the city, past Vibe Hill and the Opera House, toward Trader Joe's Galaxy.
    expect(cx + BALLPARK_R).toBeLessThan(-335);
    expect(cz).toBeGreaterThan(262);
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

  it("floats: no shoal in the sea, and the whales swim under it", () => {
    expect(SEA_ISLANDS.some((i) => i.name === "Vibe Ballpark")).toBe(false);
    expect(OBSTACLES.some((o) => o.name === "Vibe Ballpark")).toBe(false);
    // High enough that the rock underneath clears the sea, well under Trader Joe's Galaxy.
    expect(LIFT - 46).toBeGreaterThan(5);
    expect(FIELD_Y).toBeLessThan(120);
  });

  it("runs the Sky Lift from the top of Vibe Hill to the gate", () => {
    const [x0, y0, z0] = skyLiftAt(0);
    expect(x0).toBeCloseTo(SKY_LIFT.ground.x, 3);
    expect(z0).toBeCloseTo(SKY_LIFT.ground.z, 3);
    expect(y0).toBeGreaterThan(SKY_LIFT.ground.y);
    expect(hillHeightAt(SKY_LIFT.ground.x, SKY_LIFT.ground.z)).toBeCloseTo(SKY_LIFT.ground.y, 1);
    const [x1, y1, z1] = skyLiftAt(1);
    expect(x1).toBeCloseTo(BALLPARK_AT[0] + SKY_LIFT.top.x, 3);
    expect(z1).toBeCloseTo(BALLPARK_AT[1] + SKY_LIFT.top.z, 3);
    expect(y1).toBeCloseTo(FIELD_Y, 0);
    // Never dips into the hill or the sea, never through the island's rock.
    for (let u = 0; u <= 1; u += 0.01) {
      const [x, y, z] = skyLiftAt(u);
      expect(y).toBeGreaterThan(SKY_LIFT.ground.y - 0.1);
      if (u < 0.95) expect(Math.hypot(x - BALLPARK_AT[0], z - BALLPARK_AT[1]) > BALLPARK_R - 1 || y > FIELD_Y - 0.5).toBe(true);
    }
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
    for (let a = UPPER.from; a <= UPPER.to; a += 0.03) {
      for (const s of [1, -1]) {
        const [dx, dz] = sprayDir(a * s);
        const r = Math.max(upperOuter(), UPPER.roofOut);
        expect(Math.hypot(PLATE.x + dx * r, PLATE.z + dz * r), `upper deck at ${a}`).toBeLessThan(BALLPARK_R - 0.8);
      }
    }
    expect(UPPER.r0).toBeLessThan(standsOuter());
    expect(UPPER.y0).toBeGreaterThan(GY_TOP_OF_LOWER());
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
    expect(b[0]).toBeCloseTo(PLATE.x + p.loc[0], 5);
    expect(b[1]).toBeCloseTo(p.loc[1], 5);
    expect(p.kind).toBe("meatball");
    // Breaking balls end where they say, after bending: a slider is off its line mid-flight.
    const kinds = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const q = pitchFor(4, n);
      kinds.add(q.kind);
      const end = pitchAt(q, q.flight);
      expect(end[0]).toBeCloseTo(PLATE.x + q.loc[0], 5);
      expect(end[1]).toBeCloseTo(q.loc[1], 5);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    for (let n = 0; n < 40; n++) expect(pitchFor(9, n).flight).toBeGreaterThan(0.6);
  });

  it("sends a loaded square swing over the fence and a slightly early one into the bay", () => {
    const square = judge(contact(0, [0.5, 0.5], [0, 0], 1)!);
    expect(["homer", "splash"]).toContain(square.verdict);
    expect(square.feet).toBeGreaterThan(450);
    const pulled = judge(contact(-0.03, [0.5, 0.5], [0, 0], 1)!);
    expect(judge(contact(0.03, [0.5, 0.5], [0, 0], 1)!).verdict).toBe("homer");
    expect(pulled.verdict).toBe("splash");
    expect(Math.atan2(pulled.land[0], -(pulled.land[1] - PLATE.z))).toBeGreaterThan(0);
  });

  it("is easier than it was: a square tap is a homer, and so is a near miss on the ring", () => {
    expect(["homer", "splash"]).toContain(judge(contact(0, [0.5, 0.5], [0, 0], 0)!).verdict);
    expect(["homer", "splash"]).toContain(judge(contact(0.05, [0.5, 0.5], [0.08, 0.04], 0)!).verdict);
    // A swing a fifth of a second off still finds the ball.
    expect(contact(0.18, [0.5, 0.5], [0, 0], 0)).not.toBeNull();
  });

  it("whiffs outside the window, fouls the very early and late ones, and catches the weak ones", () => {
    expect(contact(WINDOW + 0.01)).toBeNull();
    expect(contact(-WINDOW - 0.01)).toBeNull();
    expect(judge(contact(-WINDOW * 0.95)!).verdict).toBe("foul");
    expect(judge(contact(WINDOW * 0.95)!).verdict).toBe("foul");
    expect(judge(contact(0.16, [0.2, 0.5])!).verdict).toBe("out");
  });

  it("needs the contact ring on the ball, and a full load shrinks the ring and the window", () => {
    expect(sweetFor(1)).toBeLessThan(sweetFor(0));
    expect(contact(WINDOW * 0.9, [0.5, 0.5], [0, 0], 1)).toBeNull();
    expect(contact(0, [0.5, 0.5], [(sweetFor(0) + REACH) / ASSIST + 0.01, 0], 0)).toBeNull();
    expect(contact(0, [0.5, 0.5], [0, (sweetFor(1) + REACH) / ASSIST + 0.01], 1)).toBeNull();
    // Ring well above the ball: a topped grounder.
    const topped = contact(0, [0.5, 0.5], [0, sweetFor(1) / ASSIST], 1)!;
    expect(judge(topped).verdict).toBe("out");
    // Loading hits it further than a tap.
    expect(contact(0, [0.5, 0.5], [0, 0], 1)!.ev).toBeGreaterThan(contact(0, [0.5, 0.5], [0, 0], 0)!.ev + 5);
  });

  it("flies the ball for real: drag and backspin, the wall, bounces, the stands and the sea", () => {
    const h = { ev: 45, theta: (27 * Math.PI) / 180, phi: 0, q: 1 };
    // Air costs distance against a vacuum, and backspin buys some of it back.
    const vacuum = (h.ev * h.ev * Math.sin(2 * h.theta)) / G;
    const free = fly(h, false);
    const [fx, , fz] = flightPos(free, flightEnd(free));
    const carry = Math.hypot(fx - PLATE.x, fz - PLATE.z);
    expect(carry).toBeLessThan(vacuum * 0.95);
    expect(carry).toBeGreaterThan(vacuum * 0.6);
    const noSpin = fly({ ...h, spin: 0 }, false);
    const [nx, , nz] = flightPos(noSpin, flightEnd(noSpin));
    expect(carry).toBeGreaterThan(Math.hypot(nx - PLATE.x, nz - PLATE.z) + 5);
    // A liner that would reach the wall low bounces back off it onto the track.
    const liner = fly({ ev: 46, theta: 0.06, phi: 0, q: 1, spin: 0.05 }, true);
    expect(liner.wall).toBe(true);
    const [lx, , lz] = flightPos(liner, flightEnd(liner));
    expect(Math.hypot(lx - PLATE.x, lz - PLATE.z)).toBeLessThan(fenceAt(0));
    // A grounder bounces and rolls to a stop on the field.
    const grounder = fly({ ev: 25, theta: -0.1, phi: 0.2, q: 0.5, spin: -0.08 }, true);
    expect(grounder.over).toBe(false);
    expect(flightPos(grounder, flightEnd(grounder))[1]).toBeCloseTo(0, 3);
    // A pulled bomb lands in the bay, below the island.
    const bomb = fly({ ev: 50, theta: 0.5, phi: 0.5, q: 1 }, true);
    expect(bomb.over).toBe(true);
    expect(bomb.sea).toBe(true);
    expect(flightPos(bomb, flightEnd(bomb))[1]).toBeLessThan(-FIELD_Y + 0.1);
    // A homer to left comes down in the bleachers, above the field.
    const left = fly({ ev: 38, theta: 0.5, phi: -0.4, q: 1 }, true);
    expect(left.over).toBe(true);
    expect(flightPos(left, flightEnd(left))[1]).toBeGreaterThan(fenceHeightAt(-0.4) - 0.01);
    // Nothing goes on forever.
    for (const f of [free, liner, grounder, bomb, left]) expect(flightEnd(f)).toBeLessThan(FLY_MAX + 0.01);
  });

  it("a ball that bounces before the fence is never a homer", () => {
    for (let ev = 28; ev <= 40; ev += 2) {
      const o = judge({ ev, theta: 0.18, phi: 0.6, q: 0.7 });
      if (o.verdict !== "foul") expect(o.verdict).toBe("out");
    }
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
    expect(OUTS).toBe(5);
  });
});
