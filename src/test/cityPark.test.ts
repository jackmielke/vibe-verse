import { describe, expect, it } from "vitest";
import {
  BRIDGE_GAP,
  DROP,
  DROP_T,
  GATE,
  GY,
  ISLE,
  PARK_AT,
  STATION,
  SWING,
  SWING_T,
  WALK,
  WALK_Z1,
  dropBoarding,
  dropHeight,
  onIsland,
  rimDist,
  swingState,
} from "@/city/park/layout";
import { buildTrack, headIndex, lapClock, poseAt, type Pose } from "@/city/park/track";
import { SEA_ISLANDS } from "@/city/ocean";
import { BRIDGE, bridgeDeckAt } from "@/city/wilds/layout";
import { CIRCUS_AT, CIRCUS_R } from "@/city/circus/layout";

const [OX, OZ] = PARK_AT;

describe("Vibe Park island", () => {
  it("is one SEA_ISLANDS shoal that matches the layout", () => {
    const me = SEA_ISLANDS.filter((i) => i.name === "Vibe Park");
    expect(me).toHaveLength(1);
    expect(me[0]).toMatchObject({ x: OX, z: OZ, hx: ISLE.hx, hz: ISLE.hz, r: ISLE.r });
  });

  it("stays clear of every other island, the Circus and the Wilds Bridge", () => {
    for (const o of SEA_ISLANDS) {
      if (o.name === "Vibe Park") continue;
      // Nearest point of the other rounded rect to our centre, then our rim distance there.
      const qx = Math.max(Math.abs(OX - o.x) - o.hx, 0);
      const qz = Math.max(Math.abs(OZ - o.z) - o.hz, 0);
      const d = Math.hypot(qx, qz) - o.r;
      // Our far rim is at most hx + r away; demand a channel of 12 m between them.
      let gap = Infinity;
      for (let a = 0; a < Math.PI * 2; a += 0.02) {
        const ox = o.x + Math.cos(a) * (o.hx + o.r);
        const oz = o.z + Math.sin(a) * (o.hz + o.r);
        gap = Math.min(gap, rimDist(ox - OX, oz - OZ));
      }
      expect(gap, o.name).toBeGreaterThan(12);
      expect(d).toBeGreaterThan(0);
    }
    expect(rimDist(CIRCUS_AT[0] - OX, CIRCUS_AT[1] + CIRCUS_R - OZ)).toBeGreaterThan(30);
    // The bridge's south kerb is well north of the island.
    expect(OZ - ISLE.hz - ISLE.r).toBeGreaterThan(BRIDGE.z + BRIDGE.half + 30);
  });

  it("is reached by a boardwalk that meets the bridge at the lawn's height", () => {
    expect(WALK.x).toBeGreaterThan(BRIDGE.x0);
    const deck = bridgeDeckAt(WALK.x, BRIDGE.z + BRIDGE.half - 0.5)!;
    expect(Math.abs(deck - GY)).toBeLessThan(0.4);
    expect(BRIDGE_GAP.x0).toBeLessThan(WALK.x - WALK.half);
    expect(BRIDGE_GAP.x1).toBeGreaterThan(WALK.x + WALK.half);
    // It lands on the lawn, under the gate.
    expect(onIsland(WALK.x - OX, WALK_Z1 - OZ - 0.5)).toBe(true);
    expect(onIsland(WALK.x - OX, WALK_Z1 - OZ - 4)).toBe(false);
    expect(onIsland(GATE.x, GATE.z, 1)).toBe(true);
  });
});

describe("Hypernova", () => {
  const tr = buildTrack();
  const pose: Pose = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, ux: 0, uy: 1, uz: 0 };

  it("is a big coaster: a 50 m+ crest, a loop, a roll, about a minute a lap", () => {
    expect(tr.hMax - GY).toBeGreaterThan(50);
    expect(tr.length).toBeGreaterThan(600);
    expect(tr.loop[1] - tr.loop[0]).toBeGreaterThan(50);
    expect(tr.roll[1] - tr.roll[0]).toBeGreaterThan(20);
    expect(tr.lapTime).toBeGreaterThan(55);
    expect(tr.lapTime).toBeLessThan(95);
  });

  it("never stalls, never goes absurdly fast, and stops in the station", () => {
    let vmax = 0;
    for (let i = 1; i < tr.n - 4; i++) {
      expect(tr.v[i]).toBeGreaterThan(0.7);
      vmax = Math.max(vmax, tr.v[i]);
    }
    expect(vmax).toBeLessThan(34);
    expect(vmax).toBeGreaterThan(25);
    expect(tr.v[0]).toBeLessThan(1);
    // Sample 0 is in the station.
    poseAt(tr, 0, pose);
    expect(Math.abs(pose.z - OZ - STATION.z)).toBeLessThan(0.6);
    expect(pose.x - OX).toBeGreaterThan(STATION.x0);
    expect(pose.x - OX).toBeLessThan(STATION.x1);
  });

  it("stays over the island, above the lawn, with a smooth frame", () => {
    for (let i = 0; i < tr.n; i++) {
      poseAt(tr, i, pose);
      expect(rimDist(pose.x - OX, pose.z - OZ)).toBeLessThan(-1);
      // The rails (a heart's height under the heartline) clear the lawn.
      const railY = pose.y - pose.uy * 1.05;
      expect(railY).toBeGreaterThan(GY + 0.2);
      // The car's up is a unit vector square to the track.
      expect(Math.abs(pose.ux * pose.tx + pose.uy * pose.ty + pose.uz * pose.tz)).toBeLessThan(1e-3);
      // Neighbouring samples never flip the car.
      const j = (i + 1) % tr.n;
      const dot = tr.up[i * 3] * tr.up[j * 3] + tr.up[i * 3 + 1] * tr.up[j * 3 + 1] + tr.up[i * 3 + 2] * tr.up[j * 3 + 2];
      expect(dot).toBeGreaterThan(0.9);
    }
  });

  it("goes upside down at the top of the loop and in the roll, and is upright in the station", () => {
    const minUp = (a: number, b: number) => {
      let m = 1;
      for (let i = a; i <= b; i++) m = Math.min(m, tr.up[i * 3 + 1]);
      return m;
    };
    expect(minUp(tr.loop[0], tr.loop[1])).toBeLessThan(-0.95);
    expect(minUp(tr.roll[0], tr.roll[1])).toBeLessThan(-0.95);
    expect(tr.up[1]).toBeGreaterThan(0.99);
  });

  it("runs on the wall clock: in the station for the dwell, then away", () => {
    expect(headIndex(tr, 1)).toBe(0);
    expect(headIndex(tr, tr.lapTime - 0.01)).toBeGreaterThan(tr.n - 3);
    const { lap, tau } = lapClock(tr, tr.lapTime * 1000 + 5);
    expect(lap).toBe(1000);
    expect(tau).toBeCloseTo(5, 5);
    let prev = 0;
    for (let t = 0; t < tr.lapTime; t += 0.5) {
      const h = headIndex(tr, t);
      expect(h).toBeGreaterThanOrEqual(prev);
      prev = h;
    }
  });
});

describe("Sky Drop and Star Swing", () => {
  it("climbs, holds, falls and brakes without going through the floor", () => {
    let top = 0;
    let prev = dropHeight(0);
    for (let t = 0; t < DROP_T.cycle; t += 0.02) {
      const h = dropHeight(t);
      expect(h).toBeGreaterThanOrEqual(DROP.seatY - 1e-6);
      expect(h).toBeLessThan(DROP.top);
      // No teleports: 40 m/s at most.
      expect(Math.abs(h - prev)).toBeLessThan(40 * 0.02 + 1e-6);
      prev = h;
      top = Math.max(top, h);
    }
    expect(top).toBeGreaterThan(55);
    expect(Math.abs(dropHeight(DROP_T.cycle - 0.01) - DROP.seatY)).toBeLessThan(0.05);
    expect(dropBoarding(1)).toBe(true);
    expect(dropBoarding(DROP_T.board + 5)).toBe(false);
  });

  it("swings out when it spins and hangs straight when it loads", () => {
    const rest = swingState(1);
    expect(rest.boarding).toBe(true);
    expect(rest.theta).toBeCloseTo(0, 5);
    const full = swingState(SWING_T.board + SWING_T.up + 5);
    expect(full.theta).toBeGreaterThan(0.6);
    expect(full.theta).toBeLessThan(1.2);
    expect(full.crownY).toBeCloseTo(SWING.high, 5);
    // The chairs at full swing stay inside the ride's paved circle.
    const reach = SWING.crownR + SWING.chain * Math.sin(full.theta);
    expect(reach).toBeLessThan(SWING.crownR + SWING.chain + 4);
    expect(onIsland(SWING.x, SWING.z, reach + 2)).toBe(true);
    expect(onIsland(DROP.x, DROP.z, DROP.r + 6)).toBe(true);
  });
});
