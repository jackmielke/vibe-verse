import { describe, expect, it } from "vitest";
import * as L from "@/city/blueprint/layout";
import { blueprintSolid } from "@/city/blueprint/solid";
import { CollisionWorld } from "@/city/player/collision";
import { rng } from "@/city/lifestar/kit";
import { GRAVITY, JUMP_VELOCITY, MAX_FALL, MAX_RISE, PLAYER_RADIUS, RUN_SPEED, WALK_SPEED } from "@/lib/worldPhysics";

/**
 * Jack fell through the planet climbing the stairs (Dec 22 2026). This is the
 * city's on-foot frame (City.tsx: slide, gravity, ceiling, land, keep), played
 * by somebody who runs, jumps and jetpacks at random, at good and bad frame
 * rates. No frame may end inside the stone or on the far side of a floor.
 */
const THRUST = 50;
const local = (p: { x: number; y: number; z: number }): L.V3 => [p.x - L.CENTER[0], p.y - L.CENTER[1], p.z - L.CENTER[2]];
const inAir = (l: L.V3) => Math.hypot(...l) >= L.R || L.airAt(l[0], l[2]).some(([a, b]) => l[1] >= a - 0.02 && l[1] < b);

function player(at: L.V3, props: Parameters<typeof blueprintSolid>[0] = []) {
  const c = new CollisionWorld([], { radius: PLAYER_RADIUS, hollow: blueprintSolid(props) });
  const w = L.world(at);
  const pos = { x: w[0], y: w[1], z: w[2] }, vel = { x: 0, y: 0, z: 0 };
  let ground = true;
  const frame = (dt: number, ix: number, iz: number, o: { jump?: boolean; jet?: boolean; speed?: number }) => {
    const k = ground ? 1 - Math.pow(0.0001, dt) : 1 - Math.pow(0.05, dt), sp = o.speed ?? RUN_SPEED;
    vel.x += (ix * sp - vel.x) * k;
    vel.z += (iz * sp - vel.z) * k;
    vel.y -= GRAVITY * dt;
    if (o.jet) {
      vel.y += THRUST * dt;
      ground = false;
    } else if (o.jump && ground) {
      vel.y = JUMP_VELOCITY;
      ground = false;
    }
    vel.y = Math.max(-MAX_FALL, Math.min(MAX_RISE, vel.y));
    c.slide(pos, vel, pos.x + vel.x * dt, pos.z + vel.z * dt, o.jet ? undefined : { x: ix, z: iz });
    const prevY = pos.y;
    pos.y += vel.y * dt;
    if (vel.y > 0) {
      const top = c.ceilingAt(pos.x, pos.z, prevY, pos.y);
      if (top !== null) {
        pos.y = top;
        vel.y = 0;
      }
    }
    const s = c.supportAt(pos.x, pos.z, prevY + (ground && vel.y <= 0 ? 0.42 : 0.1)).height;
    if (pos.y <= s && vel.y <= 0) {
      pos.y = s;
      vel.y = 0;
      ground = true;
    } else if (ground && vel.y <= 0 && pos.y - s <= 0.42) {
      pos.y = s;
      vel.y = 0;
    } else if (pos.y > s + 0.05) ground = false;
    const kept = c.keep(pos);
    if (kept) {
      vel.x = vel.y = vel.z = 0;
      ground = true;
    }
    return kept;
  };
  return { pos, vel, frame, c };
}

describe("nobody falls through Planet Blueprint", () => {
  for (const fps of [60, 30, 20]) {
    it(`climbs every canyon at a run, hopping all the way, at ${fps} frames a second`, () => {
      for (let i = 0; i < 3; i++) for (const mode of ["run", "hop", "jet"] as const) {
        const p = player(L.spot(i, 0.04, 9));
        let s = 0.04, t = 0, low = L.Y0;
        for (; t < 90 && s < L.GATE_S - 0.01; t += 1 / fps) {
          const l = local(p.pos);
          s = L.sAt(i, Math.atan2(l[2], l[0])) ?? s;
          const a = L.spot(i, Math.min(1, s + 0.025), 9), d = Math.hypot(a[0] - l[0], a[2] - l[2]);
          p.frame(1 / fps, (a[0] - l[0]) / d, (a[2] - l[2]) / d, { jump: mode === "hop", jet: mode === "jet" && Math.floor(t * 3) % 3 === 0 });
          const n = local(p.pos);
          expect(inAir(n), `canyon ${i} ${mode} s ${s.toFixed(3)}`).toBe(true);
          low = Math.max(low, n[1]);
          expect(n[1], `canyon ${i} ${mode} dropped at s ${s.toFixed(3)}`).toBeGreaterThan(L.yLine(s) - 1);
        }
        expect(s, `canyon ${i} ${mode} got stuck`).toBeGreaterThan(L.GATE_S - 0.02);
      }
    });
  }

  for (const fps of [60, 30, 20]) {
    it(`walks straight up the garden walls without being stopped, at ${fps} frames a second`, () => {
      for (let i = 0; i < 3; i++) for (const d of [16, 19, 22]) for (const [s0, s1] of [[0.07, 0.29], [0.31, 0.5], [0.51, 0.7], [0.72, 0.92]]) for (const speed of [WALK_SPEED, RUN_SPEED]) {
        const p = player(L.spot(i, s0, d));
        let s = s0;
        for (let t = 0; t < 40 && s < s1; t += 1 / fps) {
          const l = local(p.pos);
          s = L.sAt(i, Math.atan2(l[2], l[0])) ?? s;
          const a = L.spot(i, s + 0.02, d), n = Math.hypot(a[0] - l[0], a[2] - l[2]);
          p.frame(1 / fps, (a[0] - l[0]) / n, (a[2] - l[2]) / n, { speed });
          expect(inAir(local(p.pos))).toBe(true);
        }
        expect(s, `canyon ${i}, ${d} m out, from ${s0}, at ${speed}`).toBeGreaterThan(s1 - 0.001);
      }
    });
  }

  it("never hops anybody up the stairs' own side walls, or over the parapet", () => {
    for (let i = 0; i < 3; i++) {
      // Leaning on the edge of the planet keeps you on it.
      const p = player(L.spot(i, 0.31, 21));
      const l = local(p.pos), r = Math.hypot(l[0], l[2]);
      for (let f = 0; f < 240; f++) p.frame(1 / 60, l[0] / r, l[2] / r, { speed: WALK_SPEED });
      expect(local(p.pos)[1]).toBeCloseTo(L.spot(i, 0.31, 21)[1], 1);
      // Up the stairs, rubbing along the garden side.
      const q = player(L.spot(i, 0.1, 10.4));
      let s = 0.1;
      for (let f = 0; f < 60 * 30 && s < 0.27; f++) {
        const m = local(q.pos);
        s = L.sAt(i, Math.atan2(m[2], m[0])) ?? s;
        const a = L.spot(i, s + 0.02, 11), n = Math.hypot(a[0] - m[0], a[2] - m[2]);
        q.frame(1 / 60, (a[0] - m[0]) / n, (a[2] - m[2]) / n, {});
        expect(q.vel.y, `canyon ${i} hopped at s ${s.toFixed(3)}, d ${(Math.hypot(m[0], m[2]) - L.rhoIn(s)).toFixed(2)}, y ${(m[1] - L.yLine(s)).toFixed(2)}`).toBeLessThan(1);
      }
      expect(s).toBeGreaterThan(0.269);
    }
  });

  it("survives people running, jumping and flying into everything", () => {
    const r = rng(77);
    const starts: L.V3[] = [L.DOCK_SPOT, L.QUILL, L.ROOT_TOP, L.polar(1, 40, L.Y1)];
    for (let i = 0; i < 3; i++) for (const s of [0.03, 0.15, 0.25, 0.3, 0.4, 0.5, 0.6, 0.71, 0.8, 0.9, 0.96]) starts.push(L.spot(i, s, 9), L.spot(i, s, 18));
    let frames = 0;
    for (const from of starts) for (const fps of [60, 24, 20]) {
      const p = player(from, [{ x: L.QUILL[0] + 3, y: L.YT, z: L.QUILL[2], r: 1.1, h: 1.1 }]);
      let a = r() * 6.28, jet = false, jump = false;
      for (let f = 0; f < fps * 14; f++) {
        if (r() < 2 / fps) a = r() * 6.28;
        if (r() < 2 / fps) jump = !jump;
        if (r() < (jet ? 3 : 0.5) / fps) jet = !jet;
        const was = local(p.pos);
        p.frame(1 / fps, Math.cos(a), Math.sin(a), { jump, jet, speed: jet ? 34 : RUN_SPEED });
        const l = local(p.pos);
        if (Math.hypot(...l) > L.R + 20) break;
        frames++;
        if (!inAir(l)) throw new Error(`inside the stone at ${l} from ${was}`);
        // Going down, the air you are in reaches up to where you came from.
        if (Math.hypot(...l) < L.R && l[1] < was[1] - 0.7) {
          const iv = L.airAt(l[0], l[2]).find(([lo, hi]) => l[1] >= lo - 0.02 && l[1] < hi);
          if (!iv || iv[1] < was[1] - 0.7) throw new Error(`went through a floor from ${was} to ${l}`);
        }
      }
    }
    expect(frames).toBeGreaterThan(30000);
  });

  it("puts anybody left inside the stone back in the open", () => {
    const p = player(L.spot(0, 0.2, 9));
    p.frame(1 / 60, 0, 0, {});
    const good = { ...p.pos };
    p.pos.y -= 3;
    expect(p.c.keep(p.pos)).toBe(true);
    expect(Math.hypot(p.pos.x - good.x, p.pos.y - good.y, p.pos.z - good.z)).toBeLessThan(0.5);
    // Dropped in the middle of the ball by something else.
    Object.assign(p.pos, (([x, y, z]) => ({ x, y, z }))(L.world([1, -40, 0])));
    expect(p.c.keep(p.pos)).toBe(true);
    expect(inAir(local(p.pos))).toBe(true);
  });
});
