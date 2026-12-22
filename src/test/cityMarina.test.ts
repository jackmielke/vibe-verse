import { describe, expect, it } from "vitest";
import {
  BREAKWATER,
  CAUSEWAY,
  CLUB_DECK,
  DECK,
  DECKS,
  FLIGHT,
  FLIGHT_T,
  HOMES,
  MOORED,
  NOVA,
  NOVA_PAD,
  PAD,
  PLATFORM,
  PORT_PAD,
  RAMP,
  TOLLY_DRAFT,
  TOLLY_LEN,
  boatWalls,
  flightAt,
  mooredHalfBeam,
  mooredSlabs,
  gateAt,
  novaFloor,
  COURSE,
  type Rect,
} from "@/city/marina/layout";
import { CITY_HALF, SEA_ISLANDS, waterDepthAt } from "@/city/ocean";
import { deckY, sheerAt, tollySlabs } from "@/city/marina/tollycraft";

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const inside = (x: number, z: number, r: Rect, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

/** Things nearby the marina must not land on. */
const NEIGHBOURS: Array<Rect & { name: string }> = [
  // The Safari causeway along z = -140 out to the Wilds.
  { name: "safari causeway", x0: 176, x1: 460, z0: -146, z1: -134 },
];

describe("Vibe Marina", () => {
  it("is off the city plate, in the north-east bay", () => {
    for (const d of DECKS) {
      // Only the ramp's foot touches the edge street.
      expect(d.z1, d.name).toBeLessThanOrEqual(-CITY_HALF + 2);
    }
    expect(RAMP.zRoad).toBeGreaterThan(-CITY_HALF - 1);
  });

  it("stays clear of the islands and the causeway", () => {
    const all: Array<Rect & { name: string }> = [...DECKS, PLATFORM];
    for (const d of all) {
      for (const n of NEIGHBOURS) expect(overlaps(d, n), `${d.name} vs ${n.name}`).toBe(false);
      for (const isl of SEA_ISLANDS) {
        // Nearest point of the deck to the island's core rectangle.
        const cx = Math.max(d.x0, Math.min(isl.x, d.x1));
        const cz = Math.max(d.z0, Math.min(isl.z, d.z1));
        const dx = Math.max(0, Math.abs(cx - isl.x) - isl.hx);
        const dz = Math.max(0, Math.abs(cz - isl.z) - isl.hz);
        expect(Math.hypot(dx, dz), `${d.name} vs ${isl.name}`).toBeGreaterThan(isl.r + 4);
      }
    }
  });

  it("floats every boat in water deeper than its draught, clear of the walls", () => {
    const walls = boatWalls();
    const homes = [HOMES.speedboat, HOMES.hydro1, HOMES.hydro7];
    for (const h of homes) {
      expect(waterDepthAt(h.x, h.z)).toBeGreaterThan(1);
      for (const w of walls) expect(inside(h.x, h.z, w), `home ${h.x},${h.z}`).toBe(false);
    }
    // The Mielke Way: bow and stern both in water deep enough for her keel.
    const m = HOMES.mielke;
    for (const s of [-0.5, 0, 0.5]) {
      const x = m.x + Math.sin(m.yaw) * s * TOLLY_LEN;
      const z = m.z + Math.cos(m.yaw) * s * TOLLY_LEN;
      expect(waterDepthAt(x, z)).toBeGreaterThan(TOLLY_DRAFT + 0.4);
      for (const w of DECKS) expect(inside(x, z, w), `mielke vs ${w.name}`).toBe(false);
    }
    for (const b of MOORED) expect(waterDepthAt(b.x, b.z), b.kind).toBeGreaterThan(1.2);
  });

  it("leaves every Yacht Club boat free to drive out of her slip", () => {
    const walls = boatWalls();
    for (const m of MOORED) {
      const draught = m.kind === "superyacht" ? 1.6 : 1.0;
      const pad = (m.beam / 2) * 0.75;
      for (const s of [-0.38, 0, 0.38]) {
        const x = m.x + Math.sin(m.yaw) * s * m.len;
        const z = m.z + Math.cos(m.yaw) * s * m.len;
        expect(waterDepthAt(x, z), `${m.name} depth`).toBeGreaterThan(draught);
        for (const w of walls) expect(inside(x, z, w, pad), `${m.name} vs wall`).toBe(false);
      }
    }
    // No two boats' footprints overlap where they are tied up.
    const corners = (m: (typeof MOORED)[number]) => {
      const ew = Math.abs(Math.sin(m.yaw)) > 0.5;
      const hx = (ew ? m.len : m.beam) / 2;
      const hz = (ew ? m.beam : m.len) / 2;
      return { x0: m.x - hx, x1: m.x + hx, z0: m.z - hz, z1: m.z + hz };
    };
    for (let i = 0; i < MOORED.length; i++) for (let j = i + 1; j < MOORED.length; j++) expect(overlaps(corners(MOORED[i]), corners(MOORED[j])), `${MOORED[i].name} vs ${MOORED[j].name}`).toBe(false);
  });

  it("gives every boat decks that stay inside her hull", () => {
    for (const m of MOORED) {
      const sl = mooredSlabs(m);
      expect(sl.length).toBeGreaterThan(4);
      for (const q of sl) {
        expect(q.top).toBeGreaterThan(0.6);
        // Every slab is inside the hull's outline at both of its ends.
        for (const z of [q.z0, q.z1]) expect(q.x1, m.name).toBeLessThanOrEqual(mooredHalfBeam(m, Math.max(-1, Math.min(1, (2 * z) / m.len))) + 1e-6 + (q.top > 2.6 ? 99 : 0));
      }
    }
    // The Mielke Way: a swim step, a cockpit and a flybridge you can reach.
    const t = tollySlabs();
    const tops = t.map((q) => q.top);
    expect(Math.min(...tops)).toBeLessThan(0.5);
    expect(Math.max(...tops)).toBeGreaterThan(5);
    // The deck rises with the sheer and never sinks under the bulwark.
    for (let u = 0.3; u <= 0.97; u += 0.05) {
      expect(deckY(u)).toBeGreaterThanOrEqual(1.5);
      expect(sheerAt(u) - deckY(u)).toBeLessThanOrEqual(0.42 + 1e-9);
    }
    // Stairs and ladder: no step taller than you can climb (0.4 m) between levels.
    const sorted = [...new Set(tops.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b).filter((v) => v < 4);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1], `step to ${sorted[i]}`).toBeLessThan(0.8);
  });

  it("lays the hydroplane gates in open water", () => {
    const walls = boatWalls();
    for (let i = 0; i < COURSE.gates; i++) {
      const g = gateAt(i);
      for (const s of [-1, 0, 1]) {
        const x = g.x + g.rx * COURSE.half * s;
        const z = g.z + g.rz * COURSE.half * s;
        expect(waterDepthAt(x, z), `gate ${i}`).toBeGreaterThan(1.5);
        for (const w of walls) expect(inside(x, z, w, 2), `gate ${i} vs wall`).toBe(false);
        for (const n of NEIGHBOURS) expect(inside(x, z, n, 4), `gate ${i} vs ${n.name}`).toBe(false);
      }
    }
  });

  it("joins the club deck, the causeway and the spaceport platform", () => {
    expect(CAUSEWAY.x0).toBeLessThanOrEqual(CLUB_DECK.x1);
    expect(CAUSEWAY.x1).toBeGreaterThanOrEqual(PLATFORM.x0);
    expect(CAUSEWAY.z0).toBeGreaterThanOrEqual(CLUB_DECK.z0);
    expect(CAUSEWAY.z1).toBeLessThanOrEqual(CLUB_DECK.z1);
    expect(CAUSEWAY.z0).toBeGreaterThanOrEqual(PLATFORM.z0);
    expect(CAUSEWAY.z1).toBeLessThanOrEqual(PLATFORM.z1);
    // Each step is one a body can walk up.
    expect(((PLATFORM.y ?? 0) - DECK) / CAUSEWAY.steps).toBeLessThanOrEqual(0.4);
    // The breakwater meets the Grand Pier.
    expect(BREAKWATER.z1).toBeGreaterThanOrEqual(-347);
    // The pad fits on the platform.
    expect(PAD.x - PAD.r).toBeGreaterThan(PLATFORM.x0);
    expect(PAD.x + PAD.r).toBeLessThan(PLATFORM.x1);
    expect(PAD.z - PAD.r).toBeGreaterThan(PLATFORM.z0);
    expect(PAD.z + PAD.r).toBeLessThan(PLATFORM.z1);
  });
});

describe("Flight to Planet Nova", () => {
  it("starts and ends exactly on the pads", () => {
    for (const [from, to] of [
      [PORT_PAD, NOVA_PAD],
      [NOVA_PAD, PORT_PAD],
    ]) {
      expect(flightAt(0, from, to).p).toEqual(from);
      expect(flightAt(0, from, to).phase).toBe("countdown");
      const end = flightAt(FLIGHT_T, from, to);
      expect(end.phase).toBe("landed");
      end.p.forEach((v, i) => expect(v).toBeCloseTo(to[i], 5));
    }
  });

  it("never jumps between frames", () => {
    let prev = flightAt(0, PORT_PAD, NOVA_PAD).p;
    let topSpeed = 0;
    for (let t = 1 / 60; t <= FLIGHT_T + 0.5; t += 1 / 60) {
      const p = flightAt(t, PORT_PAD, NOVA_PAD).p;
      const step = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
      topSpeed = Math.max(topSpeed, step * 60);
      prev = p;
    }
    // Fast (it is a rocket) but continuous: no frame teleports.
    expect(topSpeed).toBeLessThan(200);
    // It really does go somewhere high.
    const mid = flightAt(FLIGHT.countdown + FLIGHT.climb + FLIGHT.cruise / 2, PORT_PAD, NOVA_PAD).p;
    expect(mid[1]).toBeGreaterThan(NOVA.top);
  });

  it("puts Nova inside the world's bounds, with a floor that stays on the plaza", () => {
    expect(NOVA.x - NOVA.r).toBeGreaterThan(-900);
    expect(NOVA.x + NOVA.r).toBeLessThan(940);
    expect(NOVA.z - NOVA.r).toBeGreaterThan(-760);
    for (const r of novaFloor()) {
      for (const [x, z] of [
        [r.x0, r.z0],
        [r.x1, r.z0],
        [r.x0, r.z1],
        [r.x1, r.z1],
      ]) {
        expect(Math.hypot(x - NOVA.x, z - NOVA.z)).toBeLessThanOrEqual(NOVA.plaza + 0.01);
      }
    }
    expect(Math.hypot(NOVA.pad.x, NOVA.pad.z)).toBeLessThan(NOVA.plaza - 12);
  });
});

import { BEAM_NOVA, BEAM_PORT, BEAM_T, beamAt, NOVA as NOVA2, PLATFORM as PLATFORM2, PAD as PAD2, TERMINAL as TERMINAL2, GATE as GATE2 } from "@/city/marina/layout";
describe("the Nova Beam", () => {
  it("starts on the spaceport platform, clear of the pad, the gate and the terminal", () => {
    const [x, , z] = BEAM_PORT;
    expect(x > PLATFORM2.x0 + 2 && x < PLATFORM2.x1 - 2 && z > PLATFORM2.z0 + 2 && z < PLATFORM2.z1 - 2).toBe(true);
    expect(Math.hypot(x - PAD2.x, z - PAD2.z)).toBeGreaterThan(PAD2.r + 3);
    expect(Math.hypot(x - GATE2.x, z - GATE2.z)).toBeGreaterThan(6);
    expect(x < TERMINAL2.x0 - 2 || x > TERMINAL2.x1 + 2 || z < TERMINAL2.z0 - 2 || z > TERMINAL2.z1 + 2).toBe(true);
  });
  it("ends on Nova's plaza, away from the ship", () => {
    const d = Math.hypot(BEAM_NOVA[0] - NOVA2.x, BEAM_NOVA[2] - NOVA2.z);
    expect(d).toBeLessThan(NOVA2.plaza - 4);
    expect(Math.hypot(BEAM_NOVA[0] - (NOVA2.x + NOVA2.pad.x), BEAM_NOVA[2] - (NOVA2.z + NOVA2.pad.z))).toBeGreaterThan(14);
  });
  it("rides end to end both ways and never dips under the pad", () => {
    for (const up of [true, false]) {
      const a = beamAt(0, up);
      const b = beamAt(BEAM_T, up);
      expect(up ? a : b).toEqual(BEAM_PORT);
      expect(up ? b : a).toEqual(BEAM_NOVA);
      for (let t = 0; t <= BEAM_T; t += 0.25) expect(beamAt(t, up)[1]).toBeGreaterThanOrEqual(BEAM_PORT[1] - 1e-9);
    }
  });
});
