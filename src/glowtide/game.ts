/**
 * Glowtide: one run, pure. The clock, the ring you are heading for, sparks,
 * streaks, trick points and the result. The engine feeds it the rider every
 * step and draws whatever it says; the test plays it on the autopilot.
 */
import { setBigSwell, START_TIME, ringTime, makeCourse, ringGauge, ringPoints, type Course, type Ring, type Spark } from "./course";
import { step, type Input, type Mount, type RideEvent, type Rider, makeRider } from "./physics";

export type GameMode = "run" | "free" | "air";

/** Big Air: one timed session on the giant swell, scored on height and tricks. */
export const AIR_TIME = 90;
export const AIR_PER_METRE = 30;

export type GameEvent =
  | RideEvent
  | { k: "ring"; ring: Ring; streak: number; points: number }
  | { k: "miss"; ring: Ring }
  | { k: "spark"; spark: Spark }
  | { k: "trick"; text: string; points: number }
  | { k: "over" };

export interface Game {
  mode: GameMode;
  mount: Mount;
  course: Course;
  rider: Rider;
  t: number;
  timeLeft: number;
  next: number;
  streak: number;
  bestStreak: number;
  rings: number;
  missed: number;
  score: number;
  trickScore: number;
  over: boolean;
  /** Big Air: the top of the jump in progress, and the highest yet. */
  apex: number;
  bestAir: number;
  /** Sparks for the next few gaps, keyed `${ring}:${k}`; taken ones are removed. */
  sparks: Map<string, Spark>;
  sparkUpTo: number;
}

export const LOOKAHEAD = 6;

export function newGame(mount: Mount, mode: GameMode, seed = 7): Game {
  setBigSwell(mode === "air" ? 1 : 0);
  const g: Game = {
    mode, mount, course: makeCourse(seed), rider: makeRider(mount), t: 0,
    timeLeft: mode === "run" ? START_TIME : mode === "air" ? AIR_TIME : Infinity,
    apex: 0, bestAir: 0,
    next: 0, streak: 0, bestStreak: 0, rings: 0, missed: 0, score: 0, trickScore: 0, over: false,
    sparks: new Map(), sparkUpTo: 0,
  };
  fillSparks(g);
  return g;
}

function fillSparks(g: Game) {
  while (g.sparkUpTo < g.next + LOOKAHEAD) {
    g.sparkUpTo++;
    g.course.sparks(g.sparkUpTo).forEach((s, k) => g.sparks.set(`${g.sparkUpTo}:${k}`, s));
  }
  for (const key of g.sparks.keys()) {
    if (Number(key.split(":")[0]) < g.next - 1) g.sparks.delete(key);
  }
}

const TRICK_PER_TURN = 250;

export function stepGame(g: Game, inp: Input, dt: number): GameEvent[] {
  if (g.over) return [];
  const r = g.rider;
  g.t += dt;
  const big = g.mode === "air";
  const out: GameEvent[] = step(r, inp, dt, g.t, g.mount, undefined, undefined, big);
  if (r.air) g.apex = Math.max(g.apex, r.y);

  for (const e of out.slice()) {
    if (big && e.k === "land") {
      // Height over the water you came down on.
      const h = Math.max(0, g.apex - r.y);
      g.apex = -Infinity;
      if (e.clean && h > 3) {
        g.bestAir = Math.max(g.bestAir, h);
        const pts = Math.round(h * AIR_PER_METRE);
        g.score += pts;
        out.push({ k: "trick", text: `${h.toFixed(1)} m of air`, points: pts });
      }
    }
    if (e.k !== "land" || !e.clean) continue;
    const n = e.spins + e.flips;
    if (!n && e.airT < 1.2) continue;
    const parts: string[] = [];
    if (e.spins) parts.push(e.spins === 1 ? "360" : `${e.spins * 360}`);
    if (e.flips) parts.push(e.flips === 1 ? "flip" : `${e.flips}x flip`);
    const points = n * TRICK_PER_TURN + Math.round(e.airT * 60);
    g.trickScore += points;
    g.score += points;
    if (g.mode === "run" && n) g.timeLeft += 1;
    out.push({ k: "trick", text: parts.length ? parts.join(" + ") : "Big air", points });
  }

  if (big) {
    g.timeLeft -= dt;
    if (g.timeLeft <= 0) {
      g.timeLeft = 0;
      g.over = true;
      out.push({ k: "over" });
    }
    return out;
  }

  // The ring ahead.
  const ring = g.course.ring(g.next);
  const gauge = ringGauge(ring, r.x, r.y, r.z);
  if (gauge.side >= 0) {
    const lateral = Math.abs((r.x - ring.x) * ring.nz - (r.z - ring.z) * ring.nx);
    if (gauge.off < ring.r) {
      g.streak++;
      g.bestStreak = Math.max(g.bestStreak, g.streak);
      g.rings++;
      const points = ringPoints(g.streak);
      g.score += points;
      if (g.mode === "run") g.timeLeft += ringTime(ring.kind, g.rings - 1);
      r.meter = Math.min(1, r.meter + 0.18);
      out.push({ k: "ring", ring, streak: g.streak, points });
      g.next++;
    } else if (gauge.side > 2 || lateral > 60) {
      g.streak = 0;
      g.missed++;
      out.push({ k: "miss", ring });
      g.next++;
    }
  } else if (gauge.side < -260) {
    // Swam off somewhere else entirely: skip ahead to whatever ring is nearest.
    let best = g.next;
    let bd = Infinity;
    for (let i = g.next; i < g.next + 8; i++) {
      const q = g.course.ring(i);
      const d = Math.hypot(q.x - r.x, q.z - r.z);
      if (d < bd) { bd = d; best = i; }
    }
    if (best !== g.next) { g.missed += best - g.next; g.streak = 0; g.next = best; }
  }

  for (const [key, s] of g.sparks) {
    if (Math.abs(s.x - r.x) < 3 && Math.abs(s.z - r.z) < 3 && Math.abs(s.y - r.y) < 2.6) {
      g.sparks.delete(key);
      r.meter = Math.min(1, r.meter + 0.05);
      g.score += 10;
      out.push({ k: "spark", spark: s });
    }
  }
  fillSparks(g);

  if (g.mode === "run") {
    g.timeLeft -= dt;
    if (g.timeLeft <= 0) {
      g.timeLeft = 0;
      g.over = true;
      out.push({ k: "over" });
    }
  }
  return out;
}

/** Distance counts too: a metre is half a point. */
export const finalScore = (g: Game) => g.score + Math.round(g.rider.dist / 2);

export function rankFor(score: number): { name: string; next: number | null } {
  const ranks: [number, string][] = [[0, "Minnow"], [8000, "Wave Rider"], [16000, "Tide Caller"], [25000, "Abyss Diver"], [36000, "Leviathan"]];
  let name = ranks[0][1];
  let next: number | null = null;
  for (let i = 0; i < ranks.length; i++) {
    if (score >= ranks[i][0]) { name = ranks[i][1]; next = ranks[i + 1]?.[0] ?? null; }
  }
  return { name, next };
}
