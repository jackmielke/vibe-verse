import { describe, expect, it } from "vitest";
import {
  BOARD, BURJ, BURJ_RESERVE, CAPSULE_R, DECK, JETS, LAKE, TARGET, TIERS, SPIRE_TOP, BODY_TOP,
  capsuleAt, floorAt, insidePlan, jetHeight, judgeLanding, outline, rideHeight, scheduledShow, signedArea,
  startJump, stepJump, tierAt, SHOW_LEN, SHOW_EVERY,
} from "@/city/burj/layout";

/** The autopilot that flies a jump from the Sky Deck's board to the lake's pad. */
function autoJump(delay: number) {
  const j = startJump(BURJ.x + BOARD.x1 - 0.3, DECK.y + 0.05, BURJ.z, Math.PI / 2);
  let t = 0;
  for (let i = 0; i < 20000; i++) {
    const dt = 1 / 30;
    t += dt;
    const dx = TARGET.x - j.x;
    const dz = TARGET.z - j.z;
    const dist = Math.hypot(dx, dz);
    const alt = j.y - TARGET.top;
    let b = Math.atan2(dx, dz) - j.heading;
    b = Math.atan2(Math.sin(b), Math.cos(b));
    let steer = 0;
    let brake = 0;
    if (j.phase !== "fall") {
      let want = b;
      if (alt > dist * 0.44 + 14) {
        want = b + Math.PI / 2 - Math.max(-0.6, Math.min(0.6, (dist - 14) * 0.08));
        want = Math.atan2(Math.sin(want), Math.cos(want));
      }
      steer = Math.max(-1, Math.min(1, want * 1.5));
      if (want === b) brake = Math.max(0, Math.min(0.49, (((alt + 0.5) / Math.max(1, dist) - 0.44) / 0.18) * 0.49));
      if (alt < 3 && dist < 6) brake = 1;
    }
    stepJump(j, dt, steer, brake, t > 2.5 + delay);
    const onPad = Math.hypot(j.x - TARGET.x, j.z - TARGET.z) < TARGET.r;
    const ground = onPad ? TARGET.top : 0;
    if (j.y <= ground) return judgeLanding(j.x, j.z);
  }
  return null;
}

describe("Burj Vibe", () => {
  it("climbs in setbacks to the spire, each tier a clean counter-wound outline", () => {
    expect(TIERS.length).toBeGreaterThan(20);
    for (let i = 1; i < TIERS.length; i++) expect(TIERS[i].y0).toBeGreaterThanOrEqual(TIERS[i - 1].y0);
    expect(BODY_TOP).toBeLessThan(SPIRE_TOP);
    for (const t of TIERS) {
      const pts = outline(t.wings, t.w);
      expect(pts.length).toBeGreaterThan(6);
      expect(Math.abs(signedArea(pts))).toBeGreaterThan(10);
    }
  });

  it("the core is inside every tier and far out is not", () => {
    for (const y of [2, 60, 150, 190]) {
      const t = tierAt(y);
      expect(insidePlan(0, 0, t)).toBe(true);
      expect(insidePlan(40, 0, t)).toBe(false);
    }
  });

  it("the elevator capsule runs outside the glass, up to the Sky Deck", () => {
    for (const y of [1, 40, 120, DECK.y - 1]) {
      const [x, z] = capsuleAt(y);
      expect(insidePlan(x, z, tierAt(y))).toBe(false);
      expect(Math.hypot(x, z)).toBeGreaterThan(CAPSULE_R);
    }
    expect(rideHeight(0, true)).toBeLessThan(rideHeight(1, true));
    expect(floorAt(DECK.y)).toBe(148);
  });

  it("the lake sits east on its own block, clear of the tower", () => {
    expect(LAKE.x - LAKE.hx).toBeGreaterThan(BURJ.x + 12.4);
    for (const r of BURJ_RESERVE) expect(r.gz).toBe(2);
  });

  it("fountain jets rest between shows and dance during one", () => {
    expect(JETS.length).toBe(44);
    expect(scheduledShow(SHOW_EVERY * 3 + SHOW_LEN + 5)).toBeNull();
    const t = scheduledShow(SHOW_EVERY * 3 + 20);
    expect(t).not.toBeNull();
    const peak = Math.max(...JETS.map((j) => jetHeight(j, 30)));
    expect(peak).toBeGreaterThan(5);
  });

  it("scores landings by where you touch down", () => {
    expect(judgeLanding(TARGET.x, TARGET.z)).toBe("bull");
    expect(judgeLanding(TARGET.x + TARGET.r - 0.1, TARGET.z)).toBe("pad");
    expect(judgeLanding(LAKE.x + LAKE.hx - 1, LAKE.z)).toBe("lake");
    expect(judgeLanding(LAKE.x + 40, LAKE.z)).toBe("ground");
  });

  it("a careful flyer lands the Sky Jump on the pad, whenever the canopy opens", () => {
    for (const d of [0, 0.5, 1, 1.5]) {
      const w = autoJump(d);
      expect(w === "bull" || w === "pad").toBe(true);
    }
  });
});
