/**
 * The studio's script format.
 *
 * A Film is a list of scenes. A scene is an ordinary Story Mode `Cut`
 * (shots, timed lines, cues and walkers, exactly what Vibe Life episodes are
 * written in), plus the notes the edit needs: its grade, its music cue and
 * how it joins the next scene. So anything a Vibe Life episode can do, a
 * studio film can do, and the recorder and cutter work on both.
 *
 * Voices: every line whose speaker has a voice in the bible is voiced. The
 * dump (`scripts/studio/dump.mts --voices`) lists each line with its voice
 * id and the file name the cutter will look for, `<scene id>-<line index>.mp3`.
 */
import type { Cut } from "@/city/story/script";
import type { Look } from "./bible";

export interface Scene {
  cut: Cut;
  /** Grade; defaults to the show's. */
  look?: Look;
  /** How this scene joins the next: a cut, or a dissolve of this many seconds. */
  out?: "cut" | number;
  /** Seconds trimmed off the head and tail of the filmed scene in the edit. */
  trim?: [number, number];
  /** Sound effects from `scripts/film/vl_audio.py`: [seconds into the scene, name, gain]. */
  sfx?: Array<[number, string, number?]>;
}

export interface Film {
  id: string;
  /** A key of SHOWS in the bible. */
  show: string;
  title: string;
  /** Small line under the title card, or none. */
  kicker?: string;
  /** Where on /city the recorder warps the player before the first scene. */
  stage?: [number, number, number];
  /** Sky for the whole film (Story Mode cues can still change it). */
  sky?: "day" | "sunset" | "night" | "aurora";
  /**
   * The music bed: a file (relative to the voice/music dir given to the
   * cutter) or a synthesised cue from vl_audio.py (`synth:wonder`, `synth:home`, ...).
   */
  music?: { src: string; gain?: number; from?: number };
  /** Ambience under everything (vl_audio name: surf, wind, deep, rumble). */
  amb?: { name: string; gain?: number };
  scenes: Scene[];
  /** End card lines; the show's credit is added under them. */
  end?: string[];
}
