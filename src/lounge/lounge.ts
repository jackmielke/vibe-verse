/** The Owner's Lounge as a room the engine can run: golden hour to blue hour over the sea. */
import * as THREE from "three";
import type { RoomDef } from "./def";
import { createHolo } from "./holo";
import { BAR_LINES, EYE, GUEST_SEATS, NAV, PROBES, ROOM, SHOTS, SOLIDS, SPOTS, START, SUN, SUN_E, WALK, mixFor } from "./layout";

const GLSL = /* glsl */ `
uniform sampler2D tSkyA;     // golden hour
uniform sampler2D tSkyB;     // blue hour
uniform sampler2D tWaves;    // slopes of a patch of sea
uniform vec4 uSkyMix;        // golden weight, blue weight, their k
uniform float uRoll;
uniform float uCity;
uniform float uNoon;         // how much of the middle of the day
/** Which of the three pictures to believe, by where you are in the room. */
vec3 whichProbe(vec3 p) {
  float bar = smoothstep(-.7, -1.7, p.z), piano = smoothstep(-1.3, -2.3, p.x) * smoothstep(-.9, .1, p.z);
  return vec3((1. - bar) * (1. - piano), bar, (1. - bar) * piano);
}
/** Where the way to the sun crosses the glass, and the bars between the panes. */
float sunIn(vec3 p) {
  float t = (-6.04 - p.x) / min(uSun.x, -1e-3); vec3 o = p + uSun * t; float bay = abs(fract((o.z + 4.5) / 1.8) - .5) * 1.8;
  return smoothstep(.05, .12, o.y) * smoothstep(2.78, 2.7, o.y) * smoothstep(4.1, 3.9, abs(o.z)) * smoothstep(.87, .84, bay);
}
float sunInWide(vec3 p) { vec3 o = p + uSun * ((-6.04 - p.x) / min(uSun.x, -1e-3)); return smoothstep(.05, .12, o.y) * smoothstep(2.78, 2.7, o.y) * smoothstep(4.4, 4.3, abs(o.z)); }
vec3 paneNormal(vec3 n) { return vec3(1., 0., 0.); }
vec3 undo(vec3 e, float k) { e = min(e * e, vec3(.9965)); return k * e / (1. - e); }
/** The sky, as if you stood on deck. b blurs it (in mips). */
vec3 sky(vec3 d, float b) {
  float a = atan(-d.z, -d.x), el = degrees(asin(clamp(d.y, -1., 1.)));
  vec2 uv = vec2(.5 + degrees(a) / 190., (el + 1.) / 63.);
  uv = clamp(uv, vec2(.002, .0165), vec2(.998));
  vec3 c = vec3(0.);
  if (uNoon > 0.) { float h = max(d.y, 0.); c += uNoon * mix(vec3(.12, .29, .62), vec3(.62, .80, .98), exp(-h * 5.5)) * mix(1.5, 1.05, smoothstep(0., .5, h)); }
  if (uSkyMix.x > 0.) c += uSkyMix.x * undo(textureLod(tSkyA, uv, b).rgb, uSkyMix.z);
  if (uSkyMix.y > 0.) c += uSkyMix.y * undo(textureLod(tSkyB, uv, b).rgb, uSkyMix.w);
  return c;
}
`;

/** Sky, sea and horizon. */
export const OUTSIDE = /* glsl */ `
uniform float uHeight;
vec3 deepC() { return uSkyMix.x * vec3(.10, .16, .17) + uSkyMix.y * vec3(.0010, .0022, .0034) + uNoon * vec3(.010, .085, .13); }
float puff(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
/** Fair weather: a few clouds a long way up. */
vec3 clouds(vec3 d, vec3 c) {
  vec2 p = d.xz / (d.y + .09) * 1.3 + vec2(uTime * .002, 3.7); float n = 0., a = .5; for (int i = 0; i < 5; i++) { n += a * puff(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.; a *= .5; }
  float k = smoothstep(.50, .80, n) * smoothstep(.0, .10, d.y); return mix(c, vec3(1.55, 1.57, 1.6) * mix(.78, 1.05, smoothstep(.9, .5, n)) * uNoon, k * .85);
}
vec2 slope(vec2 p, float d) {
  vec2 s = vec2(0.); float t = uTime;
  s += (texture2D(tWaves, p / 97. + vec2(.012, .007) * t * .5).xy - .5) * 1.15;
  s += (texture2D(tWaves, (mat2(.8, .6, -.6, .8) * p) / 41. + vec2(-.017, .021) * t * .6).xy - .5) * 1.;
  s += (texture2D(tWaves, (mat2(.28, -.96, .96, .28) * p) / 13. + vec2(.05, .03) * t).xy - .5) * .9;
  return s * .42;
}
void main() {
  vec3 d = normalize(vD); float c0 = cos(uRoll), s0 = sin(uRoll); d.yz = mat2(c0, s0, -s0, c0) * d.yz;
  float dip = -.0026; vec3 c;
  if (d.y > dip) { c = sky(vec3(d.x, max(d.y, 0.), d.z), 0.); if (uNoon > 0.) c = clouds(d, c); }
  else {
    float t = min(uHeight / (-d.y - .0021), 26000.); vec2 p = d.xz * t; vec2 s = slope(p, t);
    vec3 n = normalize(vec3(-s.x, 1., -s.y)), v = -d;
    // Far off you only see the sides of waves that lean your way.
    float far = smoothstep(60., 1800., t); float lost = .012 + .03 * far;
    n = normalize(n + vec3(v.x, 0., v.z) * (.035 + .09 * far));
    float nv = max(dot(n, v), .015), F = .02 + .98 * pow(1. - nv, 5.) / (1. + 9. * lost);
    vec3 r = reflect(d, n); r.y = abs(r.y); vec3 rs = vec3(0.);
    for (int i = 0; i < 4; i++) { float o = (float(i) - 1.2) * lost * 1.6; rs += sky(normalize(vec3(r.x, max(r.y + o, .004), r.z)), 2. + far * 1.5) * .25; }
    c = mix(deepC() * (1. + 1.4 * max(s.x * 1.5, 0.)), rs, clamp(F, 0., 1.));
    vec3 h = normalize(v + uSun); vec2 hs = -h.xz / h.y, ds = hs - s * .9; float v2 = .0045 + .012 * far;
    float glint = exp(-dot(ds, ds) / (2. * v2)) / (2. * PI * v2); float Fs = .02 + .98 * pow(1. - max(dot(v, h), 0.), 5.);
    c += uSunE * glint * Fs / max(4. * pow(h.y, 4.) * max(nv, .05), .02) * .010;
    if (uNoon > 0.) { vec3 hi = normalize(v + vec3(-.35, .82, -.45)); vec2 e = -hi.xz / hi.y - s * 1.15; c += uNoon * vec3(1., .97, .9) * exp(-dot(e, e) / (.012 + .03 * far)) * 1.6; }
    float haze = 1. - exp(-t / 15000.); vec3 hz = sky(normalize(vec3(d.x, .006, d.z)), 1.5); c = mix(c, hz, haze * .92);
    c = mix(c, hz, smoothstep(-.0052, dip, d.y) * .75);
  }
  // Vibe City, a string of lights where the shore is.
  if (uCity > 0.) {
    float a = degrees(atan(-d.z, -d.x)); float y = degrees(d.y); float in_ = smoothstep(20., 26., a) * smoothstep(66., 52., a);
    if (in_ > 0. && y > -.35 && y < 1.9) {
      float col = floor(a * 7.), top = .10 + .75 * pow(hash(vec2(col, 3.)), 3.) * (1. - abs(a - 43.) / 26.); top += col == 296. ? 1.1 : 0.;
      if (y > -.15 && y < top) { c *= .55; vec2 cell = floor(vec2(a * 28., y * 24.)); vec2 f = fract(vec2(a * 28., y * 24.)) - .5; float on = step(.62, hash(cell)); c += uCity * on * exp(-dot(f, f) * 9.) * mix(vec3(1., .62, .3), vec3(.7, .85, 1.), step(.8, hash(cell + 7.))) * in_; }
      else if (y <= -.15) c += uCity * .22 * in_ * step(.5, hash(vec2(floor(a * 28.), 1.))) * vec3(1., .6, .3) * exp((y + .15) * 14.) * (.6 + .4 * sin(uTime * 2. + a * 90.));
    }
  }
  gl_FragColor = vec4(min(c, vec3(120.)), 3.);
}
`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const LOUNGE: RoomDef = {
  id: "lounge", noon: true, base: "/lounge/", version: 4, nav: NAV, room: ROOM, start: START, eye: EYE, walk: WALK, solids: SOLIDS, spots: SPOTS, shots: SHOTS, seats: GUEST_SEATS, barLines: BAR_LINES,
  lo: [-6.04, 0, -4.5], hi: [6, 3.04, 4.5], probes: PROBES, air: { lo: [-5.75, 0.08, -4.25], hi: [5.75, 2.28, 4.25], n: [30, 6, 22] },
  sun: SUN, sunE: SUN_E, sunBox: { w: 12.2, h: 4.6, d: 26, at: [0, 1.5, 0], back: 13 }, mix: mixFor,
  // The eye closes a little towards the window, and opens again in the corners.
  exposure(t, f, at) { const sea = Math.max(0, f.x * -1) ** 2 * (at.x < 2 ? 1 : 0.75); if (t < 0) return lerp(1.38, lerp(1.5, 1, sea), -t); return lerp(lerp(1.38, 1.7, t), lerp(0.8, 1.45, t), sea); },
  wayOut: { x: 6, z0: -4.17, z1: -3.27, h: 2.2, stand: { x: 3.9, z: -3.72 } },
  glsl: GLSL, outside: OUTSIDE,
  uniforms: (blank) => ({ tSkyA: { value: blank }, tSkyB: { value: blank }, tWaves: { value: blank }, uSkyMix: { value: new THREE.Vector4() }, uRoll: { value: 0 }, uCity: { value: 0 }, uNoon: { value: 0 }, uHeight: { value: 33 } }),
  bind(U, d) { U.tSkyA.value = d.tex.sky_golden; U.tSkyB.value = d.tex.sky_blue; U.tWaves.value = d.tex.waves; },
  evening(U, w, t, d) { U.uNoon.value = Math.max(0, -t); U.uSkyMix.value.set(w.golden, t < 0 ? 0 : w.blue, d.light.skyk!.golden, d.light.skyk!.blue); U.uCity.value = Math.max(0, t) * 1.6; },
  tick(U, time) { U.uRoll.value = Math.sin(time * 0.42) * 0.0026 + Math.sin(time * 0.27 + 1) * 0.0018; },
  live: createHolo,
  pictures: [{ name: "waves" }, { name: "sky_golden", wrap: false, heavy: true }, { name: "sky_blue", wrap: false, heavy: true }],
  arrive: { undersea: { x: 5.1, z: -1.45, yaw: 0, pitch: -0.02 } },
  notInFloor: ["floor", "rug", "deck", "led", "chart"], twoSided: ["chart", "painting", "paper"],
  words: { title: "The Owner's Lounge", place: "On the sun deck of The World", opening: "Opening the lounge", noon: "Midday", noonShort: "Midday", day: "Golden hour", night: "Blue hour", dayShort: "Golden", nightShort: "Blue", dayWhat: "Midday, golden hour or blue hour (T)", dayLook: "sunset", nightLook: "night", chat: "lg" },
};
