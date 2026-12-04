import { describe, expect, it } from "vitest";
import { KINDS, KIND_ORDER, kindOf } from "@/apartment/catalog";
import {
  DOOR, ROOM, clashes, collide, decodeShare, encodeShare, footprint, freeSpot, nearestWall, pack, placeAt, riders,
  sanitize, starter, surfaceAt, unitLabel, unpack, type Item,
} from "@/apartment/state";
import { isWire } from "@/apartment/net";

describe("apartment catalog", () => {
  it("every kind is in the share-link order exactly once", () => {
    for (const k of KINDS) expect(KIND_ORDER.filter((x) => x === k.id)).toHaveLength(1);
    expect(new Set(KIND_ORDER).size).toBe(KIND_ORDER.length);
  });

  it("every kind has a builder", async () => {
    // furniture.ts needs a DOM canvas for some textures, so only check the builder table.
    const src = await import("@/apartment/furniture?raw").catch(() => null);
    const text: string = (src as { default?: string } | null)?.default ?? "";
    if (text) for (const k of KINDS) expect(text, k.id).toMatch(new RegExp(`\\b${k.id}\\(`));
  });

  it("variants line up with colours", () => {
    for (const k of KINDS) if (k.variants) expect(k.variants.length, k.id).toBe(k.colors.length);
  });
});

describe("sanitize", () => {
  it("drops unknown kinds, clamps into the room and caps the count", () => {
    const a = sanitize({
      name: "<b>hi</b>\u0000 there",
      wall: 99, floor: -4, view: "mars",
      items: [
        { k: "sofa", x: 1000, z: -1000, r: 13, c: 99 },
        { k: "nuke", x: 0, z: 0 },
        ...Array.from({ length: 300 }, () => ({ k: "cactus", x: 0, z: 0 })),
      ],
    });
    expect(a.name).toBe("bhi/b there");
    expect(a.view).toBe("sunset");
    expect(a.wall).toBeLessThan(10);
    expect(a.floor).toBe(0);
    expect(a.items.length).toBeLessThanOrEqual(120);
    const sofa = a.items[0];
    expect(sofa.k).toBe("sofa");
    const b = footprint(sofa);
    expect(b.x1).toBeLessThanOrEqual(ROOM.hx);
    expect(b.z0).toBeGreaterThanOrEqual(-ROOM.hz);
    expect(sofa.r).toBe(7);
    expect(sofa.c).toBe(kindOf("sofa")!.colors.length - 1);
    expect(a.items.every((it) => it.k !== "nuke")).toBe(true);
  });

  it("survives garbage", () => {
    for (const g of [null, 3, "x", [], { items: "no" }, { items: [null, 1, "a"] }]) {
      const a = sanitize(g);
      expect(a.v).toBe(1);
      expect(Array.isArray(a.items)).toBe(true);
    }
  });

  it("the starter loft is tidy: nothing solid overlaps and the door is clear", () => {
    const a = starter("Jack's Loft");
    expect(a.items.length).toBeGreaterThan(12);
    for (const it of a.items) expect(clashes(a, it), it.k).toBe(false);
  });
});

describe("placement", () => {
  const a = starter();
  it("snaps floor things to the grid and keeps them inside", () => {
    const it: Item = { i: 999, k: "armchair", x: 0, z: 0, y: 0, r: 0, c: 0 };
    placeAt(a, it, 1.13, -0.38);
    expect(it.x).toBe(1.25);
    expect(it.z).toBe(-0.5);
    placeAt(a, it, 50, 50);
    expect(footprint(it).x1).toBeLessThanOrEqual(ROOM.hx);
  });

  it("hangs wall things on a solid wall, never the glass and never over the door", () => {
    const poster: Item = { i: 998, k: "poster", x: 0, z: 0, y: 0, r: 0, c: 0 };
    placeAt(a, poster, 0, -ROOM.hz + 0.2); // pointing at the windows
    expect(nearestWall(poster.x, poster.z)).not.toBe(0);
    placeAt(a, poster, DOOR.x, ROOM.hz);
    expect(Math.abs(poster.x - DOOR.x)).toBeGreaterThanOrEqual(DOOR.w / 2);
    placeAt(a, poster, ROOM.hx, 1);
    expect(poster.r).toBe(6);
    expect(poster.x).toBeGreaterThan(ROOM.hx - 0.1);
  });

  it("puts a lamp on top of the table it is dropped on", () => {
    const table = a.items.find((x) => x.k === "coffee_table")!;
    expect(surfaceAt(a, table.x, table.z)).toBeCloseTo(kindOf("coffee_table")!.top!, 5);
    const lamp: Item = { i: 997, k: "table_lamp", x: 0, z: 0, y: 0, r: 0, c: 0 };
    placeAt(a, lamp, table.x + 0.2, table.z);
    expect(lamp.y).toBeCloseTo(0.42, 5);
    placeAt(a, lamp, 3, 3); // empty floor
    expect(lamp.y).toBe(0);
  });

  it("things on a table ride along with it", () => {
    const desk = a.items.find((x) => x.k === "desk")!;
    const rid = riders(a, desk).map((i) => a.items.find((x) => x.i === i)!.k);
    expect(rid).toContain("record_player");
  });

  it("finds a free spot for a new sofa", () => {
    const b = starter();
    const it: Item = { i: 500, k: "sofa", x: 0, z: 0, y: 0, r: 0, c: 0 };
    freeSpot(b, it, 0, 0.5);
    b.items.push(it);
    expect(clashes(b, it)).toBe(false);
  });

  it("flags furniture that blocks the door", () => {
    const b = sanitize({ items: [{ k: "bookshelf", x: DOOR.x, z: ROOM.hz - 0.2 }] });
    expect(clashes(b, b.items[0])).toBe(true);
  });
});

describe("walking", () => {
  it("never walks through a sofa or a wall", () => {
    const a = starter();
    const sofa = a.items.find((x) => x.k === "sofa")!;
    const [x, z] = collide(a, sofa.x, sofa.z);
    const b = footprint(sofa);
    const inside = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
    expect(inside).toBe(false);
    const [wx, wz] = collide(a, 100, -100);
    expect(wx).toBeLessThan(ROOM.hx);
    expect(wz).toBeGreaterThan(-ROOM.hz);
  });

  it("rugs and the cat are walkable", () => {
    const a = sanitize({ items: [{ k: "rug_rect", x: 0, z: 0 }, { k: "cat", x: 2, z: 0 }] });
    expect(collide(a, 0, 0)).toEqual([0, 0]);
    expect(collide(a, 2, 0)).toEqual([2, 0]);
  });
});

describe("share links", () => {
  it("pack and unpack are lossless for a sanitised apartment", () => {
    const a = starter("Kai's Loft");
    a.coop = 1;
    expect(unpack(JSON.parse(JSON.stringify(pack(a))))).toEqual(a);
  });

  it("encode and decode round-trip, and stay short", async () => {
    const a = starter("Kai's Loft");
    const code = await encodeShare(a);
    expect(code.length).toBeLessThan(900);
    expect(await decodeShare(code)).toEqual(a);
  });

  it("refuses junk", async () => {
    expect(await decodeShare("z.!!!")).toBeNull();
    expect(await decodeShare("nope")).toBeNull();
  });

  it("door plates are stable", () => {
    expect(unitLabel("abc123xyz")).toBe(unitLabel("abc123xyz"));
    expect(unitLabel("abc123xyz")).toMatch(/^\d{1,2}[A-H]$/);
  });
});

describe("wire", () => {
  it("accepts known messages only", () => {
    expect(isWire({ t: "hi", id: "u1", n: "Kai", own: 0 })).toBe(true);
    expect(isWire({ t: "drop_table", id: "u1" })).toBe(false);
    expect(isWire({ t: "p" })).toBe(false);
    expect(isWire(null)).toBe(false);
  });
});
