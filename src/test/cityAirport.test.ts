import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  bankAt,
  boardRows,
  captainLine,
  CIRCUIT_S,
  circuitAt,
  DECK_LANE,
  DESTINATIONS,
  GY,
  ISLE,
  phaseAt,
  planeAt,
  planFlight,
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
  "vvs-daybreak": [219, 16, 782],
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

  it("flies the carrier shuttle smoothly, landing on the runway and on the carrier", () => {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const f = new THREE.Vector3();
    circuitAt(0, a, f);
    let landed = false;
    let trapped = false;
    for (let t = 0.05; t < CIRCUIT_S + 0.1; t += 0.05) {
      circuitAt(t, b, f);
      expect(Number.isFinite(b.x + b.y + b.z), `t=${t}`).toBe(true);
      expect(a.distanceTo(b), `t=${t}`).toBeLessThan(8);
      expect(Math.abs(f.length() - 1), `t=${t}`).toBeLessThan(1e-3);
      if (b.y < GY + 0.1 && Math.abs(b.z - (RUNWAY.z0 + RUNWAY.z1) / 2) < 100) landed = true;
      if (b.y < DECK_LANE.top + 0.1 && Math.abs(b.x - DECK_LANE.land) < 6 && b.z > DECK_LANE.bow && b.z < DECK_LANE.stern) trapped = true;
      // Never underwater or into the city's towers while airborne.
      expect(b.y).toBeGreaterThan(DECK_LANE.top - 0.01);
      a.copy(b);
    }
    expect(landed).toBe(true);
    expect(trapped).toBe(true);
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
