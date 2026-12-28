/**
 * What makes one photoreal room different from another. The engine, the guests
 * and the shaders know how to light and walk *a* room; a `RoomDef` says which:
 * its folder of baked files, its numbers, the way its sun gets in, and what is
 * outside. `lounge.ts` is the worked example. CLAUDE.md (The Owner's Lounge) says
 * how the files are made.
 */
import type * as THREE from "three";
import type { Music } from "./audio";
import type { WayOut } from "./door";
import type { RoomData } from "./room";
import type { Nav, RoomBox, RoomShape, Shot, GuestSeat } from "./nav";

export interface Weights { golden: number; blue: number; lamps: number; /** Recolours the blue bake. */ tint?: [number, number, number] }
type V3 = readonly [number, number, number];
/** Everything every shader shares, by name. */
export type Shared = Record<string, THREE.IUniform>;
export interface LiveContext { scene: THREE.Scene; U: Shared; renderer: THREE.WebGLRenderer; data: RoomData; phone: boolean; /** Meshes the floor should not mirror. */ hideInFloor: THREE.Object3D[]; def: RoomDef; /** An empty layer over the picture, for words. */ overlay: HTMLElement; /** How many lines tall the picture is being drawn. */ lines(): number }
/** Things in a room that are not baked: they move by themselves. */
export interface Live { update(dt: number, time: number): void; dispose(): void; /** Something you work with your hands, like the map on the lounge table. */ desk?: Desk }
export interface DeskInfo { open: boolean; ready: boolean; pick: string | null; /** Showing all of it. */ home: boolean }
/** A thing that takes over the camera and the pointer while it is open. A spot of kind "desk" opens it. */
export interface Desk {
  /** 0 shut to 1 fully open. */ readonly up: number; readonly open: boolean; readonly ready: boolean;
  /** Fetch what it needs, before anybody asks. */ warm(): void; set(on: boolean): void; aim(aspect: number): { eye: [number, number, number]; to: [number, number, number]; fov: number };
  /** Pixels moved, the height of the picture, and whether to slide it instead of turning it. */ drag(dx: number, dy: number, h: number, slide: boolean): void; zoom(f: number): void;
  point(x: number, y: number): boolean; tap(x: number, y: number, ray: THREE.Ray): boolean; go(id: string): void; home(): void; info(): DeskInfo; names(cam: THREE.Camera, w: number, h: number): void;
  // For a headset, where there is no camera to take over and hands can reach in.
  /** Up to where a standing person's hands are, or back. */ lift(on: boolean): void; /** Its middle and how far it reaches. */ middle(): [number, number, number, number]; within(p: V3): boolean; /** Hands holding it moved from here to there. */ hold(from: V3[], to: V3[]): void;
  /** The place a hand points at, and how far off. */ aimed(ray: THREE.Ray): { id: string; d: number } | null; /** The place by a hand that is in it. */ closest(p: V3): string | null; hover(id: string | null): void; /** The names `names` chose to show. */ labels(): { id: string; name: string; at: V3; strong: boolean }[];
}

export interface RoomDef extends RoomShape {
  id: string;
  /** The door that really opens, on the way out. */ wayOut?: WayOut;
  /** Where its files are served, with a slash at both ends, and a number bumped whenever they change. */
  base: string; version: number;
  room: RoomBox; nav: Nav; start: { x: number; z: number; yaw: number; pitch: number }; eye: number; walk: number;
  shots: Shot[]; seats: GuestSeat[]; /** false: nobody can be invited in (no Guests button). */ guests?: false; barLines?: string[]; hellos?: string[];
  /** The inside of the box reflections are bent to, and the three places they were taken from. */
  lo: V3; hi: V3; probes: V3[];
  /** The baked light in the air (bake.py, air): corners and counts. */
  air: { lo: V3; hi: V3; n: V3 };
  /** Towards the sun, its light on a surface facing it, and the box its shadow picture covers: metres wide, high and deep, looking at `at` from `back` away. */
  sun: V3; sunE: V3; sunBox: { w: number; h: number; d: number; at: V3; back: number };
  /** The evening: how much of each of the three bakes, for a time from 0 to 1 (from -1 where the room has a `noon`) and the lamps. */
  mix(t: number, lamp: number): Weights;
  /** This room also knows the middle of the day, at time -1. */ noon?: boolean;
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
  /** Other files `live` needs, whole. */ files?: string[];
  /** The sunlight comes through moving water: `glsl` also supplies float dapple(vec3 p), what the ripples leave of the sun at p. */ dapple?: boolean;
  /** What is outside never holds still, so a still camera may not trust old frames for long. */ alive?: boolean;
  /** Where the music stands (the lounge's piano if left out), and whether it is a record. */ music?: Music;
  /** Where you stand when you come in from another room, by its id. */ arrive?: Record<string, RoomDef["start"]>;
  words: { title: string; place: string; opening: string; day: string; night: string; dayShort: string; nightShort: string; dayWhat: string; /** The middle of the day, where there is one. */ noon?: string; noonShort?: string; /** The evening as the chat function knows it. */ dayLook: "sunset" | "night"; nightLook: "sunset" | "night"; /** Which of folk-chat's rooms the guests are in: `lg` is the lounge, `us` the undersea one (supabase/functions/folk-chat/lounge.ts). */ chat: string };
}
/** What the T key and the button turn the hour to: noon, golden hour, blue hour, round again. */
export const nextHour = (def: Pick<RoomDef, "noon">, t: number): number => (t < -0.5 ? 0 : t > 0.5 ? (def.noon ? -1 : 0) : 1);
