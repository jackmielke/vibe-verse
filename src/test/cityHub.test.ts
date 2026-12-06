import { describe, expect, it } from "vitest";
import {
  BAG, BARBER_CHAIRS, C, CORE, FLOORS, GYM, HALF, HAVEN, HOLO, POOL_TABLES, PONG, PONG_TABLES, SHOOT_SPOTS, VR_PODS,
  floorAt, inHolo, insideHub,
} from "@/city/hub/layout";
import {
  SET_REPS, chargeAt, idealPower, judgeShot, newOrbRun, newPong, newShootout, newWorkout, pressWorkout, rand, stepOrbRun,
  stepPong, stepWorkout, swingPong, workoutCoins, PONG_TO,
} from "@/city/hub/games";
import { CUTS, DRINKS } from "@/city/hub/data";
import { HUB_FOLK } from "@/city/hub/folk";
import { ALL_PEOPLE as PEOPLE } from "../../supabase/functions/folk-chat/people";

const inside = (x: number, z: number, pad = 0.4) => Math.abs(x) < HALF - pad && Math.abs(z) < HALF - pad;

describe("Dude Heaven layout", () => {
  it("stacks the floors in order with room between them", () => {
    for (let i = 1; i < FLOORS.length; i++) expect(FLOORS[i].y).toBeGreaterThan(FLOORS[i - 1].y + 4);
    for (const f of FLOORS) expect(floorAt(f.y + 0.5)).toBe(f.key);
  });
  it("keeps every station inside the walls and out of the elevator core", () => {
    const spots: Array<[number, number]> = [
      ...GYM.map((g) => [g.x, g.z] as [number, number]),
      ...BARBER_CHAIRS.map((c) => [c.x, c.z] as [number, number]),
      ...VR_PODS.map((p) => [p.x, p.z] as [number, number]),
      ...POOL_TABLES.map((t) => [t.x, t.z] as [number, number]),
      ...PONG_TABLES.map((t) => [t.x, t.z] as [number, number]),
      ...SHOOT_SPOTS.map((s) => [s.x, s.z] as [number, number]),
      [BAG.x, BAG.z],
    ];
    for (const [x, z] of spots) {
      expect(inside(x, z)).toBe(true);
      expect(x > CORE.x0 && x < CORE.x1 && z > CORE.z0 && z < CORE.z1).toBe(false);
    }
    for (const t of PONG_TABLES) expect(inside(t.x - PONG.l / 2 - 0.8, t.z)).toBe(true);
  });
  it("knows inside from out, and the arena under the street", () => {
    expect(insideHub(C.x, 1, C.z)).toBe(true);
    expect(insideHub(C.x + HALF + 2, 1, C.z)).toBe(false);
    expect(inHolo(HOLO.x, HOLO.y + 1, HOLO.z)).toBe(true);
    expect(inHolo(C.x, 1, C.z)).toBe(false);
  });
  it("parks the chill cops in the street out front, clear of the doors", () => {
    for (const [x, z] of HAVEN.spots) {
      expect(Math.hypot(x - HAVEN.x, z - HAVEN.z)).toBeLessThan(HAVEN.r);
      expect(z).toBeLessThan(C.z - HALF - 1); // in the street, not the building
      expect(Math.abs(x - C.x)).toBeGreaterThan(6); // not in front of the canopy
    }
  });
});

describe("Dude Heaven games", () => {
  it("counts a set of ten and pays more for clean reps", () => {
    const w = newWorkout("squat");
    let t = 0;
    while (!w.done && t < 120) {
      // Press exactly when the needle is in the zone.
      stepWorkout(w, 0.02);
      t += 0.02;
      if (Math.abs(w.needle - w.zone.c) < w.zone.half * 0.5) pressWorkout(w);
    }
    expect(w.done).toBe(true);
    expect(w.reps).toBe(SET_REPS);
    expect(w.clean).toBeGreaterThan(5);
    expect(workoutCoins(w)).toBeGreaterThan(0);
  });
  it("swishes a shot in the sweet spot and misses a weak one", () => {
    expect(judgeShot(idealPower(0), 0, 0.5).made).toBe(true);
    expect(judgeShot(0.2, 0, 0.5).made).toBe(false);
    expect(chargeAt(0)).toBe(0);
    const s = newShootout(50);
    expect(s.clock).toBe(50);
  });
  it("plays a ping pong game to the end", () => {
    const p = newPong();
    const r = rand(7);
    for (let i = 0; i < 20000 && !p.done; i++) {
      stepPong(p, 0.02, r);
      if (p.toward === "you" && !p.dead && p.pause <= 0 && Math.abs(p.t - 1) < 0.03) swingPong(p, r);
    }
    expect(p.done).toBe(true);
    expect(Math.max(p.you, p.them)).toBeGreaterThanOrEqual(PONG_TO);
  });
  it("runs the orb arena on its clock", () => {
    const r = rand(3);
    const o = newOrbRun(60, 16, r);
    for (let i = 0; i < 3100 && !o.done; i++) stepOrbRun(o, 0.02, { x: 0, y: 0, z: 0 }, 16, r);
    expect(o.done).toBe(true);
  });
});

describe("Dude Heaven words", () => {
  it("only pours soft drinks", () => {
    for (const d of [...DRINKS]) expect(/beer(?! float)|wine|whisk|vodka|rum|tequila|cocktail|shot\b/i.test(d.name + " " + d.blurb)).toBe(false);
    expect(CUTS.length).toBeGreaterThan(3);
  });
  it("gives every person a chat persona", () => {
    for (const f of HUB_FOLK) expect(PEOPLE[f.id], f.id).toBeTruthy();
  });
  it("uses no em dashes in anything a player reads", () => {
    const text = JSON.stringify([DRINKS, CUTS, HUB_FOLK.map((f) => f.lines)]);
    expect(text.includes("—")).toBe(false);
  });
});
