/**
 * The Vibe Metro timetable, as pure functions of the wall clock.
 *
 * Two lines run under Vibe City, each a single train shuttling between two
 * stations:
 *
 *  - The Vibe Line (track A): Plaza and Pier.
 *  - The Ghost Line (track G): Pier and a station that is not on the map,
 *    under The Rock, where The Hollow is.
 *
 * Where a train is depends only on the time, so everybody sees the same
 * train in the same place, a newcomer finds it where it really is, and a
 * script can `seek` instead of waiting (under SwiftShader a minute of wall
 * clock is a handful of frames).
 *
 * Positions are along the track (world x). Nothing in here knows about three.
 */

export interface MetroStop {
  id: "plaza" | "pier" | "rock";
  name: string;
  /** Where the train's centre stops, along the track. */
  x: number;
}

export interface MetroLine {
  id: "vibe" | "ghost";
  name: string;
  stops: [MetroStop, MetroStop];
  /** Seconds standing at a platform with the doors working. */
  dwell: number;
  /** Seconds between the two platforms. */
  travel: number;
}

export const STOP_PLAZA: MetroStop = { id: "plaza", name: "Plaza", x: 0 };
export const STOP_PIER: MetroStop = { id: "pier", name: "Pier", x: -130 };
export const STOP_ROCK: MetroStop = { id: "rock", name: "The Rock", x: -260 };

export const VIBE_LINE: MetroLine = { id: "vibe", name: "Vibe Line", stops: [STOP_PLAZA, STOP_PIER], dwell: 14, travel: 14 };
export const GHOST_LINE: MetroLine = { id: "ghost", name: "Ghost Line", stops: [STOP_PIER, STOP_ROCK], dwell: 14, travel: 18 };

/** One full round trip. */
export function cycle(line: MetroLine): number {
  return 2 * (line.dwell + line.travel);
}

/** Seconds the doors take to open, and to close before leaving. */
export const DOOR_TIME = 1.6;

export interface TrainState {
  /** The train's centre, along the track. */
  x: number;
  /** Signed speed, metres a second along +x. */
  v: number;
  /** Index into `line.stops` while standing at a platform, else null. */
  at: 0 | 1 | null;
  /** 0 shut, 1 wide open. */
  doors: number;
  /** Boarding is allowed: at a platform with the doors open. */
  boarding: boolean;
  /** Seconds until it leaves the platform it is at (0 when moving). */
  leavesIn: number;
  /** The stop it is heading for (or standing at). */
  next: 0 | 1;
  /** 0..1 through the current leg (0 while standing). */
  progress: number;
}

/** Ease in and out, so the train pulls away and brakes instead of teleporting to speed. */
function ease(u: number): number {
  return u * u * u * (u * (u * 6 - 15) + 10);
}
function easeD(u: number): number {
  return 30 * u * u * (u - 1) * (u - 1);
}

function wrap(t: number, n: number): number {
  return ((t % n) + n) % n;
}

/**
 * Where a line's train is at time `t` (seconds, any epoch: the wall clock).
 * Each line is offset so the two do not arrive at Pier at the same moment.
 */
export function trainAt(line: MetroLine, t: number): TrainState {
  const off = line.id === "ghost" ? 7 : 0;
  const c = cycle(line);
  const s = wrap(t + off, c);
  const { dwell, travel } = line;
  const [a, b] = line.stops;
  const doorsAt = (since: number, left: number) =>
    Math.max(0, Math.min(1, since / DOOR_TIME, (left - 0.4) / DOOR_TIME));
  if (s < dwell) {
    const left = dwell - s;
    const doors = doorsAt(s, left);
    return { x: a.x, v: 0, at: 0, doors, boarding: doors > 0.6, leavesIn: left, next: 0, progress: 0 };
  }
  if (s < dwell + travel) {
    const u = (s - dwell) / travel;
    return { x: a.x + (b.x - a.x) * ease(u), v: ((b.x - a.x) * easeD(u)) / travel, at: null, doors: 0, boarding: false, leavesIn: 0, next: 1, progress: u };
  }
  if (s < 2 * dwell + travel) {
    const since = s - dwell - travel;
    const left = dwell - since;
    const doors = doorsAt(since, left);
    return { x: b.x, v: 0, at: 1, doors, boarding: doors > 0.6, leavesIn: left, next: 1, progress: 0 };
  }
  const u = (s - 2 * dwell - travel) / travel;
  return { x: b.x + (a.x - b.x) * ease(u), v: ((a.x - b.x) * easeD(u)) / travel, at: null, doors: 0, boarding: false, leavesIn: 0, next: 0, progress: u };
}

/** Seconds until the line's train next has its doors open at `stop` (0 if it does now). */
export function nextBoardingAt(line: MetroLine, stop: 0 | 1, t: number): number {
  const now = trainAt(line, t);
  if (now.at === stop && now.boarding) return 0;
  // Coarse scan is plenty: a cycle is about a minute and the board shows whole seconds.
  const c = cycle(line);
  for (let dt = 0.25; dt <= c; dt += 0.25) {
    const s = trainAt(line, t + dt);
    if (s.at === stop && s.boarding) return dt;
  }
  return c;
}

/** "Next train 12 s", "Boarding", "Arriving" for the station boards and the HUD. */
export function boardLine(line: MetroLine, stop: 0 | 1, t: number): string {
  const s = trainAt(line, t);
  if (s.at === stop) return s.boarding ? `Boarding · leaves in ${Math.ceil(s.leavesIn)} s` : s.doors > 0 ? "Doors closing" : "At the platform";
  const n = nextBoardingAt(line, stop, t);
  if (n < 8) return "Arriving";
  return `Next train ${Math.ceil(n)} s`;
}
