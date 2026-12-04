/**
 * Calm motion: what your own character does when the frame rate drops.
 *
 * Jack (Dec 4 2026): "whenever my laptop's a little slower ... my character is
 * super glitchy. Whenever I move, it's very hectic. I'd rather, when it's low
 * resolution for the character, it just not move (not necessarily need to do
 * all those animations with its arms and stuff), but just be able to move
 * effortlessly."
 *
 * Two things made it hectic, and this file fixes both:
 *
 * 1. **A walk cycle sampled at 10 fps is a strobe.** An arm swings through
 *    about a metre per stride, so at ten frames a second each frame shows it
 *    somewhere unrelated to the last one. Nothing about blending fixes that;
 *    the motion is simply too fast for the frame rate. So under about 24 fps
 *    the body stops cycling and holds its idle while it glides. The position
 *    still moves every frame, which is the part a slow frame can draw well.
 *
 * 2. **The clip picker had no memory.** Walk, run, idle and the jump tuck were
 *    chosen fresh every frame from raw speed and `onGround`, and every change
 *    restarts the new clip from its first frame (`reset().fadeIn()`). A long
 *    frame makes `onGround` blink off for a frame at a kerb and speed wobble
 *    across a threshold, so the body restarted its cycle several times a
 *    second. Now a change has to hold for a moment, thresholds have a gap
 *    between going up and coming down, and a ledge is only a fall once you
 *    have been off the ground for a beat. A real jump still tucks at once.
 *
 * Pure apart from reading the URL once, so `src/test/calmMotion.test.ts` can
 * drive it with frame times.
 */

export type LocoClip = "idle" | "walk" | "run" | "jump";

/** Below this smoothed frame rate for `ENTER_AFTER` seconds, the body goes calm. */
export const CALM_ENTER_FPS = 24;
/** Above this for `EXIT_AFTER` seconds, it cycles its limbs again. */
export const CALM_EXIT_FPS = 32;
export const ENTER_AFTER = 1.0;
export const EXIT_AFTER = 3.0;

export interface CalmMotion {
  /** Feed the real frame time (ms) once per frame; returns whether the body is calm. */
  sample(ms: number): boolean;
  readonly calm: boolean;
  readonly fps: number;
  /** "auto" (by frame rate), or pinned on/off for a capture with `?calmmotion=1|0`. */
  readonly mode: "auto" | "on" | "off";
}

export function createCalmMotion(opts: { mode?: "auto" | "on" | "off" } = {}): CalmMotion {
  const mode = opts.mode ?? "auto";
  let emaMs = 1000 / 60;
  let calm = mode === "on";
  let below = 0;
  let above = 0;
  return {
    sample(ms: number) {
      if (mode !== "auto") return (calm = mode === "on");
      if (!(ms > 0)) return calm;
      // A background tab or a one-off load hitch is one long frame, not a
      // slow device; cap it so a single return does not flip the body.
      const m = Math.min(ms, 250);
      emaMs += (m - emaMs) * 0.12;
      const fps = 1000 / emaMs;
      const s = m / 1000;
      if (!calm) {
        below = fps < CALM_ENTER_FPS ? below + s : 0;
        if (below >= ENTER_AFTER) { calm = true; above = 0; }
      } else {
        above = fps > CALM_EXIT_FPS ? above + s : 0;
        if (above >= EXIT_AFTER) { calm = false; below = 0; }
      }
      return calm;
    },
    get calm() { return calm; },
    get fps() { return 1000 / emaMs; },
    mode,
  };
}

/** `?calmmotion=1|0` pins it; under a test browser it stays off unless asked, like Glitch Guard's auto. */
export function calmModeFromUrl(search: string, webdriver: boolean): "auto" | "on" | "off" {
  const v = new URLSearchParams(search).get("calmmotion");
  if (v === "1" || v === "on") return "on";
  if (v === "0" || v === "off") return "off";
  return webdriver ? "off" : "auto";
}

export interface LocoInput {
  calm: boolean;
  /** Mounted, swimming, jetpacking or on a snowmobile: the body holds idle. */
  holdIdle: boolean;
  onGround: boolean;
  vy: number;
  hSpeed: number;
}

/**
 * Which locomotion clip the body should be in, with memory.
 * Call once per frame; it owns its own timers.
 */
export function createLocoPicker() {
  let current: LocoClip = "idle";
  let heldFor = 0;
  let airTime = 0;
  /** A change has to be wanted this long before it happens. */
  const HOLD = 0.14;
  /** Off the ground this long (or rising fast) before the jump tuck. */
  const AIR_GRACE = 0.18;
  const JUMP_VY = 2.5;
  return {
    get current() { return current; },
    step(i: LocoInput, dt: number): LocoClip {
      airTime = i.onGround ? 0 : airTime + dt;
      let want: LocoClip;
      if (i.holdIdle) want = "idle";
      else if (!i.onGround && (airTime >= AIR_GRACE || i.vy > JUMP_VY)) want = i.calm ? "idle" : "jump";
      else if (i.calm) want = "idle";
      else {
        // Up and down at different speeds, so cruising on a threshold does
        // not flick between two cycles.
        const runOn = current === "run" ? 5.6 : 6.5;
        const walkOn = current === "walk" || current === "run" ? 0.35 : 0.6;
        want = i.hSpeed > runOn ? "run" : i.hSpeed > walkOn ? "walk" : "idle";
      }
      if (want === current) { heldFor = 0; return current; }
      heldFor += dt;
      // A real take-off tucks immediately, and so does anything that pins the
      // body to idle (boarding a mount, diving in).
      const urgent = (want === "jump" && i.vy > JUMP_VY) || i.holdIdle;
      if (urgent || heldFor >= HOLD) { current = want; heldFor = 0; }
      return current;
    },
  };
}
