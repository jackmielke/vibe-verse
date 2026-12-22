/**
 * Boomtown: the rules.
 *
 * A 1957 desert test town, built by the Atomic Proving Ground to see what a
 * Big Flash does to a nice street, and lent out between tests for paintball.
 * Free for all: every splat you land is a point, three hits and you are
 * splatted and back in two seconds somewhere quiet, most points when the
 * siren ends the round wins. Then the Big Flash goes off, which here is a
 * wall of pink paint that drenches the whole town, mannequins included.
 *
 * Everything in this file is pure so it can be tested in node and so every
 * device reaches the same answer from the same messages:
 *
 *  - The town is data (`BOXES`, `POSTS`): the renderer builds from it and the
 *    physics collides with it, so the picture and the hits cannot disagree.
 *  - A paintball is a point under a little gravity (`stepBall`), stepped in
 *    short segments against boxes, posts, the ground and bodies.
 *  - A splat is a fact with an id (`Splat.id`), so scores are a set and the
 *    order messages arrive in does not matter.
 *
 * Original place, original name. The mood is a fifties atomic test town; the
 * layout (a crossroads of four lots round a roundabout) is our own.
 */
import { fanoutHz } from "@/lib/realtimeBudget";

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

export const ROUND_MS = 150_000;
export const COUNTDOWN_MS = 4_000;
export const INTERMISSION_MS = 12_000;
/** A room with other people in it waits this long for more before the first round. */
export const LOBBY_MS = 8_000;
/** Alone, you are straight into a round against bots. */
export const SOLO_LOBBY_MS = 1_500;
/** The siren starts this long before the end. */
export const SIREN_MS = 20_000;
/** First to this many splats ends the round early. */
export const SCORE_TO_WIN = 15;
export const PEER_TIMEOUT_MS = 7_000;

// ---------------------------------------------------------------------------
// Bodies
// ---------------------------------------------------------------------------

export const RUN_SPEED = 6.4;
export const JUMP_SPEED = 6.6;
export const GRAVITY = 19;
export const PLAYER_RADIUS = 0.42;
export const BODY_HEIGHT = 1.7;
export const EYE_HEIGHT = 1.45;
export const MAX_HP = 3;
export const RESPAWN_MS = 2_200;
/** No paint sticks for this long after a respawn. */
export const SPAWN_SHIELD_MS = 1_500;
/** Out of the fight this long and the paint wipes off. */
export const REGEN_MS = 4_500;

// ---------------------------------------------------------------------------
// Paint
// ---------------------------------------------------------------------------

export type BallKind = "m" | "b";

export const MARKER = {
  speed: 62,
  gravity: 4,
  life: 1.3,
  damage: 1,
  /** Seconds between shots while the trigger is held. */
  every: 0.16,
  hopper: 24,
  reload: 1.4,
  spread: 0.012,
};

export const BALLOON = {
  speed: 19,
  gravity: 16,
  life: 2.4,
  damage: 2,
  splash: 2.6,
  cooldown: 5,
};

export const BOT_FILL = 6;

// ---------------------------------------------------------------------------
// The town
// ---------------------------------------------------------------------------

/** Half the playable rectangle. */
export const HALF_X = 31;
export const HALF_Z = 23;

/** A solid, axis-aligned block standing on the ground. `h` is its height. */
export interface Box { x0: number; x1: number; z0: number; z1: number; h: number; kind: string; tint?: string }
/** A solid upright cylinder. */
export interface Post { x: number; z: number; r: number; h: number; kind: string }

/** Anything this low you can hop onto and stand on. */
export const STEP_TOP = 1.55;

const box = (x0: number, x1: number, z0: number, z1: number, h: number, kind: string, tint?: string): Box => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), h, kind, tint });

/**
 * Four lots round a crossroads. Main Street runs east to west along z = 0,
 * Elm Street north to south along x = 0, both eight metres wide.
 *
 *  - North-west: the Pinkertons' ranch house, a station wagon in the drive.
 *  - North-east: the Rocket Diner and its rocket sign.
 *  - South-west: the Sunburst filling station, pumps under a canopy.
 *  - South-east: the Hoopers' house, and a fallout shelter mound you can
 *    stand on in the back yard.
 *  - The water tower at the top of Elm, a milk truck at the bottom, the
 *    smiling atom on the roundabout in the middle.
 */
export const BOXES: Box[] = [
  // North-west: the Pinkertons'.
  box(-25, -12, -19, -10, 4.2, "house", "#f4b6c2"),
  box(-25, -18, -10, -7.5, 0.9, "porch"),
  box(-10.2, -7.6, -16, -10.8, 1.5, "wagon", "#7fd6c5"),
  box(-28, -20, -6.6, -6.2, 0.95, "fence"),
  box(-16, -11, -6.6, -6.2, 0.95, "fence"),
  // North-east: the Rocket Diner.
  box(10, 25, -19.5, -11, 4.6, "diner", "#e8eef2"),
  box(12, 15, -9.2, -7.4, 1.05, "booth"),
  box(18, 21, -9.2, -7.4, 1.05, "booth"),
  // South-west: the Sunburst filling station.
  box(-27, -18.5, 11.5, 19.5, 3.6, "station", "#fff1c9"),
  box(-14.4, -13.0, 9.6, 12.4, 1.65, "pump"),
  box(-9.4, -8.0, 9.6, 12.4, 1.65, "pump"),
  // South-east: the Hoopers' and the shelter.
  box(15, 26, 11.5, 19.5, 4.2, "house", "#bfe3f5"),
  box(7.5, 12, 13, 17.5, 1.4, "shelter"),
  box(20, 27, 6.6, 7.0, 0.95, "fence"),
  box(7, 13, 6.6, 7.0, 0.95, "fence"),
  // Elm Street ends.
  box(0.6, 3.6, 13.5, 20.5, 2.7, "truck", "#f7f7f2"),
  // Sandbags on the streets: cover in the open.
  box(-21, -19, -1.6, 1.6, 1.05, "sandbags"),
  box(19, 21, -1.6, 1.6, 1.05, "sandbags"),
  box(-1.6, 1.6, -9.5, -8.5, 1.05, "sandbags"),
  box(-6, -3.5, 16.5, 17.6, 1.05, "sandbags"),
  // The billboard at the east end of Main Street, the jeep at the west.
  box(28.4, 29, -4.5, 4.5, 3.2, "billboard"),
  box(-29.5, -26.2, 1.5, 4.4, 1.6, "jeep", "#8a9a5b"),
];

export const POSTS: Post[] = [
  { x: 0, z: 0, r: 1.35, h: 4.2, kind: "atom" },
  { x: 7.6, z: -8.6, r: 0.45, h: 9.5, kind: "rocket" },
  // The water tower's four legs.
  { x: -3, z: -18, r: 0.3, h: 8, kind: "leg" },
  { x: 3, z: -18, r: 0.3, h: 8, kind: "leg" },
  { x: -3, z: -21.6, r: 0.3, h: 8, kind: "leg" },
  { x: 3, z: -21.6, r: 0.3, h: 8, kind: "leg" },
  // Oil drums by the station.
  { x: -17, z: 8.2, r: 0.42, h: 1.1, kind: "drum" },
  { x: -16.1, z: 8.9, r: 0.42, h: 1.1, kind: "drum" },
  // A street lamp on each corner.
  { x: -5.2, z: -5.2, r: 0.18, h: 5, kind: "lamp" },
  { x: 5.2, z: -5.2, r: 0.18, h: 5, kind: "lamp" },
  { x: -5.2, z: 5.2, r: 0.18, h: 5, kind: "lamp" },
  { x: 5.2, z: 5.2, r: 0.18, h: 5, kind: "lamp" },
  // The mannequin families: they stand where they were put and take a lot of paint.
  { x: -16.6, z: -8.6, r: 0.3, h: 1.75, kind: "mannequin" },
  { x: -15.8, z: -8.4, r: 0.25, h: 1.2, kind: "mannequin" },
  { x: 16.5, z: -8.3, r: 0.3, h: 1.75, kind: "mannequin" },
  { x: -11.2, z: 13.8, r: 0.3, h: 1.75, kind: "mannequin" },
  { x: 18, z: 9.5, r: 0.3, h: 1.75, kind: "mannequin" },
  { x: 18.9, z: 9.8, r: 0.25, h: 1.2, kind: "mannequin" },
  { x: 2.2, z: 11.6, r: 0.3, h: 1.75, kind: "mannequin" },
];

/** Where people come back in: round the edge and in the yards, never in the middle. */
export const SPAWNS: Array<{ x: number; z: number }> = [
  { x: -27, z: -3 }, { x: 27, z: 3 }, { x: -6, z: -20 }, { x: 6, z: 20 },
  { x: -28, z: -20 }, { x: 28, z: -21 }, { x: -28, z: 21 }, { x: 28, z: 21 },
  { x: -8, z: 7 }, { x: 8, z: -7 }, { x: 13, z: 21 }, { x: -13, z: -21 },
];

/** Where a box or post's top is, if a point is over it. */
export function standHeight(x: number, z: number, feetY: number): number {
  let top = 0;
  for (const b of BOXES) {
    if (b.h > STEP_TOP) continue;
    if (x >= b.x0 - 0.05 && x <= b.x1 + 0.05 && z >= b.z0 - 0.05 && z <= b.z1 + 0.05 && feetY >= b.h - 0.35) top = Math.max(top, b.h);
  }
  return top;
}

/**
 * Push a body at feet height `y` out of everything it is inside and back
 * into the town. A low box the feet are already above is a floor, not a wall.
 */
export function solve(x: number, z: number, y = 0, r = PLAYER_RADIUS): { x: number; z: number } {
  for (let pass = 0; pass < 3; pass++) {
    for (const b of BOXES) {
      if (b.h <= STEP_TOP && y >= b.h - 0.35) continue;
      const cx = Math.max(b.x0, Math.min(x, b.x1));
      const cz = Math.max(b.z0, Math.min(z, b.z1));
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r;
        z = cz + (dz / d) * r;
      } else {
        // The centre is inside: leave by the nearest face.
        const out = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const m = Math.min(...out);
        if (m === out[0]) x = b.x0 - r; else if (m === out[1]) x = b.x1 + r; else if (m === out[2]) z = b.z0 - r; else z = b.z1 + r;
      }
    }
    for (const p of POSTS) {
      if (y >= p.h) continue;
      const dx = x - p.x, dz = z - p.z;
      const min = p.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 1e-4;
        x = p.x + (dx / d) * min;
        z = p.z + (dz / d) * min;
      }
    }
    x = Math.max(-HALF_X + r, Math.min(HALF_X - r, x));
    z = Math.max(-HALF_Z + r, Math.min(HALF_Z - r, z));
  }
  return { x, z };
}

/** Is this point inside something solid? Returns the face's outward normal if so. */
export function solidAt(x: number, y: number, z: number): { nx: number; ny: number; nz: number; kind: string } | null {
  if (y <= 0) return { nx: 0, ny: 1, nz: 0, kind: "ground" };
  for (const b of BOXES) {
    if (y > b.h || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    // The face nearest the point is the one it came through, near enough.
    const d = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z, b.h - y];
    const m = Math.min(...d);
    const k = d.indexOf(m);
    const n = [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]][k];
    return { nx: n[0], ny: n[1], nz: n[2], kind: b.kind };
  }
  for (const p of POSTS) {
    if (y > p.h) continue;
    const dx = x - p.x, dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > p.r * p.r) continue;
    const d = Math.sqrt(d2) || 1;
    return { nx: dx / d, ny: 0, nz: dz / d, kind: p.kind };
  }
  return null;
}

/** Can somebody at `a` see `b`? Eye height to chest height, through nothing solid. */
export function lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, by - ay, bz - az);
  const n = Math.max(2, Math.ceil(dist / 0.35));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (solidAt(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Paintballs
// ---------------------------------------------------------------------------

export interface Ball {
  /** Who fired it. */
  from: string;
  kind: BallKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number;
  dead: boolean;
}

export interface Body { id: string; x: number; y: number; z: number; alive: boolean }

export type BallHit =
  | { kind: "world"; x: number; y: number; z: number; nx: number; ny: number; nz: number; what: string }
  | { kind: "body"; x: number; y: number; z: number; id: string };

export function launch(from: string, kind: BallKind, x: number, y: number, z: number, dx: number, dy: number, dz: number): Ball {
  const spec = kind === "m" ? MARKER : BALLOON;
  const l = Math.hypot(dx, dy, dz) || 1;
  return { from, kind, x, y, z, vx: (dx / l) * spec.speed, vy: (dy / l) * spec.speed, vz: (dz / l) * spec.speed, age: 0, dead: false };
}

/** Does a point touch a body (a capsule from the ankles to the top of the head)? */
export function touchesBody(b: Body, x: number, y: number, z: number, pad = 0): boolean {
  if (!b.alive) return false;
  const yy = Math.max(b.y + 0.25, Math.min(b.y + BODY_HEIGHT - 0.2, y));
  const r = PLAYER_RADIUS + 0.12 + pad;
  return (x - b.x) ** 2 + (y - yy) ** 2 + (z - b.z) ** 2 <= r * r;
}

/**
 * Move a ball on by `dt` seconds in short steps. Returns what it hit, if
 * anything; it never hits the body that fired it.
 */
export function stepBall(ball: Ball, dt: number, bodies: Body[]): BallHit | null {
  if (ball.dead) return null;
  const spec = ball.kind === "m" ? MARKER : BALLOON;
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
  const n = Math.max(1, Math.ceil((speed * dt) / 0.3));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    ball.vy -= spec.gravity * h;
    ball.x += ball.vx * h; ball.y += ball.vy * h; ball.z += ball.vz * h;
    ball.age += h;
    for (const b of bodies) {
      if (b.id === ball.from) continue;
      if (touchesBody(b, ball.x, ball.y, ball.z)) { ball.dead = true; return { kind: "body", x: ball.x, y: ball.y, z: ball.z, id: b.id }; }
    }
    const s = solidAt(ball.x, ball.y, ball.z);
    if (s) {
      ball.dead = true;
      return { kind: "world", x: ball.x, y: Math.max(0.01, ball.y), z: ball.z, nx: s.nx, ny: s.ny, nz: s.nz, what: s.kind };
    }
    if (Math.abs(ball.x) > HALF_X + 25 || Math.abs(ball.z) > HALF_Z + 25 || ball.age > spec.life) { ball.dead = true; return null; }
  }
  return null;
}

/** Who a balloon's burst reaches, and for how much: full in the middle, one at the rim. */
export function splashDamage(x: number, y: number, z: number, bodies: Body[], direct: string | null): Array<{ id: string; damage: number }> {
  const out: Array<{ id: string; damage: number }> = [];
  for (const b of bodies) {
    if (!b.alive) continue;
    if (b.id === direct) { out.push({ id: b.id, damage: BALLOON.damage }); continue; }
    const d = Math.hypot(b.x - x, b.y + 0.9 - y, b.z - z);
    if (d <= BALLOON.splash) out.push({ id: b.id, damage: d < BALLOON.splash * 0.45 ? BALLOON.damage : 1 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rounds and splats
// ---------------------------------------------------------------------------

export interface Round {
  id: string;
  start: number;
  end: number;
  /** The device that runs this round's bots. */
  host: string;
  bots: number;
}

export interface Splat {
  /** victim + time, so the same splat heard twice counts once. */
  id: string;
  victim: string;
  by: string;
  at: number;
}

export type Phase = "lobby" | "countdown" | "play" | "over";

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** How many bots a round gets: enough to make six, none once six people are here. */
export function botsFor(humans: number, fill = BOT_FILL): number {
  return Math.max(0, fill - humans);
}

export function makeRound(now: number, host: string, humans: number, fill = BOT_FILL, rand: () => number = Math.random): Round {
  const start = now + COUNTDOWN_MS;
  return { id: `${start.toString(36)}-${Math.floor(rand() * 1e6).toString(36)}`, start, end: start + ROUND_MS, host, bots: botsFor(humans, fill) };
}

export function isRound(v: unknown): v is Round {
  if (!v || typeof v !== "object") return false;
  const r = v as Round;
  return typeof r.id === "string" && typeof r.host === "string" && Number.isFinite(r.start) && Number.isFinite(r.end) && Number.isFinite(r.bots) && r.bots >= 0 && r.bots <= 12 && r.end > r.start && r.end - r.start <= ROUND_MS * 2;
}

/** Which of two announced rounds everybody plays: the later one, ties by id. */
export function laterRound(a: Round | null, b: Round): Round {
  if (!a) return b;
  if (b.start !== a.start) return b.start > a.start ? b : a;
  return b.id > a.id ? b : a;
}

export function splatId(victim: string, at: number): string {
  return `${victim}@${Math.round(at)}`;
}

/** Add a splat to the set. Returns whether it was new and in this round. */
export function addSplat(splats: Map<string, Splat>, s: Splat, round: Round): boolean {
  if (s.at < round.start - 500 || s.at > round.end + 2_000) return false;
  if (s.victim === s.by) return false;
  if (splats.has(s.id)) return false;
  splats.set(s.id, s);
  return true;
}

export function scores(splats: Map<string, Splat>, until = Infinity): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of splats.values()) if (s.at <= until) out.set(s.by, (out.get(s.by) ?? 0) + 1);
  return out;
}

/** When the round finished: the clock, or the moment somebody reached the target. */
export function roundEndsAt(round: Round, splats: Map<string, Splat>): number {
  const sorted = [...splats.values()].filter((s) => s.at >= round.start).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const tally = new Map<string, number>();
  for (const s of sorted) {
    const n = (tally.get(s.by) ?? 0) + 1;
    tally.set(s.by, n);
    if (n >= SCORE_TO_WIN) return Math.min(round.end, s.at);
  }
  return round.end;
}

export function phaseOf(now: number, round: Round | null, splats: Map<string, Splat>): Phase {
  if (!round) return "lobby";
  if (now < round.start) return "countdown";
  if (now < roundEndsAt(round, splats)) return "play";
  return "over";
}

export interface Standing { id: string; splats: number; splatted: number }

/** The table, best first: most splats, then fewest times splatted, then id. */
export function standings(splats: Map<string, Splat>, ids: string[], until = Infinity): Standing[] {
  const made = new Map<string, number>();
  const taken = new Map<string, number>();
  for (const s of splats.values()) {
    if (s.at > until) continue;
    made.set(s.by, (made.get(s.by) ?? 0) + 1);
    taken.set(s.victim, (taken.get(s.victim) ?? 0) + 1);
  }
  const all = new Set<string>([...ids, ...made.keys()]);
  return [...all]
    .map((id) => ({ id, splats: made.get(id) ?? 0, splatted: taken.get(id) ?? 0 }))
    .sort((a, b) => b.splats - a.splats || a.splatted - b.splatted || (a.id < b.id ? -1 : 1));
}

/** The person who announces rounds: the lowest id of the people here. */
export function referee(ids: string[]): string | null {
  if (!ids.length) return null;
  return [...ids].sort()[0];
}

export function shouldAnnounce(now: number, round: Round | null, endedAt: number | null, readySince: number | null, humans: number): boolean {
  if (readySince === null || humans < 1) return false;
  const wait = humans === 1 ? SOLO_LOBBY_MS : LOBBY_MS;
  if (!round) return now - readySince >= wait;
  if (endedAt === null) return false;
  return now - endedAt >= INTERMISSION_MS;
}

/**
 * Where to come back in: the spawn furthest from the nearest enemy, with a
 * little of `seed` so two people splatted at once do not land together.
 */
export function pickSpawn(enemies: Array<{ x: number; z: number }>, seed: number): { x: number; z: number; yaw: number } {
  let best = SPAWNS[0];
  let bestScore = -Infinity;
  SPAWNS.forEach((s, i) => {
    let near = 60;
    for (const e of enemies) near = Math.min(near, Math.hypot(e.x - s.x, e.z - s.z));
    const score = near + (((seed >>> (i % 16)) & 7) * 0.6);
    if (score > bestScore) { bestScore = score; best = s; }
  });
  // Face the crossroads.
  return { x: best.x, z: best.z, yaw: Math.atan2(-best.x, -best.z) };
}

/** Presence rate: shrinks with the room so the whole thing stays under Realtime's ceiling. */
export function presenceHz(players: number): number {
  return fanoutHz(players, { max: 12, min: 2 });
}

/** How often shots are bundled onto the wire. */
export function shotHz(players: number): number {
  return fanoutHz(players, { max: 10, min: 3, budget: 160 });
}

/** Seconds into the round as a clock string. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
