/** The Attic as a room the lounge's engine can run: the end of the First Drawing mystery, behind the round door on Vibe Island. */
import * as THREE from "three";
import type { RoomDef } from "@/lounge/def";
import { OUTSIDE } from "@/lounge/lounge";
import { EYE, GUEST_SEATS, NAV, PROBES, ROOM, SHOTS, SOLIDS, SPOTS, START, SUN, SUN_E, WALK, WINDOW, mixFor } from "./layout";

const f = (x: number) => x.toFixed(4);
const GLSL = /* glsl */ `
uniform sampler2D tSkyA;     // golden hour
uniform sampler2D tSkyB;     // blue hour
uniform sampler2D tWaves;    // slopes of a patch of sea
uniform vec4 uSkyMix;        // golden weight, blue weight, their k
uniform float uRoll;
uniform float uCity;
/** Which of the three pictures to believe: the middle, the window end, the door end. */
vec3 whichProbe(vec3 p) { float w = smoothstep(-1.2, -2.4, p.x), d = smoothstep(1.2, 2.4, p.x); return vec3(1. - w - d, w, d); }
/** Where the way to the sun crosses the round window, and its cross of bars. */
vec2 onWindow(vec3 p) { vec3 o = p + uSun * ((${f(WINDOW.x)} - p.x) / min(uSun.x, -1e-3)); return vec2(o.z - ${f(WINDOW.z)}, o.y - ${f(WINDOW.y)}); }
float sunInWide(vec3 p) { return smoothstep(${f(WINDOW.r)}, ${f(WINDOW.r - 0.03)}, length(onWindow(p))); }
float sunIn(vec3 p) { vec2 q = abs(onWindow(p)); return sunInWide(p) * smoothstep(.014, .03, q.x) * smoothstep(.014, .03, q.y); }
vec3 paneNormal(vec3 n) { return vec3(1., 0., 0.); }
vec3 undo(vec3 e, float k) { e = min(e * e, vec3(.9965)); return k * e / (1. - e); }
/** The sky over the sea, the same pictures as the Owner's Lounge. b blurs it (in mips). */
vec3 sky(vec3 d, float b) {
  float a = atan(-d.z, -d.x), el = degrees(asin(clamp(d.y, -1., 1.)));
  vec2 uv = clamp(vec2(.5 + degrees(a) / 190., (el + 1.) / 63.), vec2(.002, .0165), vec2(.998));
  vec3 c = vec3(0.);
  if (uSkyMix.x > 0.) c += uSkyMix.x * undo(textureLod(tSkyA, uv, b).rgb, uSkyMix.z);
  if (uSkyMix.y > 0.) c += uSkyMix.y * undo(textureLod(tSkyB, uv, b).rgb, uSkyMix.w);
  return c;
}
`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ATTIC: RoomDef = {
  id: "attic", base: "/attic/", version: 1, nav: NAV, room: ROOM, start: START, eye: EYE, walk: WALK, solids: SOLIDS, spots: SPOTS, shots: SHOTS, seats: GUEST_SEATS, guests: false,
  lo: [-3.6, 0, -2.4], hi: [3.6, 3.1, 2.4], probes: PROBES, air: { lo: [-3.4, 0.08, -2.2], hi: [3.4, 2.5, 2.2], n: [24, 6, 16] },
  sun: SUN, sunE: SUN_E, sunBox: { w: 7.6, h: 4, d: 16, at: [0, 1.3, 0], back: 9 }, mix: mixFor,
  // Towards the window the eye closes for the sky; down the room it opens for the lamps.
  exposure(t, fc) { const sea = Math.max(0, -fc.x) ** 3; return lerp(lerp(1.9, 1.9, t), lerp(1.05, 1.6, t), sea); },
  glsl: GLSL, outside: OUTSIDE,
  uniforms: (blank) => ({ tSkyA: { value: blank }, tSkyB: { value: blank }, tWaves: { value: blank }, uSkyMix: { value: new THREE.Vector4() }, uRoll: { value: 0 }, uCity: { value: 0 }, uHeight: { value: 125 } }),
  bind(U, d) { U.tSkyA.value = d.tex.sky_golden; U.tSkyB.value = d.tex.sky_blue; U.tWaves.value = d.tex.waves; },
  evening(U, w, t, d) { U.uSkyMix.value.set(w.golden, w.blue, d.light.skyk!.golden, d.light.skyk!.blue); U.uCity.value = t * 1.6; },
  pictures: [{ name: "waves" }, { name: "sky_golden", wrap: false, heavy: true }, { name: "sky_blue", wrap: false, heavy: true }],
  notInFloor: ["floor", "rug", "led", "drawing", "cardwin"], twoSided: ["drawing", "paper", "cardwin"],
  words: { title: "The Attic", place: "Behind the round door on Vibe Island", opening: "Opening the round door", day: "Golden hour", night: "Blue hour", dayShort: "Golden", nightShort: "Blue", dayWhat: "Golden hour or blue hour (T)", dayLook: "sunset", nightLook: "night", chat: "lg" },
};
