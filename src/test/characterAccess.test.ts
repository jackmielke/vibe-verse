import { describe, expect, it } from "vitest";
import { CHARACTERS, DEFAULT_CHARACTER_ID } from "@/lib/characters";
import { shopCharacter } from "@/lib/characterShop";
import { OPEN_CHARACTER_IDS, accessTier, lockFor } from "@/lib/characterAccess";
import { itemKey } from "@/lib/wardrobe";

describe("character access tiers", () => {
  it("opens real, free characters only, including the default", () => {
    const ids = new Set(CHARACTERS.map((c) => c.id));
    for (const id of OPEN_CHARACTER_IDS) {
      expect(ids.has(id), `${id} is not in the roster`).toBe(true);
      expect(shopCharacter(id), `${id} is for sale`).toBeUndefined();
    }
    expect(OPEN_CHARACTER_IDS).toContain(DEFAULT_CHARACTER_ID);
    expect(new Set(OPEN_CHARACTER_IDS).size).toBe(OPEN_CHARACTER_IDS.length);
  });

  it("gives guests about a quarter of the roster", () => {
    const share = OPEN_CHARACTER_IDS.length / CHARACTERS.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.3);
  });

  it("locks members behind sign-in and rares behind ownership", () => {
    const member = CHARACTERS.find((c) => accessTier(c.id) === "members")!;
    const rare = CHARACTERS.find((c) => accessTier(c.id) === "rare")!;
    expect(lockFor(DEFAULT_CHARACTER_ID, false, [])).toBeNull();
    expect(lockFor(member.id, false, [])).toEqual({ kind: "signin" });
    expect(lockFor(member.id, true, [])).toBeNull();
    expect(lockFor(rare.id, true, [])?.kind).toBe("rare");
    expect(lockFor(rare.id, false, [itemKey("character", rare.id)])).toBeNull();
  });
});
