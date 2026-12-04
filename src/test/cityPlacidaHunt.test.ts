import { describe, expect, it } from "vitest";
import { canPickUp, HUNT_DONE, HUNT_INTRO, HUNT_MENDED, HUNT_PIECES, HUNT_TO_WORKSHOP, huntClue } from "@/city/village/hunt";

describe("Placida: The Missing Hands", () => {
  it("has five pieces, each clue numbered in order, then the workshop", () => {
    expect(HUNT_PIECES).toHaveLength(5);
    HUNT_PIECES.forEach((p, i) => expect(p.clue.startsWith(`Clue ${i + 1} of 5`)).toBe(true));
    expect(huntClue(5)).toBe(HUNT_TO_WORKSHOP);
    expect(huntClue(HUNT_MENDED)).toBeNull();
  });

  it("only the current piece can be picked up, and only up close", () => {
    const p = HUNT_PIECES[2];
    expect(canPickUp(2, p.x, 0, p.z)).toBe(true);
    expect(canPickUp(2, p.x + 3, 0, p.z)).toBe(false);
    const other = HUNT_PIECES[0];
    expect(canPickUp(2, other.x, 0, other.z)).toBe(false);
    expect(canPickUp(5, 0, 0, 0)).toBe(false);
  });

  it("keeps every piece on the island and off the tower", () => {
    for (const p of HUNT_PIECES) {
      expect(Math.hypot(p.x, p.z)).toBeLessThan(42);
      expect(Math.abs(p.x) < 6.3 && Math.abs(p.z + 15) < 6.3).toBe(false);
    }
  });

  it("no em dashes anywhere a player reads", () => {
    for (const line of [HUNT_INTRO, HUNT_DONE, HUNT_TO_WORKSHOP, ...HUNT_PIECES.flatMap((p) => [p.clue, p.found])]) expect(line).not.toMatch(/—/);
  });
});
