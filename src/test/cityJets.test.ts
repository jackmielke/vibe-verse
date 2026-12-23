import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CRUISE, GEAR, idleInput, parked, stepJet, type FlightWorld } from "@/city/jets/flight";
import { CARRIER, CIRCUIT, diamondAt, leaderAt } from "@/city/jets/show";
import { freshLine, JET_TYPES, KINDS, refill, RESPAWN_S, rollKind, rotate, ROTATE_S } from "@/city/jets/fleet";

const runway = { minX: 2, maxX: 38, minZ: 200, maxZ: 440, top: 1.8 };
const open: FlightWorld = { floor: () => 0, blocked: () => false, wet: () => true, runways: [runway] };

const fly = (s: ReturnType<typeof parked>, input: Partial<ReturnType<typeof idleInput>>, seconds: number, world = open) => {
  const outs: string[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const o = stepJet(s, { ...idleInput(), ...input }, world, 1 / 60);
    if (o !== "ok") outs.push(o);
    if (o === "crash" || o === "splash") break;
  }
  return outs;
};

describe("Vibe Angels flight", () => {
  it("rolls down the runway and lifts off when you pull up", () => {
    const s = parked(20, 208, 1.8, 0);
    const outs = fly(s, { pitch: 1 }, 3.5);
    expect(outs).toContain("liftoff");
    expect(s.rolling).toBe(false);
    expect(s.pos.y).toBeGreaterThan(1.8 + GEAR + 5);
  });

  it("takes off by itself at the end of the runway, for a phone with nobody on the stick", () => {
    const s = parked(20, 208, 1.8, 0);
    const outs = fly(s, {}, 12);
    expect(outs[0]).toBe("liftoff");
    expect(outs).not.toContain("splash");
  });

  it("holds altitude in level flight and keeps cruise speed", () => {
    const s = parked(0, 0, 0, 0);
    s.rolling = false;
    s.pos.set(0, 150, 0);
    s.speed = CRUISE;
    fly(s, {}, 5);
    expect(Math.abs(s.pos.y - 150)).toBeLessThan(3);
    expect(Math.abs(s.speed - CRUISE)).toBeLessThan(3);
  });

  it("turns when banked, and levels its wings when you let go", () => {
    const s = parked(0, 0, 0, 0);
    s.rolling = false;
    s.pos.set(0, 200, 0);
    s.speed = CRUISE;
    fly(s, { roll: 1 }, 0.5);
    const fwd0 = new THREE.Vector3(0, 0, 1).applyQuaternion(s.q);
    fly(s, {}, 4);
    const fwd1 = new THREE.Vector3(0, 0, 1).applyQuaternion(s.q);
    expect(fwd0.angleTo(fwd1)).toBeGreaterThan(0.2);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(s.q);
    expect(Math.abs(left.y)).toBeLessThan(0.1);
  });

  it("can fly a whole loop without hitting the sea", () => {
    const s = parked(0, 0, 0, 0);
    s.rolling = false;
    s.pos.set(0, 200, 0);
    s.speed = 80;
    const outs = fly(s, { pitch: 1, burner: 1 }, 5);
    expect(outs).not.toContain("splash");
    expect(s.pos.y).toBeGreaterThan(100);
  });

  it("crashes into a building and splashes into the sea", () => {
    const s = parked(0, 0, 0, 0);
    s.rolling = false;
    s.pos.set(0, 30, 0);
    s.speed = CRUISE;
    const wall: FlightWorld = { ...open, blocked: (_x, z) => z > 40 };
    expect(fly(s, {}, 3, wall)).toContain("crash");
    const t = parked(0, 0, 0, 0);
    t.rolling = false;
    t.pos.set(0, 30, 0);
    t.speed = CRUISE;
    expect(fly(t, { pitch: -1 }, 5)).toContain("splash");
  });

  it("touches down on the runway when it comes in gently", () => {
    const s = parked(20, 0, 0, 0);
    s.rolling = false;
    s.pos.set(20, 1.8 + GEAR + 0.5, 260);
    s.speed = 40;
    s.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05));
    const outs = fly(s, { brake: 1 }, 1);
    expect(outs[0]).toBe("touchdown");
    expect(s.rolling).toBe(true);
  });
});

describe("the Diamond's show", () => {
  it("is a continuous circuit, high above the city", () => {
    let prev = leaderAt(0).pos.clone();
    for (let d = 1; d <= CIRCUIT + 1; d += 1) {
      const p = leaderAt(d).pos;
      expect(p.distanceTo(prev)).toBeLessThan(3);
      expect(p.y).toBeGreaterThan(150);
      prev = p.clone();
    }
  });

  it("keeps the wingmen apart", () => {
    for (let d = 0; d < CIRCUIT; d += 37) {
      const ps = [0, 1, 2, 3].map((i) => diamondAt(d, i).pos.clone());
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) expect(ps[a].distanceTo(ps[b])).toBeGreaterThan(6);
    }
  });

  it("stays clear of Vibe Island", () => {
    for (let d = 0; d < CIRCUIT; d += 2) {
      const p = leaderAt(d).pos;
      expect(Math.hypot(p.x - 330, p.z + 30)).toBeGreaterThan(80);
    }
  });
});

describe("the carrier schedule", () => {
  it("flies about a tenth of the time and is parked the rest", async () => {
    const { showLength, showCycle } = await import("@/city/jets/show");
    expect(showLength()).toBeGreaterThan(60);
    expect(showLength() / showCycle()).toBeCloseTo(0.1, 2);
  });

  it("moves smoothly from the deck, through the show, and back aboard", async () => {
    const { showLength, squadronAt, CARRIER } = await import("@/city/jets/show");
    const len = showLength();
    for (let i = 0; i < 4; i++) {
      let prev = squadronAt(0, i).pos.clone();
      let aloftLow = Infinity;
      for (let t = 0.05; t <= len + 1; t += 0.05) {
        const p = squadronAt(t, i);
        // Never faster than about 70 m/s between samples.
        expect(p.pos.distanceTo(prev)).toBeLessThan(3.6);
        if (p.aloft && Math.abs(p.pos.x - CARRIER.x) > 40) aloftLow = Math.min(aloftLow, p.pos.y);
        prev = p.pos.clone();
      }
      // Away from the carrier the jets stay up out of the water and the city.
      expect(aloftLow).toBeGreaterThan(40);
      // And they end parked where they started.
      expect(squadronAt(len + 5, i).pos.distanceTo(squadronAt(0, i).pos)).toBeLessThan(0.01);
    }
  });
});

describe("the carrier's flight line", () => {
  // The take-off run on the Daybreak: lane x = 207, from the stern to the bow.
  const deck = { minX: CARRIER.x - CARRIER.half, maxX: CARRIER.x + CARRIER.half, minZ: CARRIER.bow + 45, maxZ: CARRIER.stern, top: CARRIER.top };
  const sea: FlightWorld = { floor: () => 0, blocked: () => false, wet: () => true, runways: [deck] };

  for (const kind of KINDS) {
    it(`gets the ${JET_TYPES[kind].name} off the deck with nobody on the stick, and it holds cruise`, () => {
      const t = JET_TYPES[kind];
      const s = parked(CARRIER.playerLane, CARRIER.stern - 12, CARRIER.top, Math.PI);
      const outs: string[] = [];
      for (let i = 0; i < 60 * 14; i++) {
        const o = stepJet(s, idleInput(), sea, 1 / 60, t.spec);
        if (o !== "ok") outs.push(o);
        if (o === "crash" || o === "splash") break;
      }
      expect(outs[0]).toBe("liftoff");
      expect(outs).not.toContain("splash");
      expect(Math.abs(s.speed - t.spec.cruise)).toBeLessThan(t.spec.cruise * 0.2);
    });
  }

  it("the Lancer and the Starwing are faster than the Vibe Angel, the Skylark slower", () => {
    expect(JET_TYPES.lancer.spec.burner).toBeGreaterThan(JET_TYPES.angel.spec.burner);
    expect(JET_TYPES.starwing.spec.burner).toBeGreaterThan(JET_TYPES.angel.spec.burner);
    expect(JET_TYPES.skylark.spec.cruise).toBeLessThan(JET_TYPES.angel.spec.cruise);
  });

  it("star fighters come in several liveries, and every fresh deck has one", () => {
    for (const k of KINDS) if (JET_TYPES[k].space) expect(JET_TYPES[k].liveries!.length).toBeGreaterThanOrEqual(4);
    let seed = 3;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const seen = new Set<string>();
    for (let n = 0; n < 50; n++) {
      const line = freshLine(8, rand);
      expect(line.some((s) => JET_TYPES[s.kind].space)).toBe(true);
      for (const s of line) if (JET_TYPES[s.kind].space) seen.add(`${s.kind}:${s.paint}`);
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it("rolls rarities in about the right proportions", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const k = rollKind(rand());
      n[k] = (n[k] ?? 0) + 1;
    }
    // Angels are one type among many on the deck now, not a third of it.
    expect(n.angel / 20000).toBeGreaterThan(0.04);
    expect(n.angel / 20000).toBeLessThan(0.14);
    expect(n.honeybug / 20000).toBeGreaterThan(0.07);
    expect(n.starwing / 20000).toBeLessThan(0.1);
    expect(n.golden / 20000).toBeLessThan(0.04);
    expect(n.golden).toBeGreaterThan(0);
  });

  it("starts a line with a star fighter second, never two Legendaries, and refills a lost spot only after the wait", () => {
    const line = freshLine(8, () => 0.999);
    expect(JET_TYPES[line[1].kind].space).toBe(true);
    expect(line.filter((s) => s.kind === "golden").length).toBeLessThanOrEqual(1);
    line[2] = { kind: line[2].kind, readyAt: 1000 + RESPAWN_S * 1000 };
    expect(refill(line, 1000 + 60_000, () => 0.1)).toEqual([]);
    expect(line[2].readyAt).toBeGreaterThan(0);
    expect(refill(line, 1000 + RESPAWN_S * 1000 + 1, () => 0.1)).toEqual([2]);
    expect(line[2].readyAt).toBe(0);
  });

  it("swaps parked jets now and then, so a Golden Angel turns up roughly every twenty minutes of play", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const line = freshLine(8, rand);
    let goldenSwaps = 0;
    const N = 4000;
    for (let k = 0; k < N; k++) {
      const i = rotate(line, rand, (j) => j === 0);
      expect(i).not.toBe(0);
      expect(line.filter((s) => s.kind === "golden").length).toBeLessThanOrEqual(1);
      if (line[i].kind === "golden") goldenSwaps++;
    }
    const minutesPerGolden = (N * ROTATE_S) / 60 / goldenSwaps;
    expect(minutesPerGolden).toBeGreaterThan(10);
    expect(minutesPerGolden).toBeLessThan(40);
    // A spot that is empty or skipped is never swapped.
    const empty = line.map((s) => ({ ...s, readyAt: 5 }));
    expect(rotate(empty, rand)).toBe(-1);
  });
});
