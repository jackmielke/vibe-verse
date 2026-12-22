import { describe, expect, it } from "vitest";
import { CARTS } from "@/phosphor/carts";
import { emptyInput, seeded } from "@/phosphor/core";

// A fake framebuffer: every draw call is a no-op, so the games run in node.
const fakeFb = () => {
  const x = new Proxy({}, { get: () => () => {}, set: () => true }) as unknown as CanvasRenderingContext2D;
  return {
    x, canvas: null,
    clear() {}, rect() {}, sprite() {}, text: () => 0, center() {}, num() {}, line() {},
  } as never;
};

describe("Phosphor 77", () => {
  it("has at least ten cartridges with unique ids", () => {
    expect(CARTS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CARTS.map((c) => c.id)).size).toBe(CARTS.length);
  });

  for (const cart of CARTS) {
    it(`${cart.title} runs ten minutes of button mashing without throwing`, () => {
      const rnd = seeded(5);
      const g = cart.create({ players: 1, rnd: seeded(9), sfx: () => {} });
      const fb = fakeFb();
      const inp = emptyInput();
      let prevFire = false;
      for (let i = 0; i < 60 * 600 && !g.over(); i++) {
        if (i % 15 === 0) {
          inp.p1.left = rnd() < 0.3;
          inp.p1.right = !inp.p1.left && rnd() < 0.4;
          inp.p1.up = rnd() < 0.5;
          inp.p1.down = rnd() < 0.1;
          inp.p1.fire = rnd() < 0.5;
        }
        inp.p1.hit = inp.p1.fire && !prevFire;
        prevFire = inp.p1.fire;
        g.tick(inp);
        if (i % 30 === 0) g.draw(fb);
        expect(Number.isFinite(g.score())).toBe(true);
      }
      expect(g.score()).toBeGreaterThanOrEqual(0);
    });
  }
});
