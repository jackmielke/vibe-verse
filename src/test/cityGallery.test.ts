import { describe, expect, it } from "vitest";
import { ART, hangFor } from "@/city/gallery/art";

describe("Vibe Gallery hang", () => {
  it("every piece has a unique key and a source", () => {
    const keys = new Set(ART.map((a) => a.key));
    expect(keys.size).toBe(ART.length);
    for (const a of ART) expect(a.src).toMatch(/^(\/|https:\/\/)/);
  });
  it("a short list hangs in order with empty frames after it", () => {
    const h = hangFor(ART.slice(0, 3), 18, 123);
    expect(h.slice(0, 3).map((a) => a?.key)).toEqual(ART.slice(0, 3).map((a) => a.key));
    expect(h.slice(3).every((a) => a === null)).toBe(true);
  });
  it("a long list fills every frame and moves along by day", () => {
    const long = Array.from({ length: 25 }, (_, i) => ({ ...ART[0], key: `k${i}` }));
    const a = hangFor(long, 18, 10);
    const b = hangFor(long, 18, 11);
    expect(a.every(Boolean)).toBe(true);
    expect(new Set(a.map((x) => x!.key)).size).toBe(18);
    expect(a[0]!.key).not.toBe(b[0]!.key);
  });
});

describe("Vibe Life Comics wall", () => {
  it("every issue has a unique key, a number and a source", async () => {
    const { COMICS } = await import("@/city/gallery/art");
    expect(COMICS.length).toBeGreaterThan(0);
    const keys = new Set([...ART, ...COMICS].map((a) => a.key));
    expect(keys.size).toBe(ART.length + COMICS.length);
    for (const c of COMICS) {
      expect(c.src).toMatch(/^(\/|https:\/\/)/);
      expect(Number.isInteger(c.issue) && c.issue > 0).toBe(true);
    }
  });
});
