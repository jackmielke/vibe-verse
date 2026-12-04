import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { TIERS, tierStarter } from "@/apartment/tiers";
import { ROOM, DOOR, ENTRY, TIER_ROOMS, clashes, decodeShare, encodeShare, sanitize, sizeRoomFor, tierOf, type TierId } from "@/apartment/state";
import { C, CROWN, LIFTS, LOBBY, SHAFT, SPOTS, floorAt, inLobby, onDeck } from "@/city/heights/layout";

afterEach(() => sizeRoomFor("loft"));

/** The `home` group of COSMETICS in the vibe-economy edge function. */
function serverHomes(): Record<string, number> {
  const src = readFileSync("supabase/functions/vibe-economy/index.ts", "utf8");
  const block = src.slice(src.indexOf("  home: {"), src.indexOf("\n  },", src.indexOf("  home: {")));
  const out: Record<string, number> = {};
  for (const m of block.matchAll(/(\w+):\s*\{\s*price:\s*(\d+),/g)) out[m[1]] = Number(m[2]);
  return out;
}

describe("Vibe Heights homes", () => {
  it("sells the same three homes the server prices, at the board's price", () => {
    const server = serverHomes();
    expect(Object.keys(server).sort()).toEqual(TIERS.map((t) => t.id).sort());
    for (const t of TIERS) expect(server[t.id], t.id).toBe(t.price);
  });

  it("gets bigger and pricier and higher up the tower", () => {
    for (let i = 1; i < TIERS.length; i++) {
      expect(TIERS[i].price).toBeGreaterThan(TIERS[i - 1].price);
      expect(TIERS[i].floor).toBeGreaterThan(TIERS[i - 1].floor);
      expect(TIER_ROOMS[TIERS[i].id][0]).toBeGreaterThan(TIER_ROOMS[TIERS[i - 1].id][0]);
    }
  });

  it("the loft is the /apartment room, so the two are the same home", () => {
    sizeRoomFor("loft");
    expect([ROOM.hx, ROOM.hz, ROOM.h]).toEqual([6, 4.5, 3.6]);
    expect(DOOR.x).toBeCloseTo(4.2);
  });

  for (const id of ["studio", "loft", "penthouse"] as TierId[]) {
    it(`${id}: the first-day furniture fits the room and nothing overlaps`, () => {
      const a = tierStarter(id, "Test");
      expect(tierOf(a)).toBe(id);
      expect(a.items.length).toBeGreaterThan(10);
      for (const it of a.items) {
        expect(Math.abs(it.x), `${it.k} x`).toBeLessThanOrEqual(ROOM.hx);
        expect(Math.abs(it.z), `${it.k} z`).toBeLessThanOrEqual(ROOM.hz);
        expect(clashes(a, it), `${it.k} at ${it.x},${it.z}`).toBe(false);
      }
      // The door stays inside the south wall and the guest spawn inside the room.
      expect(DOOR.x + DOOR.w / 2).toBeLessThan(ROOM.hx);
      expect(ENTRY.z).toBeLessThan(ROOM.hz);
    });
  }

  it("a penthouse share link reopens at penthouse size", async () => {
    const a = tierStarter("penthouse", "Up top");
    const far = a.items.find((it) => Math.abs(it.x) > 6.5)!;
    expect(far).toBeTruthy();
    const code = await encodeShare(a);
    sizeRoomFor("loft");
    const b = await decodeShare(code);
    expect(b?.t).toBe("penthouse");
    expect(ROOM.hx).toBe(TIER_ROOMS.penthouse[0]);
    expect(b?.items.find((it) => it.k === far.k && it.x === far.x)).toBeTruthy();
  });

  it("an old loft save has no tier and stays a loft", () => {
    expect(tierOf(sanitize({ name: "x" }))).toBe("loft");
    expect(sanitize({ t: "mansion" }).t).toBeUndefined();
  });
});

describe("Vibe Heights tower", () => {
  it("stands inside its block", () => {
    for (const v of [LOBBY.x0, LOBBY.x1, LOBBY.z0, LOBBY.z1 + 3.0]) expect(Math.abs(v)).toBeLessThanOrEqual(14);
    expect(CROWN.x1).toBeLessThan(SHAFT.x1);
    expect([C.x, C.z]).toEqual([40, 40]);
  });

  it("the elevator spots are inside the lobby, and the floor counter reads sensibly", () => {
    for (const s of SPOTS.lift) expect(inLobby(C.x + s.x, 0.1, C.z + s.z)).toBe(true);
    expect(LIFTS).toHaveLength(2);
    expect(onDeck(C.x + SPOTS.deckLift.x, CROWN.y1 + 0.1, C.z + SPOTS.deckLift.z)).toBe(true);
    expect(floorAt(0)).toBe(1);
    expect(floorAt(CROWN.y1)).toBe(41);
  });
});
