import { describe, expect, it } from "vitest";
import {
  BAOBAB, CAUSE_Z, GOLDEN_SPOTS, GOLDEN_WINDOW, HERDS, HUT, KOPJE, LION_FENCE, POND, TOWER, ZOO_R,
  capPay, emptyLog, goldenAt, inEllipse, parseLog, track,
} from "@/city/zoo/layout";
import { clearance, BLUE_ROUTE, SHARK_ROUTE } from "@/city/sealife/waters";
import { routeCurve } from "@/city/sealife/route";

describe("Vibe Safari layout", () => {
  const c = track();
  const pts = Array.from({ length: 500 }, (_, i) => c.at(i / 500));

  it("keeps the jeep road on the island and off the water, the rock, the tower and the hut", () => {
    for (const [x, z] of pts) {
      expect(Math.hypot(x, z)).toBeLessThan(ZOO_R - 6);
      expect(inEllipse(x, z, POND, 4)).toBe(false);
      expect(Math.hypot(x - KOPJE.x, z - KOPJE.z)).toBeGreaterThan(KOPJE.r + 6);
      const inFence = x > LION_FENCE.x0 - 2.5 && x < LION_FENCE.x1 + 2.5 && z > LION_FENCE.z0 - 2.5 && z < LION_FENCE.z1 + 2.5;
      expect(inFence).toBe(false);
      expect(Math.abs(x - TOWER.x) < TOWER.hw + 3 && Math.abs(z - TOWER.z) < TOWER.hd + 3).toBe(false);
      expect(Math.hypot(x - HUT.x, z - HUT.z)).toBeGreaterThan(6);
      expect(Math.hypot(x - BAOBAB.x, z - BAOBAB.z)).toBeGreaterThan(4.5);
    }
    expect(c.length).toBeGreaterThan(300);
  });

  it("keeps every herd's range on the island, and land animals out of the waterhole", () => {
    for (const h of HERDS) {
      const r = h.range;
      expect(Math.hypot(Math.abs(r.x) + r.rx, Math.abs(r.z) + r.rz)).toBeLessThan(ZOO_R);
      if (h.species === "hippo" || h.species === "flamingo") {
        for (let a = 0; a < Math.PI * 2; a += 0.3) expect(inEllipse(r.x + Math.cos(a) * r.rx, r.z + Math.sin(a) * r.rz, POND)).toBe(true);
      } else if (h.species !== "lion") {
        expect(inEllipse(r.x, r.z, POND, 1)).toBe(false);
      }
    }
  });

  it("puts the Golden Giraffe's corners on the island, clear of the road and the fences", () => {
    for (const s of GOLDEN_SPOTS) {
      expect(Math.hypot(s.x, s.z)).toBeLessThan(ZOO_R - 3);
      expect(inEllipse(s.x, s.z, POND, 2)).toBe(false);
      const inFence = s.x > LION_FENCE.x0 - 2 && s.x < LION_FENCE.x1 + 2 && s.z > LION_FENCE.z0 - 2 && s.z < LION_FENCE.z1 + 2;
      expect(inFence).toBe(false);
      const road = Math.min(...pts.map(([x, z]) => Math.hypot(x - s.x, z - s.z)));
      expect(road).toBeGreaterThan(4);
    }
    expect(Math.abs(CAUSE_Z)).toBeLessThan(ZOO_R);
  });

  it("agrees on the Golden Giraffe for everybody, out about a third of the time, never the same corner twice running", () => {
    let out = 0;
    const N = 3000;
    for (let w = 0; w < N; w++) {
      const t = w * GOLDEN_WINDOW + 7;
      const a = goldenAt(t);
      expect(goldenAt(t + 300)).toEqual({ ...a, left: a.left - 300 });
      if (a.out) out++;
      expect(goldenAt(t + GOLDEN_WINDOW).spot).not.toBe(a.spot);
    }
    expect(out / N).toBeGreaterThan(0.25);
    expect(out / N).toBeLessThan(0.42);
    expect(goldenAt(12345, true).out).toBe(true);
  });

  it("caps a day's safari pay and survives a corrupt log", () => {
    const log = emptyLog();
    expect(capPay(log, 100, "d1")).toBe(100);
    expect(capPay(log, 250, "d1")).toBe(200);
    expect(capPay(log, 10, "d1")).toBe(0);
    expect(capPay(log, 10, "d2")).toBe(10);
    expect(parseLog("{nope").seen).toEqual([]);
    expect(parseLog(JSON.stringify({ seen: ["zebra", "dragon"], golden: 2 })).seen).toEqual(["zebra"]);
  });

  it("keeps the whales off the new island", () => {
    for (const r of [BLUE_ROUTE, SHARK_ROUTE]) {
      const cv = routeCurve(r);
      for (let i = 0; i < 2000; i++) {
        const [x, z] = cv.at(i / 2000);
        expect(clearance(x, z)).toBeGreaterThan(-1e9);
        expect(Math.hypot(x - 300, z + 160)).toBeGreaterThan(95);
      }
    }
  });
});
