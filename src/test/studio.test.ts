import { describe, expect, it } from "vitest";
import { FILMS, STUDIO_CUTS } from "@/studio/films";
import { PLAYERS, SHOWS, LOOKS } from "@/studio/bible";
import { SEASON_CUTS } from "@/city/story/vibelife/season";
import { orbit, crane } from "@/studio/camera";

describe("studio films", () => {
  it("every scene id is unique and never shadows a Vibe Life cut", () => {
    const ids = Object.values(FILMS).flatMap((f) => f.scenes.map((s) => s.cut.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(SEASON_CUTS[id], id).toBeUndefined();
    expect(Object.keys(STUDIO_CUTS).length).toBe(ids.length);
  });

  it("names a real show and real looks, and writes no em dashes", () => {
    for (const f of Object.values(FILMS)) {
      expect(SHOWS[f.show], f.id).toBeTruthy();
      for (const s of f.scenes) {
        if (s.look) expect(LOOKS[s.look]).toBeTruthy();
        for (const l of s.cut.lines) expect(l.text, l.text).not.toMatch(/[—–]/);
      }
    }
  });

  it("lines in a scene do not overlap and fit inside it", () => {
    for (const f of Object.values(FILMS))
      for (const s of f.scenes) {
        const ls = [...s.cut.lines].sort((a, b) => a.at - b.at);
        ls.forEach((l, i) => {
          const end = l.at + (l.dur ?? 0);
          expect(end, `${s.cut.id} line ${i}`).toBeLessThanOrEqual(s.cut.dur);
          if (ls[i + 1]) expect(end, `${s.cut.id} line ${i} runs into the next`).toBeLessThanOrEqual(ls[i + 1].at);
        });
      }
  });

  it("Vibey is British R2", () => {
    expect(PLAYERS.vibey?.voice?.id).toBe("EQC5zQOuq9t6MrkD0MPT");
  });

  it("camera moves start where their shot says and are continuous", () => {
    const o = orbit(0, [0, 0, 0], 10, 0, Math.PI / 2, 3);
    expect(o.cam!(0, 0).eye).toEqual(o.eye);
    const a = o.cam!(0.5, 0).eye;
    const b = o.cam!(0.5001, 0).eye;
    expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeLessThan(0.01);
    const c = crane(0, [0, 1, 0], [0, 1, -10], 5, [0, 0, 5]);
    expect(c.cam!(1, 0).eye).toEqual([0, 6, 5]);
  });
});
