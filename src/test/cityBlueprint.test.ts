import { describe, expect, it } from "vitest";
import * as L from "@/city/blueprint/layout";
import { NO_FLY } from "@/city/airport/airspace";

/** Walk like the city walks: 0.2 m at a time, blocked is a wall, else stand on the floor. */
function walk(from: L.V3, to: Array<[number, number]>): { ok: boolean; at: L.V3 } {
  let [x, y, z] = from;
  for (const [tx, tz] of to) {
    for (let i = 0; i < 4000; i++) {
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
      if (d < 0.25) break;
      const nx = x + (dx / d) * 0.2, nz = z + (dz / d) * 0.2;
      if (L.blockedAt(nx, nz, y)) return { ok: false, at: [x, y, z] };
      x = nx;
      z = nz;
      const f = L.supportAt(x, z, y + 0.42);
      if (f === null || y - f > 0.5) return { ok: false, at: [x, y, z] };
      y = f;
    }
  }
  return { ok: true, at: [x, y, z] };
}
const up = (i: number, a: number, b: number, d = 9): Array<[number, number]> =>
  Array.from({ length: 61 }, (_, k) => {
    const p = L.spot(i, a + ((b - a) * k) / 60, d);
    return [p[0], p[2]];
  });

describe("Planet Blueprint", () => {
  it("climbs every canyon from the prow to the garden on foot", () => {
    for (let i = 0; i < 3; i++) {
      const r = walk(L.spot(i, 0.04, 9), up(i, 0.04, L.GATE_S));
      expect(r, `canyon ${i}`).toMatchObject({ ok: true });
      expect(r.at[1]).toBeCloseTo(L.Y1, 1);
      const g = walk(r.at, [[...L.polar(L.thetaAt(i, L.GATE_S), 20, 0)].filter((_, k) => k !== 1) as [number, number]]);
      expect(g, `gate ${i}`).toMatchObject({ ok: true });
      expect(L.zoneAt(...g.at)).toBe("crown");
    }
  });

  it("joins the round door, the Filing Room and all three landings", () => {
    const xz = (p: L.V3): [number, number] => [p[0], p[2]];
    const inside = walk(L.DOCK_SPOT, [xz(L.polar(L.DOOR_THETA, 20, 0))]);
    expect(inside).toMatchObject({ ok: true });
    for (let i = 0; i < 3; i++) {
      const t = L.corridorTheta(i);
      const r = walk(L.polar(t, 20, L.YT), [xz(L.polar(t, L.rhoIn(0.5) + 9, 0))]);
      expect(r, `landing ${i}`).toMatchObject({ ok: true });
      expect(L.zoneAt(...r.at)).toBe(`canyon${i}`);
    }
  });

  it("puts every owner, drawer and stop somewhere you can stand", () => {
    const spots: Record<string, L.V3> = { prow: L.PROW, dock: L.DOCK_SPOT, quill: L.QUILL, last: L.LAST_DRAWER, root: L.ROOT_LIFT, top: L.ROOT_TOP, slide: L.SLIDE_TOP };
    L.BUILDS.forEach((b) => (spots[b.owner] = L.ownerSpot(b)));
    L.DRAWERS.forEach((d, i) => (spots[`drawer ${i}`] = d));
    for (const [name, p] of Object.entries(spots)) {
      expect(L.blockedAt(p[0], p[2], p[1]), name).toBe(false);
      expect(L.supportAt(p[0], p[2], p[1] + 0.1), name).toBeCloseTo(p[1], 1);
    }
    for (const b of L.BUILDS) for (const l of [...b.lines, b.thanks, b.got, b.stamp]) expect(l).not.toMatch(/[—–]/);
  });

  it("leaves room between the canyons for the round door", () => {
    const s = 0.15;
    const above = L.sAt(1, L.thetaAt(0, s)) ?? L.sAt(2, L.thetaAt(0, s))!;
    const lo = L.yLine(s) + L.openH(s), hi = L.yLine(above);
    expect(lo).toBeLessThan(L.TUNNEL.y - L.TUNNEL.r);
    expect(hi).toBeGreaterThan(L.TUNNEL.y + L.TUNNEL.r);
  });

  it("is solid from outside, hollow where it should be", () => {
    expect(L.blockedAt(0, 0, -40)).toBe(true);
    expect(L.supportAt(60, 0, 200)).not.toBeNull();
    expect(L.solidAt(...L.polar(L.thetaAt(0, 0.4), 40, L.yLine(0.4) + 2))).toBe(true);
    expect(L.supportAt(200, 0, 50)).toBeNull();
    // The garden is open to the sky.
    expect(L.airAt(20, 0).some(([a, b]) => a === L.Y1 && b > 1e8)).toBe(true);
  });

  it("carries you up the vine, round the root and home from a jet without touching anything", () => {
    const local = (w: L.V3): L.V3 => [w[0] - L.CENTER[0], w[1] - L.CENTER[1], w[2] - L.CENTER[2]];
    for (const from of [L.PIER_KNOT, L.RAFT]) {
      expect(L.vineAt(0, true, from)).toEqual(from);
      for (let t = 0; t < L.VINE_T; t += 0.1) expect(L.solidAt(...((p) => [p[0], p[1] + 0.1, p[2]] as L.V3)(local(L.vineAt(t, true, from)))), `vine ${t.toFixed(1)}`).toBe(false);
    }
    for (let t = 0; t <= L.ROOT_T; t += 0.05) expect(L.solidAt(...((p) => [p[0], p[1] + 0.3, p[2]] as L.V3)(L.rootAt(t, true))), `root ${t}`).toBe(false);
    for (const from of [[0, 95, 0], [-95, 0, 0], [10, -94, 5], [0, 10, 95]] as L.V3[]) for (let u = 0; u <= 1; u += 0.01) expect(L.solidAt(...((p) => [p[0], p[1] + 0.1, p[2]] as L.V3)(L.dockPath(from, u))), `dock ${from} ${u}`).toBe(false);
  });

  it("slides down the Pour, off the end and into the sea", () => {
    let last = L.slideAt(0);
    for (let t = 0; t <= L.SLIDE_T + L.FLY_T; t += 0.05) {
      const p = L.slideAt(t);
      expect(Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]), `t ${t}`).toBeLessThan(2.4);
      expect(L.solidAt(p[0], p[1] + 0.8, p[2]), `t ${t.toFixed(2)}`).toBe(false);
      last = p;
    }
    expect(L.SPLASH[1] + L.CENTER[1]).toBeCloseTo(0, 1);
    expect(Math.hypot(L.SPLASH[0], L.SPLASH[2])).toBeGreaterThan(L.R);
    for (const l of L.LOTUS) expect(Math.abs(l.side)).toBeLessThan(L.STEER);
  });

  it("leaves the water at every drop, and can be got on anywhere along it", () => {
    expect(L.SLIDE_T).toBeGreaterThan(14);
    expect(L.SLIDE_T).toBeLessThan(21);
    expect(L.RIDE_SPLASHES.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...L.RIDE.map((r) => r.up))).toBeGreaterThan(1.5);
    expect(Math.max(...L.RIDE.map((r) => r.up))).toBeLessThan(4);
    for (let s = 0.12; s < 0.925; s += 0.02) {
      const p = L.spot(L.POUR, s, L.CHANNEL_MID), k = L.slideFrom(...p);
      expect(k, `s ${s.toFixed(2)}`).not.toBeNull();
      const on = L.slideOn(L.rideAt(L.rideTime(k!)).k);
      expect(Math.hypot(on[0] - p[0], on[2] - p[2]), `s ${s.toFixed(2)}`).toBeLessThan(2.2);
    }
    // Not from the houses, the far lawn or another canyon.
    for (const p of [L.spot(L.POUR, 0.5, 5), L.spot(L.POUR, 0.4, 20), L.spot(0, 0.4, 12.8)]) expect(L.slideFrom(...p)).toBeNull();
  });

  it("keeps clear of the rest of the sky", () => {
    for (const v of NO_FLY) {
      if (v.name === "Planet Blueprint" || v.y1 < L.CENTER[1] - L.R) continue;
      const dx = Math.max(0, Math.abs(v.x - L.CENTER[0]) - (v.hx ?? 0)), dz = Math.max(0, Math.abs(v.z - L.CENTER[2]) - (v.hz ?? 0));
      expect(Math.hypot(dx, dz) - (v.r ?? 0), v.name).toBeGreaterThan(L.R + 20);
    }
    // The Ballpark (-420, 330), radius 72.
    expect(Math.hypot(L.CENTER[0] + 420, L.CENTER[2] - 330)).toBeGreaterThan(L.R + 72 + 30);
  });

  it("knows where you are everywhere indoors, so no room is hidden while you stand in it", () => {
    const lost: string[] = [];
    for (let x = -60; x <= 60; x += 1.7) for (let z = -60; z <= 60; z += 1.7) for (const [a, b] of L.airAt(x, z)) {
      if (a < -1e8) continue;
      for (let y = a + 0.1; y < Math.min(b, 56) - 1.8; y += 1.5) if (Math.hypot(x, y, z) < L.R - 1 && L.zoneAt(x, y, z) === null) lost.push([x, y, z].map((v) => v.toFixed(1)).join(" "));
    }
    expect(lost).toEqual([]);
  });

  it("draws the garden and the hall for an eye in front of their doorways", () => {
    for (let i = 0; i < 3; i++) for (const [room, s] of [["garden", L.GATE_S], ["hall", 0.5]] as const) for (const d of [0, 7, 30, 90]) {
      const t = L.thetaAt(i, s);
      expect(L.doorwayInView(room, ...L.polar(t, L.rhoIn(s) + d, L.yLine(s) + 2))).toBe(true);
    }
    expect(L.doorwayInView("garden", 0, 300, 0)).toBe(false);
  });

  it("survives a bad save", () => {
    expect(L.parseSave(null)).toEqual({ home: [], last: false, best: 0, paid: [] });
    expect(L.parseSave('{"home":["birds","birds","nope"],"last":true,"best":99}')).toEqual({ home: ["birds"], last: false, best: 0, paid: [] });
    expect(L.parseSave("null").home).toEqual([]);
  });
});
