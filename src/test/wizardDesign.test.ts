import { describe, expect, it } from "vitest";

import { normaliseDesign, placedThing, signDesign, verifyDesign } from "../../supabase/functions/vibe-wizard/design";
import { fold } from "../../supabase/functions/vibe-wizard/spec";
import { sampleFor } from "@/build-mode/samples";

const SECRET = "test-service-role-key";

const raw = {
  id: "Tiny Tower",
  name: "Tiny Tower",
  at: [3, 0, 9],
  yaw: 40,
  scale: 1.5,
  by: "someone",
  parts: [
    { s: "box", p: [0, 1, 0], size: [2, 2, 2], c: "#ff0000" },
    { s: "cone", p: [0, 2.5, 0], size: [2.4, 1, 2.4], c: "#00f" },
    { s: "text", t: "HELLO", p: [0, 1, 1.05], size: [1.5, 0.4, 0.1], c: "#222222" },
  ],
};

describe("Make a thing: designs", () => {
  it("normalises a model's thing to the origin, facing forward, with no owner", () => {
    const d = normaliseDesign(raw)!;
    expect(d.at).toEqual([0, 0, 0]);
    expect(d.yaw).toBe(0);
    expect(d.by).toBeUndefined();
    expect(d.scale).toBe(1.5);
    expect(d.id).toBe("tiny-tower");
    expect(d.parts[1].c).toBe("#0000ff");
  });

  it("normalising twice changes nothing, so a round trip through the browser verifies", async () => {
    const d = normaliseDesign(raw)!;
    const again = normaliseDesign(JSON.parse(JSON.stringify(d)))!;
    expect(again).toEqual(d);
    const token = await signDesign(SECRET, d);
    expect(await verifyDesign(SECRET, again, token)).toBe(true);
  });

  it("refuses a design whose content was changed in the browser", async () => {
    const d = normaliseDesign(raw)!;
    const token = await signDesign(SECRET, d);
    const tampered = { ...d, parts: d.parts.map((p) => (p.s === "text" ? { ...p, t: "SOMETHING ELSE" } : p)) };
    expect(await verifyDesign(SECRET, normaliseDesign(tampered)!, token)).toBe(false);
    expect(await verifyDesign(SECRET, { ...d, name: "Renamed" }, token)).toBe(false);
    expect(await verifyDesign("another-key", d, token)).toBe(false);
    expect(await verifyDesign(SECRET, d, "local")).toBe(false);
    expect(await verifyDesign(SECRET, d, undefined)).toBe(false);
  });

  it("where, which way and how big are the player's to choose and do not break the signature", async () => {
    const d = normaliseDesign(raw)!;
    const token = await signDesign(SECRET, d);
    const moved = { ...d, at: [10, 2, -40] as [number, number, number], yaw: 90, scale: 3 };
    expect(await verifyDesign(SECRET, normaliseDesign(moved)!, token)).toBe(true);
  });

  it("places a design as an absolute thing with a fresh id, a clamped size dial and the placer's name", () => {
    const d = normaliseDesign(raw)!;
    const t = placedThing(d, { at: [12.3456, 4, -7], yaw: 450, scale: 99, prefix: "ab12", by: "Jack" });
    expect(t.id).toBe("ab12-tiny-tower");
    expect(t.at).toEqual([12.35, 4, -7]);
    expect(t.yaw).toBe(90);
    expect(t.scale).toBe(6); // design 1.5 x dial capped at 4
    expect(t.by).toBe("Jack");
    const bad = placedThing(d, { at: ["x", null], yaw: NaN, scale: undefined, prefix: "cd34", by: "x" });
    expect(bad.at).toEqual([0, 0, 0]);
    expect(bad.yaw).toBe(0);
    expect(bad.scale).toBe(1.5);
  });

  it("a placed design folds into the world like any granted wish", () => {
    const d = normaliseDesign(raw)!;
    const t = placedThing(d, { at: [1, 0, 2], yaw: 0, scale: 1, prefix: "ef56", by: "Jack" });
    const world = fold([{ id: 1, ops: [{ op: "add", thing: t }] }]);
    expect(world.things.get("ef56-tiny-tower")?.parts.length).toBe(3);
  });

  it("the offline samples are valid designs", () => {
    for (const ask of ["a lighthouse", "a windmill", "a cottage"]) {
      const s = sampleFor(ask);
      expect(normaliseDesign(s)?.parts.length).toBe(s.parts.length);
    }
    const blue = sampleFor("make the roof blue and bigger", sampleFor("cottage"));
    expect(blue.parts.some((p) => p.c === "#3b6fd2")).toBe(true);
    expect(blue.scale).toBeCloseTo(1.4);
  });
});
