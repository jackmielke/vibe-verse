import { describe, expect, it } from "vitest";
import { ANNOUNCE_EVERY, ANNOUNCE_SHOW, ANNOUNCEMENTS, DOODLES, NOTICES, SCRAWL, announcementAt, noticeFor } from "@/city/village/placida";

describe("Placida's words", () => {
  it("plays every announcement before repeating one, the same for everybody", () => {
    const seen = new Set<number>();
    const t0 = 1_800_000_000_000 - (1_800_000_000_000 % (ANNOUNCE_EVERY * 1000));
    for (let i = 0; i < ANNOUNCEMENTS.length; i++) {
      const a = announcementAt(t0 + i * ANNOUNCE_EVERY * 1000 + 500);
      expect(a).not.toBeNull();
      seen.add(a!.index);
    }
    expect(seen.size).toBe(ANNOUNCEMENTS.length);
    expect(announcementAt(t0 + (ANNOUNCE_SHOW + 1) * 1000)).toBeNull();
  });

  it("has a notice for every day", () => {
    for (let d = 0; d < 30; d++) expect(NOTICES).toContain(noticeFor(d * 86400000 + 1000));
  });

  it("keeps the shout out, and no em dashes anywhere a player reads", () => {
    expect(SCRAWL).toBe("Shout out, Lionel Halvorsen");
    for (const line of [...ANNOUNCEMENTS, ...NOTICES, ...DOODLES]) expect(line).not.toMatch(/—/);
  });
});
