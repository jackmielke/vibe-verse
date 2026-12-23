/**
 * The inside of Planet Blueprint: the brass tunnel behind the round door, the
 * Filing Room with the root of the tree through the middle of it, the three
 * passages out to the canyons, and the First Garden under the open roof.
 *
 * Lamps are baked into the vertices, so all of it is two draw calls and the
 * leaves. Nothing in here is drawn unless you could see it.
 */
import * as THREE from "three";
import { rng } from "@/city/lifestar/kit";
import {
  CORRIDOR,
  CROWN,
  DOOR_THETA,
  DRAWERS,
  GATE,
  GATE_S,
  HALL,
  LAST_DRAWER,
  R,
  SHAFT,
  TUNNEL,
  Y1,
  YT,
  corridorTheta,
  polar,
  rhoIn,
  thetaAt,
  type V3,
} from "./layout";
import { Geo, IN, K, Leaves, at, bladeCard, leafCard, outward, type Frame, type Look, type Paint } from "./draw";
import type { Signs } from "./signs";

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export interface Seat {
  p: V3;
  theta: number;
}
export interface Interior {
  group: THREE.Group;
  hall: THREE.Group;
  crown: THREE.Group;
  /** The top of the tree, which you can see from the city. */
  canopy: THREE.Mesh;
  /** Things you bump into: [middle, half width, height]. */
  props: Array<{ p: V3; r: number; h: number }>;
  seats: Seat[];
  halos: V3[];
}

export function buildInterior(look: Look, signs: Signs, low: boolean): Interior {
  const rand = rng(911);
  const group = new THREE.Group(), hall = new THREE.Group(), crown = new THREE.Group();
  group.name = "blueprint-inside";
  group.add(hall, crown);
  const props: Interior["props"] = [], seats: Seat[] = [], halos: V3[] = [];
  const D: V3 = [Math.cos(DOOR_THETA), 0, Math.sin(DOOR_THETA)], S: V3 = [-Math.sin(DOOR_THETA), 0, Math.cos(DOOR_THETA)];

  // ---- Lamps ---------------------------------------------------------------------------------
  const lamps: Array<{ p: V3; i: number; r: number }> = [];
  for (let k = 0; k < 9; k++) lamps.push({ p: polar(DOOR_THETA + 0.35 + (k * TAU) / 9, 21, 17.5), i: 0.85, r: 9 });
  for (let k = 0; k < 6; k++) lamps.push({ p: polar(DOOR_THETA, 38 + k * 7.5, TUNNEL.y + 12.5), i: 1.15, r: 11 });
  for (let i = 0; i < 3; i++) for (const a of [38, 48, 58]) lamps.push({ p: polar(corridorTheta(i), a, YT + 4.4), i: 0.8, r: 4 });
  DRAWERS.forEach((d) => lamps.push({ p: [d[0], d[1] + 3.2, d[2]], i: 0.5, r: 3.4 }));
  for (let k = 0; k < 6; k++) lamps.push({ p: polar(k * 1.05 + 0.3, 12, Y1 + 2.6), i: 0.4, r: 4 });
  const warm = (p: V3, n: V3) => {
    let w = 0.05;
    for (const l of lamps) {
      const x = l.p[0] - p[0], y = l.p[1] - p[1], z = l.p[2] - p[2], q = x * x + y * y + z * z;
      if (q > l.r * l.r * 24) continue;
      const d = Math.sqrt(q) + 0.01, wrap = ((n[0] * x + n[1] * y + n[2] * z) / d) * 0.6 + 0.4;
      if (wrap > 0) w += (l.i * wrap) / (1 + q / (l.r * l.r));
    }
    return Math.min(2.2, w);
  };
  const IN_: Pick<Paint, "where" | "warm" | "ao"> = { where: IN.inside, warm, ao: 0.9 };
  const g = new Geo();
  const glow = (color: number, gain = 1.8): Paint => ({ kind: K.glow, color, gain, seed: rand() });
  const lamp = (gg: Geo, p: V3, cord: number) => {
    gg.rod([p[0], p[1] + 0.5, p[2]], [p[0], p[1] + cord, p[2]], 0.035, 0.035, 5, { kind: K.plain, color: 0x1d1c1a, ...IN_ });
    gg.mesh(new THREE.ConeGeometry(0.95, 0.62, low ? 12 : 20, 1, true), new THREE.Matrix4().setPosition(p[0], p[1] + 0.42, p[2]), { kind: K.metal, color: 0x2f6f68, ...IN_, warm: 0.3 });
    gg.mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.Matrix4().setPosition(p[0], p[1] + 0.16, p[2]), glow(0xffcf8a, 2.4));
    halos.push([p[0], p[1] + 0.1, p[2]]);
  };

  // ---- The tunnel ------------------------------------------------------------------------------
  const T = (a: number, r: number, x: number): V3 => {
    const b = Math.cos(a) * r;
    return [D[0] * x + S[0] * b, TUNNEL.y + Math.sin(a) * r, D[2] * x + S[2] * b];
  };
  const x0 = Math.sqrt(HALL.r ** 2 - 15 ** 2) - 0.2, x1 = 80.3;
  const n = low ? 36 : 64;
  g.grid(n, low ? 10 : 22, (u, v) => T(u * TAU, TUNNEL.r + 0.05, x0 + (x1 - x0) * v), { kind: K.metal, color: 0x86704e, seed: 0.1, ...IN_ }, (u, v) => [v * 48, u * 94], (_p, u) => {
    const c = -Math.cos(u * TAU);
    return [S[0] * c, -Math.sin(u * TAU), S[2] * c];
  });
  for (let k = 0; k < 9; k++) {
    // Ribs, each with a thread of light on its inner edge.
    const x = x0 + 3 + k * 5.35;
    for (const [r0, r1, dx0, dx1] of [[15, 14.2, 0, 0], [14.2, 14.2, 0, 0.7], [14.2, 15, 0.7, 0.7]] as const)
      g.grid(n, 1, (u, v) => T(u * TAU, r0 + (r1 - r0) * v, x + dx0 + (dx1 - dx0) * v), { kind: K.metal, color: 0x5f4d34, seed: 0.1, ...IN_ }, (u, v) => [v, u * 90]);
    g.grid(n, 1, (u, v) => T(-0.72 + (u * TAU * 4.6) / 6.283, 14.16, x + 0.28 + v * 0.14), glow(0xffc987, 1.7), () => [0, 0]);
  }
  // The floor: broad planks, a runner of drafting paper blue, and three broad steps at the door.
  const half = Math.sqrt(TUNNEL.r ** 2 - (TUNNEL.y - YT) ** 2) + 0.1;
  const F = (x: number, b: number, y: number): V3 => [D[0] * x + S[0] * b, y, D[2] * x + S[2] * b];
  g.grid(8, 16, (u, v) => F(x0 - 3 + (x1 - x0 + 3) * v, (u - 0.5) * 2 * half, YT + 0.01), { kind: K.paving, color: 0x9b8a70, seed: 0.2, ...IN_ }, (u, v) => [u * 22, v * 50]);
  g.grid(2, 14, (u, v) => F(x0 + 2 + (x1 - x0 - 8) * v, (u - 0.5) * 5, YT + 0.03), { kind: K.plain, color: 0x1c3f86, ...IN_ }, (u, v) => [u, v]);
  for (const b of [-2.35, 2.35]) g.grid(1, 14, (u, v) => F(x0 + 2 + (x1 - x0 - 8) * v, b + (u - 0.5) * 0.16, YT + 0.045), { kind: K.plain, color: 0xe9f1ff, ...IN_ }, () => [0, 0]);
  for (let k = 0; k < 7; k++) g.quad(F(74.4 + k * 0.85, -half + 1, YT + 0.03), F(74.4 + k * 0.85, half - 1, YT + 0.03), F(74.75 + k * 0.85, half - 1, YT + 0.03), F(74.75 + k * 0.85, -half + 1, YT + 0.03), { kind: K.metal, color: 0x6b6357, seed: 0.1, ...IN_ });
  {
    // The stair on the left, up to a door nobody has the key for.
    const side = 1;
    const fr = (x: number): Frame => ({ o: F(x, side * 11.7, YT), x: [-D[0], 0, -D[2]], y: [0, 1, 0], z: [-S[0] * side, 0, -S[2] * side] });
    const st: Paint = { kind: K.metal, color: 0x7a6a52, seed: 0.1, ...IN_ };
    for (let k = 0; k < 15; k++) g.box(fr(66 - k * 0.62), 0, k * 0.36 + 0.2, 0.55, 0.6, 0.1, 1.9, st);
    const a = fr(66), b = fr(57.2);
    for (const z of [1.45]) {
      g.rod(at(a, 0, 1.2, z), at(b, 0, 6.3, z), 0.05, 0.05, 6, st);
      g.rod(at(a, 0, 0.7, z), at(b, 0, 5.8, z), 0.03, 0.03, 5, st);
      for (let k = 0; k <= 14; k++) g.rod(at(fr(66 - k * 0.62), 0, k * 0.36 + 0.2, z), at(fr(66 - k * 0.62), 0, k * 0.36 + 1.3, z), 0.03, 0.03, 5, st);
    }
    const l = fr(54.6);
    g.box(l, 0, 5.2, 0.2, 4.6, 0.16, 2.6, st);
    for (let k = 0; k <= 10; k++) g.rod(at(l, -2.3 + k * 0.46, 5.3, 1.45), at(l, -2.3 + k * 0.46, 6.4, 1.45), 0.03, 0.03, 5, st);
    g.rod(at(l, -2.3, 6.4, 1.45), at(l, 2.3, 6.4, 1.45), 0.05, 0.05, 6, st);
    g.box(l, 0.4, 5.3, -1.6, 1.5, 2.5, 0.3, { kind: K.plain, color: 0x1f5b60, ...IN_ });
    g.box(l, 0.4, 8.0, -1.35, 0.5, 0.14, 0.2, glow(0xffb35c));
    props.push({ p: F(62, side * 10.9, YT), r: 1.2, h: 4 }, { p: F(65, side * 10.9, YT), r: 1.2, h: 2 }, { p: F(59, side * 10.9, YT), r: 1.2, h: 5 });
    // Plants, crates and a very long bench.
    const cr = fr(47);
    for (const [x, y, w] of [[0, 0, 1.3], [1.5, 0, 1.1], [0.5, 1.3, 1]]) g.box(cr, x, y, 1.5, w, w, w, { kind: K.plain, color: 0xa98350, ...IN_ });
    props.push({ p: F(46.6, side * 10.2, YT), r: 1.3, h: 1.9 });
  }

  // ---- The Filing Room ----------------------------------------------------------------------------
  const HT = low ? 72 : 144;
  g.grid(HT, 10, (u, v) => polar(u * TAU, HALL.r, YT + (HALL.edge - YT) * v), { kind: K.drawers, color: 0x6f8a86, seed: 0.3, ...IN_ }, (u, _v, p) => [u * TAU * HALL.r, p[1] - YT], (_p, u) => [-Math.cos(u * TAU), 0, -Math.sin(u * TAU)]);
  g.grid(HT, 8, (u, v) => {
    const a = (Math.PI / 2) * v, q = Math.cos(a) * HALL.r;
    const rho = Math.max(SHAFT.r, q);
    return polar(u * TAU, rho, HALL.edge + (HALL.dome - HALL.edge) * Math.sqrt(Math.max(0, 1 - (rho / HALL.r) ** 2)));
  }, { kind: K.concrete, color: 0x8a8172, seed: 0.4, ...IN_ }, (u, v) => [u * 200, v * 34]);
  for (let k = 0; k < 12; k++) {
    // Steel ribs to the ring at the top.
    const a = (k / 12) * TAU + 0.1;
    const pt = (v: number): V3 => {
      const rho = HALL.r - 0.3 - (HALL.r - SHAFT.r - 0.3) * v;
      return polar(a, rho, HALL.edge + (HALL.dome - HALL.edge) * Math.sqrt(Math.max(0, 1 - (rho / HALL.r) ** 2)) - 0.25);
    };
    for (let j = 0; j < 8; j++) g.rod(pt(j / 8), pt((j + 1) / 8), 0.3, 0.3, 6, { kind: K.metal, color: 0x6a5c46, seed: 0.1, ...IN_ });
    if (Math.abs(Math.sin((a - DOOR_THETA) / 2)) > 0.27) g.rod(polar(a, HALL.r - 0.2, YT + 5.4), pt(0), 0.28, 0.28, 6, { kind: K.metal, color: 0x6a5c46, seed: 0.1, ...IN_ });
  }
  // The shaft up to the garden.
  g.grid(low ? 28 : 48, 3, (u, v) => polar(u * TAU, SHAFT.r + 0.02, HALL.dome - 0.6 + (Y1 + 1 - HALL.dome + 0.6) * v), { kind: K.stone, color: 0x8d8676, seed: 0.3, ...IN_, ao: 1 }, (u, v) => [u * 44, v * 10]);
  // A gallery half way up, for reaching the top drawers.
  {
    const y = 18.4, steel: Paint = { kind: K.metal, color: 0x5f543f, seed: 0.1, ...IN_ };
    const span = [DOOR_THETA + 0.62, DOOR_THETA + TAU - 0.62], len = span[1] - span[0], N = low ? 40 : 80;
    g.grid(N, 1, (u, v) => polar(span[0] + len * u, HALL.r - 0.1 - 2 * v, y), steel, (u, v) => [u * 170, v * 2]);
    g.grid(N, 1, (u, v) => polar(span[0] + len * u, HALL.r - 2.1, y - 0.35 * v), steel, (u, v) => [u * 170, v]);
    for (const h of [0.55, 1.05]) for (let k = 0; k < N; k++) g.rod(polar(span[0] + (len * k) / N, HALL.r - 2.1, y + h), polar(span[0] + (len * (k + 1)) / N, HALL.r - 2.1, y + h), 0.035, 0.035, 4, steel);
    for (let k = 0; k <= N; k += 1) g.rod(polar(span[0] + (len * k) / N, HALL.r - 2.1, y), polar(span[0] + (len * k) / N, HALL.r - 2.1, y + 1.05), 0.03, 0.03, 4, steel);
  }
  // Floor: paving with a compass of brass, and blue between.
  g.grid(HT, 5, (u, v) => polar(u * TAU, 3.4 + (HALL.r - 3.4) * v, YT), { kind: K.paving, color: 0x8f8474, seed: 0.6, ...IN_ }, (_u, _v, p) => [p[0], p[2]], () => [0, 1, 0]);
  for (const [r, w, c] of [[30.6, 0.18, 0xd8a850], [15.5, 0.14, 0xd8a850], [16.1, 0.5, 0x1c3f86]] as const)
    g.grid(HT, 1, (u, v) => polar(u * TAU, r + w * v, YT + 0.02), { kind: c === 0x1c3f86 ? K.plain : K.metal, color: c, seed: 0.1, ...IN_ }, (u) => [u * 90, 0], () => [0, 1, 0]);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU, r1 = k % 6 ? 17.6 : 29.8;
    g.quad(polar(a - 0.004, 16.6, YT + 0.025), polar(a + 0.004, 16.6, YT + 0.025), polar(a + 0.003, r1, YT + 0.025), polar(a - 0.003, r1, YT + 0.025), { kind: K.metal, color: 0xd8a850, seed: 0.1, ...IN_ }, undefined, [0, 1, 0]);
  }
  lamps.slice(0, 9).forEach((l) => lamp(g, l.p, 21.5 - Math.hypot(l.p[0], l.p[2]) * 0.08));
  lamps.slice(9, 15).forEach((l) => lamp(g, l.p, 2.1));

  // The passages out to the canyons, and the ones up in the garden.
  const passage = (gg: Geo, th: number, a0: number, a1: number, h2: number, h: number, y: number, o: Pick<Paint, "where" | "warm" | "ao">) => {
    const Q = (a: number, b: number, yy: number): V3 => [Math.cos(th) * a - Math.sin(th) * b, yy, Math.sin(th) * a + Math.cos(th) * b];
    const L = a1 - a0;
    for (const s of [-1, 1]) gg.grid(8, 2, (u, v) => Q(a0 + L * u, s * h2, y + h * v), { kind: K.concrete, color: 0x7f786b, seed: 0.3 + s * 0.2, ...o }, (u, v) => [u * L, v * h]);
    gg.grid(8, 2, (u, v) => Q(a0 + L * u, (v - 0.5) * 2 * h2, y + h), { kind: K.concrete, color: 0x7f786b, ...o }, (u, v) => [u * L, v * 5]);
    gg.grid(8, 2, (u, v) => Q(a0 + L * u, (v - 0.5) * 2 * h2, y + 0.015), { kind: K.paving, color: 0x8f8474, ...o }, (u, v) => [v * 5, u * L], () => [0, 1, 0]);
    // A frame at each end.
    for (const [a, w] of [[a0 + 0.15, 0.5], [a1 - 0.3, 0.55]]) {
      const fr: Frame = { o: Q(a, 0, y), x: [-Math.sin(th), 0, Math.cos(th)], y: [0, 1, 0], z: [Math.cos(th), 0, Math.sin(th)] };
      const p: Paint = { kind: K.metal, color: 0x6a5c46, seed: 0.1, ...o };
      for (const s of [-1, 1]) gg.box(fr, s * (h2 + 0.1), 0, 0, 0.5, h + 0.3, w * 2, p);
      gg.box(fr, 0, h - 0.05, 0, h2 * 2 + 0.7, 0.42, w * 2, p);
    }
    return Q;
  };
  for (let i = 0; i < 3; i++) {
    const th = corridorTheta(i);
    const Q = passage(g, th, HALL.r - 0.8, rhoIn(0.5) + 1, CORRIDOR.half, CORRIDOR.h, YT, IN_);
    for (const a of [38, 48, 58]) for (const s of [-1, 1]) {
      const fr: Frame = { o: Q(a, s * (CORRIDOR.half - 0.06), YT + 3.1), x: [Math.cos(th), 0, Math.sin(th)], y: [0, 1, 0], z: [Math.sin(th) * s, 0, -Math.cos(th) * s] };
      g.box(fr, 0, 0, 0.06, 0.34, 0.6, 0.12, glow(0xffc987, 1.9));
      g.box(fr, 0, -0.1, 0.05, 0.5, 0.1, 0.24, { kind: K.metal, color: 0x6a5c46, ...IN_ });
    }
    // The canyon's name, over the way out.
    const uv = [signs.names.steps, signs.names.cut, signs.names.pour][i];
    const fr = outward(polar(th, HALL.r - 1.35, YT), th, Math.PI);
    g.quad(at(fr, 1.9, 5.7, 0), at(fr, -1.9, 5.7, 0), at(fr, -1.9, 6.9, 0), at(fr, 1.9, 6.9, 0), { kind: K.sign, color: 0xffffff, ...IN_, warm: 0.9 }, [uv.u0, uv.v0, uv.u1, uv.v1], fr.z);
    g.box(fr, 0, 5.62, -0.12, 3.95, 1.36, 0.16, { kind: K.plain, color: 0x4a3420, ...IN_ });
  }

  // ---- The root ------------------------------------------------------------------------------------
  const bark: Paint = { kind: K.bark, color: 0x7a5a3c, ...IN_ };
  const cr = new Geo();
  const IC: Pick<Paint, "where" | "warm" | "ao"> = { where: IN.crown, warm: (p, nn) => warm(p, nn) * 0.8, ao: 1 };
  const strand = (gg: Geo, pts: V3[], r0: number, r1: number, o: Paint, seg = 8) => {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const m = Math.max(4, pts.length * (low ? 2 : 4));
    const fr = c.computeFrenetFrames(m, false);
    gg.grid(seg, m, (u, v) => {
      const k = Math.min(m, Math.round(v * m)), p = c.getPoint(k / m), a = u * TAU, r = (r0 + (r1 - r0) * v) * (1 + 0.14 * Math.sin(a * 3 + v * 9));
      const N = fr.normals[k], B = fr.binormals[k];
      return [p.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, p.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, p.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r];
    }, o, (u, v) => [u * 6 * r0, v * c.getLength()], (_p, u, v) => {
      const k = Math.min(m, Math.round(v * m)), a = u * TAU, N = fr.normals[k], B = fr.binormals[k];
      return [N.x * Math.cos(a) + B.x * Math.sin(a), N.y * Math.cos(a) + B.y * Math.sin(a), N.z * Math.cos(a) + B.z * Math.sin(a)];
    });
  };
  const sway = (k: number, y: number) => (k / 7) * TAU + y * 0.055 + 0.5 * Math.sin(y * 0.11 + k);
  for (let k = 0; k < 7; k++) {
    const pts: V3[] = [];
    for (let y = YT - 1; y <= Y1 + 1; y += 6.4) pts.push(polar(sway(k, y), 1.9 + 0.5 * Math.sin(y * 0.2 + k * 2), y));
    strand(g, pts, 1.45, 1.15, bark, low ? 7 : 10);
  }
  g.rod([0, YT - 1, 0], [0, Y1 + 1, 0], 2.0, 1.8, 10, bark);
  for (let k = 0; k < 11; k++) {
    // Toes: over the floor and off between the drawers.
    const a = (k / 11) * TAU + 0.2;
    if (Math.abs(Math.atan2(Math.sin(a - DOOR_THETA), Math.cos(a - DOOR_THETA))) < 0.3) continue;
    const far = 9 + rand() * 9, b = a + (rand() - 0.5) * 0.7;
    strand(g, [polar(a, 1.8, YT + 5.5), polar(a, 3.3, YT + 1.6), polar(a + 0.05, 5.6, YT + 0.18), polar((a + b) / 2, (5.6 + far) / 2, YT + 0.16), polar(b, far, YT - 0.05), polar(b, far + 1.6, YT - 0.4)], 0.62, 0.08, bark, 7);
  }
  for (let k = 0; k < 9; k++) {
    // And round the dome, which is why some drawers will not shut.
    const a = (k / 9) * TAU + 0.5;
    const pts: V3[] = [polar(a, 2.2, 34), polar(a + 0.1, 8, 37.2)];
    for (let j = 1; j <= 5; j++) {
      const rho = 8 + j * 5.05;
      pts.push(polar(a + 0.1 + 0.06 * j * Math.sin(k * 3 + j), Math.min(HALL.r - 0.35, rho), HALL.edge + (HALL.dome - HALL.edge) * Math.sqrt(Math.max(0, 1 - (Math.min(33.8, rho) / HALL.r) ** 2)) - 0.5));
    }
    pts.push(polar(a + 0.24, HALL.r - 0.3, 25), polar(a + 0.2, HALL.r - 0.25, 19.6 + rand() * 3));
    strand(g, pts, 0.5, 0.1, bark, 6);
  }

  // Drawers left open, some with a garden in them.
  const leaves = new Leaves();
  const tuft = (l: Leaves, c: V3, r: number, m: number, where: number, shade = 0.8) => {
    for (let k = 0; k < (low ? m * 0.5 : m); k++) {
      const a = rand() * TAU, h = rand() * 1.2 - 0.2, q = Math.sqrt(Math.max(0, 1 - h * h)), nn: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], s = 0.6 + rand() * 0.45;
      l.add([c[0] + nn[0] * r * s, c[1] + nn[1] * r * s * 0.8, c[2] + nn[2] * r * s], nn, { swing: 0.03, turn: rand() * TAU, size: (low ? 0.6 : 0.42) * (0.7 + rand() * 0.6), shade: shade * (0.6 + 0.4 * h), where });
    }
  };
  for (let k = 0; k < (low ? 60 : 130); k++) {
    const th = rand() * TAU, y = YT + 0.72 * Math.floor(1 + rand() * 34);
    const dA = Math.abs(Math.atan2(Math.sin(th - DOOR_THETA), Math.cos(th - DOOR_THETA)));
    if (dA < 0.55 && y < 31) continue;
    if (y < YT + 6 && [0, 1, 2].some((i) => Math.abs(Math.atan2(Math.sin(th - corridorTheta(i)), Math.cos(th - corridorTheta(i)))) < 0.14)) continue;
    if (Math.abs(y - 18.4) < 0.8) continue;
    const fr = outward(polar(th, HALL.r, y), th, Math.PI), o = 0.35 + rand() * 0.75;
    g.box(fr, 0, 0.04, o / 2, 1.05, 0.6, o, { kind: K.plain, color: 0x5f7a76, ...IN_ }, "b");
    g.box(fr, 0, 0.3, o + 0.02, 0.28, 0.07, 0.06, { kind: K.metal, color: 0xe0b050, ...IN_ });
    if (rand() < 0.55) for (let j = 0; j < 4; j++) g.box(fr, 0, 0.5, 0.12 + j * 0.16 * o, 0.8, 0.32 + rand() * 0.12, 0.03, { kind: K.plain, color: j % 2 ? 0xe9dfc3 : 0xd9ccb0, ...IN_ });
    else tuft(leaves, at(fr, 0, 0.7, o * 0.5), 0.5, 18, IN.inside);
    if (rand() < 0.1) halos.push(at(fr, 0, 0.9, o * 0.5));
  }
  // Desks, ladders and leaning towers of paper.
  for (const [a, r] of [[0.74, 18], [2.75, 20], [5.0, 21]] as const) {
    const th = DOOR_THETA + a, fr = outward(polar(th, r, YT), th, 0.5);
    const wood: Paint = { kind: K.plain, color: 0x6b4a2c, ...IN_ };
    g.box(fr, 0, 0.9, 0, 2.6, 0.1, 1.2, wood);
    for (const x of [-1, 1]) g.box(fr, x * 0.95, 0, 0, 0.6, 0.9, 1.05, wood);
    for (let k = 0; k < 9; k++) g.box({ ...fr, o: at(fr, -0.7 + (k % 3) * 0.12, 1.0 + k * 0.09, (k % 2) * 0.06) }, 0, 0, 0, 0.62, 0.085, 0.46, { kind: K.plain, color: k % 2 ? 0xe9dfc3 : 0xd6c8a6, ...IN_ });
    g.rod(at(fr, 0.8, 1, 0.2), at(fr, 0.7, 1.6, 0.1), 0.03, 0.03, 5, { kind: K.metal, color: 0xe0b050, ...IN_ });
    g.box(fr, 0.6, 1.55, 0.1, 0.5, 0.16, 0.24, { kind: K.plain, color: 0x1f6e4a, ...IN_, warm: 0.8 });
    g.box(fr, 0.6, 1.52, 0.1, 0.42, 0.03, 0.18, glow(0xffd9a0, 2));
    props.push({ p: polar(th, r, YT), r: 1.1, h: 1.1 });
  }
  for (const [a, l] of [[1.35, 0.1], [3.5, -0.1], [4.55, 0.1]] as const) {
    const th = DOOR_THETA + a, fr = outward(polar(th, HALL.r - 0.3, YT), th, Math.PI), wood: Paint = { kind: K.plain, color: 0x8a6238, ...IN_ };
    for (const x of [-0.35, 0.35]) g.rod(at(fr, x, 0, 2.6), at(fr, x + l * 4, 13.6, 0.35), 0.06, 0.06, 5, wood);
    for (let k = 1; k < 26; k++) g.rod(at(fr, -0.35 + (l * 4 * k) / 26, (13.6 * k) / 26, 2.6 - (2.25 * k) / 26), at(fr, 0.35 + (l * 4 * k) / 26, (13.6 * k) / 26, 2.6 - (2.25 * k) / 26), 0.035, 0.035, 4, wood);
  }
  // The Bureau's tape, cut and left hanging across the way to the drawers.
  for (const [a, b, y] of [[0.95, 1.22, 7.4], [2.35, 2.75, 11], [4.0, 4.3, 8.4], [5.2, 5.5, 12]] as const) {
    const uv = signs.tape;
    for (const [s0, s1] of [[0, 0.46], [0.55, 1]]) g.grid(10, 1, (u, v) => {
      const k = s0 + (s1 - s0) * u, loose = s0 === 0 ? k / 0.46 : (1 - k) / 0.45;
      return polar(DOOR_THETA + a + (b - a) * k, HALL.r - 0.5 - 0.6 * loose * loose, y + 0.42 * v - 3.2 * loose * loose);
    }, { kind: K.sign, color: 0xffffff, ...IN_ }, (u, v) => [uv.u0 + (uv.u1 - uv.u0) * (s0 + (s1 - s0) * u), uv.v0 + (uv.v1 - uv.v0) * v]);
  }
  // The six cabinets that came open, and the small one behind the root.
  const cabinet = (p: V3, uv: { u0: number; v0: number; u1: number; v1: number }, color: number) => {
    const th = Math.atan2(p[2], p[0]), fr = outward([p[0] + Math.cos(th) * 1.5, YT, p[2] + Math.sin(th) * 1.5], th, Math.PI);
    g.box(fr, 0, 0, 0, 1.7, 2.7, 1.2, { kind: K.metal, color: 0x5f7a76, seed: 0.1, ...IN_ });
    for (const y of [0.12, 0.92]) {
      g.box(fr, 0, y, 0.61, 1.5, 0.7, 0.05, { kind: K.plain, color: 0x6f8f8a, ...IN_ });
      g.box(fr, 0, y + 0.4, 0.66, 0.4, 0.08, 0.06, { kind: K.metal, color: 0xe0b050, ...IN_ });
    }
    g.box(fr, 0, 1.75, 1.05, 1.5, 0.62, 0.9, { kind: K.plain, color: 0x6f8f8a, ...IN_ });
    g.box(fr, 0, 2.3, 1.02, 1.36, 0.05, 0.78, glow(color, 1.5));
    g.quad(at(fr, 0.8, 2.86, 0.4), at(fr, -0.8, 2.86, 0.4), at(fr, -0.8, 3.78, 0.4), at(fr, 0.8, 3.78, 0.4), { kind: K.sign, color: 0xffffff, ...IN_, warm: 1 }, [uv.u0, uv.v0, uv.u1, uv.v1], fr.z);
    g.box(fr, 0, 2.7, 0.33, 1.7, 1.14, 0.1, { kind: K.plain, color: 0x4a3420, ...IN_ });
    props.push({ p: [p[0] + Math.cos(th) * 1.7, YT, p[2] + Math.sin(th) * 1.7], r: 0.85, h: 2.7 });
  };
  DRAWERS.forEach((d, i) => cabinet(d, signs.drawers[i], [0xffd166, 0xffffff, 0xff9f5c, 0x9dffb0, 0x8fd4ff, 0x7de8ff][i]));
  cabinet(LAST_DRAWER, signs.last, 0x3a2f22);
  // The door's own sign, and a notice or two inside the tunnel.
  {
    const fr: Frame = { o: F(72.5, -9.6, YT), x: [-S[0], 0, -S[2]], y: [0, 1, 0], z: D };
    const uv = signs.names.door;
    for (const zz of [0.06]) g.quad(at(fr, -1.6, 1.5, zz), at(fr, 1.6, 1.5, zz), at(fr, 1.6, 2.5, zz), at(fr, -1.6, 2.5, zz), { kind: K.sign, color: 0xffffff, ...IN_ }, [uv.u0, uv.v0, uv.u1, uv.v1], D);
    g.box(fr, 0, 1.45, 0, 3.3, 1.1, 0.1, { kind: K.plain, color: 0x4a3420, ...IN_ });
    for (const x of [-1.4, 1.4]) g.box(fr, x, 0, 0, 0.12, 1.5, 0.1, { kind: K.plain, color: 0x4a3420, ...IN_ });
    signs.notices.slice(0, 3).forEach((q, k) => {
      const f2: Frame = { o: F(41 + k * 2.2, -11.4, YT + 1.2), x: D, y: [0, 1, 0], z: S };
      g.quad(at(f2, 0.55, 0, 0.3), at(f2, -0.55, 0, 0.3), at(f2, -0.6, 1.4, 0.1), at(f2, 0.5, 1.4, 0.1), { kind: K.sign, color: 0xffffff, ...IN_ }, [q.u1, q.v0, q.u0, q.v1], S);
    });
  }
  {
    const m = new THREE.Mesh(g.geometry(), look.solid);
    m.name = "blueprint-filing-room";
    hall.add(m);
  }

  // ---- The First Garden ---------------------------------------------------------------------------------
  const CT = low ? 60 : 120;
  cr.grid(CT, 6, (u, v) => polar(u * TAU, SHAFT.ring + (CROWN.r - SHAFT.ring) * v, Y1), { kind: K.grass, color: 0x5f8a26, ...IC }, (u, v) => [u * 200, v * 40], () => [0, 1, 0]);
  cr.grid(CT, 6, (u, v) => polar(u * TAU, CROWN.r, Y1 + (75 - Y1) * v), { kind: K.wall, color: 0x8b8577, seed: 0.35, ...IC, ao: (p) => 0.55 + 0.4 * clamp((75 - p[1]) / 25) }, (u, _v, p) => [u * 289, p[1]], (_p, u) => [-Math.cos(u * TAU), 0, -Math.sin(u * TAU)]);
  cr.grid(CT, 4, (u, v) => {
    const rho = CROWN.r - (CROWN.r - CROWN.oculus) * v;
    return polar(u * TAU, rho, Math.sqrt(CROWN.shell ** 2 - rho * rho) - 0.02);
  }, { kind: K.concrete, color: 0x7f796c, seed: 0.55, ...IC, ao: 0.6 }, (u, v) => [u * 250, v * 14]);
  // The lip of the roof.
  const rim: Paint = { kind: K.concrete, color: 0xb3afa5, seed: 0.7, where: IN.open, ao: 0.95 };
  const yR = Math.sqrt(R * R - 34 * 34);
  const lipP: Array<[number, number]> = [[36.6, Math.sqrt(R * R - 36.6 ** 2) - 0.05], [36.5, Math.sqrt(R * R - 36.5 ** 2) + 0.5], [34, yR + 0.55], [33.8, 81.1]];
  for (let j = 0; j < 3; j++) cr.grid(CT, 1, (u, v) => polar(u * TAU, lipP[j][0] + (lipP[j + 1][0] - lipP[j][0]) * v, lipP[j][1] + (lipP[j + 1][1] - lipP[j][1]) * v), rim, (u, v) => [u * 220, v * 2.6]);
  // The wall round the hole in the floor.
  const st: Paint = { kind: K.stone, color: 0x9b958a, seed: 0.4, ...IC };
  cr.grid(low ? 28 : 48, 1, (u, v) => polar(u * TAU, SHAFT.ring, Y1 + v), st, (u, v) => [u * 48, v]);
  cr.grid(low ? 28 : 48, 1, (u, v) => polar(u * TAU, SHAFT.r + (SHAFT.ring - SHAFT.r) * v, Y1 + 1), { ...st, color: 0xb1aa9a }, (u, v) => [u * 48, v * 0.6]);
  // Paths: a ring, three spokes to the canyons, and one to where the root lets you off.
  const path: Paint = { kind: K.paving, color: 0x9b9382, ...IC };
  cr.grid(CT, 1, (u, v) => polar(u * TAU, 9.4 + 2.8 * v, Y1 + 0.02), path, (u, v) => [u * 66, v * 2.8], () => [0, 1, 0]);
  const beds = new Leaves(), blades = new Leaves();
  const spokes = [0, 1, 2].map((i) => thetaAt(i, GATE_S));
  for (let i = 0; i < 3; i++) {
    const th = spokes[i];
    const Q = (a: number, b: number, y: number): V3 => [Math.cos(th) * a - Math.sin(th) * b, y, Math.sin(th) * a + Math.cos(th) * b];
    cr.grid(8, 1, (u, v) => Q(12 + 34 * u, (v - 0.5) * 3.4, Y1 + 0.022), path, (u, v) => [v * 3.4, u * 34], () => [0, 1, 0]);
    passage(cr, th, CROWN.r - 0.6, rhoIn(GATE_S) + 1, GATE.half, GATE.h, Y1, { where: IN.inside, warm: 0.5, ao: 1 });
    if (i === 2) cr.grid(16, 1, (u, v) => Q(7.7 + 44 * u, 2.2 + 1.1 * v + 0.35 * Math.sin(u * 14), Y1 + 0.05), { kind: K.water, color: 0xffffff, seed: 0.35, ...IC }, (u, v) => [v * 2, u * 44], () => [0, 1, 0]);
  }
  const clear = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    if (r < 12.6 || r > CROWN.r - 0.6) return false;
    return spokes.every((th) => x * Math.cos(th) + z * Math.sin(th) < 0 || Math.abs(-x * Math.sin(th) + z * Math.cos(th) - 0.6) > 3.2);
  };
  const step = low ? 1.1 : 0.62;
  for (let x = -46; x <= 46; x += step) for (let z = -46; z <= 46; z += step) {
    const px = x + (rand() - 0.5) * step, pz = z + (rand() - 0.5) * step;
    if (clear(px, pz)) blades.add([px, Y1, pz], [0, 1, 0], { swing: 0.12, turn: rand() * TAU, size: 0.3 + rand() * 0.35 + (Math.hypot(px, pz) > 40 ? 0.4 : 0), shade: 0.95, where: IN.crown });
  }
  // Ivy down the wall, bushes at the foot of it.
  for (let k = 0; k < (low ? 50 : 120); k++) {
    const a = rand() * TAU, len = 3 + rand() * 13;
    let y = 74.5;
    if (spokes.some((t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 0.1 && len > 12)) continue;
    for (; y > 74.5 - len; y -= low ? 0.7 : 0.4) beds.add(polar(a + (rand() - 0.5) * 0.02, CROWN.r - 0.25, y), [-Math.cos(a) * 0.8, 0.5, -Math.sin(a) * 0.8], { swing: 0.03, turn: Math.PI + (rand() - 0.5) * 2, size: low ? 0.8 : 0.55, shade: 0.75, where: IN.open });
  }
  for (let k = 0; k < 40; k++) {
    const a = rand() * TAU, r = 41 + rand() * 3.5, p = polar(a, r, Y1 + 0.4);
    if (clear(p[0], p[2]) && clear(p[0] * 0.97, p[2] * 0.97)) tuft(beds, p, 1 + rand(), 46, IN.open, 0.8);
  }
  // Benches that face the tree.
  for (const a of [0.35, 2.3, 4.45]) {
    const th = DOOR_THETA + a, p = polar(th, 14.6, Y1), fr = outward(p, th, Math.PI), wood: Paint = { kind: K.plain, color: 0x8a6238, ...IC };
    for (let k = 0; k < 4; k++) cr.box(fr, 0, 0.45, -0.22 + k * 0.15, 2.4, 0.06, 0.12, wood);
    for (let k = 0; k < 3; k++) cr.box(fr, 0, 0.62 + k * 0.17, -0.36 - k * 0.04, 2.4, 0.12, 0.05, wood);
    for (const x of [-1, 1]) cr.box(fr, x, 0, 0, 0.12, 0.46, 0.6, { kind: K.metal, color: 0x3b4046, ...IC });
    seats.push({ p: [p[0], Y1 + 0.51, p[2]], theta: th });
  }
  // The cardboard city, flattened once, stood back up and taped.
  {
    const c = polar(DOOR_THETA + Math.PI + 0.75, 22, Y1), fr = outward(c, DOOR_THETA + Math.PI + 0.75, Math.PI);
    const card = [0xc79a5f, 0xb98a50, 0xd3a86e, 0xa97b45];
    cr.box(fr, 0, 0, 0, 7.4, 0.34, 5.4, st);
    cr.box(fr, 0, 0.34, 0, 7, 0.06, 5, { kind: K.plain, color: 0xe6d5ad, ...IC });
    for (let x = 0; x < 6; x++) for (let z = 0; z < 4; z++) {
      if ((x === 2 && z === 1) || rand() < 0.08) continue;
      const w = 0.55 + rand() * 0.3, h = 0.6 + rand() * 1.9 * (1 - Math.abs(x - 2.5) / 4), X = -2.9 + x * 1.16, Z = -1.8 + z * 1.2;
      const f2 = { ...fr, o: at(fr, X, 0.4, Z) };
      cr.box(f2, 0, 0, 0, w, h, w, { kind: K.plain, color: card[(x + z * 3) % 4], ...IC });
      cr.box(f2, 0, h * 0.55, 0, w + 0.02, 0.09, w + 0.02, { kind: K.plain, color: 0xe9dca8, ...IC });
      for (let q = 0; q < Math.floor(h / 0.4); q++) for (const s of [-1, 1]) cr.box(f2, s * w * 0.24, 0.16 + q * 0.4, w / 2, 0.13, 0.17, 0.015, { kind: K.plain, color: (q + x + z) % 3 ? 0x5a4630 : 0xffd98a, ...IC });
    }
    // And a small cardboard robot standing in the middle of it.
    const v2 = { ...fr, o: at(fr, -2.9 + 2 * 1.16, 0.4, -0.6) };
    cr.box(v2, 0, 0, 0, 0.3, 0.34, 0.24, { kind: K.plain, color: 0xd3a86e, ...IC });
    cr.box(v2, 0, 0.36, 0, 0.42, 0.32, 0.3, { kind: K.plain, color: 0xdcb47a, ...IC });
    for (const s of [-1, 1]) cr.box(v2, s * 0.1, 0.48, 0.16, 0.08, 0.1, 0.01, { kind: K.plain, color: 0x16202a, ...IC });
    props.push({ p: c, r: 3.1, h: 1.2 });
    const uv = signs.names.garden, b = outward(polar(DOOR_THETA + 0.34, 11.9, Y1), DOOR_THETA + 0.34, Math.PI);
    cr.quad(at(b, 1.3, 1, 0), at(b, -1.3, 1, 0), at(b, -1.3, 1.82, 0), at(b, 1.3, 1.82, 0), { kind: K.sign, color: 0xffffff, ...IC }, [uv.u0, uv.v0, uv.u1, uv.v1], b.z);
    cr.box(b, 0, 0.95, -0.1, 2.7, 0.92, 0.1, { kind: K.plain, color: 0x4a3420, ...IC });
    for (const s of [-1, 1]) cr.box(b, s * 1.1, 0, -0.1, 0.1, 1, 0.1, { kind: K.plain, color: 0x4a3420, ...IC });
  }

  // The tree. It goes out through the roof.
  const bc: Paint = { kind: K.bark, color: 0x7a5a3c, ...IC };
  for (let k = 0; k < 7; k++) {
    const pts: V3[] = [];
    for (let y = Y1 - 1; y <= 79; y += 5) pts.push(polar(sway(k, y), Math.max(0.7, 1.9 - (y - Y1) * 0.035 + 0.3 * Math.sin(y * 0.2 + k * 2)), y));
    strand(cr, pts, 1.2, 0.8, bc, low ? 6 : 9);
  }
  cr.rod([0, Y1 - 1, 0], [0, 80, 0], 1.9, 1.2, 9, bc);
  const canopy = new Leaves();
  const puff = (c: V3, r: number, m: number) => {
    for (let k = 0; k < (low ? m * 0.4 : m); k++) {
      const a = rand() * TAU, h = rand() * 1.5 - 0.5, q = Math.sqrt(Math.max(0, 1 - Math.min(1, h * h))), nn: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], s = 0.72 + rand() * 0.34;
      canopy.add([c[0] + nn[0] * r * s, c[1] + nn[1] * r * s * 0.72, c[2] + nn[2] * r * s], nn, { swing: 0.12, turn: rand() * TAU, size: (low ? 1.7 : 1.15) * (0.7 + rand() * 0.6), shade: clamp(0.35 + 0.65 * (h * 0.5 + 0.5)), where: IN.crown });
    }
  };
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4, out = 7 + (k % 4) * 3.6, y = 86 + ((k * 7) % 5) * 2.4 + (k % 4 === 0 ? 3 : 0);
    const e = polar(a, out, y);
    strand(cr, [polar(a, 0.6, 68 + (k % 5) * 2.2), polar(a, out * 0.35, 77 + (k % 3)), polar(a + 0.12, out * 0.75, y - 4), e], 0.62, 0.14, bc, 6);
    puff([e[0], e[1] + 1.2, e[2]], 4.6 + rand() * 1.8, 420);
    puff(polar(a + 0.3, out * 0.7, y + 2.4), 3.6, 220);
  }
  puff([0, 101, 0], 6, 480);
  {
    const m = new THREE.Mesh(cr.geometry(), look.solid);
    m.name = "blueprint-garden";
    crown.add(m);
  }
  const leaf = leafCard();
  const l1 = leaves.mesh(leaf, look.leaf(false, 0x1f4413, 0x5f922e), rand, "blueprint-filing-leaves");
  hall.add(l1);
  const l2 = beds.mesh(leaf, look.leaf(false, 0x1a3b10, 0x598a2e), rand, "blueprint-garden-leaves");
  const l3 = blades.mesh(bladeCard(low ? 3 : 4), look.leaf(true, 0x2a5a10, 0x8fc23a), rand, "blueprint-garden-grass");
  crown.add(l2, l3);
  {
    // Moss planted the form that said the tree was not allowed. It came up daisies.
    const f = new Geo();
    const pl = (color: number): Paint => ({ kind: K.plain, color, where: IN.crown, warm: 0.4 });
    f.rod([0, 0, 0], [0.03, 0.34, 0], 0.018, 0.012, 3, pl(0x4f8a2a));
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU, r = (t: number, l: number, y: number): V3 => [0.03 + Math.cos(a + t) * l, y, Math.sin(a + t) * l];
      f.quad([0.03, 0.345, 0], r(-0.26, 0.11, 0.36), r(0, 0.17, 0.35), r(0.26, 0.11, 0.36), pl(0xfffaf0), undefined, [0, 1, 0]);
    }
    f.mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.Matrix4().makeScale(1, 0.6, 1).setPosition(0.03, 0.36, 0), pl(0xffc22e));
    const n = low ? 110 : 340, m = new THREE.InstancedMesh(f.geometry(), look.solid, n);
    m.name = "blueprint-daisies";
    m.frustumCulled = false;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    // They grow in drifts, as daisies do.
    const drifts = Array.from({ length: 11 }, () => polar(rand() * TAU, 13.5 + rand() * 24, Y1));
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0;
      for (let t = 0; t < 12; t++) {
        const c = drifts[i % drifts.length], a = rand() * TAU, r = 4.2 * Math.sqrt(rand());
        x = c[0] + Math.cos(a) * r;
        z = c[2] + Math.sin(a) * r;
        if (Math.hypot(x, z) > 12.6 && Math.hypot(x, z) < 42 && clear(x, z)) break;
      }
      const s = 0.95 + rand() * 0.75;
      m.setMatrixAt(i, M.compose(new THREE.Vector3(x, Y1, z), q.setFromEuler(e.set((rand() - 0.5) * 0.35, rand() * TAU, (rand() - 0.5) * 0.35)), new THREE.Vector3(s, s, s)));
    }
    crown.add(m);
  }
  const top = canopy.mesh(leaf, look.leaf(false, 0x24510f, 0x7cae38), rand, "blueprint-tree");
  group.add(top);
  return { group, hall, crown, canopy: top, props, seats, halos };
}
