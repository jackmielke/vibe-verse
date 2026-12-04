import { describe, expect, it } from "vitest";
import { GUARD_LINES, INMATE_LINES, ROCK_GUARDS, ROCK_INMATES, SITUATIONS, pickThought } from "@/city/quests/rockLines";

const all = [
  ...Object.values(GUARD_LINES).flat(),
  ...Object.values(INMATE_LINES).flat(),
  ...ROCK_INMATES.flatMap((i) => Object.values(i.lines).flat() as string[]),
];

describe("The Rock's thoughts", () => {
  it("has something for every situation, guard and inmate alike", () => {
    for (const s of SITUATIONS) {
      expect(GUARD_LINES[s].length, `guard ${s}`).toBeGreaterThan(0);
      expect(INMATE_LINES[s].length, `inmate ${s}`).toBeGreaterThan(0);
    }
  });

  it("keeps every thought short and free of em dashes", () => {
    for (const l of all) {
      expect(l, l).not.toMatch(/[—–]/);
      expect(l.split(/\s+/).length, l).toBeLessThanOrEqual(18);
    }
  });

  it("names five guards for rockBreak's five and six notorious inmates with unique ids", () => {
    expect(ROCK_GUARDS).toHaveLength(5);
    expect(new Set(ROCK_INMATES.map((i) => i.id)).size).toBe(ROCK_INMATES.length);
    for (const i of ROCK_INMATES) expect(i.crime.length).toBeLessThan(70);
  });

  it("does not repeat what was just thought", () => {
    const recent = GUARD_LINES.notice.slice(0, -1);
    let r = 0;
    const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    expect(pickThought({ kind: "guard" }, "notice", recent, rand)).toBe(GUARD_LINES.notice.at(-1));
  });
});
