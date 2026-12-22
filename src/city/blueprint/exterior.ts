/**
 * The outside of Planet Blueprint, and the three canyons cut into it.
 *
 * Everything is measured off the same numbers in `layout.ts` that your feet
 * use: the ceramic with its slots, the concrete lips, the stair, the terraces
 * and their dry stone walls, the houses stacked against the back, and the
 * vines that hang over every edge. One mesh of solid things per canyon, one
 * shell, and a few big handfuls of leaves.
 */
import * as THREE from "three";
import { rng } from "@/city/lifestar/kit";
import {
  CENTER,
  CHANNEL,
  DEPTH,
  DOOR_THETA,
  FLIGHTS,
  HOUSE_D,
  LIP_D,
  PARAPET,
  POUR_GAP,
  streamD,
  PIER_KNOT,
  POUR,
  R,
  TERRACE,
  TUNNEL,
  TURN,
  WALK,
  YARDS,
  Y1,
  canyonFloor,
  ceilY,
  openBack,
  openH,
  rhoIn,
  rhoOut,
  sAt,
  slideOn,
  spot,
  terraceCount,
  terraceEdge,
  thetaAt,
  vinePoint,
  yLine,
  type V3,
} from "./layout";
import { Geo, IN, K, Leaves, at, bladeCard, leafCard, outward, type Look, type Paint } from "./draw";
import type { Signs } from "./signs";

const TAU = Math.PI * 2;
const pol = (theta: number, rho: number, y: number): V3 => [rho * Math.cos(theta), y, rho * Math.sin(theta)];
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export interface Lamp {
  p: V3;
  i: number;
}
export interface Exterior {
  group: THREE.Group;
  /** Where lamps hang, for the halos. */
  lamps: V3[];
  update(cam: THREE.Vector3, dist: number): void;
  tris(): number;
}

const DARK = 0x57544e;
const STONE = 0x8a8374;

export function buildExterior(look: Look, signs: Signs, low: boolean): Exterior {
  const rand = rng(4107);
  const group = new THREE.Group();
  group.name = "blueprint-outside";
  const lampsOut: V3[] = [];
  const add = (g: Geo, name: string) => {
    const m = new THREE.Mesh(g.geometry(), look.solid);
    m.name = name;
    group.add(m);
    return m;
  };

  /** Steps along a canyon, and a way to take them finely at its two points. */
  const NS = low ? 90 : 180;
  /** The parapet's top over the floor. It drops away where the Pour goes off the edge. */
  const rail = (i: number, s: number) => {
    const open = i === POUR ? clamp(Math.min(s - POUR_GAP[0], POUR_GAP[1] - s) / 0.004) : 0;
    return PARAPET - (PARAPET + 0.3) * open;
  };
  const ends = (u: number) => Math.sin((u * Math.PI) / 2) ** 2;

  // ---- The ceramic -----------------------------------------------------------------------
  {
    const g = new Geo();
    const shell: Paint = { kind: K.shell, color: 0xffffff };
    const cuts = new Set<number>();
    for (let i = 0; i < 90; i++) cuts.add((i / 90) * TAU);
    // The same steps the walls and lips take, so nothing shows between them.
    for (let c = 0; c < 3; c++) for (let k = 0; k <= NS; k++) cuts.add(((thetaAt(c, ends(k / NS)) % TAU) + TAU) % TAU);
    const th = [...cuts].sort((a, b) => a - b);
    th.push(th[0] + TAU);
    const top = Math.sqrt(R * R - 34 * 34);
    const on = (theta: number, y: number): V3 => pol(theta, rhoOut(y), y);
    const nrm = (p: V3): V3 => [p[0] / R, p[1] / R, p[2] / R];
    for (let k = 0; k < th.length - 1; k++) {
      const a = th[k], b = th[k + 1];
      if (b - a < 1e-6) continue;
      const mid = (a + b) / 2;
      const slots: Array<{ y: number; lo: [number, number]; hi: [number, number] }> = [];
      for (let c = 0; c < 3; c++) {
        const sm = sAt(c, mid);
        if (sm === null) continue;
        const sa = clamp(sm + (mid - a) / TURN), sb = clamp(sm - (b - mid) / TURN);
        const e = (s: number): [number, number] => [yLine(s) + (openH(s) > 0.02 ? Math.min(rail(c, s), openH(s)) - 0.5 : 0), yLine(s) + openH(s)];
        const ea = e(sa), eb = e(sb);
        slots.push({ y: yLine(sm), lo: [ea[0], eb[0]], hi: [ea[1], eb[1]] });
      }
      slots.sort((p, q) => p.y - q.y);
      let la = -R, lb = -R;
      const band = (y0a: number, y0b: number, y1a: number, y1b: number) => {
        const lat = (y: number) => Math.asin(clamp(y / R, -1, 1));
        const A0 = lat(y0a), A1 = lat(y1a), B0 = lat(y0b), B1 = lat(y1b);
        const n = Math.max(1, Math.ceil(Math.max(A1 - A0, B1 - B0) / (low ? 0.11 : 0.06)));
        g.grid(1, n, (u, v) => (u < 0.5 ? on(a - 3e-4, R * Math.sin(A0 + (A1 - A0) * v)) : on(b + 3e-4, R * Math.sin(B0 + (B1 - B0) * v))), shell, () => [0, 0], nrm);
      };
      for (const s of slots) {
        band(la, lb, s.lo[0], s.lo[1]);
        la = s.hi[0];
        lb = s.hi[1];
      }
      band(la, lb, top, top);
    }
    // What is left of the drawing: chalk numbers, and a dimension ring round the door.
    const decal = (uv: { u0: number; v0: number; u1: number; v1: number }, th0: number, y: number, w: number, h: number, tilt = 0) =>
      g.grid(
        14, 5,
        (u, v) => {
          const dx = (u - 0.5) * w, dy = (v - 0.5) * h;
          const yy = y + dy * Math.cos(tilt) + dx * Math.sin(tilt);
          const p = on(th0 - (dx * Math.cos(tilt) - dy * Math.sin(tilt)) / rhoOut(y), clamp(yy, -R + 1, R - 1));
          return [p[0] * 1.0022, p[1] * 1.0022, p[2] * 1.0022];
        },
        { kind: K.stencil, color: 0xffffff },
        (u, v) => [uv.u0 + (uv.u1 - uv.u0) * u, uv.v0 + (uv.v1 - uv.v0) * v],
        nrm,
      );
    decal(signs.form1, DOOR_THETA + 0.74, -3, 34, 9.4, 0.36);
    decal(signs.dia, DOOR_THETA + 0.375, 16, 8, 1.7);
    decal(signs.finished, thetaAt(1, 0.02), -14, 18, 4.4);
    decal(signs.rad, thetaAt(2, 0.4), 40, 9, 1.9);
    const W = signs.white;
    const ringAt = (a: number, r: number): V3 => {
      const y = TUNNEL.y + Math.sin(a) * r, b = Math.cos(a) * r;
      const x = Math.sqrt(Math.max(1, R * R - y * y - b * b)) * 1.0022;
      return [x * Math.cos(DOOR_THETA) - b * Math.sin(DOOR_THETA), y, x * Math.sin(DOOR_THETA) + b * Math.cos(DOOR_THETA)];
    };
    const ink: Paint = { kind: K.stencil, color: 0xffffff };
    const uvw = (): [number, number] => [(W.u0 + W.u1) / 2, (W.v0 + W.v1) / 2];
    for (let i = 0; i < 48; i++) {
      const a0 = (i / 48) * TAU, a1 = a0 + (TAU / 48) * 0.62;
      if (ringAt(a0, 24)[1] < -8) continue; // the stairs begin there
      g.grid(3, 1, (u, v) => ringAt(a0 + (a1 - a0) * u, 24 + v * 0.13), ink, uvw, nrm);
    }
    for (const a of [Math.PI / 2, 0, Math.PI]) g.grid(8, 1, (u, v) => ringAt(a + (v - 0.5) * 0.006, 22.6 + u * 6), ink, uvw, nrm);
    add(g, "blueprint-shell");
  }

  // ---- The round door ----------------------------------------------------------------------
  {
    const g = new Geo();
    const D: V3 = [Math.cos(DOOR_THETA), 0, Math.sin(DOOR_THETA)], S: V3 = [-Math.sin(DOOR_THETA), 0, Math.cos(DOOR_THETA)];
    const P = (a: number, r: number, x: number): V3 => {
      const b = Math.cos(a) * r, y = TUNNEL.y + Math.sin(a) * r;
      return [D[0] * x + S[0] * b, y, D[2] * x + S[2] * b];
    };
    const surf = (a: number, r: number) => {
      const y = TUNNEL.y + Math.sin(a) * r, b = Math.cos(a) * r;
      return Math.sqrt(R * R - y * y - b * b);
    };
    // Rim profile: [radius, metres proud of the glaze (null: the flat inner ring)].
    const prof: Array<[number, (a: number) => number]> = [
      [21.7, (a) => surf(a, 21.7) - 0.3],
      [21.6, (a) => surf(a, 21.6) + 0.55],
      [21.1, (a) => surf(a, 21.1) + 0.7],
      [20.8, (a) => surf(a, 20.8) + 0.45],
      [18.6, (a) => surf(a, 18.6) * 0.62 + 80 * 0.38 - 0.4],
      [16.5, () => 80.2],
      [16.2, () => 80.8],
      [15.7, () => 80.9],
      [15.2, () => 80.4],
    ];
    const n = low ? 48 : 96;
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, x0] = prof[j], [r1, x1] = prof[j + 1];
      g.grid(n, r0 - r1 > 1.5 ? 3 : 1, (u, v) => P(u * TAU, r0 + (r1 - r0) * v, x0(u * TAU) + (x1(u * TAU) - x0(u * TAU)) * v), { kind: K.metal, color: 0x6f7a86, seed: r0 - r1 > 1.5 ? 0.9 : 0.1, ao: j > 4 ? 0.75 : 1, warm: j > 4 ? 0.5 : 0.06 }, (u, v) => [v * 2, u * 40]);
    }
    // Eight ribs across the dish.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      g.grid(1, 4, (u, v) => P(a + (u - 0.5) * 0.018, 20.7 - 4.1 * v, prof[4][1](a) + (v < 0.5 ? (0.5 - v) * 2 * (surf(a, 20.8) - prof[4][1](a)) : -(v - 0.5) * 2 * (prof[4][1](a) - 80.2)) + 0.12), { kind: K.metal, color: 0x5b636c, seed: 0.1 }, (u, v) => [u, v * 4]);
    }
    // The lit ring just inside.
    g.grid(n, 1, (u, v) => P(u * TAU, 15.25, 80.3 - v * 0.5), { kind: K.glow, color: 0xffd9a0, gain: 1.6 }, () => [0, 0]);
    add(g, "blueprint-rim");
  }

  // ---- Each canyon ---------------------------------------------------------------------------
  const leaf = leafCard();
  const vineMat = look.leaf(false, 0x1c3a0d, 0x6b9a2c);
  const bushMat = look.leaf(false, 0x1a3b10, 0x598a2e);
  const grassMat = look.leaf(true, 0x2a5a10, 0x8fc23a);
  const blade = bladeCard(low ? 3 : 5);
  const chunks: Array<{ m: THREE.Mesh; c: THREE.Vector3; r: number; far: number; keep: number; grow?: boolean }> = [];
  const chunk = (l: Leaves, card: THREE.BufferGeometry, mat: THREE.ShaderMaterial, name: string, far: number, keep: number) => {
    if (!l.count) return;
    const m = l.mesh(card, mat, rand, name);
    const b = (m.geometry as THREE.InstancedBufferGeometry).boundingSphere!;
    group.add(m);
    chunks.push({ m, c: b.center.clone(), r: b.radius, far, keep });
  };

  for (let i = 0; i < 3; i++) {
    const g = new Geo();
    const where = i;
    // Lamps along the stair, one every dozen metres.
    const posts: V3[] = [];
    for (let s = 0.04; s < 0.96; s += 0.062) {
      const p = spot(i, s, WALK[1] - 0.35);
      posts.push([p[0], yLine(s) + 2.7, p[2]]);
    }
    const dOf = (p: V3) => {
      const s = sAt(i, Math.atan2(p[2], p[0]));
      return s === null ? DEPTH : Math.hypot(p[0], p[2]) - rhoIn(s);
    };
    const ao = (p: V3) => {
      const s = sAt(i, Math.atan2(p[2], p[0]));
      if (s === null) return 1;
      const d = Math.hypot(p[0], p[2]) - rhoIn(s), h = (p[1] - yLine(s)) / Math.max(4, openH(s));
      return clamp(0.2 + 0.8 * Math.pow(clamp((d + 1) / DEPTH), 0.8) - 0.16 * clamp(h) + 0.06, 0.14, 1);
    };
    const warm = (p: V3) => {
      let w = 0.34 * Math.exp(-Math.max(0, dOf(p) - HOUSE_D) / 3.4);
      for (const l of posts) {
        const q = (l[0] - p[0]) ** 2 + (l[1] - p[1]) ** 2 + (l[2] - p[2]) ** 2;
        if (q < 200) w += 0.75 / (1 + q / 5);
      }
      return Math.min(1.6, w);
    };
    const base = { where, ao, warm };
    const arc = (s: number) => TURN * 66 * s;

    // Back wall and roof.
    g.grid(NS, 5, (k, v) => {
      const u = ends(k);
      return pol(thetaAt(i, u), rhoIn(u) + 0.55, yLine(u) - 0.5 + (ceilY(u, 0.6) - yLine(u) + 0.5) * v);
    }, { kind: K.wall, color: DARK, seed: 0.2 + i * 0.3, ...base }, (u, _v, p) => [arc(ends(u)), p[1]]);
    const edge = (s: number) => {
      const y = yLine(s) + openH(s);
      return Math.sqrt(Math.max(1, R * R - y * y));
    };
    g.grid(
      NS, 6,
      (k, v) => {
        const u = ends(k), r0 = rhoIn(u) + 0.5, r = r0 + (edge(u) - 0.6 - r0) * v;
        return pol(thetaAt(i, u), r, ceilY(u, r - rhoIn(u)));
      },
      { kind: K.concrete, color: 0x8d887d, seed: 0.5 + i * 0.1, ...base, ao: (p) => 0.2 + 0.7 * ao(p) },
      (u, v) => [arc(ends(u)), v * DEPTH],
    );
    // The upper lip: a pale band of concrete, proud of the glaze.
    const taper = (s: number) => clamp(Math.min(s, 1 - s) / 0.02);
    const sweep = (prof: Array<(s: number) => [number, number]>, o: Paint, s0 = 0, s1 = 1, n = NS) => {
      for (let j = 0; j < prof.length - 1; j++)
        g.grid(n, 1, (u, v) => {
          const s = s0 + (s1 - s0) * ends(u), a = prof[j](s), b = prof[j + 1](s);
          return pol(thetaAt(i, s), a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v);
        }, o, (u, v) => [arc(s0 + (s1 - s0) * ends(u)), j * 1.3 + v * 1.3]);
    };
    const lip: Paint = { kind: K.concrete, color: 0xb3afa5, seed: 0.8, where: IN.open, ao: 0.95, warm: 0.02 };
    {
      const yT = (s: number) => yLine(s) + openH(s);
      sweep([
        (s) => [rhoOut(Math.min(R - 1, yT(s) + 1.5 * taper(s))) - 0.05, yT(s) + 1.5 * taper(s)],
        (s) => [rhoOut(yT(s) + 1.45 * taper(s)) + 0.42 * taper(s), yT(s) + 1.45 * taper(s)],
        (s) => [rhoOut(yT(s)) + 0.45 * taper(s), yT(s) - 0.12 * taper(s)],
        (s) => [rhoOut(yT(s)) - 1.1, yT(s) - 0.12 * taper(s)],
      ], lip);
      // The lower lip is the parapet you lean on.
      const yL = (s: number) => yLine(s) + (openH(s) > 0.02 ? Math.min(rail(i, s), openH(s)) : 0);
      sweep([
        (s) => [rhoOut(yL(s) - 1.7 * taper(s)) - 0.05, yL(s) - 1.7 * taper(s)],
        (s) => [rhoOut(yL(s) - 1.6 * taper(s)) + 0.42 * taper(s), yL(s) - 1.6 * taper(s)],
        (s) => [rhoOut(yL(s)) + 0.45 * taper(s), yL(s) + 0.02],
        (s) => [rhoOut(yLine(s)) - LIP_D * taper(s), yL(s) + 0.02],
        (s) => [rhoOut(yLine(s)) - LIP_D * taper(s), yLine(s) - 1.4 * taper(s)],
      ], { ...lip, where, warm: 0.05 });
    }

    // The stair: real treads, a gutter of moss, and paving on the level parts.
    const P = (s: number, d: number, y: number): V3 => pol(thetaAt(i, s), rhoIn(s) + d, y);
    const pave: Paint = { kind: K.paving, color: 0x8b857a, seed: 0.3, ...base };
    // Floors run right to both points of the canyon, or the inside of the ball shows past the end.
    let from = 0;
    for (const [a, b, rise] of [...FLIGHTS, [1, 1, 0] as const]) {
      g.grid(low ? 12 : 24, 6, (u, v) => {
        const s = from + (a - from) * u;
        return P(s, 0.5 + 10.6 * v, yLine(s) + 0.01);
      }, pave, (u, v) => [v * 10.6, arc(from + (a - from) * u)]);
      if (!rise) break;
      const n = Math.round(rise / 0.33);
      for (let k = 0; k < n; k++) {
        const s0 = a + ((b - a) * k) / n, s1 = a + ((b - a) * (k + 1)) / n;
        const y0 = yLine(a) + (rise * (k - 0.0)) / n + 0.02, y1 = yLine(a) + (rise * (k + 0.55)) / n + 0.02;
        const lo = k === 0 ? yLine(a) - 0.1 : y0 - (rise / n) * 0.45;
        const tread: Paint = { ...pave, color: k % 9 === 4 ? 0x9a9384 : 0x857f74, seed: (k * 0.37) % 1 };
        g.quad(P(s0, WALK[0] - 0.3, lo), P(s0, WALK[1], lo), P(s0, WALK[1], y1), P(s0, WALK[0] - 0.3, y1), { ...tread, color: 0x6d675d }, [0, 0, 4, 0.33]);
        g.quad(P(s0, WALK[0] - 0.3, y1), P(s0, WALK[1], y1), P(s1, WALK[1], y1), P(s1, WALK[0] - 0.3, y1), tread, [0, k * 0.5, 4, k * 0.5 + 0.5]);
      }
      from = b;
    }

    // Terraces. Each is a lawn with a dry stone wall that bulges downhill.
    const d0 = i === POUR ? CHANNEL[1] : TERRACE[0], d1 = TERRACE[1];
    const stone: Paint = { kind: K.stone, color: STONE, ...base };
    const earth: Paint = { kind: K.grass, color: 0x5f8a26, ...base };
    const bushes = new Leaves();
    const grass = Array.from({ length: 6 }, () => new Leaves());
    /** In the stream, or close enough to be in a rider's face. */
    const wet = (s: number, d: number, room = 2) => i === POUR && Math.abs(d - streamD(s)) < room;
    const tuft = (s: number, d: number, y: number, tall: number) => {
      if (wet(s, d)) return;
      const p = P(s, d, y);
      grass[Math.min(5, Math.floor(s * 6))].add(p, [0, 1, 0], { swing: 0.2 * tall, turn: rand() * TAU, size: tall, shade: ao([p[0], p[1] + 0.3, p[2]]), where });
    };
    const gap = low ? 0.62 : 0.34;
    const sow = (s0: (d: number) => number, s1: (d: number) => number, y: number, dA: number, dB: number, tall: number) => {
      for (let d = dA + 0.25; d < dB - 0.1; d += gap) {
        const a = s0(d), b = s1(d), len = (b - a) * TURN * (rhoIn((a + b) / 2) + d);
        const n = Math.floor(len / gap);
        for (let k = 0; k < n; k++) tuft(a + ((b - a) * (k + 0.3 + rand() * 0.5)) / n, d + (rand() - 0.5) * 0.24, y, tall * (0.75 + rand() * 0.55));
      }
    };
    FLIGHTS.forEach(([a, , rise], fl) => {
      const n = terraceCount(fl), y0 = yLine(a);
      for (let k = 0; k < n; k++) {
        const y = y0 + ((k + 0.5) / n) * rise, below = k ? y - rise / n : y0;
        const e0 = (d: number) => terraceEdge(i, fl, k, d), e1 = (d: number) => terraceEdge(i, fl, k + 1, d);
        const seed = rand();
        g.grid(low ? 6 : 12, 2, (u, v) => {
          const d = d0 + (d1 - d0) * u;
          return P(e0(d) + (e1(d) - e0(d)) * v, d, y);
        }, earth, (u, v) => [u * 12, v * 3]);
        // Wall and its coping.
        const J = low ? 8 : 16, top = y + 0.16;
        const front = (d: number, back = 0): number => e0(d) + back / (TURN * (rhoIn(a) + d));
        const wall = { ...stone, seed, color: k % 3 ? STONE : 0x8d877a };
        g.grid(J, 2, (u, v) => {
          const d = d0 + (d1 - d0) * u;
          return P(front(d), d, below - 0.1 + (top - below + 0.1) * v);
        }, wall, (u, _v, p) => [u * 13.5 + k, p[1]]);
        g.grid(J, 1, (u, v) => {
          const d = d0 + (d1 - d0) * u;
          return P(front(d, 0.36 * v), d, top);
        }, { ...wall, color: 0xada798 }, (u, v) => [u * 13.5, v * 0.33]);
        g.grid(J, 1, (u, v) => {
          const d = d0 + (d1 - d0) * u;
          return P(front(d, 0.36), d, top - 0.2 * v);
        }, wall, (u, v) => [u * 13.5, v * 0.2]);
        // The side against the stair.
        const s0 = e0(d0), s1 = e1(d0);
        const topAt = (s: number) => Math.max(y, yLine(s)) + 0.14;
        for (const side of [d0 - 0.14, d0 + 0.14]) g.grid(2, 1, (u, v) => {
          const s = s0 + (s1 - s0) * u, lo = Math.min(y, yLine(s)) - 0.9;
          return P(s, side, lo + (topAt(s) - lo) * v);
        }, wall, (u, _v, p) => [u * 3, p[1]]);
        g.grid(2, 1, (u, v) => {
          const s = s0 + (s1 - s0) * u;
          return P(s, d0 - 0.14 + 0.28 * v, topAt(s));
        }, { ...wall, color: 0xada798 }, (u, v) => [u * 3, v * 0.28]);
        for (let q = 0; q < (low ? 4 : 12); q++) {
          // It spills over the edge of the wall.
          const d = d0 + 0.3 + rand() * (d1 - d0 - 0.6), p = P(front(d, -0.06), d, top - rand() * 0.5), t = thetaAt(i, a);
          bushes.add(p, [Math.sin(t) * 0.8, 0.5, -Math.cos(t) * 0.8], { swing: 0.05, turn: Math.PI + (rand() - 0.5), size: 0.4 + rand() * 0.4, shade: ao(p), where });
        }
        sow((d) => e0(d) + 0.45 / (TURN * 60), e1, y, d0 + 0.2, d1, 0.85);
      }
    });
    // The level parts: a meadow at the prow, yards, landings, the top.
    let last = 0;
    for (const [a, b] of [...FLIGHTS, [1, 1]] as Array<readonly [number, number]>) {
      const s0 = last, s1 = a;
      g.grid(low ? 10 : 20, 4, (u, v) => {
        const s = s0 + (s1 - s0) * u;
        // The lip thins to nothing at both points, so the ground reaches out to meet it.
        const out = Math.max(d1, Math.min(DEPTH, DEPTH - LIP_D * taper(s) + 0.05));
        return P(s, d0 + (out - d0) * v, yLine(s));
      }, earth, (u, v) => [u * 20, v * 12]);
      const yard = YARDS.some((y) => y > s0 && y < s1);
      sow(() => Math.max(s0, 0.012), () => Math.min(s1, 0.985), yLine((s0 + s1) / 2), d0 + 0.1, d1, yard ? 0.34 : 0.5);
      last = b;
    }

    // The Pour: a stone channel and the water in it, and ground past both ends of it.
    if (i === POUR) {
      for (const [s0, s1] of [[0, 0.02], [0.945, 1]]) g.grid(8, 2, (u, v) => {
        const s = s0 + (s1 - s0) * u;
        return P(s, CHANNEL[0] + (CHANNEL[1] - CHANNEL[0]) * v, yLine(s));
      }, earth, (u, v) => [u * 6, v * 3.6]);
      g.grid(NS * 2, 3, (u, v) => {
        const s = 0.02 + 0.925 * u;
        return P(s, CHANNEL[0] + (CHANNEL[1] - CHANNEL[0]) * v, yLine(s) - 0.08);
      }, { kind: K.water, color: 0xffffff, seed: 0.62, ...base }, (u, v) => [v * 3.6, arc(0.925 * u)]);
      for (const d of [CHANNEL[0], CHANNEL[1]]) {
        const o = { ...stone, seed: d };
        sweep([(s) => [rhoIn(s) + d - 0.2, yLine(s) - 0.9], (s) => [rhoIn(s) + d - 0.2, yLine(s) + 0.12], (s) => [rhoIn(s) + d + 0.2, yLine(s) + 0.12], (s) => [rhoIn(s) + d + 0.2, yLine(s) - 0.9]], o, 0.05, 0.945, NS * 2);
      }
      // Where it comes from, at the top, and where it goes over.
      const t = outward(P(0.95, 12.8, Y1), thetaAt(i, 0.95));
      g.box(t, 0, -0.2, 0, 5.4, 0.7, 5.4, { ...stone, seed: 0.1 });
      g.box(t, 0, 0.5, 0, 4.4, 0.02, 4.4, { kind: K.water, color: 0xffffff, seed: 0.3, ...base }, "fblru");
      g.grid(10, 3, (u, v) => {
        const s = 0.05 - 0.035 * u;
        const q = slideOn(clamp((0.925 - s) / 0.895));
        const c = Math.hypot(q[0], q[2]);
        return P(s, c - rhoIn(s) + (v - 0.5) * 3.4, yLine(s) + 0.02 + (c - rhoIn(s) > DEPTH - 1.6 ? 0 : 0.05));
      }, { kind: K.water, color: 0xffffff, seed: 0.9, ...base }, (u, v) => [v * 3.6, u * 9]);
    }

    // ---- Houses, one box on another, all the way up ---------------------------------------
    const bush = (c: V3, r: number, n: number, squash = 0.8) => {
      for (let k = 0; k < (low ? n * 0.45 : n); k++) {
        const a = rand() * TAU, h = rand() * 1.3 - 0.3, q = Math.sqrt(Math.max(0, 1 - h * h)), m = 0.7 + rand() * 0.35;
        const nn: V3 = [Math.cos(a) * q, h, Math.sin(a) * q];
        const p: V3 = [c[0] + nn[0] * r * m, c[1] + nn[1] * r * m * squash, c[2] + nn[2] * r * m];
        bushes.add(p, nn, { swing: 0.05, turn: rand() * TAU, size: (low ? 0.75 : 0.5) * (0.7 + rand() * 0.6), shade: clamp(ao(p) * (0.45 + 0.55 * (h * 0.5 + 0.5)) + 0.08), where });
      }
    };
    const walls = [0x6a6660, 0x5b5854, 0x77716a, 0x645a50, 0x4f5052, 0x6f6a5c];
    const doors = [0x1f6e74, 0x9c3f2a, 0xc08a2c, 0x35603a, 0x3b4a86];
    const runs: Array<[number, number]> = [];
    {
      let s0: number | null = null;
      for (let s = 0; s <= 1.0005; s += 0.0005) {
        const o = openBack(s) || s >= 1;
        if (!o && s0 === null) s0 = s;
        if (o && s0 !== null) {
          runs.push([s0, s]);
          s0 = null;
        }
      }
    }
    for (const [s0, s1] of runs) {
      const len = (s1 - s0) * TURN * (rhoIn((s0 + s1) / 2) + 5);
      const n = Math.max(2, Math.round(len / 5.3));
      for (let k = 0; k < n; k++) {
        const a = s0 + ((s1 - s0) * k) / n, b = s0 + ((s1 - s0) * (k + 1)) / n, m = (a + b) / 2;
        const foot = Math.min(yLine(a), yLine(b));
        const w = (b - a) * TURN * (rhoIn(m) + 6.2);
        const fr = outward(pol(thetaAt(i, m), rhoIn(m), 0), thetaAt(i, m));
        const roof = Math.min(ceilY(a, 2), ceilY(b, 2), ceilY(m, 2));
        let y = foot - 0.4;
        const seed0 = rand();
        const floors = Math.max(1, Math.min(6, Math.floor((roof - y - 0.6) / 3) - (rand() < 0.4 ? 1 : 0)));
        let back = 0;
        for (let q = 0; q < floors; q++) {
          const ground = q === 0;
          // Upstairs steps in and out like a pile of drawers.
          const front = ground ? 6.95 : clamp(6.9 + (rand() - 0.62) * 2.6 - back * 0.25, 4.2, 7.7);
          const ww = ground ? w + 0.05 : w * (0.8 + rand() * 0.24), off = ground ? 0 : (rand() - 0.5) * (w - ww * 0.9);
          const h = ground ? yLine(m) - y + 3 : 3;
          const col = walls[Math.floor(rand() * walls.length)];
          const house: Paint = { kind: K.house, color: col, seed: (seed0 + q * 0.173) % 1, ...base, warm: (p) => warm(p) * 0.6 };
          const y0 = ground ? yLine(m) : y;
          if (ground) g.box(fr, 0, y, front / 2, ww, y0 - y + 0.05, front, { kind: K.stone, color: 0x7d776d, seed: rand(), ...base }, "tub");
          g.box(fr, off, y0, front / 2, ww, 3, front, house, "ub");
          // A slab between storeys, sticking out a little.
          g.box(fr, off, y0 + 2.88, front / 2 + 0.08, ww + 0.16, 0.16, front + 0.16, { kind: K.concrete, color: 0x8b877e, seed: rand(), ...base }, "b");
          const r = rand();
          if (ground) {
            const dx = (rand() < 0.5 ? -1 : 1) * ww * 0.27;
            g.box(fr, dx, y0 - 0.5, front + 0.02, 1.25, 2.72, 0.1, { kind: K.plain, color: 0x2a2723, ...base }, "b");
            g.box(fr, dx, y0 - 0.5, front + 0.07, 0.98, 2.55, 0.1, { kind: K.plain, color: doors[Math.floor(rand() * doors.length)], ...base }, "b");
            g.box(fr, dx + 0.34, y0 + 0.95, front + 0.14, 0.07, 0.07, 0.07, { kind: K.metal, color: 0xe0b050, ...base });
            g.box(fr, dx + 0.85, y0 + 2.0, front + 0.14, 0.16, 0.24, 0.18, { kind: K.glow, color: 0xffa84d, gain: 1.9, seed: rand() });
            if (r > 0.4) bush(at(fr, -dx, y0 + 0.1, front + 0.35), 0.55, 22);
          } else if (r < 0.34) {
            // A balcony, with things on it.
            const bw = ww * (0.5 + rand() * 0.35), z = front + 0.55;
            g.box(fr, off, y0 - 0.06, z, bw, 0.14, 1.1, { kind: K.concrete, color: 0x7d7a72, seed: rand(), ...base });
            const bar: Paint = { kind: K.plain, color: 0x2b2a28, ...base };
            g.box(fr, off, y0 + 0.92, front + 1.07, bw, 0.06, 0.06, bar);
            const nb = Math.round(bw / (low ? 0.6 : 0.3));
            for (let t = 0; t <= nb; t++) g.box(fr, off - bw / 2 + (bw * t) / nb, y0 + 0.08, front + 1.07, 0.035, 0.86, 0.035, bar, "tub");
            if (rand() < 0.7) bush(at(fr, off + (rand() - 0.5) * bw * 0.6, y0 + 0.95, front + 0.95), 0.6, 26, 0.6);
          } else if (r < 0.62) {
            // An awning, always somebody's favourite blue-green.
            const aw = ww * (0.55 + rand() * 0.35), c = [0x1e5f66, 0x23727a, 0x2b5a50, 0x8c4a2f][Math.floor(rand() * 4)];
            const A = at(fr, off - aw / 2, y0 + 2.62, front), B = at(fr, off + aw / 2, y0 + 2.62, front), C = at(fr, off + aw / 2, y0 + 2.18, front + 1.15), D = at(fr, off - aw / 2, y0 + 2.18, front + 1.15);
            g.quad(A, B, C, D, { kind: K.plain, color: c, ...base });
            g.box(fr, off, y0 + 2.02, front + 1.15, aw, 0.18, 0.04, { kind: K.plain, color: c, ...base });
          } else if (r < 0.78) {
            g.box(fr, off, y0 + 0.62, front + 0.2, ww * 0.6, 0.26, 0.36, { kind: K.plain, color: 0x5d3f26, ...base }, "b");
            bush(at(fr, off, y0 + 0.95, front + 0.24), 0.42, 20, 0.6);
          }
          if (rand() < 0.16) {
            const x = off + ww * 0.42;
            g.rod(at(fr, x, y0 - 0.2, front + 0.12), at(fr, x, y0 + 3.2, front + 0.12), 0.07, 0.07, 6, { kind: K.metal, color: 0x6e5c46, ...base });
          }
          y = y0 + 3;
          back = 6.9 - front;
          if (q === floors - 1) {
            // A roof: slate, with a wide eave.
            const e = 0.55, hh = 0.75;
            const L0 = at(fr, off - ww / 2 - e, y + 0.02, front + e), R0 = at(fr, off + ww / 2 + e, y + 0.02, front + e), R1 = at(fr, off + ww / 2 + e, y + hh, front * 0.35), L1 = at(fr, off - ww / 2 - e, y + hh, front * 0.35);
            const slate: Paint = { kind: K.plain, color: rand() < 0.5 ? 0x2c4448 : 0x39393c, ...base };
            g.quad(L0, R0, R1, L1, slate);
            g.box(fr, off, y - 0.08, front + e, ww + e * 2, 0.12, 0.1, slate);
            if (rand() < 0.5) {
              g.box(fr, off + ww * 0.25, y, front * 0.45, 0.6, 1.5, 0.6, { kind: K.stone, color: 0x776f64, seed: rand(), ...base }, "u");
            }
            // Something green has got up there.
            if (rand() < 0.75) bush(at(fr, off + (rand() - 0.5) * ww * 0.6, y + 0.7, front * 0.6), 0.9 + rand() * 0.6, 40, 0.6);
          }
        }
      }
    }

    // Lamp posts.
    for (const l of posts) {
      const s = sAt(i, Math.atan2(l[2], l[0]))!;
      const fr = outward([l[0], yLine(s), l[2]], thetaAt(i, s));
      g.rod(at(fr, 0, 0, 0), at(fr, 0, 2.55, 0), 0.06, 0.045, 6, { kind: K.plain, color: 0x26282a, ...base });
      g.box(fr, 0, 2.5, 0, 0.3, 0.42, 0.3, { kind: K.glow, color: 0xffb35c, gain: 2.1, seed: s });
      g.box(fr, 0, 2.92, 0, 0.42, 0.07, 0.42, { kind: K.plain, color: 0x26282a, ...base });
      lampsOut.push(at(fr, 0, 2.7, 0));
    }

    // Green against the lip, in the corners and round the prow.
    for (let k = 0; k < 58; k++) {
      const s = 0.02 + rand() * 0.95, d = rand() < 0.62 ? DEPTH - 2 - rand() * 1.6 : d0 + 0.8 + rand() * 8;
      const c = P(s, d, canyonFloor(i, s, Math.min(d, TERRACE[1] - 0.1)) + 0.2);
      const big = 0.6 + rand() * 1.1;
      if (!wet(s, d, 2 + big)) bush(c, big, 55);
    }
    for (const [s, d] of [[0.045, 4], [i === POUR ? 0.085 : 0.05, 19.5], [0.5, 19], [0.955, 20], [0.302, 20.5], [0.707, 20.5]]) {
      // A tree or two wherever it is flat.
      const c = P(s, d, yLine(s)), top: V3 = [c[0] + (rand() - 0.5), c[1] + 3.4, c[2] + (rand() - 0.5)];
      g.rod(c, top, 0.24, 0.13, 7, { kind: K.bark, color: 0x5a4430, ...base });
      for (let b = 0; b < 4; b++) {
        const a = rand() * TAU, e: V3 = [top[0] + Math.cos(a) * 1.3, top[1] + 0.8 + rand(), top[2] + Math.sin(a) * 1.3];
        g.rod([top[0], top[1] - 0.5, top[2]], e, 0.09, 0.04, 5, { kind: K.bark, color: 0x5a4430, ...base });
        bush(e, 1.25 + rand() * 0.4, 70, 0.75);
      }
      bush([top[0], top[1] + 1.4, top[2]], 1.6, 90, 0.75);
    }

    // Words: the canyon's name at the bottom and half way, and the Bureau's notices.
    const board = (uv: { u0: number; v0: number; u1: number; v1: number }, s: number, d: number, w: number, h: number, up: number, turn: number, posts2 = true) => {
      const y = canyonFloor(i, s, d), th = thetaAt(i, s);
      const fr = outward(pol(th, rhoIn(s) + d, y), th, turn);
      const o: Paint = { kind: K.sign, color: 0xffffff, ...base };
      g.quad(at(fr, w / 2, up, 0.06), at(fr, -w / 2, up, 0.06), at(fr, -w / 2, up + h, 0.06), at(fr, w / 2, up + h, 0.06), o, [uv.u0, uv.v0, uv.u1, uv.v1], fr.z);
      g.box(fr, 0, up - 0.05, 0, w + 0.1, h + 0.1, 0.1, { kind: K.plain, color: 0x4a3420, ...base });
      if (posts2) for (const x of [-1, 1]) g.box(fr, x * (w / 2 - 0.15), 0, -0.02, 0.1, up + 0.1, 0.1, { kind: K.plain, color: 0x4a3420, ...base });
    };
    const nm = [signs.names.steps, signs.names.cut, signs.names.pour][i];
    board(nm, 0.082, 6.2, 2.7, 0.85, 1.3, Math.PI * 0.5 + 0.35);
    board(nm, 0.518, i === POUR ? 6.2 : 11.8, 2.7, 0.85, 1.3, Math.PI * 0.75);
    board(signs.names.filing, 0.4835, 2.2, 2.4, 0.75, 1.7, 0.2);
    signs.notices.forEach((uv, k) => {
      if ((k + i) % 2) return;
      const s = [0.291, 0.309, 0.492, 0.702, 0.718][k];
      board(uv, s, 1.0, 0.95, 1.22, 1.15, 0);
    });
    board(signs.planks[(i * 2) % 4], [0.31, 0.31, 0.31][i], 22.2, 1.9, 0.6, 0.6, Math.PI + 0.2);

    add(g, `blueprint-canyon-${i}`);
    chunk(bushes, leaf, bushMat, `blueprint-bushes-${i}`, 900, 0.3);
    grass.forEach((l, k) => chunk(l, blade, grassMat, `blueprint-grass-${i}-${k}`, low ? 170 : 420, 0.16));

    // ---- Vines over both lips -------------------------------------------------------------
    const doorSide = (p: V3) => {
      const b = -p[0] * Math.sin(DOOR_THETA) + p[2] * Math.cos(DOOR_THETA), x = p[0] * Math.cos(DOOR_THETA) + p[2] * Math.sin(DOOR_THETA);
      return x > 0 ? Math.hypot(b, p[1] - TUNNEL.y) : 1e9;
    };
    const clump = (s: number, k: number) => {
      const x = s * 21 + k * 5.7 + i * 2.3;
      const v = 0.5 + 0.5 * Math.sin(x) * Math.sin(x * 0.37 + 1.1) + 0.28 * Math.sin(x * 2.7);
      return clamp(v * v * 1.5);
    };
    for (let part = 0; part < 2; part++) {
      const vines = new Leaves();
      const strands = low ? 260 : 640;
      for (let k = 0; k < strands; k++) {
        const upper = rand() < 0.36;
        const s = 0.012 + (part + rand()) * 0.5 * 0.97;
        const c = clump(s, upper ? 1 : 0);
        if (rand() > 0.12 + c) continue;
        const long = (upper ? 1.2 + 7.5 * c * rand() : 2 + 17 * c * Math.pow(rand(), 0.7)) * (s < 0.12 && !upper ? 1.35 : 1);
        const th = thetaAt(i, s) + (rand() - 0.5) * 0.004;
        let y = upper ? yLine(s) + openH(s) : yLine(s) + PARAPET + 0.1;
        if (upper ? openH(s) < 6 : rail(i, s) < PARAPET) continue;
        let rho = rhoOut(y) + 0.5 + rand() * 0.35;
        const y0 = y, wobble = rand() * 9, step = low ? 0.62 : 0.31;
        // It starts on the lip and creeps back over it a little.
        for (let b = 0; b < 3; b++) vines.add(pol(th + (rand() - 0.5) * 0.02, rho - 0.5 - rand() * 1.1, y + 0.12 + rand() * 0.2), [0, 1, 0], { swing: 0.02, turn: rand() * TAU, size: 0.7, shade: 0.9, where: IN.open });
        while (y0 - y < long) {
          y -= step;
          if (y < -R + 6) break;
          rho = Math.max(rho, rhoOut(y) + 0.3);
          const h = (y0 - y) / long, t2 = th + (Math.sin(y * 0.7 + wobble) * 0.25 + (rand() - 0.5) * 0.45 * (1 - h * 0.6)) / rho;
          const p = pol(t2, rho + rand() * 0.25, y + rand() * 0.2);
          if (doorSide(p) < TUNNEL.rim + 0.5) break;
          const o = Math.cos(t2), z = Math.sin(t2);
          vines.add(p, [o * 0.86, 0.35 + rand() * 0.3, z * 0.86], { swing: 0.03 + 0.045 * (y0 - y), turn: (rand() - 0.5) * 2.4 + Math.PI, size: (low ? 1.0 : 0.62) * (1 - 0.5 * h) * (0.75 + rand() * 0.5), shade: 0.55 + 0.45 * rand(), where: IN.open });
        }
      }
      chunk(vines, leaf, vineMat, `blueprint-vines-${i}-${part}`, 1e9, 0.35);
    }
  }

  // ---- The Long Vine, down to Vibe Pier --------------------------------------------------------
  {
    const g = new Geo();
    const leaves = new Leaves();
    const L = (u: number): V3 => {
      const p = vinePoint(u, PIER_KNOT);
      return [p[0] - CENTER[0], p[1] - CENTER[1], p[2] - CENTER[2]];
    };
    const n = low ? 60 : 130;
    for (let k = 0; k < 3; k++) {
      const tw = (u: number): V3 => {
        const p = L(u), a = u * 46 + (k * TAU) / 3, r = 0.34 * (1 - 0.35 * u);
        return [p[0] + Math.cos(a) * r, p[1] + Math.sin(a * 0.7) * r - 0.75, p[2] + Math.sin(a) * r];
      };
      for (let j = 0; j < n; j++) g.rod(tw(j / n), tw((j + 1) / n), 0.17, 0.17, 5, { kind: K.bark, color: k ? 0x4c6a2a : 0x5d4a2e, where: IN.open });
    }
    for (let k = 0; k < (low ? 380 : 1100); k++) {
      const u = 0.012 + rand() * 0.97, p = L(u), a = rand() * TAU;
      leaves.add([p[0] + Math.cos(a) * 0.45, p[1] - 0.75 + Math.sin(a) * 0.4, p[2] + (rand() - 0.5) * 0.6], [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5], { swing: 0.08, turn: a, size: (low ? 1.3 : 0.9) * (0.7 + rand() * 0.6), shade: 0.95, where: IN.open });
    }
    // The knot, round a bollard at the end of the pier.
    const k0: V3 = [PIER_KNOT[0] - CENTER[0], PIER_KNOT[1] - CENTER[1], PIER_KNOT[2] - CENTER[2]];
    g.rod([k0[0], k0[1] - 0.1, k0[2]], [k0[0], k0[1] + 0.9, k0[2]], 0.34, 0.28, 12, { kind: K.metal, color: 0x3b4046 });
    for (let j = 0; j < 4; j++) g.mesh(new THREE.TorusGeometry(0.46, 0.13, 6, 16), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + 0.12 * (j % 2 ? 1 : -1), 0, j)).setPosition(k0[0], k0[1] + 0.2 + j * 0.17, k0[2]), { kind: K.bark, color: 0x4c6a2a });
    add(g, "blueprint-long-vine");
    chunk(leaves, leaf, vineMat, "blueprint-long-vine-leaves", 1e9, 0.4);
  }

  return {
    group,
    lamps: lampsOut,
    update(cam, dist) {
      for (const c of chunks) {
        const d = Math.max(0, Math.hypot(cam.x - c.c.x, cam.y - c.c.y, cam.z - c.c.z) - c.r * 0.8);
        const show = d < c.far;
        c.m.visible = show;
        if (!show) continue;
        const near = c.far > 1000 ? 130 : c.far > 500 ? 90 : 26;
        const far = c.far > 500 ? 620 : c.far;
        const k = d < near ? 1 : Math.max(c.keep, 1 - ((d - near) / (far - near)) * (1 - c.keep));
        (c.m.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil((c.m.userData.full as number) * k);
      }
      // Fewer leaves, each a little bigger, from far away.
      const g = 1 + 0.75 * clamp((dist - 200) / 420);
      vineMat.uniforms.uGrow.value = g;
      bushMat.uniforms.uGrow.value = g;
    },
    tris: () => group.children.reduce((n, m) => {
      const geo = (m as THREE.Mesh).geometry;
      return n + (m.visible ? ((geo.index?.count ?? 0) / 3) * ((geo as THREE.InstancedBufferGeometry).instanceCount === undefined || (geo as THREE.InstancedBufferGeometry).instanceCount === Infinity ? 1 : (geo as THREE.InstancedBufferGeometry).instanceCount) : 0);
    }, 0),
  };
}
