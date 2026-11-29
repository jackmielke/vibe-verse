import { describe, expect, it } from "vitest";
import { FILMS, SCENE_CARD, reelAt } from "@/city/cinema/films";

describe("cinema reels", () => {
  const reels = FILMS.filter((f) => f.reel);
  it("every reel has footage and a runtime from its scenes", () => {
    expect(reels.length).toBeGreaterThanOrEqual(3);
    for (const f of reels) {
      expect(f.reel!.length).toBeGreaterThan(4);
      expect(f.src).toMatch(/\.mp4/);
      expect(f.runtime).toBeCloseTo(f.reel!.reduce((t, s) => t + SCENE_CARD + s.seconds, 0));
    }
  });
  it("opens on a title card, then rolls footage, then the next scene", () => {
    const f = reels[0];
    const s0 = f.reel![0];
    expect(reelAt(f, 0)?.card).toBe(true);
    const mid = reelAt(f, SCENE_CARD + 1)!;
    expect(mid.card).toBe(false);
    expect(mid.at).toBeCloseTo(1);
    expect(mid.src).toMatch(/\.mp4/);
    expect(reelAt(f, SCENE_CARD + s0.seconds + 0.1)?.index).toBe(1);
  });
});
