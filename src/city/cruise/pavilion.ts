/**
 * The Owner's Lounge from out on deck. Behind the door is the photoreal room
 * (src/lounge); this is the same room from outside, built round it wall for
 * wall in the room's own metres, so nothing changes size when you step in.
 *
 * What you see through the glass is that room too: a light copy of it with the
 * finished picture printed on (scripts/lounge/window.mjs), one print for each
 * of midday, golden hour and evening. It is fetched when somebody comes near
 * the ship and not before. The walnut door is a real leaf on a hinge, but it is
 * the photoreal door that opens (src/lounge/crossing.ts), so out here it is only
 * ever shut, or gone while you are going through.
 *
 * No real lights: lamps and the soffit are emissive, and what they throw on the
 * wall and the deck is a painted glow.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { softDot } from "@/city/softDot";
import { BRIDGE, LOUNGE, PLANTER, RAIL_H, SUN, fromRoom } from "./layout";

export type Hour = "noon" | "golden" | "night";
export interface Pavilion {
  group: THREE.Group;
  update(dt: number, player: THREE.Vector3, hour: Hour, nightK: number): void;
  /** Take the leaf off its hinges, and the copy of the room away, while the real ones are in their place. */
  openUp(leaf: boolean, room: boolean): void;
  ready(): boolean;
  dispose(): void;
}
/** Bump when a public/lounge/window* file changes. */
const V = 1;
const BASE = "/lounge/";
const NEAR = 95;
/** Seen from out in the evening the room reads brighter than it does from inside it. */
const GAIN: Record<Hour, number> = { noon: 1, golden: 1.18, night: 1.35 };

interface Head { lo: number[]; d: number[]; looks: Hour[]; groups: Record<string, { n: number; s: number; i: [number, number]; v: [number, number]; k: number; b: 2 | 4 }> }

const GLASS_VERT = /* glsl */ `
varying vec3 vW, vN;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }
`;
/** Clean glass: nearly nothing straight on, the sky at a slant. Before the room is here it is all sky. */
const GLASS_FRAG = /* glsl */ `
varying vec3 vW, vN;
uniform vec3 uLow, uHigh;
uniform float uShut;
void main() {
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN); float nv = abs(dot(V, N)); if (dot(V, N) < 0.) N = -N;
  vec3 R = reflect(-V, N); float f = .055 + .9 * pow(1. - nv, 5.);
  vec3 c = mix(uLow, uHigh, smoothstep(-.02, .55, R.y)); c = R.y < 0. ? c * .62 : c;
  // The far rail and the horizon, a faint line of them.
  float line = smoothstep(.02, .0, abs(R.y)) * .25; c += line * uLow;
  gl_FragColor = vec4(c, max(f, uShut * .9));
  #include <colorspace_fragment>
}
`;

const col = new THREE.Color();
function tint(g: THREE.BufferGeometry, hex: number, k = 1): THREE.BufferGeometry {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  col.set(hex).multiplyScalar(k);
  for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
/** Wood runs up the wall, wherever the wall faces. */
function woodUv(g: THREE.BufferGeometry, off: number): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, ((Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) + off) / 2.4, p.getY(i) / 2.4 + off * 0.37);
  return g;
}

function plaque(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = 512; c.height = 288; const g = c.getContext("2d"); if (!g) return null;
  const s = g.createLinearGradient(0, 0, 512, 288); s.addColorStop(0, "#c79f55"); s.addColorStop(0.45, "#e3c27c"); s.addColorStop(1, "#a97f3a"); g.fillStyle = s; g.fillRect(0, 0, 512, 288);
  for (let i = 0; i < 288; i += 2) { g.fillStyle = `rgba(${i % 4 ? "255,240,200" : "90,60,20"},.05)`; g.fillRect(0, i, 512, 1); }
  g.strokeStyle = "rgba(70,44,14,.75)"; g.lineWidth = 3; g.strokeRect(16, 16, 480, 256);
  g.fillStyle = "#3a2410"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "italic 40px 'Cormorant Garamond', Georgia, serif"; g.fillText("The", 256, 84);
  g.font = "600 58px 'Cormorant Garamond', Georgia, serif"; g.fillText("Owner's Lounge", 256, 142, 440); g.fillRect(216, 192, 80, 2); g.font = "26px 'Cormorant Garamond', Georgia, serif"; g.fillText("All residents welcome", 256, 226);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildPavilion(opts: { lowDetail?: boolean } = {}): Pavilion {
  const low = !!opts.lowDetail; const group = new THREE.Group(); group.name = "the-world-lounge"; group.position.set(...fromRoom(0, 0, 0));
  const trash: { dispose(): void }[] = []; const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const { x0, x1, hz, h, roof, rail, door } = LOUNGE;

  const paint = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.04 }));
  const wood = keep(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x6b4124, roughness: 0.5, metalness: 0.02 }));
  const brass = keep(new THREE.MeshStandardMaterial({ color: 0xd09a48, roughness: 0.3, metalness: 0.85, emissive: 0x3a2508, emissiveIntensity: 0.5 }));
  const bronze = keep(new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.42, metalness: 0.6, emissive: 0x120a04, emissiveIntensity: 0.6 }));
  const lampMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff0d2, emissive: 0xffc47a, emissiveIntensity: 0.3, roughness: 0.5 }));
  const railMat = keep(new THREE.MeshStandardMaterial({ color: 0xbfd6dd, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  const lists = { paint: [] as THREE.BufferGeometry[], wood: [] as THREE.BufferGeometry[], brass: [] as THREE.BufferGeometry[], bronze: [] as THREE.BufferGeometry[], lamp: [] as THREE.BufferGeometry[], glass: [] as THREE.BufferGeometry[] };
  let signMat: THREE.MeshStandardMaterial | null = null; let glowMesh: THREE.Mesh | null = null;
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // ---- Walls: walnut boards, each a hair off its neighbours, on three sides.
  const board = (a: number, b: number, y0: number, y1: number, side: "z+" | "z-" | "x", r = [rnd(), rnd(), rnd()]) => {
    const t = 0.026 + r[0] * 0.004, k = 0.86 + r[1] * 0.26; const g = side === "x" ? box(x1 - 0.05, x1 - 0.026 + t, y0, y1, a, b) : side === "z+" ? box(a, b, y0, y1, hz - 0.05, hz - 0.026 + t) : box(a, b, y0, y1, -hz + 0.026 - t, -hz + 0.05);
    lists.wood.push(tint(woodUv(g, Math.floor(r[2] * 9) * 0.61), 0xffffff, k));
  };
  lists.paint.push(tint(box(x0 + 0.12, x1 - 0.04, 0, h, hz - 0.14, hz - 0.008), 0x1c120b), tint(box(x0 + 0.12, x1 - 0.04, 0, h, -hz + 0.008, -hz + 0.14), 0x1c120b));
  // The forward wall, with the doorway through it: what you see of its thickness is walnut.
  for (const [z0, z1, y0, y1] of [[-hz + 0.03, door.z0, 0, h], [door.z1, hz - 0.03, 0, h], [door.z0, door.z1, door.h, h]] as const) lists.wood.push(tint(woodUv(box(door.leaf, x1 - 0.008, y0, y1, z0, z1), 0.3), 0xffffff, 0.4));
  const n = 40, bw = (x1 - x0 - 0.1) / n; for (let i = 0; i < n; i++) for (const s of ["z+", "z-"] as const) board(x0 + 0.1 + i * bw + 0.004, x0 + 0.1 + (i + 1) * bw - 0.004, 0.1, h, s);
  const m = 31, cw = (2 * hz) / m; for (let i = 0; i < m; i++) { const a = -hz + i * cw + 0.004, b = a + cw - 0.008; if (b < door.z0 - 0.07 || a > door.z1 + 0.07) board(a, b, 0.1, h, "x"); else { const r = [rnd(), rnd(), rnd()]; board(a, b, door.h + 0.07, h, "x", r); if (a < door.z0 - 0.08) board(a, door.z0 - 0.07, 0.1, door.h + 0.07, "x", r); if (b > door.z1 + 0.08) board(door.z1 + 0.07, b, 0.1, door.h + 0.07, "x", r); } }
  lists.bronze.push(box(x0, x1 + 0.012, 0, 0.1, hz - 0.05, hz + 0.012), box(x0, x1 + 0.012, 0, 0.1, -hz - 0.012, -hz + 0.05), box(x1 - 0.05, x1 + 0.012, 0, 0.1, -hz, door.z0 - 0.07), box(x1 - 0.05, x1 + 0.012, 0, 0.1, door.z1 + 0.07, hz));
  // The door's brass frame and its stone step.
  lists.brass.push(box(x1 - 0.2, x1 + 0.03, 0, door.h + 0.07, door.z0 - 0.07, door.z0), box(x1 - 0.2, x1 + 0.03, 0, door.h + 0.07, door.z1, door.z1 + 0.07), box(x1 - 0.2, x1 + 0.03, door.h, door.h + 0.07, door.z0, door.z1));
  lists.paint.push(tint(box(door.leaf + 0.03, x1 + 0.42, -0.02, 0.018, door.z0 - 0.07, door.z1 + 0.07), 0xcbbfa8));

  // ---- The glass end: five bays, as inside.
  for (let i = 0; i <= 5; i++) { const z = -4.5 + i * 1.8; lists.bronze.push(box(x0 - 0.05, x0 + 0.07, 0, 2.72, z - 0.03, z + 0.03)); }
  lists.bronze.push(box(x0 - 0.05, x0 + 0.08, 0, 0.05, -hz, hz), box(x0 - 0.05, x0 + 0.08, 2.68, 2.8, -hz, hz), box(x0 - 0.05, x0 + 0.1, 0, h, 4.5, hz), box(x0 - 0.05, x0 + 0.1, 0, h, -hz, -4.5));
  lists.wood.push(tint(woodUv(box(x0 - 0.03, x0 + 0.1, 2.8, h, -hz, hz), 0.2), 0xffffff, 0.9)); lists.glass.push(new THREE.PlaneGeometry(9, 2.63).rotateY(-Math.PI / 2).translate(x0 + 0.03, 1.365, 0));

  // ---- The roof: a thin white slab with a brass line, reaching out over the terrace.
  lists.paint.push(tint(box(roof.x0, roof.x1, h + 0.02, roof.top, -roof.hz, roof.hz), 0xf4f0e6)); lists.brass.push(box(roof.x0 - 0.014, roof.x1 + 0.014, h + 0.1, h + 0.15, -roof.hz - 0.014, roof.hz + 0.014));
  for (const [a, b, c, d] of [[roof.x0 + 0.08, x0 - 0.05, -roof.hz + 0.08, roof.hz - 0.08], [x0 - 0.05, roof.x1 - 0.08, hz + 0.02, roof.hz - 0.08], [x0 - 0.05, roof.x1 - 0.08, -roof.hz + 0.08, -hz - 0.02], [x1 + 0.02, roof.x1 - 0.08, -hz - 0.02, hz + 0.02]]) lists.wood.push(tint(woodUv(box(a, b, h - 0.005, h + 0.02, c, d), 0.5), 0xffffff, 1.05));
  const down: [number, number][] = [[-7.3, -3.6], [-7.3, -1.2], [-7.3, 1.2], [-7.3, 3.6]]; for (const [x, z] of down) lists.lamp.push(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 14).translate(x, h - 0.008, z));

  // ---- The terrace rail, as you see it from the piano.
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az), along = Math.abs(bx - ax) > 0.01; const t = 0.012; const bar = (y: number, r: number) => lists.brass.push(new THREE.CylinderGeometry(r, r, len, 8).rotateX(along ? 0 : Math.PI / 2).rotateZ(along ? Math.PI / 2 : 0).translate((ax + bx) / 2, y, (az + bz) / 2)); bar(RAIL_H + 0.03, 0.024);
    const k = Math.max(1, Math.round(len / 1.5)); for (let i = 0; i <= k; i++) { const x = ax + ((bx - ax) * i) / k, z = az + ((bz - az) * i) / k; lists.brass.push(box(x - t, x + t, 0, RAIL_H + 0.03, z - t, z + t)); }
    const g = new THREE.PlaneGeometry(len - 0.04, RAIL_H - 0.12); if (!along) g.rotateY(Math.PI / 2); g.translate((ax + bx) / 2, RAIL_H / 2, (az + bz) / 2); rails.push(g);
  };
  const rails: THREE.BufferGeometry[] = []; run(rail.x, -rail.hz, rail.x, rail.hz); for (const s of [1, -1]) { run(rail.x, s * rail.hz, x0, s * rail.hz); run(x0, s * hz, x0, s * rail.hz); }

  // ---- By the door: a lamp each side, the plaque, two bay trees.
  const lampAt: [number, number][] = [[2.0, door.z0 - 0.34], [2.0, door.z1 + 0.34]];
  for (const [y, z] of lampAt) { lists.brass.push(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8).rotateZ(Math.PI / 2).translate(x1 + 0.05, y, z), new THREE.CylinderGeometry(0.066, 0.066, 0.03, 16).translate(x1 + 0.11, y - 0.17, z), new THREE.CylinderGeometry(0.066, 0.066, 0.03, 16).translate(x1 + 0.11, y + 0.17, z)); lists.lamp.push(new THREE.CylinderGeometry(0.055, 0.055, 0.31, 16).translate(x1 + 0.11, y, z)); }
  const sign = plaque(); if (sign) { keep(sign); const g = keep(new THREE.PlaneGeometry(0.56, 0.315).rotateY(Math.PI / 2).translate(x1 + 0.036, 1.5, door.z1 + 0.72)); const mat = keep(new THREE.MeshStandardMaterial({ map: sign, roughness: 0.4, metalness: 0.35, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.12 })); const o = new THREE.Mesh(g, mat); o.name = "the-world-lounge-plaque"; group.add(o); signMat = mat; lists.brass.push(box(x1, x1 + 0.03, 1.33, 1.67, door.z1 + 0.43, door.z1 + 1.01)); }
  const leaves: { p: [number, number, number]; s: number }[] = []; const bush = (x: number, y: number, z: number, r: number, k: number, box_?: [number, number, number]) => { for (let i = 0; i < k; i++) { const a = rnd() * 6.283, u = rnd() * 2 - 1, q = Math.sqrt(1 - u * u); leaves.push({ p: box_ ? [x + (rnd() - 0.5) * box_[0], y + (rnd() - 0.2) * box_[1], z + (rnd() - 0.5) * box_[2]] : [x + Math.cos(a) * q * r, y + u * r, z + Math.sin(a) * q * r], s: 0.75 + rnd() * 0.5 }); } };
  for (const z of [door.z0 - 0.62, door.z1 + 1.6]) { const X = x1 + 0.38; lists.paint.push(tint(new THREE.CylinderGeometry(0.21, 0.16, 0.42, 20).translate(X, 0.21, z), 0x24211f), tint(new THREE.CylinderGeometry(0.018, 0.024, 0.75, 8).translate(X, 0.75, z), 0x5a4029), tint(new THREE.SphereGeometry(0.25, 14, 10).translate(X, 1.32, z), 0x2c4a1c)); bush(X, 1.32, z, 0.27, low ? 320 : 850); }
  for (const s of [1, -1]) { const { x0: a, x1: b, z0: c, z1: d, h: t } = PLANTER; const lo = s > 0 ? c : -d, hi = s > 0 ? d : -c; lists.paint.push(tint(box(a, b, 0, 0.5, lo, hi), 0xe9e3d6), tint(box(a + 0.06, b - 0.06, 0.48, t - 0.06, lo + 0.06, hi - 0.06), 0x2c4a1c)); lists.brass.push(box(a - 0.008, b + 0.008, 0.44, 0.465, lo - 0.008, hi + 0.008)); bush((a + b) / 2, 0.72, (lo + hi) / 2, 0, low ? 1600 : 6000, [b - a - 0.06, t - 0.52, hi - lo - 0.04]); }

  // ---- What you see through the open door from inside: the ship's crest on the bridge's aft wall, between two more bay trees.
  { const X = BRIDGE.x0 - LOUNGE.x - 0.19, Z = -3.72, Y = 1.75, R = 0.62; lists.wood.push(tint(woodUv(box(X - 0.02, X + 0.05, 0.12, 3.05, Z - 1.25, Z + 1.25), 0.7), 0xffffff, 0.95)); lists.brass.push(box(X - 0.035, X + 0.05, 0.09, 0.12, Z - 1.28, Z + 1.28), box(X - 0.035, X + 0.05, 3.05, 3.08, Z - 1.28, Z + 1.28), box(X - 0.035, X + 0.05, 0.09, 3.08, Z - 1.28, Z - 1.25), box(X - 0.035, X + 0.05, 0.09, 3.08, Z + 1.25, Z + 1.28));
    const ring = (rx: number, ry: number, t: number, y = 0) => lists.brass.push(new THREE.TorusGeometry(1, t / Math.max(rx, 0.2), 8, 56).scale(rx, ry, 0.05).rotateY(Math.PI / 2).translate(X - 0.04, Y + y, Z)); ring(R, R, 0.03); ring(R * 0.66, R, 0.014); ring(R * 0.28, R, 0.014);
    for (const y of [-0.62, -0.32, 0, 0.32, 0.62]) { const w = Math.sqrt(1 - y * y) * R; lists.brass.push(box(X - 0.05, X - 0.02, Y + y * R - 0.008, Y + y * R + 0.008, Z - w, Z + w)); }
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * Math.PI + Math.PI / 2, r = i % 2 ? 0.06 : 0.15; star[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); } lists.brass.push(new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(X - 0.04, Y + R + 0.26, Z));
    lists.lamp.push(new THREE.BoxGeometry(0.03, 0.025, 1.5).translate(X - 0.07, 0.42, Z)); for (const z of [Z - 1.75, Z + 1.75]) { const x = X - 0.42; lists.paint.push(tint(new THREE.CylinderGeometry(0.21, 0.16, 0.42, 20).translate(x, 0.21, z), 0x24211f), tint(new THREE.CylinderGeometry(0.018, 0.024, 0.75, 8).translate(x, 0.75, z), 0x5a4029), tint(new THREE.SphereGeometry(0.25, 14, 10).translate(x, 1.32, z), 0x2c4a1c)); bush(x, 1.32, z, 0.27, low ? 320 : 850); } }

  const mesh = (list: THREE.BufferGeometry[], mat: THREE.Material, name: string, order = 0) => { const flat = list.map((g) => { const q = g.index ? g.toNonIndexed() : g; if (q !== g) g.dispose(); if (mat !== paint && mat !== wood) q.deleteAttribute("color"); return q; }); const g = mergeGeometries(flat, false)!; for (const q of flat) q.dispose(); keep(g); const o = new THREE.Mesh(g, mat); o.name = "the-world-lounge-" + name; o.renderOrder = order; o.castShadow = name === "paint"; o.receiveShadow = order === 0; group.add(o); return o; };
  mesh(lists.paint, paint, "paint"); mesh(lists.wood, wood, "wood"); mesh(lists.brass, brass, "brass"); mesh(lists.bronze, bronze, "bronze"); mesh(lists.lamp, lampMat, "lamps"); mesh(rails, railMat, "rail", 4);
  const glassMat = keep(new THREE.ShaderMaterial({ vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, uniforms: { uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uShut: { value: 1 } }, transparent: true, depthWrite: false })); mesh(lists.glass, glassMat, "glass", 3);
  {
    const g = keep(new THREE.PlaneGeometry(0.05, 0.03)); const mat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide })); const o = new THREE.InstancedMesh(g, mat, leaves.length); const d = new THREE.Object3D();
    leaves.forEach((l, i) => { d.position.set(...l.p); d.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); d.scale.setScalar(l.s); d.updateMatrix(); o.setMatrixAt(i, d.matrix); o.setColorAt(i, col.setHSL(0.26 + rnd() * 0.05, 0.5, 0.1 + rnd() * 0.1)); }); o.computeBoundingSphere(); o.name = "the-world-lounge-leaves"; group.add(o); keep(o);
  }

  // ---- The leaf, shut. Its handle is where the real one is.
  const leaf = new THREE.Group(); leaf.name = "the-world-lounge-door"; group.add(leaf);
  { const g = keep(tint(woodUv(box(door.leaf - 0.012, door.leaf + 0.03, 0.008, door.h, door.z0, door.z1), 1.2), 0xffffff, 0.95)); const o = new THREE.Mesh(g, wood); leaf.add(o); const Z = door.z1 - 0.09, y = 1.03, X = door.leaf + 0.03; const b = [new THREE.CylinderGeometry(0.026, 0.026, 0.012, 20).rotateZ(Math.PI / 2).translate(X + 0.006, y, Z), new THREE.CylinderGeometry(0.009, 0.009, 0.05, 12).rotateZ(Math.PI / 2).translate(X + 0.03, y, Z), new THREE.CylinderGeometry(0.009, 0.009, 0.13, 12).rotateX(Math.PI / 2).translate(X + 0.052, y, Z - 0.055)]; const bg = keep(mergeGeometries(b.map((q) => q.toNonIndexed()), false)!); b.forEach((q) => q.dispose()); leaf.add(new THREE.Mesh(bg, brass)); }

  // ---- What the lamps throw, after dark.
  const dot = softDot(); if (dot) keep(dot);
  const glowMat = keep(new THREE.MeshBasicMaterial({ map: dot ?? undefined, color: 0xffb566, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  { const g: THREE.BufferGeometry[] = lampAt.map(([y, z]) => new THREE.PlaneGeometry(1.5, 2.6).rotateY(Math.PI / 2).translate(x1 + 0.034, y - 0.1, z)); g.push(new THREE.PlaneGeometry(3.4, 11).rotateX(-Math.PI / 2).translate(-7.4, 0.03, 0), new THREE.PlaneGeometry(2.6, 3.2).rotateX(-Math.PI / 2).translate(x1 + 0.9, 0.03, -3.72)); const o = mesh(g, glowMat, "glow", 2); o.receiveShadow = false; glowMesh = o; }

  // ---- The room behind the glass.
  const inside = new THREE.Group(); inside.name = "the-world-lounge-inside"; group.add(inside); const looks = new Map<Hour, Record<string, THREE.Texture>>(); const mats: Record<string, THREE.MeshBasicMaterial> = {}; let plain: THREE.Mesh | null = null; let head: Head | null = null, asked = false, dead = false, failed = 0, shown: Hour | null = null, wanted: Hour = "noon"; const asking = new Set<Hour>(); let openLeaf = false, openRoom = false;
  const picture = (n: string) => new THREE.TextureLoader().loadAsync(`${BASE}window_${n}.webp?v=${V}`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  async function fetchLook(k: Hour): Promise<void> {
    if (looks.has(k) || asking.has(k)) return; asking.add(k);
    try { const [floor, shell, things] = await Promise.all([picture(`floor_${k}`), picture(`shell_${k}`), picture(`things_${k}`)]); if (dead) { floor.dispose(); shell.dispose(); things.dispose(); return; } looks.set(k, { floor, shell, things }); for (const t of [floor, shell, things]) keep(t); } catch { /* the next visit asks again */ } finally { asking.delete(k); }
  }
  async function fetchRoom(): Promise<void> {
    asked = true;
    try {
      const [hd, bin] = await Promise.all([fetch(`${BASE}window.json?v=${V}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Head>; }), fetch(`${BASE}window.bin?v=${V}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }), MeshoptDecoder.ready, fetchLook(wanted)]); if (dead) return;
      for (const [name, g] of Object.entries(hd.groups)) {
        const raw = new Uint8Array(g.n * g.s); MeshoptDecoder.decodeGltfBuffer(raw, g.n, g.s, new Uint8Array(bin, g.v[0], g.v[1]), "ATTRIBUTES", "NONE"); const ix = new Uint8Array(g.k * g.b); MeshoptDecoder.decodeGltfBuffer(ix, g.k, g.b, new Uint8Array(bin, g.i[0], g.i[1]), "TRIANGLES", "NONE");
        const geo = keep(new THREE.BufferGeometry()); const u16 = new THREE.InterleavedBuffer(new Uint16Array(raw.buffer), g.s / 2); geo.setAttribute("position", new THREE.InterleavedBufferAttribute(u16, 3, 0, true)); if (name !== "plain") geo.setAttribute("uv", new THREE.InterleavedBufferAttribute(u16, 2, 4, true)); else { const u8 = new THREE.InterleavedBuffer(raw, g.s); hd.looks.forEach((l, i) => geo.setAttribute("c_" + l, new THREE.InterleavedBufferAttribute(u8, 3, 8 + i * 4, true))); geo.setAttribute("color", geo.attributes["c_" + wanted]); }
        geo.setIndex(new THREE.BufferAttribute(g.b === 2 ? new Uint16Array(ix.buffer) : new Uint32Array(ix.buffer), 1)); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), 0.9);
        const mat = keep(new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, side: THREE.DoubleSide, vertexColors: name === "plain", ...(name === "sheer" ? { transparent: true, opacity: 0.4, depthWrite: false } : {}) }));
        // The three prints of the plain things were developed for the screen already.
        if (name === "plain") mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb *= pow(vColor, vec3(2.2));"); };
        const o = new THREE.Mesh(geo, mat); o.position.set(hd.lo[0], hd.lo[1], hd.lo[2]); o.scale.set(hd.d[0], hd.d[1], hd.d[2]); o.renderOrder = name === "sheer" ? 2 : 0; o.name = "the-world-lounge-in-" + name; o.userData.alwaysDraw = true; inside.add(o); if (name === "plain") plain = o; else mats[name] = mat;
      }
      head = hd;
      const w = await picture("walnut"); if (dead) { w.dispose(); return; } keep(w); w.wrapS = w.wrapT = THREE.RepeatWrapping; wood.map = w; wood.color.set(0xffffff); wood.needsUpdate = true;
    } catch { asked = false; failed = performance.now(); }
  }
  function show(k: Hour): void {
    const t = looks.get(k); if (!t || !head) return; for (const [n, m2] of Object.entries(mats)) { m2.map = n === "sheer" ? t.things : t[n]; m2.needsUpdate = shown === null; m2.color.setScalar(GAIN[k]); } if (plain) { plain.geometry.setAttribute("color", plain.geometry.attributes["c_" + k]); (plain.material as THREE.MeshBasicMaterial).color.setScalar(GAIN[k]); } shown = k;
  }
  inside.visible = false;
  const SKY: Record<Hour, [number, number]> = { noon: [0xcfe4f2, 0x7fb2dd], golden: [0xf3c58e, 0x8fa3c4], night: [0x1c2740, 0x0a1022] };

  return {
    group,
    update(dt, p, hour, nightK) {
      wanted = hour; const d = p.distanceTo(group.position);
      if (d < (low ? 60 : NEAR)) { if (!asked && performance.now() - failed > 8000) void fetchRoom(); else if (head && !looks.has(hour)) void fetchLook(hour); }
      if (head && shown !== hour) show(hour);
      inside.visible = !!shown && !openRoom && d < 170; leaf.visible = !openLeaf; const shut = shown && d < 170 ? 0 : 1; const u = glassMat.uniforms; u.uShut.value += (shut - u.uShut.value) * Math.min(1, dt * 2.2);
      const k = Math.min(1, dt * 1.5); u.uLow.value.lerp(col.set(SKY[hour][0]), k); u.uHigh.value.lerp(col.set(SKY[hour][1]), k);
      lampMat.emissiveIntensity = 0.3 + nightK * 1.9; if (signMat) signMat.emissiveIntensity = 0.12 + nightK * 0.5; glowMat.opacity = nightK * 0.42; if (glowMesh) glowMesh.visible = nightK > 0.02;
      wood.emissive.set(0x2a1608); wood.emissiveIntensity = nightK * 0.35;
    },
    openUp(l, r) { openLeaf = l; openRoom = r; leaf.visible = !l; if (r) inside.visible = false; },
    ready: () => !!shown,
    dispose() { dead = true; for (const t of trash) t.dispose(); },
  };
}
