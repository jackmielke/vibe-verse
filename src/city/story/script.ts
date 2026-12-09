/**
 * The shape of a Story Mode chapter: missions made of steps, and cutscenes
 * made of camera shots, timed lines and cues.
 *
 * A cutscene is a pure function of its own clock (seconds since it began),
 * exactly like the trailer camera paths, so the recorder in
 * `scripts/world-film.mjs` films it frame by frame however slowly the
 * software renderer draws. The episodes are these same cutscenes, with
 * voices laid over the lines afterwards.
 */
import type { SkyLook } from "@/city/sky";
import type { GunKind } from "@/city/mayhem";
import type { CastId } from "./cast";
import type { BitId, CrystalId, Mood, Stage } from "./actors";

export type Vec3 = [number, number, number];

export interface Shot {
  /** Seconds into the cut this shot starts. It runs to the next shot. */
  at: number;
  eye: Vec3;
  look: Vec3;
  /** Where the camera has eased to by the end of the shot. */
  eye2?: Vec3;
  look2?: Vec3;
  fov?: number;
  /** Eye and look are offsets from the player's feet at the start of the cut. */
  rel?: boolean;
  /**
   * A camera move that is not a straight ease (an orbit, a crane, a track):
   * a pure function of `k` (0..1 across the shot, already eased) and `t`
   * (seconds into the cut). Overrides eye/look while it runs. `src/studio/camera.ts`
   * builds these.
   */
  cam?: (k: number, t: number) => { eye: Vec3; look: Vec3; fov?: number };
}

export interface Line {
  at: number;
  who: CastId;
  text: string;
  /** Seconds on screen; defaults to the length of the line. */
  dur?: number;
  /** The actor whose mouth moves (defaults to `who`). */
  actor?: string;
  /** How it is said, for the voice track: calm, excited, shout, question, scared, sad, whisper. */
  mood?: "calm" | "excited" | "shout" | "question" | "scared" | "sad" | "whisper";
}

export interface CueApi {
  stage: Stage;
  host: StoryHostLike;
  /** The player's feet when the cut began. */
  anchor: Vec3;
  /** Pose a stage actor in one call. */
  put(id: string, at: Vec3, faceTo?: Vec3 | number, mood?: Mood): void;
}

export interface Cue {
  at: number;
  run(api: CueApi): void;
}

export interface Cut {
  id: string;
  /** Seconds long. */
  dur: number;
  /** A title card over the first seconds ("Mission 1: Lights Out"). */
  card?: { title: string; sub?: string };
  shots: Shot[];
  lines: Line[];
  cues?: Cue[];
  /** Runs every frame of the cut with its clock, for things that must track it exactly. */
  tick?(api: CueApi, t: number): void;
  /** Show the player's own avatar in the shot. Default true. */
  player?: boolean;
}

export interface TalkLine {
  who: CastId;
  text: string;
}

export interface TalkTarget {
  /** Who you talk to: a local by folk id, or a stage actor by id. */
  folk?: string;
  actor?: string;
  who: CastId;
  lines: TalkLine[];
}

export type Step =
  | { kind: "cut"; cut: Cut }
  /** Talk to one or more people, in any order. */
  | { kind: "talk"; label: string; targets: TalkTarget[] }
  | { kind: "goto"; label: string; at: Vec3; r: number; hint?: string }
  /** Paint (or soak) every one of the stage actors listed. */
  | { kind: "tag"; label: string; actors: string[]; loan: GunKind[] }
  /** A getaway car out of the warehouse: stop it. */
  | { kind: "chase"; label: string; loan: GunKind[] }
  /** Pick things up: crystals of the Frost Crown, or beach bits (`name` is what the toast calls it). */
  | { kind: "collect"; label: string; items: Array<{ id: CrystalId | BitId; at: Vec3; name?: string }> }
  /** Get this many stars, then lose them. */
  | { kind: "escape"; label: string; stars: number };

export interface Mission {
  id: string;
  title: string;
  blurb: string;
  /** Vibey Coins on completion. */
  reward: number;
  /** Where the player stands when the mission starts: x, y, z. */
  start: Vec3;
  /** Sky the mission is played under. */
  sky?: SkyLook;
  /** Place the actors who stand around for the whole mission. */
  setup?(api: CueApi): void;
  /** Vibey waits here between cuts (facing you) instead of following you around. */
  vibeyHome?: Vec3;
  steps: Step[];
}

export interface Chapter {
  id: string;
  title: string;
  blurb: string;
  missions: Mission[];
  /** Bonus on finishing the chapter. */
  bonus: number;
  next?: string;
}

/** The slice of the host a cue may touch. */
export interface StoryHostLike {
  sky(look: SkyLook): void;
  sound(s: "chime" | "fanfare" | "thud" | "splash" | "coin" | "countdown" | "go"): void;
  /** Start Big Steel's launch on Cape Vibe from `t` seconds in. */
  launch?(t: number): void;
  /** Cape Vibe's launch console, world coordinates. */
  cape?(): Vec3 | null;
}

/** About how long a line takes to say. */
export const lineDur = (l: { text: string; dur?: number }) => l.dur ?? Math.max(2.2, l.text.length / 14 + 0.9);
