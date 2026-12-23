/**
 * How Planet Blueprint is drawn.
 *
 * One shader for everything solid: ceramic, concrete, stone, houses with
 * somebody home, paving, water, filing drawers and signs. A vertex carries
 * what it is made of, how much lamplight falls on it and how shut in it is.
 * There are no real lights (one more PointLight would recompile the whole
 * city). Whether the sun reaches a vertex is worked out in the vertex shader
 * by walking toward it through the same canyon numbers your feet use, so the
 * shadow of a lip slides up the stairs as the day goes.
 *
 * A second shader draws leaves and blades of grass, thousands at a time.
 */
import * as THREE from "three";
import { DEPTH, DOOR_THETA, FLIGHTS, R, TUNNEL, TURN, Y0, type V3 } from "./layout";

export interface SkyLook {
  /** Toward the sun (or the moon), world. */
  sun: THREE.Vector3;
  /** The horizon's colour, linear. */
  haze: THREE.Color;
  night: boolean;
}

export const K = {
  concrete: 0,
  shell: 1,
  house: 2,
  stone: 3,
  grass: 4,
  metal: 5,
  glow: 6,
  water: 7,
  plain: 8,
  drawers: 9,
  paving: 10,
  sign: 12,
  stencil: 13,
  bark: 14,
  /** Concrete with the doorways cut out of it. */
  wall: 15,
} as const;
/** Where a vertex is, for the sun: a canyon's number, or one of these. */
export const IN = { open: -1, inside: -2, crown: -3, tunnel: -4 } as const;

export interface Uniforms {
  [k: string]: THREE.IUniform;
  uTime: { value: number };
  uNight: { value: number };
  uSun: { value: THREE.Vector3 };
  uSunCol: { value: THREE.Color };
  uHaze: { value: THREE.Color };
  uZenith: { value: THREE.Color };
  uCozy: { value: number };
  uBloom: { value: number };
  uAtlas: { value: THREE.Texture | null };
}

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);
const COMMON = /* glsl */ `
  uniform float uTime, uNight, uCozy, uBloom; uniform vec3 uSun, uSunCol, uHaze, uZenith;
  const float BR = ${f(R)};
  float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k);
    return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), k.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0)), k.x), k.y); }
`;
const SUNWALK = /* glsl */ `
  float yl(float s) { return ${f(Y0)}${FLIGHTS.map(([a, b, r]) => ` + ${f(r)} * clamp((s - ${f(a)}) / ${f(+(b - a).toFixed(4))}, 0.0, 1.0)`).join("")}; }
  float oh(float s) { float e = min(1.0, sqrt(max(0.0, s) / 0.07)) * min(1.0, sqrt(max(0.0, 1.0 - s) / 0.07));
    return 28.0 * e * (s > 0.7 ? 1.0 - 0.32 * min(1.0, (s - 0.7) / 0.2) : 1.0); }
  float room(vec3 p, float i) {
    float s = mod(i * 2.0943951 - atan(p.z, p.x), 6.2831853) / ${f(TURN)};
    if (s > 1.0) return -2.0;
    float y = yl(s);
    return min(min(p.y - y - 0.7, y + oh(s) - p.y), length(p.xz) - sqrt(max(0.0, BR * BR - y * y)) + ${f(DEPTH)});
  }
  float sunAt(vec3 p, vec3 n, float where) {
    if (where > -0.5) {
      float v = 1.0, t = 1.2;
      for (int k = 0; k < 10; k++) {
        vec3 q = p + n * 0.5 + uSun * t;
        if (dot(q, q) > BR * BR) break;
        v = min(v, 0.5 + room(q, where) / (0.8 + t * 0.14));
        t *= 1.42;
      }
      return clamp(v, 0.0, 1.0);
    }
    if (where > -1.5) return 1.0;
    if (where > -2.5) return 0.0;
    if (where > -3.5) {
      if (uSun.y < 0.05) return 0.0;
      vec3 q = p + uSun * ((83.3 - p.y) / uSun.y);
      return p.y > 83.0 ? 1.0 : smoothstep(35.5, 31.5, length(q.xz));
    }
    vec3 D = vec3(${f(Math.cos(DOOR_THETA))}, 0.0, ${f(Math.sin(DOOR_THETA))});
    float c = dot(uSun, D);
    if (c < 0.05) return 0.0;
    vec3 q = p + uSun * max(0.0, (82.0 - dot(p, D)) / c);
    return smoothstep(15.6, 14.0, length(vec2(q.y - ${f(TUNNEL.y)}, dot(q, vec3(-D.z, 0.0, D.x)))));
  }
`;
const LIGHT = /* glsl */ `
  vec3 skyIn(vec3 d) {
    float up = d.y;
    vec3 a = mix(uHaze, uZenith, pow(clamp(up, 0.0, 1.0), 0.6));
    vec3 sea = mix(uHaze * 0.55, uZenith * vec3(0.16, 0.30, 0.34), smoothstep(0.0, 0.5, -up));
    vec3 c = mix(sea, a, smoothstep(-0.03, 0.03, up));
    float g = max(0.0, dot(d, uSun));
    return c + uSunCol * (pow(g, 6.0) * 0.16 + pow(g, 60.0) * 0.5);
  }
  vec3 ambient(vec3 n, float where, float ao) {
    if (where < -1.5) {
      vec3 dayIn = mix(vec3(0.46, 0.50, 0.56), vec3(0.17, 0.21, 0.31), uNight);
      vec3 c = mix(vec3(0.17, 0.15, 0.14), dayIn, where < -2.5 ? 1.0 : 0.25);
      return c * ao * (0.8 + 0.2 * n.y);
    }
    vec3 up = mix(uZenith, uHaze, 0.45), dn = uHaze * 0.28 + vec3(0.02, 0.035, 0.03);
    return mix(dn, up, n.y * 0.5 + 0.5) * ao * 0.95 + vec3(0.012, 0.018, 0.034);
  }
  vec3 air(vec3 c, float dist) { return mix(c, uHaze, clamp((dist - 150.0) / 1700.0, 0.0, 0.4)); }
`;
const TAIL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const VERT = /* glsl */ `
  ${COMMON}
  ${SUNWALK}
  attribute vec3 color; attribute vec4 aux; attribute vec3 lit;
  varying vec3 vCol, vN, vV, vP; varying vec4 vAux; varying vec4 vLit;
  void main() {
    vCol = color; vAux = aux;
    vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = normalize(mat3(instanceMatrix) * n);
    #endif
    #ifdef USE_INSTANCING_COLOR
      vCol *= instanceColor;
    #endif
    vP = p.xyz; vN = n;
    vLit = vec4(lit, sunAt(p.xyz, n, lit.z));
    vec4 w = modelMatrix * p; vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D uAtlas;
  varying vec3 vCol, vN, vV, vP; varying vec4 vAux; varying vec4 vLit;
  ${LIGHT}
  float line(float x, float w, float px) { float d = abs(fract(x + 0.5) - 0.5); return 1.0 - smoothstep(w, w + px, d); }

  // The ceramic. Panels, glaze, and the drawing it was made from.
  vec3 shell(vec3 n, vec3 v, float dist, float ink) {
    float th = atan(vP.z, vP.x); float rho = length(vP.xz);
    float lat = asin(clamp(vP.y / BR, -1.0, 1.0));
    float px = clamp(dist * 0.0009, 0.02, 0.6);
    float cols = 14.0;
    float a = th / 6.2831853 * cols, b = lat / 0.4712 + 0.18;
    float sa = abs(fract(a + 0.5) - 0.5) * 6.2831853 / cols * rho, sb = abs(fract(b + 0.5) - 0.5) * 0.4712 * BR;
    float seam = min(sa, sb);
    float cut = 1.0 - smoothstep(0.07, 0.07 + px, seam);
    float bev = 1.0 - smoothstep(0.1, 0.55 + px, seam);
    vec2 id = floor(vec2(a, b) + 0.5);
    float tone = h1(id);
    // Hand made: the glaze pools and thins a little.
    vec2 q = vec2(th * 60.0, vP.y);
    float cloud = vn(q * 0.05) * 0.6 + vn(q * 0.16 + 9.0) * 0.4;
    vec3 base = mix(vec3(0.004, 0.012, 0.085), vec3(0.008, 0.036, 0.235), 0.35 + 0.45 * cloud + 0.2 * tone);
    // The drawing: a chalk grid that you only see up close.
    float near = clamp(1.0 - dist / 95.0, 0.0, 1.0);
    if (near > 0.0) {
      float g = max(line(vP.y / 2.0, 0.006, 0.012), line(th * 45.0, 0.006, 0.012)) * 0.35;
      g += max(line(vP.y / 10.0, 0.0022, 0.003), line(th * 9.0, 0.0022, 0.003)) * 0.5;
      base = mix(base, vec3(0.62, 0.78, 1.0), g * near * 0.42);
    }
    base = mix(base, vec3(0.75, 0.86, 1.0), ink);
    // Craze lines.
    float wob = vn(q * 0.9) - 0.5;
    vec3 nn = normalize(n + 0.012 * vec3(wob, vn(q * 0.8 + 4.0) - 0.5, wob * 0.6) - normalize(vP) * 0.0);
    vec3 r = reflect(-v, nn);
    float nv = max(0.0, dot(nn, v));
    float fr = 0.07 + 0.70 * pow(1.0 - nv, 3.4);
    float nl = max(0.0, dot(nn, uSun));
    vec3 c = base * (ambient(nn, -1.0, 1.0) * 1.3 + uSunCol * nl * 0.85);
    c += skyIn(r) * fr * (1.0 - 0.5 * cut);
    float g = max(0.0, dot(r, uSun));
    c += uSunCol * (pow(g, 420.0) * 5.0 + pow(g, 46.0) * 0.34 + pow(g, 10.0) * 0.05) * (0.7 + 0.3 * cloud);
    c *= 1.0 - 0.82 * cut; c *= 1.0 + 0.12 * bev * (1.0 - cut);
    // Rain has been running off the seams for years.
    float drip = vn(vec2(th * 90.0, vP.y * 0.12)) * smoothstep(5.0, 0.0, sb) * step(0.0, 0.5 - fract(b + 0.5));
    return c * (1.0 - 0.16 * drip);
  }

  void main() {
    vec3 v = normalize(vV); vec3 n = normalize(vN); float dist = length(vV);
    float kind = floor(vAux.x + 0.5); float seed = floor(vAux.y * 512.0 + 0.5) / 512.0; vec2 q = vAux.zw;
    float warm = vLit.x, ao = vLit.y, where = floor(vLit.z + 0.5), sun = vLit.w;
    if (kind == 1.0 || kind == 13.0) {
      // The round door is a hole in it.
      vec3 D = vec3(${f(Math.cos(DOOR_THETA))}, 0.0, ${f(Math.sin(DOOR_THETA))});
      if (dot(vP, D) > 0.0 && length(vec2(vP.y - ${f(TUNNEL.y)}, dot(vP, vec3(-D.z, 0.0, D.x)))) < ${f(TUNNEL.rim - 0.4)}) discard;
      float ink = kind == 13.0 ? texture2D(uAtlas, q).a * 0.62 : 0.0;
      gl_FragColor = vec4(air(shell(n, v, dist, ink), dist), 1.0);
      ${TAIL}
      return;
    }
    if (dot(n, v) < 0.0) n = -n;
    if (kind == 15.0 || kind == 9.0) {
      // Doorways: the landing half way, and the way into the garden.
      for (int k = 0; k < 3; k++) {
        float a = float(k) * 2.0943951 - ${f(TURN * 0.5)}, b = float(k) * 2.0943951 - ${f(TURN * 0.95)};
        if (vP.y > 4.0 && vP.y < 9.0 && dot(vP.xz, vec2(cos(a), sin(a))) > 0.0 && abs(dot(vP.xz, vec2(-sin(a), cos(a)))) < 2.6) discard;
        if (vP.y > 50.0 && vP.y < 56.5 && dot(vP.xz, vec2(cos(b), sin(b))) > 0.0 && abs(dot(vP.xz, vec2(-sin(b), cos(b)))) < 3.0) discard;
      }
      vec3 D = vec3(${f(Math.cos(DOOR_THETA))}, 0.0, ${f(Math.sin(DOOR_THETA))});
      if (kind == 9.0 && dot(vP, D) > 0.0 && length(vec2(vP.y - ${f(TUNNEL.y)}, dot(vP, vec3(-D.z, 0.0, D.x)))) < 15.2) discard;
      if (kind == 15.0) kind = 0.0;
    }
    float lod = clamp(1.0 - dist / 110.0, 0.0, 1.0);
    vec3 base = vCol; vec3 glow = vec3(0.0); float gloss = 0.0;
    float px = 0.01 + dist * 0.0012;
    if (kind == 0.0) { // board-marked concrete, rained on
      float bd = line(q.y / 0.32, 0.02, px * 3.0);
      float st = vn(vec2(q.x * 1.3, q.y * 0.16) + seed * 40.0);
      base *= (0.74 + 0.36 * vn(q * 0.7 + seed * 9.0)) * (1.0 - 0.18 * bd * lod) * (0.82 + 0.26 * st);
      base *= 1.0 - 0.3 * lod * line(q.x / 3.6, 0.004, px / 3.6);
      base = mix(base, vec3(0.05, 0.085, 0.03), 0.55 * smoothstep(0.62, 0.9, vn(q * 0.33 + 3.0)) );
    } else if (kind == 2.0) { // a house, with somebody home
      float up = abs(n.y);
      float bd = line(q.y / 0.27, 0.03, px * 4.0);
      base *= (0.72 + 0.4 * vn(q * 0.8 + seed * 31.0)) * (1.0 - 0.2 * bd * lod);
      if (up < 0.5) {
        vec2 cell = vec2(1.7, 3.0);
        vec2 g = q / cell; vec2 id = floor(g); vec2 k = (fract(g) - 0.5) * cell;
        float r = h1(id + seed * 57.0), r2 = h1(id * 3.1 + seed * 11.0);
        float has = step(0.44, r);
        vec2 half2 = r > 0.8 ? vec2(0.62, 0.72) : r > 0.55 ? vec2(0.3, 0.58) : vec2(0.24, 0.34);
        vec2 kk = k - vec2(0.0, 0.12);
        float arch = step(0.5, r2);
        float dy = kk.y - (half2.y - half2.x);
        float inn = arch > 0.5 && kk.y > half2.y - half2.x ? length(vec2(kk.x, dy)) - half2.x : max(abs(kk.x) - half2.x, abs(kk.y) - half2.y);
        float win = has * (1.0 - smoothstep(0.0, px, inn));
        float frame = has * (1.0 - smoothstep(0.1, 0.1 + px, inn)) * (1.0 - win);
        base = mix(base, base * 0.42, frame);
        float on = step(0.42 - 0.22 * uNight, r2 * 0.5 + 0.5 * h1(id + seed * 3.0));
        float mull = has * win * (max(line(kk.x / (half2.x * 2.0) + 0.5, 0.045, px * 2.0) * step(0.35, half2.x), 0.0));
        // A lamp somewhere in the room, and now and then somebody crossing it.
        vec2 lp = vec2((r - 0.5) * 0.5, 0.22);
        float room2 = 0.55 + 0.75 * exp(-dot(kk - lp, kk - lp) * 5.0) - 0.25 * smoothstep(0.1, -0.6, kk.y);
        float who = step(0.86, h1(id + seed * 71.0)) * smoothstep(0.16, 0.12, abs(kk.x - sin(uTime * 0.23 + r * 40.0) * 0.9)) * step(kk.y, 0.22);
        vec3 lampC = mix(vec3(1.0, 0.50, 0.15), vec3(1.0, 0.70, 0.34), r);
        vec3 pane = mix(vec3(0.012, 0.016, 0.022) + skyIn(reflect(-v, n)) * 0.14, lampC * room2 * (0.85 + 0.35 * uNight + 0.3 * uCozy) * (1.0 - 0.75 * who), on);
        base = mix(base, vec3(0.0), win);
        glow += pane * win * (1.0 - 0.75 * mull);
        glow += base * lampC * has * on * exp(-max(0.0, inn) * 3.2) * (1.0 - win) * (0.7 + 0.9 * uNight);
      }
    } else if (kind == 3.0) { // dry stone, course by course
      float row = floor(q.y / 0.34); float off = h1(vec2(row, seed * 7.0)) * 3.0;
      float wide = 0.62 + 0.4 * h1(vec2(row, 5.0));
      float ux = q.x / wide + off; vec2 id = vec2(floor(ux), row);
      vec2 e = vec2(fract(ux) * wide, fract(q.y / 0.34) * 0.34);
      float d = min(min(e.x, wide - e.x), min(e.y, 0.34 - e.y)) + (vn(q * 6.0) - 0.5) * 0.03;
      float gap = 1.0 - smoothstep(0.012, 0.05 + px, d);
      base *= mix(1.0, (0.7 + 0.55 * h1(id)) * (1.0 - 0.62 * gap), lod) * (0.85 + 0.3 * vn(q * 3.0));
      base = mix(base, vec3(0.07, 0.12, 0.03), 0.6 * smoothstep(0.58, 0.85, vn(q * 0.8 + seed * 5.0)));
    } else if (kind == 4.0) { // wet ground under the grass
      float a = vn(vP.xz * 0.9) * 0.6 + vn(vP.xz * 3.1) * 0.4;
      base = mix(base * 0.62, base * 1.25, a);
    } else if (kind == 5.0) { // brushed steel
      float br = vn(vec2(q.x * 2.0, q.y * 60.0)) * 0.5 + vn(vec2(q.x * 0.6, q.y * 14.0)) * 0.5;
      base *= 0.82 + 0.3 * br; gloss = 0.85;
      base *= 1.0 - 0.5 * line(q.x / 7.5, 0.0035, px / 7.5) * step(0.5, seed);
    } else if (kind == 6.0) {
      glow = vCol * (0.9 + 0.1 * sin(uTime * 1.7 + seed * 40.0)); base = vec3(0.0);
    } else if (kind == 7.0) { // water, going down
      // Steep water runs in long white ropes; flat water slows down and goes glassy.
      float st = smoothstep(0.03, 0.22, 1.0 - n.y);
      float w = vn(vec2(q.x * 3.0, q.y * 0.9 + uTime * 2.6)) * 0.6 + vn(vec2(q.x * 7.0, q.y * 2.4 + uTime * 4.2)) * 0.4;
      w = mix(w, vn(vec2(q.x * 5.0 + sin(q.y * 0.7) * 0.4, q.y * 0.34 + uTime * 3.4)) * 0.62 + vn(vec2(q.x * 13.0, q.y * 0.9 + uTime * 7.5)) * 0.38, st);
      n = normalize(n + vec3(w - 0.5, 0.0, 0.5 - w) * 0.5);
      base = mix(vec3(0.012, 0.075, 0.095), vec3(0.03, 0.17, 0.17), w);
      float foam = smoothstep(0.60 - 0.13 * st, 0.80 - 0.06 * st, w * (0.55 + seed));
      if (seed > 0.6) foam = max(foam, smoothstep(0.42, 0.05, min(q.x, 3.6 - q.x) - 0.16 * w));
      base = mix(base, vec3(0.72, 0.84, 0.86), foam * 0.75); gloss = 0.9 * (1.0 - foam);
    } else if (kind == 9.0) { // filing drawers, thousands
      vec2 cell = vec2(1.15, 0.72); vec2 g = q / cell; vec2 id = floor(g); vec2 k = (fract(g) - 0.5) * cell;
      float r = h1(id + seed);
      vec2 e = cell * 0.5 - abs(k); float d = min(e.x, e.y);
      float gap = 1.0 - smoothstep(0.02, 0.04 + px, d);
      base *= mix(1.0, 0.78 + 0.4 * r, 0.8);
      float bev = smoothstep(0.1, 0.03, d) * (k.y > 0.0 ? 0.25 : -0.3);
      float lab = step(abs(k.x), 0.24) * step(abs(k.y - 0.12), 0.075);
      float ink = lab * step(0.45, h1(floor(vec2(k.x * 40.0, r * 90.0)))) * step(abs(k.y - 0.12), 0.03);
      float pull = step(abs(k.x), 0.15) * step(abs(k.y + 0.12), 0.035);
      base = mix(base * (1.0 + bev), vec3(0.62, 0.57, 0.44), lab * lod);
      base = mix(base, vec3(0.08), ink * lod);
      base = mix(base, vec3(0.75, 0.52, 0.2), pull);
      base *= 1.0 - 0.8 * gap; gloss = 0.25 + 0.4 * pull;
      // Some of them have started to grow.
      float gr = step(0.93, r) * smoothstep(0.12, 0.0, abs(k.y + 0.3 - 0.06 * sin(k.x * 19.0)));
      base = mix(base, vec3(0.08, 0.2, 0.035), gr);
    } else if (kind == 10.0) { // paving
      vec2 g = q / vec2(1.15, 0.8); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 e = min(fract(g), 1.0 - fract(g)) * vec2(1.15, 0.8);
      float gap = 1.0 - smoothstep(0.012, 0.035 + px, min(e.x, e.y));
      base *= mix(1.0, (0.78 + 0.34 * h1(floor(g) + seed)) * (1.0 - 0.45 * gap), lod) * (0.88 + 0.24 * vn(q * 1.7));
      base = mix(base, vec3(0.07, 0.13, 0.03), gap * lod * 0.6 * step(0.4, vn(q * 0.5)));
    } else if (kind == 12.0) {
      vec4 t = texture2D(uAtlas, q); if (t.a < 0.4) discard;
      base = t.rgb * vCol;
    } else if (kind == 14.0) { // bark
      float a = vn(vec2(q.x * 5.0, q.y * 0.7)) * 0.6 + vn(vec2(q.x * 13.0, q.y * 2.0)) * 0.4;
      base *= 0.5 + 0.9 * a;
      base = mix(base, vec3(0.09, 0.15, 0.03), 0.5 * smoothstep(0.5, 0.8, vn(q * 0.6)));
    }
    float nl = max(0.0, dot(n, uSun));
    vec3 lamp = vec3(1.0, 0.56, 0.22) * warm * (0.75 + 0.9 * uNight + 0.5 * uCozy);
    if (where < -1.5) lamp = vec3(1.0, 0.68, 0.36) * warm * 1.25;
    vec3 c = base * (ambient(n, where, ao) + uSunCol * nl * sun * 1.35 + uSunCol * sun * 0.05 + lamp) + glow;
    if (gloss > 0.0) {
      vec3 r = reflect(-v, n); float fr = 0.3 + 0.7 * pow(1.0 - max(0.0, dot(n, v)), 4.0);
      vec3 env = where < -1.5 ? mix(vec3(0.10, 0.075, 0.05), vec3(1.0, 0.72, 0.40), 0.2 + 0.5 * warm) * (0.6 + 0.4 * r.y) : skyIn(r) * mix(ao, 1.0, 0.4);
      c += env * fr * gloss * 0.62 + uSunCol * sun * pow(max(0.0, dot(r, uSun)), 60.0) * gloss * 1.2;
    }
    gl_FragColor = vec4(where < -1.5 ? c : air(c, dist), 1.0);
    ${TAIL}
  }`;

/**
 * Leaves and blades. Each instance: where it hangs from (at), then
 * [how far it swings, turn, size, shade], and a normal that belongs to the
 * bush or the wall it grows on, so a thousand flat cards read as one plant.
 */
const LEAF_VERT = /* glsl */ `
  ${COMMON}
  ${SUNWALK}
  attribute vec3 at; attribute vec4 how; attribute vec4 face;
  uniform float uGrow, uBlade;
  varying vec3 vN, vV; varying vec4 vInfo; varying float vTip;
  void main() {
    float s = how.z * uGrow;
    vec3 n = normalize(face.xyz);
    float ca = cos(how.y), sa = sin(how.y);
    vec3 p; float tip = position.y;
    if (uBlade > 0.5) {
      p = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * vec3(how.z, how.z, how.z);
      float w = sin(uTime * 1.6 + at.x * 0.21 + at.z * 0.17) * 0.6 + sin(uTime * 3.1 + at.x * 0.9) * 0.25;
      p.xz += vec2(0.7, 0.5) * w * how.x * tip * tip;
    } else {
      vec3 t = normalize(cross(n, vec3(0.31, 0.9, 0.17))); vec3 b = cross(n, t);
      vec3 d = t * ca + b * sa; vec3 e = b * ca - t * sa;
      // Leaves droop.
      d = normalize(d + vec3(0.0, -0.55, 0.0));
      p = (e * position.x + d * position.y + n * (position.z + 0.12)) * s;
      float w = sin(uTime * 0.9 + at.x * 0.09 + at.z * 0.12) + 0.4 * sin(uTime * 2.3 + at.y * 0.6 + how.y);
      vec3 side = normalize(vec3(-at.z, 0.001, at.x));
      p += (side * w * 0.5 + normalize(vec3(at.x, 0.0, at.z) + 0.001) * (0.4 + 0.3 * w)) * how.x;
    }
    p += at;
    vN = n; vTip = tip; vInfo = vec4(how.w, sunAt(at, n, face.w), face.w, h1(at.xz + at.y));
    vec4 w4 = modelMatrix * vec4(p, 1.0); vV = cameraPosition - w4.xyz;
    gl_Position = projectionMatrix * viewMatrix * w4;
  }`;
const LEAF_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uTintA, uTintB; uniform float uBlade;
  varying vec3 vN, vV; varying vec4 vInfo; varying float vTip;
  ${LIGHT}
  void main() {
    vec3 n = normalize(vN), v = normalize(vV); float dist = length(vV);
    vec3 base = mix(uTintA, uTintB, clamp(vInfo.w * 0.7 + vTip * 0.4, 0.0, 1.0));
    float ao = vInfo.x;
    if (uBlade < 0.5 && vInfo.z < -2.5) base = mix(base, mix(vec3(0.85, 0.42, 0.52), vec3(1.0, 0.80, 0.84), vInfo.w), uBloom * step(0.35, fract(vInfo.w * 7.0)));
    float nl = clamp(dot(n, uSun) * 0.6 + 0.4, 0.0, 1.0);
    // Light comes through a leaf when the sun is behind it.
    float thru = pow(max(0.0, dot(-v, uSun)), 3.0) * 0.8;
    float body = vInfo.z > -1.5 ? smoothstep(-0.35, 0.15, dot(n, uSun)) : 1.0;
    vec3 c = base * (ambient(n, vInfo.z, 1.0) * ao * 1.15 + uSunCol * vInfo.y * body * (nl * 1.25 + thru) * (0.45 + 0.55 * ao));
    c += base * vec3(1.0, 0.56, 0.22) * (1.0 - ao) * (0.15 + 0.35 * uNight);
    if (uBlade > 0.5) c *= 0.45 + 0.75 * vTip;
    gl_FragColor = vec4(air(c, dist), 1.0);
    ${TAIL}
  }`;

export interface Look {
  u: Uniforms;
  solid: THREE.ShaderMaterial;
  leaf(blade: boolean, a: number, b: number): THREE.ShaderMaterial;
  sky(s: SkyLook, dt: number): void;
  dispose(): void;
}

export function buildLook(): Look {
  const u: Uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSun: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
    uSunCol: { value: new THREE.Color(1.2, 1.1, 0.95) },
    uHaze: { value: new THREE.Color(0.7, 0.75, 0.8) },
    uZenith: { value: new THREE.Color(0.2, 0.4, 0.75) },
    uCozy: { value: 0 },
    uBloom: { value: 0 },
    uAtlas: { value: null },
  };
  const all: THREE.Material[] = [];
  const solid = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide });
  all.push(solid);
  const zDay = new THREE.Color(0.16, 0.36, 0.72), zNight = new THREE.Color(0.012, 0.024, 0.07);
  const low = new THREE.Color(1.75, 0.92, 0.42), high = new THREE.Color(1.28, 1.18, 1.0), moon = new THREE.Color(0.20, 0.27, 0.42);
  const want = new THREE.Color();
  let first = true;
  return {
    u,
    solid,
    leaf(blade, a, b) {
      const m = new THREE.ShaderMaterial({
        vertexShader: LEAF_VERT,
        fragmentShader: LEAF_FRAG,
        uniforms: { ...u, uGrow: { value: 1 }, uBlade: { value: blade ? 1 : 0 }, uTintA: { value: new THREE.Color(a) }, uTintB: { value: new THREE.Color(b) } },
        side: THREE.DoubleSide,
      });
      all.push(m);
      return m;
    },
    sky(s, dt) {
      const k = first ? 1 : Math.min(1, dt * 1.5);
      first = false;
      u.uNight.value += ((s.night ? 1 : 0) - u.uNight.value) * k;
      u.uSun.value.copy(s.sun).normalize();
      const e = Math.max(0, Math.min(1, u.uSun.value.y / 0.55));
      want.copy(low).lerp(high, e * e * (3 - 2 * e));
      if (s.night) want.copy(moon);
      u.uSunCol.value.lerp(want, k);
      u.uHaze.value.lerp(s.haze, k);
      want.copy(s.night ? zNight : zDay);
      if (!s.night) want.lerp(s.haze, 0.12 + 0.3 * (1 - e));
      u.uZenith.value.lerp(want, k);
    },
    dispose: () => all.forEach((m) => m.dispose()),
  };
}

// ---- Making shapes ------------------------------------------------------------------------

const c0 = new THREE.Color();
export interface Paint {
  kind: number;
  color: number;
  /** 0 to 1, for the pattern. */
  seed?: number;
  /** Which canyon, or one of IN. */
  where?: number;
  ao?: number | ((p: V3) => number);
  warm?: number | ((p: V3, n: V3) => number);
  /** Colour gain, for things that glow. */
  gain?: number;
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export interface Frame {
  o: V3;
  /** Across, up, out. */
  x: V3;
  y: V3;
  z: V3;
}
/** A frame standing at p, facing out along heading theta. */
export function outward(p: V3, theta: number, turn = 0): Frame {
  const a = theta + turn;
  return { o: p, x: [-Math.sin(a), 0, Math.cos(a)], y: [0, 1, 0], z: [Math.cos(a), 0, Math.sin(a)] };
}
export const at = (fr: Frame, x: number, y: number, z: number): V3 => [
  fr.o[0] + fr.x[0] * x + fr.y[0] * y + fr.z[0] * z,
  fr.o[1] + fr.x[1] * x + fr.y[1] * y + fr.z[1] * z,
  fr.o[2] + fr.x[2] * x + fr.y[2] * y + fr.z[2] * z,
];

/** A growing pile of triangles, all for the one shader. */
export class Geo {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private a: number[] = [];
  private l: number[] = [];
  private i: number[] = [];

  get count() {
    return this.p.length / 3;
  }
  private vert(p: V3, n: V3, u: number, v: number, o: Paint) {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    c0.set(o.color);
    const g = o.gain ?? 1;
    this.c.push(c0.r * g, c0.g * g, c0.b * g);
    this.a.push(o.kind, o.seed ?? 0.5, u, v);
    this.l.push(typeof o.warm === "function" ? o.warm(p, n) : (o.warm ?? 0), typeof o.ao === "function" ? o.ao(p) : (o.ao ?? 1), o.where ?? IN.open);
  }
  /** Four corners in order round the edge. uv in metres unless given. */
  quad(a: V3, b: V3, c: V3, d: V3, o: Paint, uv?: [number, number, number, number], n?: V3): void {
    const k = this.count;
    const nn = n ?? unit(cross(sub(b, a), sub(d, a)));
    const w = Math.hypot(...sub(b, a)), h = Math.hypot(...sub(d, a));
    const [u0, v0, u1, v1] = uv ?? [0, 0, w, h];
    this.vert(a, nn, u0, v0, o);
    this.vert(b, nn, u1, v0, o);
    this.vert(c, nn, u1, v1, o);
    this.vert(d, nn, u0, v1, o);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** A surface from a function of (u, v) in 0..1, smooth. */
  grid(nu: number, nv: number, fn: (u: number, v: number) => V3, o: Paint, uv: (u: number, v: number, p: V3) => [number, number], normal?: (p: V3, u: number, v: number) => V3): void {
    const k = this.count;
    const e = 1e-3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv, p = fn(u, v);
        let n: V3;
        if (normal) n = normal(p, u, v);
        else {
          const du = sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), dv = sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
          n = unit(cross(du, dv));
        }
        const [a, b] = uv(u, v, p);
        this.vert(p, n, a, b, o);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = k + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.i.push(a, b, c, b, d, c);
      }
  }
  /** A box in a frame: x and z are its middle, y its foot. `skip` leaves faces out. */
  box(fr: Frame, x: number, y: number, z: number, w: number, h: number, d: number, o: Paint, skip = ""): void {
    const X0 = x - w / 2, X1 = x + w / 2, Y1 = y + h, Z0 = z - d / 2, Z1 = z + d / 2;
    const P = (a: number, b: number, c: number) => at(fr, a, b, c);
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    if (!skip.includes("f")) this.quad(P(X0, y, Z1), P(X1, y, Z1), P(X1, Y1, Z1), P(X0, Y1, Z1), o, undefined, fr.z);
    if (!skip.includes("b")) this.quad(P(X1, y, Z0), P(X0, y, Z0), P(X0, Y1, Z0), P(X1, Y1, Z0), o, undefined, neg(fr.z));
    if (!skip.includes("r")) this.quad(P(X1, y, Z1), P(X1, y, Z0), P(X1, Y1, Z0), P(X1, Y1, Z1), o, undefined, fr.x);
    if (!skip.includes("l")) this.quad(P(X0, y, Z0), P(X0, y, Z1), P(X0, Y1, Z1), P(X0, Y1, Z0), o, undefined, neg(fr.x));
    if (!skip.includes("t")) this.quad(P(X0, Y1, Z1), P(X1, Y1, Z1), P(X1, Y1, Z0), P(X0, Y1, Z0), o, undefined, fr.y);
    if (!skip.includes("u")) this.quad(P(X0, y, Z0), P(X1, y, Z0), P(X1, y, Z1), P(X0, y, Z1), o, undefined, neg(fr.y));
  }
  /** A round bar from a to b. */
  rod(a: V3, b: V3, r0: number, r1: number, seg: number, o: Paint): void {
    const d = unit(sub(b, a));
    const s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(d, s);
    const len = Math.hypot(...sub(b, a));
    const dir = (u: number): V3 => {
      const q = u * Math.PI * 2, c = Math.cos(q), k = Math.sin(q);
      return [s[0] * c + t[0] * k, s[1] * c + t[1] * k, s[2] * c + t[2] * k];
    };
    this.grid(
      seg, 1,
      (u, v) => {
        const m = dir(u), r = r0 + (r1 - r0) * v;
        return [a[0] + d[0] * len * v + m[0] * r, a[1] + d[1] * len * v + m[1] * r, a[2] + d[2] * len * v + m[2] * r];
      },
      o,
      (u, v) => [u * 6.283 * Math.max(r0, 0.2), v * len],
      (_p, u) => dir(u),
    );
  }
  /** Anything three can make, moved into place. */
  mesh(g: THREE.BufferGeometry, m: THREE.Matrix4, o: Paint, uvScale = 1): void {
    g.applyMatrix4(m);
    const k = this.count, p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++)
      this.vert([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], uv ? uv.getX(i) * uvScale : 0, uv ? uv.getY(i) * uvScale : 0, o);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(k + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.i.push(k + i);
    g.dispose();
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    // Small numbers in small boxes: a phone holds this in half the room.
    const pack = (v: number[], size: number) => {
      const out = new Int8Array((v.length / size) * 4);
      for (let i = 0; i < v.length / size; i++) for (let j = 0; j < size; j++) out[i * 4 + j] = Math.max(-127, Math.min(127, Math.round(v[i * size + j] * 127)));
      return out;
    };
    g.setAttribute("normal", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(pack(this.n, 3), 4), 3, 0, true));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("aux", new THREE.Float32BufferAttribute(this.a, 4));
    g.setAttribute("lit", new THREE.Float32BufferAttribute(this.l, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    this.p = this.n = this.c = this.a = this.l = this.i = [];
    return g;
  }
}

/** Leaves (or blades), gathered and then drawn as one instanced mesh. */
export class Leaves {
  private at: number[] = [];
  private how: number[] = [];
  private face: number[] = [];
  get count() {
    return this.at.length / 3;
  }
  add(p: V3, n: V3, o: { swing: number; turn: number; size: number; shade: number; where: number }): void {
    this.at.push(...p);
    this.how.push(o.swing, o.turn, o.size, o.shade);
    this.face.push(n[0], n[1], n[2], o.where);
  }
  /** Shuffled, so drawing the first half draws every other leaf. */
  mesh(card: THREE.BufferGeometry, mat: THREE.Material, rand: () => number, name: string): THREE.Mesh {
    const n = this.count;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const A = new Float32Array(n * 3), H = new Float32Array(n * 4), F = new Float32Array(n * 4);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    order.forEach((s, d) => {
      for (let k = 0; k < 3; k++) A[d * 3 + k] = this.at[s * 3 + k];
      for (let k = 0; k < 4; k++) {
          H[d * 4 + k] = this.how[s * 4 + k];
          F[d * 4 + k] = this.face[s * 4 + k];
        }
      box.expandByPoint(v.fromArray(A, d * 3));
    });
    const g = new THREE.InstancedBufferGeometry();
    g.index = card.index;
    g.setAttribute("position", card.getAttribute("position"));
    g.setAttribute("at", new THREE.InstancedBufferAttribute(A, 3));
    g.setAttribute("how", new THREE.InstancedBufferAttribute(H, 4));
    g.setAttribute("face", new THREE.InstancedBufferAttribute(F, 4));
    g.instanceCount = n;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    g.boundingSphere.radius += 3;
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.userData.full = n;
    this.at = this.how = this.face = [];
    return m;
  }
}

/** One leaf: folded down the middle, pointed. y runs 0 to 1 from its stalk. */
export function leafCard(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, -0.36, 0.42, 0.1, 0, 1, 0.02, 0.36, 0.42, 0.1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
/** A tuft of n blades. */
export function bladeCard(n: number): THREE.BufferGeometry {
  const p: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = 0.13 * Math.sqrt(i / n), lean = 0.18 + 0.32 * (i / n), h = 1 - 0.35 * ((i * 0.618) % 1);
    const cx = Math.cos(a), cz = Math.sin(a), w = 0.045;
    const k = p.length / 3;
    p.push(cx * r - cz * w, 0, cz * r + cx * w, cx * r + cz * w, 0, cz * r - cx * w, cx * (r + lean), h, cz * (r + lean));
    idx.push(k, k + 1, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  return g;
}
