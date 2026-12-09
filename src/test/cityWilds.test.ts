/**
 * The Wilds: the bridge is walkable end to end, the land keeps clear of its
 * neighbours, the pyramid's rooms sit inside its stone, and the brazier
 * puzzle plays the way the Hall of Glyphs tells it.
 */
import { describe, expect, it } from "vitest";
import { HOP, LOOP } from "../city/roadster/layout";
import {
  OASIS,
  SCARABS,
  oasisLevel,
  pyramidPushOut,
  roomAt,
  scarabY,
  BRIDGE,
  GALLERY,
  KINGS,
  ORDER,
  PANELS,
  PASSAGE,
  PYRAMID,
  RIDDLES,
  SAFARI,
  SPAWNS,
  STATUE,
  SUN_HALL,
  WATCHERS,
  WILDS,
  bridgeDeckAt,
  coastDist,
  groundAt,
  heightAt,
  lightBrazier,
  pyramidSurface,
  riddleFor,
  sdRoundRect,
  stairFloorAt,
  type Room,
} from "@/city/wilds/layout";
import { ZOO_AT, ZOO_R, GY } from "@/city/zoo/layout";
import { CIRCUS_AT, CIRCUS_R } from "@/city/circus/layout";
import { BALLPARK_AT, BALLPARK_R } from "@/city/ballpark/layout";
import { SEA_ISLANDS } from "@/city/ocean";

describe("The Wilds", () => {
  it("keeps its copy of the Safari in step with the zoo", () => {
    expect(SAFARI.x).toBe(ZOO_AT[0]);
    expect(SAFARI.z).toBe(ZOO_AT[1]);
    expect(SAFARI.r).toBe(ZOO_R);
    expect(SAFARI.gy).toBe(GY);
  });

  it("is in the sea's island list, so the swell knows it is land", () => {
    const w = SEA_ISLANDS.find((i) => i.name === "The Wilds");
    expect(w).toMatchObject({ x: WILDS.x, z: WILDS.z, hx: WILDS.hx, hz: WILDS.hz, r: WILDS.r });
    const s = SEA_ISLANDS.find((i) => i.name === "Spirit of Vibes");
    expect(s?.x).toBe(STATUE.x);
    expect(SEA_ISLANDS.find((i) => i.name === "Vibe Safari")?.x).toBe(ZOO_AT[0]);
  });

  it("stands clear of the Circus and the Ballpark", () => {
    const land = (x: number, z: number) => sdRoundRect(x, z, WILDS.x, WILDS.z, WILDS.hx, WILDS.hz, WILDS.r);
    expect(land(CIRCUS_AT[0], CIRCUS_AT[1]) - CIRCUS_R).toBeGreaterThan(60);
    expect(land(BALLPARK_AT[0], BALLPARK_AT[1]) - BALLPARK_R).toBeGreaterThan(60);
    // The bridge passes the Circus with water to spare.
    expect(Math.abs(CIRCUS_AT[1] - BRIDGE.z) - BRIDGE.half - CIRCUS_R).toBeGreaterThan(15);
    // And the statue's rock is clear of both crossings.
    expect(Math.abs(STATUE.z - BRIDGE.z) - STATUE.r - BRIDGE.half).toBeGreaterThan(30);
    expect(Math.abs(STATUE.z + 140) - STATUE.r).toBeGreaterThan(30);
    // The Volt Loop's stunt lane (kicker, parked cars, loop) stays off the deck.
    for (const z of [HOP.z, HOP.z + HOP.len, ...HOP.cars, LOOP.z0]) {
      expect(Math.abs(z - BRIDGE.z) - BRIDGE.half).toBeGreaterThan(60);
    }
  });

  it("has a bridge you can walk: no step over 0.4 m, ends meeting the ground", () => {
    let prev = bridgeDeckAt(BRIDGE.x0, BRIDGE.z)!;
    expect(prev).toBeLessThan(0.6);
    for (let x = BRIDGE.x0 + 0.25; x <= BRIDGE.x1; x += 0.25) {
      const y = bridgeDeckAt(x, BRIDGE.z)!;
      expect(Math.abs(y - prev)).toBeLessThan(0.4);
      prev = y;
    }
    // Past the end the trailhead carries on at the same height.
    const end = bridgeDeckAt(BRIDGE.x1, BRIDGE.z)!;
    expect(Math.abs(groundAt(BRIDGE.x1 + 0.5, BRIDGE.z) - end)).toBeLessThan(0.4);
    // Off the deck it is not the bridge.
    expect(bridgeDeckAt(300, BRIDGE.z + BRIDGE.half + 1)).toBeNull();
  });

  it("is land inside and sea outside", () => {
    expect(heightAt(700, 0)).not.toBeNull();
    expect(heightAt(WILDS.x, WILDS.z + WILDS.hz + WILDS.r + 30)).toBeNull();
    expect(coastDist(380, -300)).toBeGreaterThan(0);
    // The Safari's own boxes are its ground.
    expect(heightAt(ZOO_AT[0], ZOO_AT[1])).toBeNull();
  });

  it("puts every spawn on solid ground", () => {
    for (const [name, s] of Object.entries(SPAWNS)) {
      const h = name === "tomb" ? PYRAMID.y : heightAt(s.x, s.z);
      expect(h, name).not.toBeNull();
      expect(h!, name).toBeGreaterThan(0.2);
    }
  });

  it("builds a pyramid you can climb and a passage you can walk into", () => {
    expect(pyramidSurface(PYRAMID.x, PYRAMID.z)).toBeCloseTo(PYRAMID.y + PYRAMID.height, 5);
    expect(pyramidSurface(PYRAMID.x + PYRAMID.half + 1, PYRAMID.z)).toBeNull();
    // Walking up the east face in 0.3 m strides never asks for more than the 0.6 m step-up.
    let prev = heightAt(PYRAMID.x + PYRAMID.half + 2, PYRAMID.z)!;
    for (let x = PYRAMID.x + PYRAMID.half + 2; x > PYRAMID.x; x -= 0.3) {
      const y = heightAt(x, PYRAMID.z)!;
      expect(y - prev).toBeLessThan(0.6);
      prev = y;
    }
    // The doorway's floor is the desert's.
    expect(heightAt(PYRAMID.x + PASSAGE.x0 + 1, PYRAMID.z)).toBe(PYRAMID.y);
    expect(heightAt(PYRAMID.x + PASSAGE.x0 - 3, PYRAMID.z)).toBeCloseTo(PYRAMID.y, 1);
  });

  it("keeps every room under the stone above it", () => {
    const rooms: Room[] = [PASSAGE, SUN_HALL, GALLERY, KINGS];
    for (const r of rooms) {
      for (const lx of [r.x0 - 1, r.x1 + 1]) {
        for (const lz of [r.z0 - 1, r.z1 + 1]) {
          const face = pyramidSurface(PYRAMID.x + lx, PYRAMID.z + lz);
          if (r === PASSAGE && lx <= -74) continue; // the portal stands proud of the face
          expect(face, r.name).not.toBeNull();
          expect(face! - (r.ceil + 1), r.name).toBeGreaterThan(2);
        }
      }
    }
    // The King's Chamber is above the Sun Chamber's roof.
    expect(KINGS.floor - 1).toBeGreaterThan(SUN_HALL.ceil + 1);
  });

  it("climbs the Grand Gallery in steps you can take", () => {
    let prev = stairFloorAt(30);
    for (let x = 30; x >= -40; x -= 0.1) {
      const y = stairFloorAt(x);
      expect(y - prev).toBeLessThanOrEqual(0.4);
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
    expect(stairFloorAt(-40)).toBe(KINGS.floor);
  });

  it("plays the brazier puzzle the way the glyphs tell it", () => {
    // The panels name the order.
    const text = PANELS.map((p) => p.text).join(" ");
    const pos = ORDER.map((s) => text.search(new RegExp(`\\b${s}\\b`, "i")));
    expect([...pos].sort((a, b) => a - b)).toEqual(pos);
    let lit = lightBrazier([], ORDER[0]).lit;
    expect(lit).toEqual([ORDER[0]]);
    // A wrong one puts them all out.
    const wrong = lightBrazier(lit, ORDER[2]);
    expect(wrong.result).toBe("wrong");
    expect(wrong.lit).toEqual([]);
    lit = [];
    let last = "";
    for (const s of ORDER) {
      const r = lightBrazier(lit, s);
      lit = r.lit;
      last = r.result;
    }
    expect(last).toBe("solved");
    expect(lightBrazier(lit, ORDER[0]).result).toBe("already");
  });

  it("asks one riddle a day, every one answerable", () => {
    for (const r of RIDDLES) {
      expect(r.a.length).toBe(3);
      expect(r.ok).toBeGreaterThanOrEqual(0);
      expect(r.ok).toBeLessThan(3);
    }
    expect(riddleFor(0)).toBe(riddleFor(RIDDLES.length));
    expect(riddleFor(-1)).toBe(RIDDLES[RIDDLES.length - 1]);
  });

  it("stands seven Watchers on the land", () => {
    expect(WATCHERS.length).toBe(7);
    for (const w of WATCHERS) expect(coastDist(w.x, w.z)).toBeLessThan(-5);
  });

  it("pushes a body out of the pyramid's stone, never out of a room", () => {
    // Jetpacking sideways into the north-west face, 3 m deep in the stone.
    const x = PYRAMID.x - 40, z = PYRAMID.z - 10;
    const face = pyramidSurface(x, z)!;
    const out = pyramidPushOut(x, face - 3, z)!;
    expect(out).not.toBeNull();
    expect(pyramidSurface(out.x, out.z)! - out.y).toBeLessThan(0.05);
    expect(out.x).toBeLessThan(x);
    // Standing on the face, or in the air over it: left alone.
    expect(pyramidPushOut(x, face + 0.1, z)).toBeNull();
    expect(pyramidPushOut(x, face + 20, z)).toBeNull();
    // Every room and its doorway stays hollow.
    for (const r of [PASSAGE, SUN_HALL, GALLERY, KINGS]) {
      const cx = PYRAMID.x + (r.x0 + r.x1) / 2, cz = PYRAMID.z + (r.z0 + r.z1) / 2;
      expect(pyramidPushOut(cx, r.floor + 0.1, cz)).toBeNull();
    }
    expect(pyramidPushOut(PYRAMID.x + PASSAGE.x0 + 0.5, PYRAMID.y + 0.1, PYRAMID.z)).toBeNull();
  });

  it("hides nine scarabs on dry land or inside a room", () => {
    expect(SCARABS.length).toBe(9);
    expect(new Set(SCARABS.map((s) => s.id)).size).toBe(9);
    for (const s of SCARABS) {
      const y = scarabY(s);
      if (roomAt(s.x, y, s.z)) continue;
      if (s.id === "arch") continue;
      expect(coastDist(s.x, s.z)).toBeLessThan(-3);
      expect(groundAt(s.x, s.z)).toBeGreaterThan(0.62);
    }
  });

  it("keeps the oasis water above the sea and on the land", () => {
    expect(oasisLevel()).toBeGreaterThan(0.62);
    expect(coastDist(OASIS.x, OASIS.z)).toBeLessThan(-20);
  });
});
