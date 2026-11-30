/**
 * Small verbs for writing Vibe Life cues, so an episode reads like a script.
 */
import type { Mood } from "../actors";
import type { CueApi, Cut, Vec3 } from "../script";

export const mood = (a: CueApi, id: string, m: Mood) => {
  const x = a.stage.actor(id);
  if (x) x.mood = m;
};
/** Several actors to one mood. */
export const moods = (a: CueApi, ids: string[], m: Mood) => ids.forEach((id) => mood(a, id, m));
export const face = (a: CueApi, id: string, p: Vec3) => a.stage.actor(id)?.face(p[0], p[2]);
/** Stand somewhere, then walk (or run) to somewhere else. */
export const walk = (a: CueApi, id: string, from: Vec3, to: Vec3, speed = 2, m: Mood = "idle") => {
  a.put(id, from, to, m);
  a.stage.actor(id)?.walkTo(to[0], to[2], speed);
};
export const hide = (a: CueApi, ...ids: string[]) =>
  ids.forEach((id) => {
    const x = a.stage.actor(id);
    if (x) x.visible = false;
  });
/** Offset a point. */
export const off = (p: Vec3, dx: number, dy: number, dz: number): Vec3 => [p[0] + dx, p[1] + dy, p[2] + dz];

/**
 * Per-cut film notes the edit reads (not the engine): the look it is graded
 * to and which score cue plays under it.
 */
export interface CutNotes {
  look?: "night" | "warm" | "cold" | "frozen" | "sepia" | "aurora" | "dawn" | "day";
  score?: string;
  /** Sound effects: [seconds into the cut, name]. */
  sfx?: Array<[number, string]>;
}

export interface Episode {
  n: number;
  title: string;
  /** The opening crawl, a few short paragraphs. */
  crawl: string[];
  cuts: Record<string, Cut>;
  order: string[];
  notes: Record<string, CutNotes>;
}

/** A walk on the cut clock: seekable, and the same at any frame rate. */
export interface Path {
  id: string;
  at: number;
  from: Vec3;
  to: Vec3;
  speed: number;
  /** Stop holding the end of the path here (default: the actor's next path, or the cut's end). */
  until?: number;
}
export const P = (id: string, at: number, from: Vec3, to: Vec3, speed = 2, until?: number): Path => ({ id, at, from, to, speed, until });

/**
 * A cut with walkers. Each path stands its actor at `from` when it starts
 * (before the cut's own cues at that moment, so they can still set a mood),
 * then the tick moves it along by the clock and holds it at the end.
 */
export function scene(c: Cut, paths: Path[] = []): Cut {
  const starts = paths.map((p) => ({ at: p.at, run: (a: CueApi) => a.put(p.id, p.from, p.to, a.stage.actor(p.id)?.mood ?? "idle") }));
  const cues = [...starts, ...(c.cues ?? [])].sort((x, y) => x.at - y.at);
  const ends = paths.map((p) => p.until ?? Math.min(...paths.filter((q) => q.id === p.id && q.at > p.at).map((q) => q.at), c.dur + 1));
  return {
    ...c,
    cues,
    tick: (a, t) => {
      paths.forEach((p, i) => {
        if (t < p.at || t >= ends[i]) return;
        const d = Math.hypot(p.to[0] - p.from[0], p.to[2] - p.from[2]);
        const k = d < 1e-3 ? 1 : Math.min(1, ((t - p.at) * p.speed) / d);
        a.stage.actor(p.id)?.track(p.from[0] + (p.to[0] - p.from[0]) * k, p.from[1] + (p.to[1] - p.from[1]) * k, p.from[2] + (p.to[2] - p.from[2]) * k, k < 1);
      });
      c.tick?.(a, t);
    },
  };
}
