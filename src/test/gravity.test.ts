/**
 * Gravity Isles: walk round the edge of Stickyside onto its underside, fall
 * up onto the Cube Moon from a bounce pad, flip to Flipside's ceiling, catch
 * the mid-air gem, and drift and bounce on Floatside.
 */
import { describe, expect, it } from "vitest";
import { ISLES, ISLE_ORDER, GEM_REACH, TOTAL_GEMS } from "@/gravity/isles";
import { NO_INPUT, RADIUS, alongSurface, newBody, step, transport, v3, type Body, type Input } from "@/gravity/physics";
import { fieldDist, type V3 } from "@/gravity/sdf";

function walk(isleKey: keyof typeof ISLES, b: Body, seconds: number, fwd: V3, extra: Partial<Input> = {}, each?: (b: Body) => void) {
  const isle = ISLES[isleKey];
  let heading = fwd;
  let up = b.up;
  for (let i = 0; i < seconds * 60; i++) {
    step(isle, b, { ...NO_INPUT, move: [0, 1], camFwd: heading, camUp: up, ...extra });
    heading = alongSurface(transport(heading, up, b.up), b.up, heading);
    up = b.up;
    each?.(b);
  }
  return heading;
}

describe("gravity isles", () => {
  it("has three isles and eighteen gems", () => {
    expect(ISLE_ORDER).toHaveLength(3);
    expect(TOTAL_GEMS).toBe(18);
  });

  it("puts every grounded gem where a body standing on a surface can reach it", () => {
    for (const k of ISLE_ORDER) {
      const isle = ISLES[k];
      isle.gems.forEach((g, i) => {
        const d = fieldDist(isle.field, g[0], g[1], g[2]);
        // Not buried, and (outside Floatside and the one mid-air gem) close to a floor.
        expect(d, `${k} gem ${i}`).toBeGreaterThan(0.2);
        const midAir = isle.mode === "zero" || (k === "flip" && i === 5);
        if (!midAir) expect(Math.abs(d - RADIUS), `${k} gem ${i}`).toBeLessThan(GEM_REACH - 0.2);
      });
    }
  });

  it("Stickyside: stands at spawn, then walks off the edge and round onto the underside", () => {
    const b = newBody(ISLES.stick);
    for (let i = 0; i < 60; i++) step(ISLES.stick, b, NO_INPUT);
    expect(b.grounded).toBe(true);
    expect(b.up[1]).toBeGreaterThan(0.99);
    let minUpY = 1;
    walk("stick", b, 8, [0, 0, 1], {}, (bb) => { minUpY = Math.min(minUpY, bb.up[1]); });
    expect(minUpY).toBeLessThan(-0.95);
    expect(b.p[1]).toBeLessThan(-5);
    expect(b.grounded).toBe(true);
  });

  it("Stickyside: a bounce pad drops you UP onto the Cube Moon's underside", () => {
    const isle = ISLES.stick;
    const b = newBody(isle);
    b.p = [14, 0.5, -8];
    for (let i = 0; i < 4 * 60; i++) step(isle, b, NO_INPUT);
    expect(b.grounded).toBe(true);
    expect(b.up[1]).toBeLessThan(-0.95);
    expect(b.p[1]).toBeGreaterThan(10);
  });

  it("Stickyside: walking up the tower climbs it", () => {
    const isle = ISLES.stick;
    const b = newBody(isle);
    b.p = [10, 0.5, 20];
    for (let i = 0; i < 30; i++) step(isle, b, NO_INPUT);
    let maxY = 0;
    walk("stick", b, 6, [0, 0, -1], {}, (bb) => { maxY = Math.max(maxY, bb.p[1]); });
    expect(maxY).toBeGreaterThan(10);
  });

  it("Flipside: a flip lands you on the ceiling, and a flip in the air takes the mid-air gem", () => {
    const isle = ISLES.flip;
    const b = newBody(isle);
    for (let i = 0; i < 30; i++) step(isle, b, NO_INPUT);
    expect(b.grounded).toBe(true);
    step(isle, b, { ...NO_INPUT, flip: true });
    expect(b.sign).toBe(-1);
    for (let i = 0; i < 3 * 60; i++) step(isle, b, NO_INPUT);
    expect(b.grounded).toBe(true);
    expect(b.p[1]).toBeCloseTo(17.5, 0);

    const c = newBody(isle);
    c.p = [0, 0.5, -12];
    for (let i = 0; i < 30; i++) step(isle, c, NO_INPUT);
    step(isle, c, { ...NO_INPUT, flip: true });
    let closest = Infinity;
    for (let i = 0; i < 3 * 60; i++) {
      step(isle, c, NO_INPUT);
      closest = Math.min(closest, v3.len(v3.sub(c.p, isle.gems[5])));
    }
    expect(closest).toBeLessThan(GEM_REACH);
  });

  it("Flipside: only one flip in the air", () => {
    const isle = ISLES.flip;
    const b = newBody(isle);
    for (let i = 0; i < 30; i++) step(isle, b, NO_INPUT);
    step(isle, b, { ...NO_INPUT, jump: true });
    step(isle, b, NO_INPUT);
    expect(b.grounded).toBe(false);
    step(isle, b, { ...NO_INPUT, flip: true });
    expect(b.sign).toBe(-1);
    step(isle, b, { ...NO_INPUT, flip: true });
    expect(b.sign).toBe(-1);
  });

  it("Floatside: thrust drifts you, rocks bounce you, and you keep drifting", () => {
    const isle = ISLES.float;
    const b = newBody(isle);
    const start = [...b.p];
    for (let i = 0; i < 60; i++) step(isle, b, { ...NO_INPUT, move: [0, 1], camFwd: [0, 0, -1] });
    expect(b.p[2]).toBeLessThan(start[2] - 2);
    const sp = v3.len(b.v);
    for (let i = 0; i < 60; i++) step(isle, b, NO_INPUT);
    expect(v3.len(b.v)).toBeGreaterThan(sp * 0.6);
    // Fly straight into the big rock and come back off it.
    const c = newBody(isle);
    c.p = [0, 0, 12];
    c.v = [0, 0, -10];
    let bounced = false;
    for (let i = 0; i < 90; i++) { step(isle, c, NO_INPUT); if (c.v[2] > 1) bounced = true; }
    expect(bounced).toBe(true);
    expect(fieldDist(isle.field, c.p[0], c.p[1], c.p[2])).toBeGreaterThan(RADIUS - 0.05);
  });
});
