import { describe, expect, it } from "vitest";
import {
  besideSpot, colorFor, compass, distanceLabel, fromView, headingRot, initials,
  pinToRim, shortName, toView, whereLabel, type View,
} from "@/city/liveMap/layout";

describe("live map layout", () => {
  it("north is -z and east is +x", () => {
    expect(compass(0, -10)).toBe("N");
    expect(compass(10, 0)).toBe("E");
    expect(compass(0, 10)).toBe("S");
    expect(compass(-10, -10)).toBe("NW");
  });

  it("turns the minimap so the camera's forward is up", () => {
    for (const [fx, fz] of [[0, -1], [1, 0], [-0.6, 0.8], [0.3, 0.95]]) {
      const v: View = { cx: 0, cz: 0, scale: 1, rot: headingRot(fx, fz), w: 100, h: 100 };
      const [x, y] = toView(v, fx * 30, fz * 30);
      expect(x).toBeCloseTo(50, 5);
      expect(y).toBeLessThan(50); // straight up from the centre
    }
  });

  it("toView and fromView undo each other", () => {
    const v: View = { cx: 12, cz: -40, scale: 0.7, rot: 1.1, w: 300, h: 200 };
    const [px, py] = toView(v, 85, 33);
    const [x, z] = fromView(v, px, py);
    expect(x).toBeCloseTo(85, 6);
    expect(z).toBeCloseTo(33, 6);
  });

  it("pins far players to the rim and leaves near ones alone", () => {
    expect(pinToRim(60, 50, 50, 50, 40).pinned).toBe(false);
    const p = pinToRim(200, 50, 50, 50, 40);
    expect(p.pinned).toBe(true);
    expect(p.x).toBeCloseTo(90);
  });

  it("gives everyone the same colour on every device", () => {
    expect(colorFor("abc")).toBe(colorFor("abc"));
    const seen = new Set(["a1", "b2", "c3", "d4", "e5", "f6"].map(colorFor));
    expect(seen.size).toBeGreaterThan(2);
  });

  it("says where somebody is in words", () => {
    const places = [{ name: "Chinatown (the dragon gate)", x: -60, z: -20, y: 0 }, { name: "Vibe Island", x: 330, z: -30, y: 120 }];
    expect(whereLabel(-55, 1, -25, places)).toBe("at Chinatown");
    expect(whereLabel(330, 121, -28, places)).toBe("at Vibe Island");
    expect(whereLabel(-55, 121, -25, places)).toBe("up in the sky"); // over Chinatown, but in the sky
    expect(whereLabel(500, -20, 500, places)).toBe("under the sea");
    expect(whereLabel(500, 0, 500, places)).toBe("");
  });

  it("formats labels", () => {
    expect(distanceLabel(3)).toBe("5 m");
    expect(distanceLabel(242)).toBe("240 m");
    expect(distanceLabel(1240)).toBe("1.2 km");
    expect(shortName("Vibe Circus (the big top)")).toBe("Vibe Circus");
    expect(initials("dj flux")).toBe("DF");
    expect(initials("👤 Maya")).toBe("M");
    expect(initials("")).toBe("?");
  });

  it("drops you beside a friend, on your side of them", () => {
    const [x, z] = besideSpot(10, 10, 10, 50);
    expect(x).toBeCloseTo(10);
    expect(z).toBeCloseTo(12.5);
  });
});
