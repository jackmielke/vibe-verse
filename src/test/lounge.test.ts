import { describe, expect, it } from "vitest";
import { GUEST_SEATS, placeFor, route, strollTo, ROOM, SHOTS, SPOTS, START, BODY, clear, facing, mixFor, nearSpot, settleAt, yawTo } from "@/lounge/layout";
import { CHARACTERS } from "@/lib/characters";
import { LOUNGE_GUESTS, loungePerson } from "../../supabase/functions/folk-chat/lounge";
import { score } from "@/lounge/audio";
import { readFileSync } from "node:fs";
import { WALK_OUT, wayOutAt } from "@/lounge/door";
import { AFTER, approach, approachTime, EYE, goingIn, goingOut, IN, INSIDE, OUT, WALL, wayRound, type Pose } from "@/lounge/crossing";
import { LOUNGE as DECK } from "@/city/cruise/layout";
import { nextHour } from "@/lounge/def";
import { LOUNGE } from "@/lounge/lounge";
import { HOLO_PLACES, HOME, heldTo, findPlaces, placeAt, toCity, toTable, viewOf } from "@/lounge/holoMap";

/** Every point of a 10 cm grid you can walk to from the door. */
function reachable(): Set<string> {
  const step = 0.1, key = (i: number, j: number) => `${i},${j}`;
  const seen = new Set<string>(), q: [number, number][] = [[Math.round(START.x / step), Math.round(START.z / step)]];
  seen.add(key(...q[0]));
  while (q.length) {
    const [i, j] = q.pop()!;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: [number, number] = [i + a, j + b];
      if (seen.has(key(...n)) || !clear(n[0] * step, n[1] * step)) continue;
      seen.add(key(...n));
      q.push(n);
    }
  }
  return seen;
}

describe("the Owner's Lounge", () => {
  it("lets you in without standing in the furniture", () => {
    expect(clear(START.x, START.z)).toBe(true);
  });

  it("can be walked, door to glass and all round the sofa", () => {
    const at = reachable();
    const near = (x: number, z: number, r: number) => [...at].some((k) => { const [i, j] = k.split(",").map(Number); return Math.hypot(i * 0.1 - x, j * 0.1 - z) < r; });
    for (const s of SPOTS) expect(near(s.x, s.z, s.r), s.id).toBe(true);
    expect(near(-5.4, 0, 0.3)).toBe(true);
    expect(near(4, 2, 0.3)).toBe(true);
  });

  it("offers each thing when you stand by it and look at it", () => {
    for (const s of SPOTS) {
      const at = settleAt(s.x, s.z), l = s.look ?? [s.x - 1, 1, s.z];
      expect(nearSpot(at.x, at.z, yawTo(at.x, at.z, l[0], l[2]))?.id, s.id).toBe(s.id);
    }
  });

  it("never leaves a body inside the furniture or outside the room", () => {
    for (let x = ROOM.x0 - 1; x <= ROOM.x1 + 1; x += 0.17) {
      for (let z = ROOM.z0 - 1; z <= ROOM.z1 + 1; z += 0.17) {
        const p = settleAt(x, z);
        expect(p.x).toBeGreaterThan(ROOM.x0 + BODY - 0.01);
        expect(p.x).toBeLessThan(ROOM.x1 - BODY + 0.01);
        expect(clear(p.x, p.z, 0.05), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(true);
      }
    }
  });

  it("turns the way it says it does", () => {
    const f = facing(yawTo(0, 0, 3, -4));
    expect(f.x).toBeCloseTo(0.6);
    expect(f.z).toBeCloseTo(-0.8);
  });

  it("goes from sun to lamps without going dark on the way", () => {
    expect(mixFor(0, 1).blue).toBe(0);
    expect(mixFor(1, 1).golden).toBe(0);
    for (let t = 0; t <= 1; t += 0.1) expect(mixFor(t, 1).lamps).toBeGreaterThan(0.8);
  });

  it("keeps the camera of every slow shot in the room", () => {
    for (const s of SHOTS) for (const e of [s.a, s.b]) {
      expect(Math.abs(e[0])).toBeLessThan(ROOM.x1);
      expect(Math.abs(e[2])).toBeLessThan(ROOM.z1);
      expect(e[1]).toBeLessThan(ROOM.h);
    }
  });

  it("plays only keys a piano has", () => {
    const { notes, length } = score();
    expect(notes.length).toBeGreaterThan(80);
    for (const n of notes) {
      expect(n.n).toBeGreaterThanOrEqual(21);
      expect(n.n).toBeLessThanOrEqual(108);
      expect(n.t + n.d).toBeLessThan(length + 1);
    }
  });

  it("lets a guest walk to every seat, and round the furniture on the way", () => {
    for (const g of GUEST_SEATS) {
      expect(clear(g.from[0], g.from[1], 0.05), g.id).toBe(true);
      expect(Math.hypot(g.from[0] - g.x, g.from[1] - g.z), g.id).toBeLessThan(1.1);
      const path = route(START.x, START.z, g.from[0], g.from[1]); const end = path[path.length - 1];
      expect(Math.hypot(end.x - g.from[0], end.z - g.from[1]), g.id).toBeLessThan(0.25);
      let a = { x: START.x, z: START.z };
      for (const b of path) { for (let t = 0; t <= 1; t += 0.05) expect(clear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.02), `${g.id} at ${b.x}, ${b.z}`).toBe(true); a = b; }
    }
  });

  it("brings guests in on open floor, apart from each other", () => {
    const others: { x: number; z: number }[] = [];
    for (let i = 0; i < 6; i++) { const p = placeFor(START.x, START.z, START.yaw, others); expect(clear(p.x, p.z, 0.05)).toBe(true); for (const o of others) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(0.6); others.push(p); }
    for (let i = 0; i < 30; i++) { const p = strollTo(i / 30, (i * 0.37) % 1); expect(clear(p.x, p.z, 0.05)).toBe(true); }
  });

  it("knows everybody who can be invited", () => {
    for (const c of CHARACTERS) expect(LOUNGE_GUESTS[c.id], c.id).toBeTruthy();
    expect(loungePerson("lg:vibey")?.name).toBe("Vibey 2.0");
    expect(loungePerson("vibey")).toBeUndefined();
    expect(loungePerson("lg:constructor")?.name).toBeUndefined();
  });
});

describe("the map on the table", () => {
  it("puts a finger back on the spot it came from, however it is turned", () => {
    const c: [number, number, number] = [0.55, 0.7, 0.95];
    for (const turn of [0, 0.7, -2.4]) {
      const v = { ...HOME, turn }, p = toTable([-325, v.y, 128], v, 0.84, c), back = toCity(p[0], p[2], v, 0.84, c);
      expect(back.x).toBeCloseTo(-325, 6); expect(back.z).toBeCloseTo(128, 6); expect(p[1]).toBeCloseTo(c[1], 6);
    }
  });
  it("only offers places the city can land you at", () => {
    const city = readFileSync("src/pages/City.tsx", "utf8"), list = city.slice(city.indexOf("const DIRECT_SPAWNS"), city.indexOf("]);", city.indexOf("const DIRECT_SPAWNS")));
    for (const p of HOLO_PLACES) expect(list, p.id).toContain(`"${p.spawn}"`);
    expect(new Set(HOLO_PLACES.map((p) => p.id)).size).toBe(HOLO_PLACES.length);
  });
  it("finds what people would type", () => {
    for (const [q, id] of [["burj", "burj"], ["take me to the pyramid", "pyramid"], ["dolphin", "flipper"], ["coaster", "park"], ["zoo", "safari"], ["bus", "bus"], ["flying car", "roadster"]]) expect(findPlaces(q).map((p) => p.id), q).toContain(id);
    expect(findPlaces("burj")[0].id).toBe("burj"); expect(findPlaces("qqq")).toEqual([]); expect(findPlaces("").length).toBe(HOLO_PLACES.length);
  });
  it("keeps moving things on the map, and speaks plainly", () => {
    for (const p of HOLO_PLACES) {
      expect(p.name + p.line).not.toMatch(/\u2014|\u2013/);
      for (const t of [0, 61, 977, 1.79e9]) { const a = placeAt(p, t); expect(a.every(Number.isFinite), p.id).toBe(true); expect(Math.abs(a[0]) < 1200 && Math.abs(a[2]) < 1000, p.id).toBe(true); expect(viewOf(p, t).r).toBe(p.r); }
    }
  });
  it("keeps what a hand took hold of under that hand", () => {
    const c: [number, number, number] = [0.55, 0.98, 0.95], R = 0.84; type P = [number, number, number];
    const same = (from: P[], to: P[], turn: number) => { const v = { ...HOME, turn }; const was = from.map((p) => toCity(p[0], p[2], v, R, c)); heldTo(v, from, to, R, c); to.forEach((p, i) => { const q = toCity(p[0], p[2], v, R, c); expect(q.x).toBeCloseTo(was[i].x, 4); expect(q.z).toBeCloseTo(was[i].z, 4); }); return v; };
    for (const turn of [0, 0.7, -2.4]) {
      same([[0.4, 1, 0.8]], [[0.55, 1.1, 0.95]], turn);
      expect(same([[0.35, 1, 0.9], [0.75, 1, 0.9]], [[0.15, 1, 0.9], [0.95, 1, 0.9]], turn).r).toBeCloseTo(HOME.r / 2, 4);
      expect(same([[0.35, 1, 0.9], [0.75, 1, 0.9]], [[0.55, 1, 0.7], [0.55, 1, 1.1]], turn).turn).not.toBeCloseTo(turn, 2);
      // By the rim it turns on the spot: the middle stays, and what is held stays held.
      const v = same([[c[0] + 0.8, 1, c[2]]], [[c[0], 1, c[2] + 0.8]], turn); expect([v.x, v.z]).toEqual([HOME.x, HOME.z]);
    }
  });
});

describe("the walk through the door, in one piece", () => {
  const gap = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) + Math.abs(a.yaw - b.yaw) + Math.abs(a.fov - b.fov) / 50;
  const far: Pose = { x: -13, y: 2.6, z: 3.5, yaw: Math.PI - 0.2, pitch: -0.1, fov: 60 };
  it("comes up to the door from anywhere without going through the walls", () => {
    for (const [x, z] of [[-13, 3.5], [0, 9], [0, -9], [12, 2], [-9, -8], [9, -9]]) {
      const way = wayRound(x, z), from = { ...far, x, z }; let was = approach(from, way, 0, 1.7); expect(gap(was, from)).toBeLessThan(1e-6);
      for (let t = 0; t <= approachTime(way) + 0.1; t += 1 / 60) { const p = approach(from, way, t, 1.7); expect(p.x < 6.4 && p.x > -8.3 && Math.abs(p.z) < 5.7, `${x},${z} at ${t}`).toBe(false); expect(gap(p, was)).toBeLessThan(0.6); was = p; }
      expect(gap(was, goingIn(0, 1.7).pose)).toBeLessThan(0.01);
    }
  });
  it("never jumps, never meets the leaf, and stops where the room takes over", () => {
    const way = LOUNGE.wayOut!; const leaf = (p: Pose, open: number) => { const a = open * 1.72, L = way.z1 - way.z0; const tx = way.x - Math.sin(a) * L, tz = way.z0 + Math.cos(a) * L; const k = Math.max(0, Math.min(1, ((p.x - way.x) * (tx - way.x) + (p.z - way.z0) * (tz - way.z0)) / (L * L))); return Math.hypot(p.x - way.x - k * (tx - way.x), p.z - way.z0 - k * (tz - way.z0)); };
    for (const [end, at] of [[IN.end, (t: number) => goingIn(t, 1.7)], [OUT.end, (t: number) => goingOut({ x: 1, y: EYE, z: 2, yaw: 2.2, pitch: 0, fov: 52 }, way.stand, t, 1.7)]] as const) {
      let was = at(0); for (let t = 0; t <= end + 1e-9; t += 1 / 60) { const s = at(t); expect(gap(s.pose, was.pose)).toBeLessThan(0.24); expect(leaf(s.pose, s.open), `leaf at ${t}`).toBeGreaterThan(0.25); if (s.pose.x > 5.7 && s.pose.x < 6.5) { expect(s.open).toBeGreaterThan(0.97); expect(Math.abs(s.pose.z - (way.z0 + way.z1) / 2)).toBeLessThan(0.2); } was = s; }
    }
    expect(clear(INSIDE.x, INSIDE.z)).toBe(true); expect(goingIn(IN.end, 1.7).pose.x).toBeCloseTo(INSIDE.x); expect(goingOut(far, way.stand, OUT.end, 1.7).pose.x).toBeCloseTo(AFTER.x);
  });
  it("is the same door from both sides", () => { const way = LOUNGE.wayOut!; expect([DECK.door.z0, DECK.door.z1, DECK.door.h, DECK.door.leaf]).toEqual([way.z0, way.z1, way.h, way.x]); expect(DECK.x1).toBe(WALL.out); });
  it("has a noon for a noon outside", () => { const n = mixFor(-1, 1); expect(n.blue).toBeGreaterThan(50); expect(mixFor(0, 1).blue).toBe(0); expect(nextHour(LOUNGE, -1)).toBe(0); expect(nextHour(LOUNGE, 0)).toBe(1); expect(nextHour(LOUNGE, 1)).toBe(-1); });
});

describe("the way out on deck", () => {
  it("opens before anybody walks into it, and ends outside", () => {
    let was = wayOutAt(0); expect(was).toEqual({ lever: 0, open: 0, walk: 0, glare: 0 });
    for (let t = 0; t <= WALK_OUT.end; t += 0.02) { const w = wayOutAt(t); expect(w.open).toBeGreaterThanOrEqual(was.open); expect(w.walk).toBeGreaterThanOrEqual(was.walk); if (w.walk > 0.15) expect(w.open).toBeGreaterThan(0.75); was = w; }
    expect(was.open).toBeCloseTo(1); expect(was.walk).toBeCloseTo(1); expect(WALK_OUT.flood).toBeLessThan(WALK_OUT.end);
  });
  it("has room to swing, and leads into the city rather than the lobby", () => {
    const way = LOUNGE.wayOut!; expect(clear(way.stand.x, way.stand.z)).toBe(true); expect(way.x - way.stand.x).toBeGreaterThan(way.z1 - way.z0 + 0.3);
    for (const p of ["OwnersLounge", "UnderseaLounge", "LifeStarBridge"]) { const src = readFileSync(`src/pages/${p}.tsx`, "utf8"); expect(src).toMatch(/onLeave=\{\(\) => go\("\/city\?spawn=/); }
  });
});
