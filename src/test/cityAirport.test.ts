import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { blockedBy, CITY_TOWERS, NO_FLY } from "@/city/airport/airspace";
import {
  bankAt,
  boardRows,
  captainLine,
  CIRCUIT_S,
  circuitAt,
  circuitBank,
  DECK_LANE,
  DESTINATIONS,
  GY,
  ISLE,
  phaseAt,
  planeAt,
  planFlight,
  planIsClear,
  RUNWAY,
  SCAN_COUNT,
  scanFor,
  T_AIR,
  T_ROLL,
} from "@/city/airport/layout";

const SPOTS: Record<string, [number, number, number]> = {
  mars: [820, 240, -640],
  moon: [360, 175, -200],
  atlantis: [236, -22, 700],
  "powder-peak": [-552, 14, -456],
  "vibe-star": [-260, 205, -240],
  "traders-galaxy": [-780, 120, 540],
  "cardboard-island": [330, 120, -30],
};

describe("Vibe Airport", () => {
  it("has a spot for every destination and sane fares", () => {
    for (const d of DESTINATIONS) {
      expect(SPOTS[d.key], d.key).toBeTruthy();
      expect(d.fare).toBeGreaterThan(0);
      expect(d.fare).toBeLessThanOrEqual(50);
      expect(d.blurb + d.arrival).not.toMatch(/—/);
    }
  });

  it("flies every route without a jump", () => {
    for (const d of DESTINATIONS) {
      const plan = planFlight(d, new THREE.Vector3(...SPOTS[d.key]));
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const f = new THREE.Vector3();
      planeAt(plan, 0, a, f);
      let maxStep = 0;
      for (let t = 0.05; t < plan.tEnd; t += 0.05) {
        planeAt(plan, t, b, f);
        expect(Number.isFinite(b.x + b.y + b.z), `${d.key} t=${t}`).toBe(true);
        expect(Math.abs(f.length() - 1)).toBeLessThan(1e-3);
        maxStep = Math.max(maxStep, a.distanceTo(b));
        a.copy(b);
        expect(Math.abs(bankAt(plan, t))).toBeLessThanOrEqual(0.6);
      }
      // 0.05 s at well under 200 m/s.
      expect(maxStep, d.key).toBeLessThan(10);
      // It ends near the destination, above it.
      planeAt(plan, plan.tFade, b, f);
      expect(b.distanceTo(plan.arrive), d.key).toBeLessThan(220);
      expect(b.y).toBeGreaterThan(plan.arrive.y);
    }
  });

  it("rolls down the runway, on the island, before it flies", () => {
    const plan = planFlight(DESTINATIONS[0], new THREE.Vector3(...SPOTS.mars));
    const p = new THREE.Vector3();
    const f = new THREE.Vector3();
    for (let t = 0; t < T_AIR; t += 0.25) {
      planeAt(plan, t, p, f);
      expect(p.x).toBeGreaterThan(ISLE.x0);
      expect(p.x).toBeLessThan(ISLE.x1);
      expect(p.z).toBeGreaterThan(ISLE.z0);
      expect(p.z).toBeLessThan(ISLE.z1);
      expect(p.y).toBeLessThan(GY + 1);
    }
    planeAt(plan, T_ROLL + 1, p, f);
    expect(Math.abs(p.x - RUNWAY.x)).toBeLessThan(0.01);
    expect(f.z).toBeLessThan(-0.9);
    expect(phaseAt(plan, T_ROLL + 1)).toBe("takeoff");
    expect(phaseAt(plan, plan.tEnd + 1)).toBe("done");
  });

  it("has a captain's line for every moment", () => {
    const plan = planFlight(DESTINATIONS[2], new THREE.Vector3(...SPOTS.atlantis));
    for (let t = 0; t < plan.tEnd; t += 1) {
      for (const cargo of [false, true]) {
        const c = captainLine(plan, t, cargo);
        expect(c.headline.length).toBeGreaterThan(0);
        expect(c.caption).not.toMatch(/—/);
      }
    }
  });

  it("never sells a ticket to the carrier", () => {
    expect(DESTINATIONS.map((d) => d.key)).not.toContain("vvs-daybreak");
  });

  it("flies every route clear of the islands, the towers and the carrier", () => {
    for (const d of DESTINATIONS) {
      const arrive = new THREE.Vector3(...SPOTS[d.key]);
      const plan = planFlight(d, arrive);
      expect(planIsClear(plan), d.key).toBe(true);
      // And the carrier, by its own numbers, whatever the list says.
      const p = new THREE.Vector3();
      const f = new THREE.Vector3();
      for (let t = T_AIR; t < plan.tFade; t += 0.1) {
        planeAt(plan, t, p, f);
        const overDeck = Math.abs(p.x - 200) < 80 && p.z > DECK_LANE.bow - 80 && p.z < DECK_LANE.stern + 80;
        expect(overDeck && p.y < 200, `${d.key} t=${t.toFixed(1)}`).toBe(false);
      }
    }
  });

  it("flies the shuttle smoothly round the sea, landing only on the sky runway", () => {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const f = new THREE.Vector3();
    circuitAt(0, a, f);
    let landed = false;
    const airspace = [...NO_FLY, CITY_TOWERS];
    for (let t = 0.05; t < CIRCUIT_S + 0.1; t += 0.05) {
      circuitAt(t, b, f);
      expect(Number.isFinite(b.x + b.y + b.z), `t=${t}`).toBe(true);
      expect(a.distanceTo(b), `t=${t}`).toBeLessThan(8);
      expect(Math.abs(f.length() - 1), `t=${t}`).toBeLessThan(1e-3);
      expect(Math.abs(circuitBank(t))).toBeLessThanOrEqual(0.5);
      if (b.y < GY + 0.1 && Math.abs(b.z - (RUNWAY.z0 + RUNWAY.z1) / 2) < 100) landed = true;
      // Never on (or anywhere near) the carrier, an island or the towers.
      expect(blockedBy(b.x, b.y, b.z, [], airspace)?.name ?? null, `t=${t.toFixed(2)}`).toBe(null);
      // Off the runway it is airborne, well above the sea.
      const onIsland = b.x > ISLE.x0 && b.x < ISLE.x1 && b.z > ISLE.z0 - 40 && b.z < ISLE.z1;
      if (!onIsland) expect(b.y, `t=${t.toFixed(2)}`).toBeGreaterThan(GY);
      a.copy(b);
    }
    expect(landed).toBe(true);
  });

  it("floats the island well above the sea", () => {
    expect(GY).toBeGreaterThan(30);
    expect(ISLE.x1 - ISLE.x0).toBeLessThan(160);
    expect(ISLE.z1 - ISLE.z0).toBeLessThan(220);
  });

  it("writes a board and finds something at security every time", () => {
    const rows = boardRows(new Date(2026, 11, 4, 9, 2).getTime());
    expect(rows).toHaveLength(8);
    expect(rows[0].status).toBe("BOARDING");
    expect(rows[0].time).toBe("09:05");
    for (let i = 0; i < SCAN_COUNT * 2; i++) {
      const s = scanFor(i, 3);
      expect(s.line.length).toBeGreaterThan(5);
      expect(s.items.length).toBeGreaterThan(0);
    }
  });
});
