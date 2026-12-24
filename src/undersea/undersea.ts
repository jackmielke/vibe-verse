/** The undersea lounge as a room the lounge's engine can run: a gallery of iron and glass on the reef below The World. */
import * as THREE from "three";
import type { RoomDef } from "@/lounge/def";
import { BAR_LINES, EYE, GUEST_SEATS, NAV, PROBES, ROOM, SHOTS, SOLIDS, SPOTS, START, SUN, SUN_E, VAULT, WALK, mixFor } from "./layout";
import { createLife } from "./life";
import { OUTSIDE, SEA_GLSL } from "./sea";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const UNDERSEA: RoomDef = {
  id: "undersea", base: "/undersea/", version: 1, nav: NAV, room: ROOM, start: START, eye: EYE, walk: WALK, solids: SOLIDS, spots: SPOTS, shots: SHOTS, seats: GUEST_SEATS, barLines: BAR_LINES,
  lo: [-7, 0, -VAULT.r], hi: [7, VAULT.y + VAULT.r, VAULT.r], probes: PROBES, air: { lo: [-6.7, 0.08, -2.9], hi: [6.7, 2.5, 2.9], n: [36, 6, 16] },
  sun: SUN, sunE: SUN_E, sunBox: { w: 17, h: 9, d: 26, at: [0, 1.5, 0], back: 13 }, mix: mixFor, dapple: true, alive: true, music: { at: [0.35, 2.35], horn: true },
  // The eye closes a little at the glass and opens for the bar.
  exposure(t, f) { const sea = Math.max(0, -f.z) ** 1.5; return lerp(lerp(1.85, 1.5, t), lerp(1.3, 1.35, t), sea); },
  glsl: SEA_GLSL, outside: OUTSIDE,
  uniforms: (blank) => ({ tCaustics: { value: blank }, tPolyp: { value: blank }, uWater: { value: new THREE.Vector4(1, 0, 0, 12) } }),
  bind(U, d) { U.tCaustics.value = d.tex.caustics; U.tPolyp.value = d.tex.polyp; },
  evening(U, w) { U.uWater.value.set(w.golden, w.blue, w.lamps, U.uWater.value.w); },
  live(c) { c.U.uWater.value.w = c.phone ? 10 : 14; return createLife(c); },
  pictures: [{ name: "caustics" }, { name: "polyp" }], files: ["life.json", "life.bin"],
  notInFloor: ["floor", "rivet"], twoSided: ["paper"],
  words: { title: "The Undersea Lounge", place: "Nine metres under The World", opening: "Opening the undersea lounge", day: "Day", night: "Night", dayShort: "Day", nightShort: "Night", dayWhat: "Day or night (T)", dayLook: "sunset", nightLook: "night", chat: "us" },
};
