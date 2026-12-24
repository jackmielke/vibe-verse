/**
 * What makes one photoreal room different from another. The engine, the guests
 * and the shaders know how to light and walk *a* room; a `RoomDef` says which:
 * its folder of baked files, its numbers, the way its sun gets in, and what is
 * outside. `lounge.ts` is the worked example. CLAUDE.md (The Owner's Lounge) says
 * how the files are made.
 */
import type * as THREE from "three";
import type { RoomData } from "./room";
import type { Nav, RoomBox, RoomShape, Shot, GuestSeat } from "./nav";

export interface Weights { golden: number; blue: number; lamps: number }
type V3 = readonly [number, number, number];
/** Everything every shader shares, by name. */
export type Shared = Record<string, THREE.IUniform>;
export interface LiveContext { scene: THREE.Scene; U: Shared; renderer: THREE.WebGLRenderer; data: RoomData; phone: boolean; /** Meshes the floor should not mirror. */ hideInFloor: THREE.Object3D[] }
/** Things in a room that are not baked: they move by themselves. */
export interface Live { update(dt: number, time: number): void; dispose(): void }

export interface RoomDef extends RoomShape {
  id: string;
  /** Where its files are served, with a slash at both ends, and a number bumped whenever they change. */
  base: string; version: number;
  room: RoomBox; nav: Nav; start: { x: number; z: number; yaw: number; pitch: number }; eye: number; walk: number;
  shots: Shot[]; seats: GuestSeat[]; barLines?: string[]; hellos?: string[];
  /** The inside of the box reflections are bent to, and the three places they were taken from. */
  lo: V3; hi: V3; probes: V3[];
  /** The baked light in the air (bake.py, air): corners and counts. */
  air: { lo: V3; hi: V3; n: V3 };
  /** Towards the sun, its light on a surface facing it, and the box its shadow picture covers: metres wide, high and deep, looking at `at` from `back` away. */
  sun: V3; sunE: V3; sunBox: { w: number; h: number; d: number; at: V3; back: number };
  /** The evening: how much of each of the three bakes, for a time from 0 to 1 and the lamps. */
  mix(t: number, lamp: number): Weights;
  /** How wide the eye opens. `f` is where it looks. */
  exposure(t: number, f: { x: number; z: number }, at: { x: number; z: number }): number;
  /**
   * Shader code this room must supply, after the shared helpers and before
   * anything uses it:
   *   vec3 whichProbe(vec3 p)        weights of the three pictures, adding to 1
   *   float sunIn(vec3 p)            0 to 1, sun reaching p through the openings
   *   float sunInWide(vec3 p)        the same without glazing bars, for the guests
   *   vec3 paneNormal(vec3 n)        the way a window pane faces
   * plus any uniforms of its own.
   */
  glsl: string;
  /** Fragment main for the dome: vD is the way it looks. Alpha must be 3. */
  outside: string;
  /** Uniforms `glsl` and `outside` need, filled in by `bind` once the pictures are here. */
  uniforms(blank: THREE.Texture): Shared; bind?(U: Shared, d: RoomData): void;
  /** Called whenever the light is mixed. */ evening?(U: Shared, w: Weights, t: number, d: RoomData): void;
  /** Called every frame. */ tick?(U: Shared, time: number, dt: number): void;
  /** Extra pictures to load, by file name without .webp. */
  pictures: { name: string; wrap?: boolean; srgb?: boolean; heavy?: boolean }[];
  /** Pieces the floor does not mirror, and pieces seen from both sides. */ notInFloor: string[]; twoSided: string[];
  /** Brightness of emissive screens (glow 5), by the weights. 1 if left out. */ screens?(w: Weights): number;
  live?(c: LiveContext): Live;
  words: { title: string; place: string; opening: string; day: string; night: string; dayShort: string; nightShort: string; dayWhat: string; /** The evening as the chat function knows it. */ dayLook: "sunset" | "night"; nightLook: "sunset" | "night"; /** Which of folk-chat's rooms the guests are in: `lg` is the lounge (supabase/functions/folk-chat/lounge.ts). */ chat: string };
}
