import { describe, expect, it } from "vitest";
import {
  AIR_BOOST_TOP,
  DRIVE_TOP,
  FOLD_S,
  idleInput,
  parked,
  stepRoadster,
  WATER_CUSHION,
  type RoadsterInput,
  type RoadsterState,
  type RoadsterWorld,
  type StepEvent,
} from "@/city/roadster/physics";
import { courierRoute, PAD, PAY, payToday, SKYPORT, SKYPORT_RESERVE, SKYWAY, TURNTABLE } from "@/city/roadster/layout";

/** Flat ground, one wall at x = 50 (from z -100 to 100, 30 m tall), water past z = 300. */
const flat: RoadsterWorld = {
  floor: (x, z) => (z > 300 ? -3 : 0),
  blocked: (x, z, y) => x > 50 && x < 60 && Math.abs(z) < 100 && y < 30,
  wet: (x, z) => z > 300,
};

function run(s: RoadsterState, input: Partial<RoadsterInput>, seconds: number, world = flat): StepEvent[] {
  const ev: StepEvent[] = [];
  const full = { ...idleInput(), ...input };
  for (let i = 0; i < Math.round(seconds * 60); i++) ev.push(...stepRoadster(s, full, world, 1 / 60));
  return ev;
}

describe("Volt Roadster physics", () => {
  it("is quick off the line and tops out", () => {
    // Facing -x (yaw +90 degrees), away from the wall.
    const s = parked(0, 0, 0, Math.PI / 2);
    run(s, { throttle: 1 }, 1.9);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeGreaterThan(24); // about 60 mph in under 2 s
    run(s, { throttle: 1 }, 20);
    const v = Math.hypot(s.vel.x, s.vel.z);
    expect(v).toBeLessThanOrEqual(DRIVE_TOP + 0.5);
    expect(v).toBeGreaterThan(DRIVE_TOP * 0.85);
    expect(s.pos.x).toBeLessThan(-300);
    expect(s.mode).toBe("drive");
  });

  it("turns, and brakes to a stop", () => {
    const s = parked(0, 0, 0, Math.PI / 2);
    run(s, { throttle: 1 }, 2);
    const yaw0 = s.yaw;
    run(s, { throttle: 0.5, steer: 1 }, 1);
    expect(s.yaw).toBeLessThan(yaw0 - 0.3); // steering right lowers the yaw
    // Holding brake goes on into reverse, so look just after the stop.
    run(s, { throttle: -1 }, 1.1);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeLessThan(3);
  });

  it("folds the wheels, lifts off, and hovers when you let go", () => {
    const s = parked(0, 0, 0, 0);
    const ev = run(s, { lift: 1 }, FOLD_S + 0.2);
    expect(ev).toContain("liftoff");
    expect(s.mode).toBe("air");
    expect(s.fold).toBe(1);
    run(s, { lift: 1 }, 2);
    const climbed = s.pos.y;
    expect(climbed).toBeGreaterThan(15);
    run(s, {}, 3);
    const y0 = s.pos.y;
    run(s, {}, 3);
    // Hands off: holds its height.
    expect(Math.abs(s.pos.y - y0)).toBeLessThan(0.5);
    expect(Math.abs(s.vel.y)).toBeLessThan(0.2);
  });

  it("flies forward, boosts faster than it drives, and slows to a hover", () => {
    const s = parked(0, 0, -200, Math.PI / 2);
    run(s, { lift: 1 }, 2);
    run(s, { throttle: 1, boost: 1 }, 12);
    const v = Math.hypot(s.vel.x, s.vel.z);
    expect(v).toBeGreaterThan(DRIVE_TOP);
    expect(v).toBeLessThanOrEqual(AIR_BOOST_TOP + 0.5);
    run(s, {}, 12);
    expect(Math.hypot(s.vel.x, s.vel.z)).toBeLessThan(2);
  });

  it("lands softly back onto its wheels", () => {
    const s = parked(0, 0, -200, 0);
    run(s, { lift: 1 }, 2.5);
    expect(s.pos.y).toBeGreaterThan(10);
    const ev = run(s, { sink: 1 }, 6);
    expect(ev).toContain("touchdown");
    expect(s.mode).toBe("drive");
    expect(s.pos.y).toBe(0);
    run(s, {}, 1);
    expect(s.fold).toBe(0);
  });

  it("does not fly through a wall", () => {
    const s = parked(0, 0, 0, -Math.PI / 2); // facing +x, the wall
    run(s, { lift: 1 }, 1.2);
    const ev = run(s, { throttle: 1, boost: 1 }, 6);
    expect(s.pos.x).toBeLessThan(50);
    expect(ev).toContain("bump");
  });

  it("rides a cushion of air over the water instead of sinking", () => {
    const s = parked(0, 0, 290, Math.PI); // facing +z, out to sea
    run(s, { lift: 1 }, 1.5);
    run(s, { throttle: 1, sink: 1 }, 6);
    expect(s.pos.z).toBeGreaterThan(320);
    expect(s.pos.y).toBeGreaterThanOrEqual(WATER_CUSHION - 0.01);
    expect(s.mode).not.toBe("drive");
  });

  it("glides down gently on a flat battery", () => {
    const s = parked(0, 0, -200, 0);
    run(s, { lift: 1 }, 3);
    s.battery = 0.001;
    const ev = run(s, { lift: 1 }, 20);
    expect(ev).toContain("flat");
    expect(ev).toContain("touchdown");
    expect(ev).not.toContain("bump");
    expect(s.mode).toBe("drive");
  });
});

describe("Volt Skyport layout", () => {
  const cell = (g: number) => (g - 4) * 40;
  it("sits on its reserved block", () => {
    expect(SKYPORT.x).toBe(cell(SKYPORT_RESERVE.gx));
    expect(SKYPORT.z).toBe(cell(SKYPORT_RESERVE.gz));
    for (const p of [TURNTABLE, PAD]) {
      expect(Math.abs(p.x - SKYPORT.x) + p.r).toBeLessThan(14);
      expect(Math.abs(p.z - SKYPORT.z) + p.r).toBeLessThan(14);
    }
  });

  it("keeps the Skyway over streets or high over the roofs", () => {
    for (const r of SKYWAY) {
      const onStreetX = ((r.x - 20) % 40 + 40) % 40 === 0;
      const onStreetZ = ((r.z - 20) % 40 + 40) % 40 === 0;
      expect(onStreetX || onStreetZ || r.y > 120).toBe(true);
    }
  });

  it("pays a little, a record more, and stops at the daily cap", () => {
    expect(payToday(PAY.skyway.record, 0)).toBe(PAY.skyway.record);
    expect(payToday(30, PAY.dailyCap - 10)).toBe(10);
    expect(payToday(30, PAY.dailyCap)).toBe(0);
  });

  it("picks a courier chain of rooftops near the Skyport", () => {
    const pads = Array.from({ length: 30 }, (_, i) => ({ x: -160 + (i % 6) * 60, z: -160 + Math.floor(i / 6) * 60, y: 20 + i }));
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const route = courierRoute(pads, rand, 4);
    expect(route).toHaveLength(4);
    expect(new Set(route).size).toBe(4);
    for (const p of route) expect(Math.hypot(p.x - SKYPORT.x, p.z - SKYPORT.z)).toBeLessThan(230);
  });
});
