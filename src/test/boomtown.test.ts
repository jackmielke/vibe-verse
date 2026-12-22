import { describe, expect, it } from "vitest";
import { botBody, hitBot, makeBot, stepBot, WAYPOINTS, type Bot } from "@/boomtown/bots";
import {
  BALLOON, BOXES, COUNTDOWN_MS, HALF_X, HALF_Z, MARKER, MAX_HP, POSTS, ROUND_MS, SCORE_TO_WIN, SPAWNS, STEP_TOP,
  addSplat, botsFor, launch, laterRound, lineOfSight, makeRound, phaseOf, pickSpawn, roundEndsAt, solidAt, solve,
  splashDamage, splatId, standHeight, standings, stepBall, type Body, type Round, type Splat,
} from "@/boomtown/rules";

const round = (over: Partial<Round> = {}): Round => ({ id: "r1", start: 1000, end: 1000 + ROUND_MS, host: "a", bots: 0, ...over });

/** A tiny seeded random, so a round of bots is the same every run. */
function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

describe("boomtown: the town", () => {
  it("keeps every spawn and waypoint on open ground inside the fence", () => {
    for (const p of [...SPAWNS, ...WAYPOINTS]) {
      expect(Math.abs(p.x)).toBeLessThan(HALF_X);
      expect(Math.abs(p.z)).toBeLessThan(HALF_Z);
      const s = solve(p.x, p.z, 0);
      expect(Math.hypot(s.x - p.x, s.z - p.z), `${p.x},${p.z} is inside something`).toBeLessThan(0.05);
    }
  });

  it("has nothing solid overlapping the two streets' crossing except the roundabout", () => {
    for (const b of BOXES) expect(b.x1 < -4 || b.x0 > 4 || b.z1 < -4 || b.z0 > 4, b.kind).toBe(true);
    const inMiddle = POSTS.filter((p) => Math.abs(p.x) < 4 && Math.abs(p.z) < 4);
    expect(inMiddle.map((p) => p.kind)).toEqual(["atom"]);
  });

  it("pushes a body out of a house, but lets it stand on the shelter", () => {
    const house = BOXES.filter((b) => b.kind === "house").pop()!;
    const p = solve((house.x0 + house.x1) / 2, house.z1 - 0.1, 0);
    expect(p.z).toBeGreaterThan(house.z1);
    const shelter = BOXES.find((b) => b.kind === "shelter")!;
    expect(shelter.h).toBeLessThanOrEqual(STEP_TOP);
    const cx = (shelter.x0 + shelter.x1) / 2, cz = (shelter.z0 + shelter.z1) / 2;
    expect(standHeight(cx, cz, shelter.h)).toBe(shelter.h);
    const on = solve(cx, cz, shelter.h);
    expect(on).toEqual({ x: cx, z: cz });
    // From the ground it is a wall.
    expect(standHeight(cx, cz, 0)).toBe(0);
  });

  it("sees over sandbags but not through the diner", () => {
    const bags = BOXES.find((b) => b.kind === "sandbags" && b.x0 > 10)!;
    expect(lineOfSight(bags.x0 - 5, 1.45, 0, bags.x1 + 5, 1.45, 0)).toBe(true);
    expect(lineOfSight(bags.x0 - 5, 0.6, 0, bags.x1 + 5, 0.6, 0)).toBe(false);
    const diner = BOXES.find((b) => b.kind === "diner")!;
    const z = (diner.z0 + diner.z1) / 2;
    expect(lineOfSight(diner.x0 - 3, 1.4, z, diner.x1 + 3, 1.4, z)).toBe(false);
  });
});

describe("boomtown: paint", () => {
  it("flies a marker ball down Main Street into whoever is standing there", () => {
    const target: Body = { id: "t", x: 12, y: 0, z: 2.5, alive: true };
    const ball = launch("me", "m", -12, 1.3, 2.5, 1, 0.01, 0);
    let hit = null;
    for (let i = 0; i < 60 && !hit; i++) hit = stepBall(ball, 1 / 60, [target, { id: "me", x: -12, y: 0, z: 2.5, alive: true }]);
    expect(hit?.kind).toBe("body");
    expect(hit && hit.kind === "body" && hit.id).toBe("t");
  });

  it("never hits the one who fired it, and stops on a wall with the wall's normal", () => {
    const diner = BOXES.find((b) => b.kind === "diner")!;
    const ball = launch("me", "m", (diner.x0 + diner.x1) / 2, 1.5, -6, 0, 0, -1);
    let hit = null;
    for (let i = 0; i < 60 && !hit; i++) hit = stepBall(ball, 1 / 60, [{ id: "me", x: (diner.x0 + diner.x1) / 2, y: 0, z: -6, alive: true }]);
    expect(hit?.kind).toBe("world");
    if (hit?.kind === "world") { expect(hit.what).toBe("diner"); expect(hit.nz).toBe(1); }
  });

  it("drops a little over distance, and a balloon arcs onto the ground", () => {
    const ball = launch("me", "m", -28, 1.3, 2.5, 1, 0, 0);
    for (let i = 0; i < 30; i++) stepBall(ball, 1 / 60, []);
    expect(ball.y).toBeLessThan(1.3);
    expect(ball.y).toBeGreaterThan(0.75);
    const b = launch("me", "b", -10, 1.6, 0, Math.cos(0.7), Math.sin(0.7), 0);
    let hit = null;
    for (let i = 0; i < 200 && !hit; i++) hit = stepBall(b, 1 / 60, []);
    expect(hit?.kind).toBe("world");
    expect(hit && hit.x).toBeGreaterThan(0);
  });

  it("soaks everybody near a balloon, most in the middle", () => {
    const bodies: Body[] = [
      { id: "near", x: 0.3, y: 0, z: 0, alive: true },
      { id: "rim", x: BALLOON.splash - 0.2, y: 0, z: 0, alive: true },
      { id: "far", x: 8, y: 0, z: 0, alive: true },
    ];
    const d = splashDamage(0, 0.9, 0, bodies, null);
    expect(d.find((x) => x.id === "near")?.damage).toBe(BALLOON.damage);
    expect(d.find((x) => x.id === "rim")?.damage).toBe(1);
    expect(d.find((x) => x.id === "far")).toBeUndefined();
  });

  it("knows the ground and the roundabout's atom are solid", () => {
    expect(solidAt(10, -0.01, 10)?.kind).toBe("ground");
    expect(solidAt(0, 2, 0)?.kind).toBe("atom");
    expect(solidAt(0, 6, 0)).toBeNull();
  });
});

describe("boomtown: rounds and splats", () => {
  it("fills a round with bots to six and none once six people are here", () => {
    expect(botsFor(1)).toBe(5);
    expect(botsFor(6)).toBe(0);
    expect(botsFor(9)).toBe(0);
    const r = makeRound(0, "host", 2, 6, () => 0.5);
    expect(r.bots).toBe(4);
    expect(r.start).toBe(COUNTDOWN_MS);
    expect(r.end - r.start).toBe(ROUND_MS);
  });

  it("agrees on one round whatever order two arrive in", () => {
    const a = round({ id: "x", start: 5000 });
    const b = round({ id: "y", start: 6000 });
    expect(laterRound(laterRound(null, a), b)).toBe(b);
    expect(laterRound(laterRound(null, b), a)).toBe(b);
  });

  it("counts a splat once however many times it is heard, and never your own", () => {
    const r = round();
    const m = new Map<string, Splat>();
    const s: Splat = { id: splatId("v", 2000), victim: "v", by: "k", at: 2000 };
    expect(addSplat(m, s, r)).toBe(true);
    expect(addSplat(m, { ...s }, r)).toBe(false);
    expect(addSplat(m, { id: splatId("k", 2100), victim: "k", by: "k", at: 2100 }, r)).toBe(false);
    expect(standings(m, ["v", "k", "x"])[0]).toEqual({ id: "k", splats: 1, splatted: 0 });
  });

  it("ends the round the moment somebody reaches the target", () => {
    const r = round();
    const m = new Map<string, Splat>();
    for (let i = 0; i < SCORE_TO_WIN; i++) addSplat(m, { id: splatId(`v${i}`, 2000 + i * 100), victim: `v${i}`, by: "ace", at: 2000 + i * 100 }, r);
    const end = roundEndsAt(r, m);
    expect(end).toBe(2000 + (SCORE_TO_WIN - 1) * 100);
    expect(phaseOf(end - 1, r, m)).toBe("play");
    expect(phaseOf(end, r, m)).toBe("over");
    expect(phaseOf(500, r, m)).toBe("countdown");
  });

  it("brings you back in at the spawn furthest from trouble", () => {
    const enemy = { x: -27, z: -3 };
    const sp = pickSpawn([enemy], 0);
    expect(Math.hypot(sp.x - enemy.x, sp.z - enemy.z)).toBeGreaterThan(30);
  });
});

describe("boomtown: bots", () => {
  it("take three hits to splat and come back after a moment", () => {
    const b = makeBot("~0", 0, ["a"], 0);
    expect(hitBot(b, 1, 0)).toBe(false); // spawn shield
    expect(hitBot(b, 1, 5000)).toBe(false);
    expect(hitBot(b, 1, 5100)).toBe(false);
    expect(hitBot(b, 1, 5200)).toBe(true);
    expect(b.alive).toBe(false);
    stepBot(b, 0.1, { now: 9000, bodies: [], playing: true, rand: Math.random });
    expect(b.alive).toBe(true);
    expect(b.hp).toBe(MAX_HP);
  });

  it("play a whole round against each other: they walk, fight, splat and respawn", () => {
    const rand = seeded(42);
    const bots: Bot[] = Array.from({ length: 6 }, (_, i) => makeBot(`~${i}`, i, ["a", "b"], 0));
    const r = round({ start: 0, end: 90_000 });
    const splats = new Map<string, Splat>();
    const balls: ReturnType<typeof launch>[] = [];
    const dt = 1 / 30;
    let moved = 0;
    const start = bots.map((b) => ({ x: b.x, z: b.z }));
    for (let t = 0; t < 90; t += dt) {
      const now = Math.round(t * 1000) + 2000;
      const bodies = bots.map(botBody);
      for (const b of bots) for (const s of stepBot(b, dt, { now, bodies, playing: true, rand })) balls.push(launch(s.from, s.kind, s.x, s.y, s.z, s.dx, s.dy, s.dz));
      for (const ball of balls) {
        const hit = stepBall(ball, dt, bots.map(botBody));
        if (!hit) continue;
        const victims = ball.kind === "b" ? splashDamage(hit.x, hit.y, hit.z, bots.map(botBody), hit.kind === "body" ? hit.id : null) : hit.kind === "body" ? [{ id: hit.id, damage: MARKER.damage }] : [];
        for (const v of victims) {
          if (v.id === ball.from) continue;
          const b = bots.find((q) => q.id === v.id)!;
          if (hitBot(b, v.damage, now)) addSplat(splats, { id: splatId(b.id, now), victim: b.id, by: ball.from, at: now }, r);
        }
      }
      for (let i = balls.length - 1; i >= 0; i--) if (balls[i].dead) balls.splice(i, 1);
      for (const b of bots) {
        expect(Math.abs(b.x)).toBeLessThanOrEqual(HALF_X);
        expect(Math.abs(b.z)).toBeLessThanOrEqual(HALF_Z);
      }
    }
    bots.forEach((b, i) => { moved += Math.hypot(b.x - start[i].x, b.z - start[i].z) > 1 ? 1 : 0; });
    expect(moved).toBeGreaterThanOrEqual(3);
    // A real fight happened: several splats, spread over more than one shooter.
    expect(splats.size).toBeGreaterThanOrEqual(4);
    expect(new Set([...splats.values()].map((s) => s.by)).size).toBeGreaterThanOrEqual(2);
  });
});
