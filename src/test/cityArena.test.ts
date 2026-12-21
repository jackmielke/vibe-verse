import { describe, expect, it } from "vitest";
import { botInput, newFighter, RING, stepBout, WEAPONS, swingLands, type Fighter } from "@/city/wilds/arenaRules";
import { ARENA, SPINA } from "@/city/wilds/colosseumLayout";

function fight(wa: "sword" | "spear", wb: "sword" | "spear", seconds = 120) {
  const a = newFighter(wa, -1);
  const b = newFighter(wb, 1);
  let t = 0;
  let hits = 0;
  while (t < seconds && a.hp > 0 && b.hp > 0) {
    hits += stepBout(a, b, botInput(a, b, t, 0.7, 1), botInput(b, a, t, 0.7, 2), 1 / 60).length;
    t += 1 / 60;
  }
  return { a, b, t, hits };
}

describe("Colosseum gladiators", () => {
  it("the ring is on the sand and clear of the spina", () => {
    expect(RING.x - RING.r).toBeGreaterThan(SPINA.hx + 0.5);
    expect((RING.x + RING.r) ** 2 / ARENA.a ** 2 + RING.r ** 2 / ARENA.b ** 2).toBeLessThan(1);
  });
  it("a spear reaches further and a sword swings faster", () => {
    expect(WEAPONS.spear.reach).toBeGreaterThan(WEAPONS.sword.reach);
    const cyc = (w: keyof typeof WEAPONS) => WEAPONS[w].windup + WEAPONS[w].strike + WEAPONS[w].recover;
    expect(cyc("sword")).toBeLessThan(cyc("spear"));
  });
  for (const [wa, wb] of [["sword", "spear"], ["spear", "sword"], ["sword", "sword"], ["spear", "spear"]] as const) {
    it(`two bots finish a bout, ${wa} against ${wb}`, () => {
      const r = fight(wa, wb);
      expect(Math.min(r.a.hp, r.b.hp)).toBe(0);
      expect(r.t).toBeGreaterThan(5);
      expect(r.t).toBeLessThan(120);
    });
  }
  it("a shield facing the blow takes most of it away", () => {
    const mk = (): [Fighter, Fighter] => {
      const a = newFighter("sword", -1);
      const b = newFighter("sword", 1);
      a.x = RING.x - 0.8; b.x = RING.x + 0.8;
      a.yaw = Math.PI / 2; b.yaw = -Math.PI / 2;
      a.act = "strike";
      return [a, b];
    };
    const [a1, b1] = mk();
    const open = swingLands(a1, b1)!;
    const [a2, b2] = mk();
    b2.blocking = true;
    const shut = swingLands(a2, b2)!;
    expect(open.blocked).toBe(false);
    expect(shut.blocked).toBe(true);
    expect(shut.dmg).toBeLessThan(open.dmg / 3);
  });
});
