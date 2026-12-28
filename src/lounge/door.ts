/**
 * The way out on deck. The door was baked shut with the rest of the room, so
 * its leaf and handle are lifted out of the merged geometry when the room loads
 * and hung on a hinge. Opening it lets the evening in: `uDoor` is the light that
 * comes through the gap, which every surface asks about (shaders.ts, doorLight),
 * and behind the leaf is the deck, the rail and the sea.
 */
import * as THREE from "three";
import { COMMON, forRoom } from "./shaders";
import type { RoomDef, Shared } from "./def";
import type { Piece } from "./room";

/** The hole in the wall: which x the wall is at, and the leaf between z0 (the hinge) and z1 (the handle), h tall. */
export interface WayOut { x: number; z0: number; z1: number; h: number; /** Where to stand while it swings. */ stand: { x: number; z: number } }

const ease = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * k * (k * (k * 6 - 15) + 10); };
/** Seconds: the hand on the lever, the swing, the walk, and when you are through. */
export const WALK_OUT = { lever: 0.75, swing: [0.95, 2.5], walk: [2.0, 3.75], flood: 3.0, end: 3.8 } as const;
/** How far open, 0 to 1, and how far along the walk, `t` seconds in. */
export function wayOutAt(t: number): { lever: number; open: number; walk: number; glare: number } {
  const [a, b] = WALK_OUT.swing, [c, d] = WALK_OUT.walk; const w = Math.max(0, Math.min(1, (t - c) / (d - c)));
  const lever = ease((t - WALK_OUT.lever + 0.3) / 0.3) * (1 - ease((t - b + 0.5) / 0.4));
  return { lever, open: ease((t - a) / (b - a)), walk: w * w * (1.6 - 0.6 * w), glare: ease((t - c - 0.3) / (d - c - 0.3)) };
}

const VIEW_VERT = /* glsl */ `
precision highp float;
varying vec3 vD, vW;
uniform vec3 uEye;
void main() { vW = position; vD = (position - uEye) * vec3(-1., 1., 1.); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }
`;
/** The other side of the ship has the same sky; the deck and its rail are drawn over it. */
const DECK = /* glsl */ `
varying vec3 vW;
uniform vec4 uDoorAt;
uniform float uMark;
void main() {
  seaMain(); vec3 c = gl_FragColor.rgb; vec3 d = normalize(vW - uEye);
  vec3 up = sky(vec3(-.6, .8, 0.), 5.) * 1.6 + sky(vec3(-.95, .2, 0.), 5.);
  float rail = uDoorAt.x + 3.4;
  if (d.x > 1e-3) {
    float t = (rail - uEye.x) / d.x; vec3 p = uEye + d * t; float aa = t * .0012;
    float post = smoothstep(.022 + aa, .022 - aa, abs(fract((p.z + .55) / 1.5) - .5) * 1.5) * step(p.y, 1.06) * step(-.03, p.y);
    float bar = smoothstep(.028 + aa, .028 - aa, abs(p.y - 1.08));
    if (p.y < 1.06 && p.y > -.03) c = c * vec3(.90, .94, .93) + up * .012;
    c = mix(c, vec3(.5, .3, .12) * (up * .15 + uSunE * .006), max(post, bar));
  }
  if (d.y < 0.) {
    float t = (-.03 - uEye.y) / d.y; vec3 p = uEye + d * t;
    if (t > 0. && p.x < rail + .05) {
      float w = fwidth(p.x) + .0005, k = floor(p.x / .14), f = abs(fract(p.x / .14) - .5) * .14; float seam = smoothstep(.066 - w, .066 + w * .5, f);
      vec3 teak = vec3(.40, .235, .125) * (.82 + .36 * hash(vec2(k, 4.))) * (.94 + .12 * hash(floor(vec2(p.z * 9., k * 3.))));
      float shade = smoothstep(.0, .035, abs(fract((p.z - (rail - p.x) * uSun.z / max(-uSun.x, .1) + .55) / 1.5) - .5) * 1.5);
      vec3 l = up * .34 + uSunE * max(uSun.y, 0.) / PI * 1.5 * shade; float gl = pow(1. - max(-d.y, 0.), 5.);
      c = teak * (1. - .75 * seam) * l * .5 + sky(vec3(-d.x, -d.y, d.z), 4.) * (.02 + .3 * gl);
    }
  }
  gl_FragColor = vec4(min(c, vec3(120.)), uMark > .5 ? -60. : 1.2);
}
`;

export interface Door { /** Takes the moving parts out of a piece. */ take(piece: Piece, geo: THREE.BufferGeometry, make: () => THREE.ShaderMaterial): void; /** Once every piece is in. */ hang(): void; set(open: number, lever: number, /** From out on the step there is nothing to draw behind it. */ outside?: boolean): void; /** Leave a hole for the city to show through. */ mark(on: boolean): void; dispose(): void }

export function createDoor(way: WayOut, def: RoomDef, scene: THREE.Scene, U: Shared): Door {
  const trash: { dispose(): void }[] = []; const parts: { geo: THREE.BufferGeometry; p: Float32Array; n: Float32Array; handle: boolean }[] = [];
  const hinge = { x: way.x - 0.012, z: way.z0 }, lever = { y: 1.03, z: way.z1 - 0.09 };
  U.uDoorAt.value.set(way.x, way.z0, way.z1, way.h); U.uDoor.value.set(0, 0, 0, 1);
  const uMark = { value: 0 };
  const view = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ vertexShader: VIEW_VERT, fragmentShader: forRoom(COMMON, def) + "varying vec3 vD;\n" + def.outside.replace("void main()", "void seaMain()") + DECK, uniforms: { ...U, uMark }, side: THREE.DoubleSide }));
  { const x = way.x - 0.007, a = way.z0 + 0.012, b = way.z1 + 0.002; view.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([x, 0.004, a, x, 0.004, b, x, way.h, b, x, way.h, a]), 3)); view.geometry.setIndex([0, 1, 2, 0, 2, 3]); }
  view.frustumCulled = false; view.visible = false; view.name = "wayout"; scene.add(view); trash.push(view.geometry, view.material as THREE.Material);

  return {
    take(piece, geo, make) {
      const pos = geo.attributes.position, ix = geo.index!.array, [px, py, pz, dx, dy, dz] = piece.p; const at = (i: number) => [px + pos.getX(i) * dx, py + pos.getY(i) * dy, pz + pos.getZ(i) * dz] as const;
      const inside = (i: number) => { const [x, y, z] = at(i); return x > way.x - 0.085 && x < way.x + 0.034 && y > 0.004 && y < way.h + 0.002 && z > way.z0 - 0.003 && z < way.z1 + 0.003; };
      const moving: number[] = [], rest: number[] = []; for (let i = 0; i < ix.length; i += 3) (inside(ix[i]) && inside(ix[i + 1]) && inside(ix[i + 2]) ? moving : rest).push(ix[i], ix[i + 1], ix[i + 2]);
      if (!moving.length) return;
      geo.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? new Uint32Array(rest) : new Uint16Array(rest), 1));
      const handle = piece.mat !== "walnut", mid = way.x + 0.009;
      const slot = new Map<number, number>(); const ids: number[] = []; const index = moving.map((i) => { let k = slot.get(i); if (k === undefined) { k = ids.length; slot.set(i, k); ids.push(i); } return k; });
      const g = new THREE.BufferGeometry(); const one = ids.length;
      // The room was modelled from the inside; the lever out on the step is the same one, the other way round.
      if (handle) { for (let i = 0; i < one; i++) ids.push(ids[i]); const k = index.length; for (let i = 0; i < k; i += 3) index.push(index[i] + one, index[i + 2] + one, index[i + 1] + one); }
      const n = ids.length, p = new Float32Array(n * 3), nn = new Float32Array(n * 3); const nor = geo.attributes.normal;
      ids.forEach((i, k) => { p.set(at(i), k * 3); nn.set([nor.getX(i), nor.getY(i), nor.getZ(i)], k * 3); if (k >= one) { p[k * 3] = 2 * mid - p[k * 3]; nn[k * 3] = -nn[k * 3]; } });
      for (const name of ["uv", "lm"]) { const a = geo.attributes[name]; if (!a) continue; const out = new Float32Array(n * 2); ids.forEach((i, k) => { out[k * 2] = a.getX(i); out[k * 2 + 1] = a.getY(i); }); g.setAttribute(name, new THREE.BufferAttribute(out, 2)); }
      // Nobody baked the outside of a shut door: its light is the inside's, mirrored.
      const lm = g.attributes.lm; if (lm && !handle) { const front = ids.map((_, k) => k).filter((k) => nn[k * 3] < -0.9); for (let k = 0; k < n; k++) if (nn[k * 3] > -0.9 && front.length) { let best = front[0], d = 1e9; for (const f of front) { const q = Math.hypot(p[f * 3 + 1] - p[k * 3 + 1], p[f * 3 + 2] - p[k * 3 + 2]); if (q < d) { d = q; best = f; } } lm.setXY(k, lm.getX(best), lm.getY(best)); } }
      g.setAttribute("position", new THREE.BufferAttribute(p.slice(), 3)); g.setAttribute("normal", new THREE.BufferAttribute(nn.slice(), 3)); g.setIndex(index);
      const mat = make(); mat.side = THREE.DoubleSide; mat.uniforms.uP0 = { value: new THREE.Vector3() }; mat.uniforms.uPd = { value: new THREE.Vector3(1, 1, 1) }; mat.uniforms.uU0 = { value: new THREE.Vector2(piece.u[0], piece.u[1]) }; mat.uniforms.uUd = { value: new THREE.Vector2(piece.u[2], piece.u[3]) };
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = "door-" + piece.name; scene.add(mesh); trash.push(g); parts.push({ geo: g, p, n: nn, handle });
    },
    hang() { if (!parts.some((x) => !x.handle)) console.error("[lounge] the door has no leaf to swing"); },
    mark(on) { uMark.value = on ? 1 : 0; },
    set(open, turn, outside = false) {
      const a = open * 1.72, c = Math.cos(a), s = Math.sin(a); view.visible = open > 0.001 && !outside; U.uDoor.value.w = open > 0.001 ? Math.max(0, c) : 1;
      for (const { geo, p, n, handle } of parts) {
        const P = geo.attributes.position as THREE.BufferAttribute, N = geo.attributes.normal as THREE.BufferAttribute; const tc = Math.cos(turn * 0.6), ts = Math.sin(turn * 0.6);
        for (let i = 0; i < P.count; i++) {
          let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2];
          if (handle && turn) { const u = y - lever.y, v = z - lever.z; y = lever.y + u * tc + v * ts; z = lever.z + v * tc - u * ts; const w = ny * tc + nz * ts; nz = nz * tc - ny * ts; ny = w; }
          const u = x - hinge.x, v = z - hinge.z; P.setXYZ(i, hinge.x + u * c - v * s, y, hinge.z + v * c + u * s); const w = nx * c - nz * s; nz = nz * c + nx * s; nx = w; N.setXYZ(i, nx, ny, nz);
        }
        P.needsUpdate = N.needsUpdate = true;
      }
    },
    dispose() { for (const t of trash) t.dispose(); },
  };
}
