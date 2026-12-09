import { describe, expect, it } from "vitest";
import { HOP, LOOP, STUNT_MIN_SPEED } from "@/city/roadster/layout";
import { LOOP_LINE, startHop, startLoop, stepStunt, stuntGate } from "@/city/roadster/stunt";

const flat = () => 0.9;

describe("Volt Loop and Car Hop", () => {
  it("only a fast car lined up in the lane starts the loop", () => {
    const line = LOOP.z0 + LOOP_LINE;
    const prev = { x: LOOP.x, z: line + 0.5 }, cur = { x: LOOP.x, z: line - 0.2 };
    expect(stuntGate(prev, cur, 0, 20)).toEqual({ kind: "loop", fast: true });
    expect(stuntGate(prev, cur, 0, STUNT_MIN_SPEED - 1)).toEqual({ kind: "loop", fast: false });
    expect(stuntGate(prev, cur, Math.PI, 20)).toBeNull();
    expect(stuntGate({ x: LOOP.x + 6, z: prev.z }, { x: LOOP.x + 6, z: cur.z }, 0, 20)).toBeNull();
  });

  it("climbs past vertical, hangs upside down at the lip, then lands on its wheels", () => {
    const st = startLoop(22, LOOP.x, 0.9, LOOP.z0 + LOOP_LINE);
    let hung = false, peak = 0, out: "go" | "land" = "go";
    for (let i = 0; i < 30 * 12 && out === "go"; i++) {
      out = stepStunt(st, 1 / 30, flat);
      peak = Math.max(peak, st.pos.y);
      if (st.phase === "hang") {
        hung = true;
        expect(Math.abs(st.pitch - Math.PI)).toBeLessThan(0.01);
      }
    }
    expect(hung).toBe(true);
    expect(peak).toBeGreaterThan(0.9 + 2 * LOOP.r - 0.1);
    expect(out).toBe("land");
    expect(st.roll).toBe(0);
    // It drifts back over the run-in, clear of the ramp.
    expect(st.pos.z).toBeGreaterThan(LOOP.z0);
  });

  it("the hop clears every parked car even at the slowest speed", () => {
    for (const speed of [STUNT_MIN_SPEED, 20, 30]) {
      const st = startHop(speed, HOP.x, 0.9);
      let out: "go" | "land" = "go";
      for (let i = 0; i < 30 * 8 && out === "go"; i++) {
        out = stepStunt(st, 1 / 30, flat);
        for (const z of HOP.cars) {
          if (st.phase === "fly" && Math.abs(st.pos.z - z) < 3.2) expect(st.pos.y).toBeGreaterThan(0.9 + 2.0);
        }
      }
      expect(out).toBe("land");
      expect(st.pos.z).toBeLessThan(HOP.cars[HOP.cars.length - 1] - 4);
      expect(st.pos.z).toBeGreaterThan(LOOP.z0 + 15);
    }
  });
});
