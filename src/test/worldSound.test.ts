import { describe, expect, it } from "vitest";
import { DEFAULT_WORLD_SOUND, gainFor, parseWorldSound } from "@/lib/worldSound";

describe("world sound settings", () => {
  it("defaults to calm, a little under full, and on", () => {
    expect(parseWorldSound(null)).toEqual(DEFAULT_WORLD_SOUND);
    expect(DEFAULT_WORLD_SOUND.calm).toBe(true);
    expect(DEFAULT_WORLD_SOUND.muted).toBe(false);
    expect(gainFor(DEFAULT_WORLD_SOUND)).toBeLessThan(1);
  });

  it("survives junk and clamps the volume", () => {
    expect(parseWorldSound("not json")).toEqual(DEFAULT_WORLD_SOUND);
    expect(parseWorldSound('{"volume": 7}').volume).toBe(1);
    expect(parseWorldSound('{"volume": -1}').volume).toBe(0);
    expect(parseWorldSound('{"volume": "x"}').volume).toBe(DEFAULT_WORLD_SOUND.volume);
    expect(parseWorldSound('{"muted": "yes"}').muted).toBe(false);
  });

  it("keeps an explicit choice to turn calm off", () => {
    expect(parseWorldSound('{"calm": false}').calm).toBe(false);
  });

  it("is silent when muted and follows loudness, not amplitude", () => {
    expect(gainFor({ volume: 1, muted: true, calm: true })).toBe(0);
    expect(gainFor({ volume: 0.5, muted: false, calm: true })).toBeCloseTo(0.25);
    expect(gainFor({ volume: 1, muted: false, calm: false })).toBe(1);
  });
});
