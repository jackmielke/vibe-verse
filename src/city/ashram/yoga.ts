/**
 * The Vibe Ashram's class and meditation, as pure functions of the clock.
 *
 * The class in the Lotus Hall runs on the wall clock, the way the opera's
 * programme does: the teacher, the regulars on their mats, you, and anybody
 * else in the city who rolls out a mat are all in the same pose at the same
 * moment, so joining the class means falling into step with a room rather
 * than starting a private video.
 *
 * Nothing in here touches three.js, so all of it is tested in node.
 */
import { yogaBreath } from "@/components/city/dances";

export interface ClassPose {
  /** The pose's id in `dances.ts` (`YOGA_POSES`). */
  id: string;
  name: string;
  sanskrit: string;
  /** What the teacher says. */
  cue: string;
  secs: number;
}

export const CLASS: readonly ClassPose[] = [
  { id: "yoga-mountain", name: "Mountain", sanskrit: "Tadasana", cue: "Stand tall. Feet rooted, crown lifting toward the sky.", secs: 12 },
  { id: "yoga-salute", name: "Upward Salute", sanskrit: "Urdhva Hastasana", cue: "Breathe in and sweep your arms up. Look to the sky.", secs: 11 },
  { id: "yoga-tree", name: "Tree", sanskrit: "Vrksasana", cue: "One foot to the inner thigh. Grow your branches up.", secs: 14 },
  { id: "yoga-warrior", name: "Warrior II", sanskrit: "Virabhadrasana II", cue: "Wide stance, front knee bent. Gaze past your fingertips.", secs: 14 },
  { id: "yoga-goddess", name: "Goddess", sanskrit: "Utkata Konasana", cue: "Sink low, knees wide, hands together at your heart.", secs: 12 },
  { id: "yoga-chair", name: "Chair", sanskrit: "Utkatasana", cue: "Sit back into an invisible chair and reach forward and up.", secs: 11 },
  { id: "yoga-lotus", name: "Lotus", sanskrit: "Padmasana", cue: "Come down to sit. Close your eyes and follow the breath.", secs: 24 },
];

/** A short rest between rounds, standing in Mountain while the bowl rings. */
export const CLASS_REST = 8;
export const CLASS_LOOP = CLASS.reduce((s, p) => s + p.secs, 0) + CLASS_REST;

export interface ClassState {
  /** Which pose, or -1 during the rest between rounds. */
  index: number;
  pose: ClassPose;
  /** Seconds into this pose (or the rest). */
  at: number;
  /** Seconds left in it. */
  left: number;
  /** Which round since the epoch, so a change of round can be noticed. */
  round: number;
}

const REST_POSE: ClassPose = {
  id: "yoga-mountain",
  name: "Rest",
  sanskrit: "Savasana of the mind",
  cue: "Let the bowl ring out. The next round begins in a moment.",
  secs: CLASS_REST,
};

/** The class at a wall-clock second. */
export function classAt(nowSec: number): ClassState {
  const round = Math.floor(nowSec / CLASS_LOOP);
  let t = nowSec - round * CLASS_LOOP;
  for (let i = 0; i < CLASS.length; i++) {
    const p = CLASS[i];
    if (t < p.secs) return { index: i, pose: p, at: t, left: p.secs - t, round };
    t -= p.secs;
  }
  return { index: -1, pose: REST_POSE, at: t, left: CLASS_REST - t, round };
}

/** How long a pose has to be held for it to count toward a full flow. */
export const HOLD_TO_COUNT = 4;

/**
 * Which poses somebody on a mat has properly held. A flow is complete once
 * every pose in the class has been held for `HOLD_TO_COUNT` seconds, in any
 * order, so joining mid-class still finishes after one lap round the room.
 */
export class FlowTracker {
  private held = new Map<number, number>();
  private done = false;
  /** Add `dt` seconds in pose `index`. Returns true on the frame the flow completes. */
  step(index: number, dt: number): boolean {
    if (index < 0 || this.done) return false;
    this.held.set(index, (this.held.get(index) ?? 0) + dt);
    if (this.count() === CLASS.length) {
      this.done = true;
      return true;
    }
    return false;
  }
  count(): number {
    let n = 0;
    for (const v of this.held.values()) if (v >= HOLD_TO_COUNT) n++;
    return n;
  }
  complete(): boolean {
    return this.done;
  }
  reset() {
    this.held.clear();
    this.done = false;
  }
}

/** The breathing circle: which way, how full (0..1), and the word to show. */
export function breathCue(nowMs = Date.now()): { v: number; inhale: boolean; word: string } {
  const v = yogaBreath(nowMs);
  const inhale = ((nowMs / 1000) % 10) < 5;
  return { v, inhale, word: inhale ? "Breathe in" : "Breathe out" };
}

/** Gentle words as a sitting goes on. */
export const MEDITATION_NOTES: ReadonlyArray<{ at: number; text: string }> = [
  { at: 0, text: "Settle in. Let your shoulders drop." },
  { at: 12, text: "Follow the circle. In as it grows, out as it shrinks." },
  { at: 30, text: "Thoughts will come. Let them float by like lanterns." },
  { at: 60, text: "One minute of stillness. Deep calm 🪷" },
  { at: 90, text: "Listen to the water and the bowl." },
  { at: 180, text: "Three minutes. You are very good at this." },
  { at: 300, text: "Five minutes. The whole city can wait." },
];

export function meditationNote(sec: number): string {
  let text = MEDITATION_NOTES[0].text;
  for (const n of MEDITATION_NOTES) if (sec >= n.at) text = n.text;
  return text;
}

// ---- What this device remembers ------------------------------------------------

export interface AshramStats {
  flows: number;
  /** Seconds spent meditating, ever. */
  stillness: number;
  candles: number;
}

const KEY = "city.ashram";

export function loadStats(): AshramStats {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<AshramStats>;
      return { flows: Number(s.flows) || 0, stillness: Number(s.stillness) || 0, candles: Number(s.candles) || 0 };
    }
  } catch {
    /* private window, blocked storage: start fresh */
  }
  return { flows: 0, stillness: 0, candles: 0 };
}

export function saveStats(s: AshramStats) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* fine: it only ever was a nicety */
  }
}

/** "3 flows · 12 min of stillness", or "" for a first visit. */
export function statsLine(s: AshramStats): string {
  const parts: string[] = [];
  if (s.flows) parts.push(`${s.flows} flow${s.flows === 1 ? "" : "s"}`);
  const min = Math.floor(s.stillness / 60);
  if (min) parts.push(`${min} min of stillness`);
  if (s.candles) parts.push(`${s.candles} candle${s.candles === 1 ? "" : "s"} floated`);
  return parts.join(" · ");
}
