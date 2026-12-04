import { describe, expect, it } from "vitest";
import { calmModeFromUrl, createCalmMotion, createLocoPicker, type LocoInput } from "@/city/calmMotion";

const feed = (c: ReturnType<typeof createCalmMotion>, ms: number, seconds: number) => {
  for (let t = 0; t < seconds * 1000; t += ms) c.sample(ms);
  return c.calm;
};

describe("calm motion", () => {
  it("stays lively at 60 fps and goes calm once 12 fps has lasted a moment", () => {
    const c = createCalmMotion();
    expect(feed(c, 16.7, 5)).toBe(false);
    expect(feed(c, 83, 0.4)).toBe(false);
    expect(feed(c, 83, 2)).toBe(true);
  });

  it("ignores one long hitch", () => {
    const c = createCalmMotion();
    feed(c, 16.7, 2);
    c.sample(1200);
    expect(feed(c, 16.7, 1)).toBe(false);
  });

  it("needs a few smooth seconds before cycling the limbs again", () => {
    const c = createCalmMotion();
    feed(c, 100, 3);
    expect(c.calm).toBe(true);
    expect(feed(c, 16.7, 1.5)).toBe(true);
    expect(feed(c, 16.7, 4)).toBe(false);
  });

  it("can be pinned, and stays off under a test browser unless asked", () => {
    expect(calmModeFromUrl("?calmmotion=1", true)).toBe("on");
    expect(calmModeFromUrl("?calmmotion=0", false)).toBe("off");
    expect(calmModeFromUrl("", true)).toBe("off");
    expect(calmModeFromUrl("", false)).toBe("auto");
    expect(createCalmMotion({ mode: "on" }).sample(16)).toBe(true);
  });
});

describe("locomotion picker", () => {
  const base: LocoInput = { calm: false, holdIdle: false, onGround: true, vy: 0, hSpeed: 0 };
  const run = (p: ReturnType<typeof createLocoPicker>, i: Partial<LocoInput>, dt: number, n: number) => {
    const seen = new Set<string>();
    for (let k = 0; k < n; k++) seen.add(p.step({ ...base, ...i }, dt));
    return seen;
  };

  it("walks, then runs, without flicking on the threshold", () => {
    const p = createLocoPicker();
    run(p, { hSpeed: 4 }, 0.05, 10);
    expect(p.current).toBe("walk");
    run(p, { hSpeed: 7 }, 0.05, 10);
    expect(p.current).toBe("run");
    // Wobbling around 6.5 stays a run.
    const seen = new Set<string>();
    for (let k = 0; k < 40; k++) seen.add(p.step({ ...base, hSpeed: k % 2 ? 6.6 : 6.1 }, 0.05));
    expect([...seen]).toEqual(["run"]);
  });

  it("does not tuck for a one-frame blink off the ground at a kerb", () => {
    const p = createLocoPicker();
    run(p, { hSpeed: 4 }, 0.1, 5);
    const seen = new Set<string>();
    for (let k = 0; k < 30; k++) seen.add(p.step({ ...base, hSpeed: 4, onGround: k % 3 !== 0 }, 0.1));
    expect([...seen]).toEqual(["walk"]);
  });

  it("tucks at once for a real jump", () => {
    const p = createLocoPicker();
    run(p, { hSpeed: 4 }, 0.05, 5);
    expect(p.step({ ...base, onGround: false, vy: 6, hSpeed: 4 }, 0.05)).toBe("jump");
  });

  it("glides in idle while calm, whatever the speed", () => {
    const p = createLocoPicker();
    expect([...run(p, { calm: true, hSpeed: 8 }, 0.1, 10)]).toEqual(["idle"]);
    expect([...run(p, { calm: true, onGround: false, vy: 6 }, 0.1, 10)]).toEqual(["idle"]);
  });
});
