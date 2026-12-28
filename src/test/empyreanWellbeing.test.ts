/**
 * Gratitude lanterns and the breathing pool, as numbers.
 *
 * The deck is 620 m up. A fade written against a height of 400 deletes every
 * lantern on the frame it is born, and a facing vector that uses +sin/+cos
 * releases it behind you. Both of those are asserted here so they cannot
 * quietly come back.
 */
import { describe, expect, it } from "vitest";
import { makeFlyer, stepFlyer, type FlyerWorld } from "@/empyrean/flight";
import { ISLAND_Y } from "@/empyrean/config";
import {
  BREATH_IN,
  BREATH_MIST,
  BREATH_OUT,
  BREATH_RISE,
  LANTERN_COLLAR,
  LANTERN_FADE,
  LANTERN_LOD_FAR,
  LANTERN_LOD_NEAR,
  LANTERN_RIB_FAR,
  LANTERN_RIB_HALF,
  LANTERN_RIBS,
  LANTERN_RISE,
  QUIET_RIM_BEACON,
  breathAt,
  facingOffset,
  lanternLod,
  lanternOpacity,
  lanternProfile,
  mistHeight,
  moderateGratitude,
} from "@/empyrean/wellbeing";

describe("gratitude lanterns", () => {
  it("stays bright when it is released on the city deck", () => {
    // Life is metres risen, not height above the snow. The deck is at 620,
    // so a fade written against world y=400 would delete a new lantern.
    const born = ISLAND_Y + 2;
    expect(born).toBeGreaterThan(400);
    expect(lanternOpacity(0)).toBe(1);
    expect(lanternOpacity(LANTERN_FADE)).toBe(1);
    expect(lanternOpacity((LANTERN_FADE + LANTERN_RISE) / 2)).toBeGreaterThan(0);
    expect(lanternOpacity((LANTERN_FADE + LANTERN_RISE) / 2)).toBeLessThan(1);
    expect(lanternOpacity(LANTERN_RISE)).toBe(0);
  });

  it("releases in front of a body facing yaw 0", () => {
    const ahead = facingOffset(0, 2);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.z).toBeCloseTo(-2);
  });

  it("refuses an empty line and a blocked word, and keeps a real thanks", () => {
    expect(moderateGratitude("  ")).toBeNull();
    expect(moderateGratitude("hi")).not.toBeNull();
    expect(moderateGratitude("I am grateful for the morning light")).toBe(
      "I am grateful for the morning light",
    );
    expect(moderateGratitude("what the fuck")).toBeNull();
    const long = "a".repeat(200);
    expect(moderateGratitude(long)?.length).toBe(120);
  });

  it("pinches at the mouth and the crown, with hairline ribs and a thin collar", () => {
    const belly = lanternProfile(0.5);
    const mouth = lanternProfile(0);
    const crown = lanternProfile(1);
    expect(belly.r).toBeGreaterThan(mouth.r * 4);
    expect(belly.r).toBeGreaterThan(crown.r * 4);
    expect(belly.y).toBeGreaterThan(mouth.y);
    expect(crown.y).toBeGreaterThan(belly.y);
    expect(LANTERN_RIBS).toBeGreaterThanOrEqual(6);
    expect(LANTERN_RIB_HALF).toBeLessThan(0.02);
    expect(LANTERN_RIB_FAR).toBeGreaterThan(LANTERN_RIB_HALF);
    expect(LANTERN_RIB_FAR).toBeLessThan(0.03);
    expect(LANTERN_COLLAR).toBeLessThan(0.03);
  });

  it("keeps a close lantern as paper and a far one as a silhouette", () => {
    expect(lanternLod(8)).toBe(0);
    expect(lanternLod(LANTERN_LOD_NEAR)).toBe(0);
    expect(lanternLod((LANTERN_LOD_NEAR + LANTERN_LOD_FAR) / 2)).toBeGreaterThan(0.3);
    expect(lanternLod((LANTERN_LOD_NEAR + LANTERN_LOD_FAR) / 2)).toBeLessThan(0.7);
    expect(lanternLod(LANTERN_LOD_FAR)).toBe(1);
    expect(lanternLod(80)).toBe(1);
  });
});

describe("breathing pool", () => {
  it("inhales for 4s and exhales for 6s", () => {
    const start = breathAt(0);
    expect(start.inhaling).toBe(true);
    expect(start.value).toBeCloseTo(0);

    const full = breathAt(BREATH_IN);
    expect(full.inhaling).toBe(false);
    expect(full.value).toBeCloseTo(1);

    const midOut = breathAt(BREATH_IN + BREATH_OUT / 2);
    expect(midOut.inhaling).toBe(false);
    expect(midOut.value).toBeGreaterThan(0.3);
    expect(midOut.value).toBeLessThan(0.7);

    const next = breathAt(BREATH_IN + BREATH_OUT);
    expect(next.inhaling).toBe(true);
    expect(next.value).toBeCloseTo(0);
  });

  it("rises far enough to read from the orbit camera, as mist rather than a column", () => {
    expect(BREATH_RISE).toBeGreaterThan(1.2);
    expect(BREATH_MIST).toBeGreaterThan(BREATH_RISE);
    expect(BREATH_MIST).toBeLessThan(BREATH_RISE * 3);
    expect(mistHeight(0, 1)).toBeLessThan(mistHeight(1, 1));
    expect(mistHeight(1, 0)).toBeLessThan(mistHeight(1, 1));
    expect(QUIET_RIM_BEACON).toBeGreaterThan(5);
  });

  it("still climbs in a calm pocket, and tops out lower than open air", () => {
    const flat: FlyerWorld = {
      supportAt: () => 100,
      blockedAt: () => false,
      killY: -50,
      spawn: { x: 0, y: 100, z: 0, yaw: 0 },
    };
    const input = { forward: 0, strafe: 0, run: false, jet: true, camYaw: 0 };
    const open = makeFlyer(flat.spawn);
    const calm = makeFlyer(flat.spawn);
    for (let i = 0; i < 90; i++) {
      stepFlyer(open, input, flat, 1 / 30, 1);
      stepFlyer(calm, input, flat, 1 / 30, 0.35);
    }
    expect(calm.position.y).toBeGreaterThan(100);
    expect(open.position.y).toBeGreaterThan(calm.position.y);
    expect(calm.velocity.y).toBeLessThan(open.velocity.y);
    expect(calm.velocity.y).toBeGreaterThan(0);
  });
});
