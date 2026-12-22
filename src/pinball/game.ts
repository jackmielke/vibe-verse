/**
 * VIBEY PINBALL: the physics and the rules, pure.
 *
 * No DOM, no canvas, no clock: `step(game, dt)` moves everything on, and the
 * page drains `game.events` for sound and sparks. That is what lets
 * `src/test/pinball.test.ts` play whole games in node, and what lets
 * `window.__pinball.settle(s)` skip time under SwiftShader.
 *
 * The ball is a circle; walls are capsules round line segments; bumpers,
 * posts and Vibey are circles; the flippers are tapered capsules that move,
 * so the ball picks up the flipper's own surface speed where it touches.
 * Everything runs in small fixed substeps (`SUB`) so a fast ball cannot pass
 * through a 4-unit wall.
 *
 * The rules, in short:
 *   - V I B E top lanes: 1,000 each and light. All four: 25,000, both
 *     kickbacks light and the bumpers go to OVERDRIVE (1,000 a pop) for a
 *     while. Flipper buttons move the lit lanes (lane change). The lane
 *     flashing at launch is the skill shot.
 *   - Pop bumpers 100, slings 10.
 *   - Left and right bolt targets 500 each; both lit is DOUBLE bonus, then
 *     hitting Vibey makes it TRIPLE.
 *   - Vibey: 1,000, and three hits charge VIBEY BOOST, a two-ball multiball.
 *     In multiball each Vibey hit is a 10,000 jackpot.
 *   - Lanes, side rollovers and targets charge Vibey's battery (the bonus,
 *     1,000 a step to 10,000), collected times the multiplier on the drain.
 *   - Extra ball at 100,000, 200,000 and 300,000. Five balls, one to four
 *     players taking turns.
 */
import {
  BALL_R, BUMPERS, CX, DISC, DRAIN_Y, FLIP_L, FLIP_R, KICKBACKS, LANES, POSTS, SHOOTER, SIDE_ROLLS, VIBEY, WALLS,
  inShooterLane, type FlipperDef, type Vec,
} from "./table";

// ---- Tuning ---------------------------------------------------------------
export const GRAVITY = 1500;
export const SUB = 1 / 720;
export const MAX_SPEED = 3000;
const DRAG = 0.12;
const FLIP_UP_SPEED = 32; // rad/s
const FLIP_DOWN_SPEED = 20;
const FLIP_E = 0.28;
const BUMPER_KICK = 640;
const SLING_KICK = 720;
const KICKBACK_SPEED = 1750;
export const LAUNCH_MIN = 950;
export const LAUNCH_MAX = 2550;
export const BALLS_PER_GAME = 5;
export const BALL_SAVE_S = 6;
export const OVERDRIVE_S = 25;
export const EXTRA_AT = [100_000, 200_000, 300_000];
export const BOOST_HITS = 3;

export const RATINGS: { min: number; name: string }[] = [
  { min: 160_000, name: "VIBEY" },
  { min: 125_000, name: "Vibe Wizard" },
  { min: 100_000, name: "Mega Bot" },
  { min: 70_000, name: "Circuit Champ" },
  { min: 40_000, name: "Tinkerer" },
  { min: 0, name: "Spare Parts" },
];
/**
 * Table speed. The whole simulation runs on a scaled clock, so a slower table
 * is the same table in slow motion: gravity, the ball, the bumpers' kicks and
 * the flippers all slow together and every shot still lands where it did.
 * Turbo is the original speed (Jack, Dec 22 2026: too fast for most people,
 * so the default is Chill). The plunger's pull stays on the real clock.
 */
export type SpeedKey = "chill" | "classic" | "turbo";
export const SPEEDS: { key: SpeedKey; name: string; scale: number; blurb: string }[] = [
  { key: "chill", name: "Chill", scale: 0.62, blurb: "Plenty of time to react" },
  { key: "classic", name: "Classic", scale: 0.8, blurb: "A real table's pace" },
  { key: "turbo", name: "Turbo", scale: 1, blurb: "Full speed, for pros" },
];
export const DEFAULT_SPEED: SpeedKey = "chill";
export const speedScale = (k: string | undefined) => SPEEDS.find((s) => s.key === k)?.scale ?? 1;

export const ratingFor = (score: number) => RATINGS.find((r) => score >= r.min)!.name;

// ---- State ------------------------------------------------------------------
export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Sensors this ball is inside, so a rollover scores once per pass. */
  inside: Set<string>;
}

export interface Flipper {
  def: FlipperDef;
  angle: number;
  prev: number;
  held: boolean;
}

export interface Player {
  score: number;
  ball: number;
  extraBalls: number;
  extrasEarned: number;
}

export type Phase = "attract" | "play" | "bonus" | "over";

export type GameEvent =
  | { k: "bumper"; id: string; x: number; y: number; big: boolean }
  | { k: "sling"; id: string; x: number; y: number }
  | { k: "wall"; speed: number }
  | { k: "flip"; side: "L" | "R"; up: boolean }
  | { k: "lane"; id: string; x: number; y: number }
  | { k: "vibe" }
  | { k: "skill" }
  | { k: "target"; id: string; x: number; y: number }
  | { k: "mult"; mult: number }
  | { k: "vibey"; x: number; y: number; jackpot: boolean }
  | { k: "boost" }
  | { k: "dunk"; big: boolean; master: boolean }
  | { k: "splash" }
  | { k: "roll"; id: string; x: number; y: number }
  | { k: "disc"; x: number; y: number }
  | { k: "kick"; id: string; x: number; y: number }
  | { k: "launch"; power: number }
  | { k: "drain" }
  | { k: "save" }
  | { k: "extra" }
  | { k: "bonusTick"; left: number }
  | { k: "nextBall"; player: number; ball: number }
  | { k: "over"; scores: number[] };

export interface Game {
  t: number;
  /** Simulation clock multiplier (see SPEEDS); 1 is full speed. */
  speed: number;
  phase: Phase;
  players: Player[];
  cur: number;
  balls: Ball[];
  nextBallId: number;
  flippers: [Flipper, Flipper];
  lanes: boolean[]; // V I B E
  skillLane: number; // -1 when no skill shot is live
  targets: { t1: boolean; t2: boolean };
  mult: 1 | 2 | 3;
  charge: number; // 0..10
  kick: { kL: boolean; kR: boolean };
  overdriveUntil: number;
  boost: number;
  multiball: boolean;
  saveUntil: number;
  pull: number;
  pulling: boolean;
  /** Bonus count: what is left to add and when the next tick is due. */
  count: { left: number; next: number; mult: number } | null;
  /** Time each lamp or toy was last hit, for flashes. */
  hit: Record<string, number>;
  callout: { text: string; sub?: string; t: number } | null;
  /** Vibey's face: what he is doing and since when. */
  mood: { kind: "idle" | "happy" | "dizzy" | "wow" | "sad" | "wet"; t: number };
  /** When Vibey last dropped into the tank, and how many dunks this ball. */
  dunkAt: number;
  dunks: number;
  lastNudge: number;
  auto: boolean;
  autoHold: [number, number];
  autoPull: number;
  events: GameEvent[];
  seed: number;
}

// ---- Helpers -------------------------------------------------------------------
const rand = (g: Game) => {
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const flipperDir = (f: FlipperDef, angle: number): Vec =>
  f.side === "L" ? { x: Math.cos(angle), y: Math.sin(angle) } : { x: -Math.cos(angle), y: Math.sin(angle) };

export const flipperTip = (f: FlipperDef, angle: number): Vec => {
  const d = flipperDir(f, angle);
  return { x: f.pivot.x + d.x * f.len, y: f.pivot.y + d.y * f.len };
};

const newFlipper = (def: FlipperDef): Flipper => ({ def, angle: def.rest, prev: def.rest, held: false });

export function newGame(opts: { players?: number; seed?: number; attract?: boolean; speed?: number } = {}): Game {
  const n = Math.max(1, Math.min(4, opts.players ?? 1));
  const g: Game = {
    t: 0,
    speed: Math.max(0.3, Math.min(1, opts.speed ?? 1)),
    phase: opts.attract ? "attract" : "play",
    players: Array.from({ length: n }, () => ({ score: 0, ball: 1, extraBalls: 0, extrasEarned: 0 })),
    cur: 0,
    balls: [],
    nextBallId: 1,
    flippers: [newFlipper(FLIP_L), newFlipper(FLIP_R)],
    lanes: [false, false, false, false],
    skillLane: -1,
    targets: { t1: false, t2: false },
    mult: 1,
    charge: 0,
    kick: { kL: true, kR: false },
    overdriveUntil: 0,
    boost: 0,
    multiball: false,
    saveUntil: 0,
    pull: 0,
    pulling: false,
    count: null,
    hit: {},
    callout: null,
    mood: { kind: "idle", t: 0 },
    dunkAt: -10,
    dunks: 0,
    lastNudge: -10,
    auto: !!opts.attract,
    autoHold: [0, 0],
    autoPull: 0,
    events: [],
    seed: (opts.seed ?? 1) | 0,
  };
  serveBall(g);
  return g;
}

const player = (g: Game) => g.players[g.cur];

function say(g: Game, text: string, sub?: string) {
  g.callout = { text, sub, t: g.t };
}

function addScore(g: Game, pts: number) {
  if (g.phase === "over") return;
  const p = player(g);
  p.score += pts;
  while (p.extrasEarned < EXTRA_AT.length && p.score >= EXTRA_AT[p.extrasEarned]) {
    p.extrasEarned++;
    p.extraBalls++;
    g.events.push({ k: "extra" });
    say(g, "EXTRA BALL!", "Shoot again");
    g.mood = { kind: "wow", t: g.t };
  }
}

function charge(g: Game, n = 1) {
  g.charge = Math.min(10, g.charge + n);
}

/** Put a fresh ball in the shooter lane and reset the per-ball lamps. */
function serveBall(g: Game) {
  g.balls = [{ id: g.nextBallId++, x: SHOOTER.x, y: SHOOTER.y - 2, vx: 0, vy: 0, inside: new Set() }];
  g.targets = { t1: false, t2: false };
  g.mult = 1;
  g.charge = 0;
  g.boost = 0;
  g.multiball = false;
  g.dunkAt = -10;
  g.dunks = 0;
  g.overdriveUntil = 0;
  g.pull = 0;
  g.pulling = false;
  g.skillLane = Math.floor(rand(g) * 4);
  g.saveUntil = 0;
  g.autoPull = 0.55 + rand(g) * 0.45;
}

export function ballInLane(g: Game): Ball | null {
  return g.balls.find((b) => inShooterLane(b) && b.y > SHOOTER.y - 40) ?? null;
}

// ---- Controls ---------------------------------------------------------------------
export function setFlipper(g: Game, side: "L" | "R", held: boolean) {
  const f = g.flippers[side === "L" ? 0 : 1];
  if (f.held === held) return;
  f.held = held;
  g.events.push({ k: "flip", side, up: held });
  if (held && g.phase === "play") {
    // Lane change: the lit lanes slide toward the flipper you pressed.
    const l = g.lanes;
    g.lanes = side === "L" ? [l[1], l[2], l[3], l[0]] : [l[3], l[0], l[1], l[2]];
    if (g.skillLane >= 0 && ballInLane(g)) g.skillLane = (g.skillLane + (side === "L" ? 3 : 1)) % 4;
  }
}

export function pullPlunger(g: Game, on: boolean) {
  if (on) {
    g.pulling = true;
    return;
  }
  if (!g.pulling) return;
  g.pulling = false;
  const b = ballInLane(g);
  const power = g.pull;
  g.pull = 0;
  if (!b || g.phase !== "play" && g.phase !== "attract") return;
  b.vy = -(LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * power);
  g.events.push({ k: "launch", power });
  if (g.saveUntil < g.t + 1) g.saveUntil = g.t + BALL_SAVE_S;
}

/** A shove of the cabinet: a small kick to every ball, once in a while. */
export function nudge(g: Game) {
  if (g.t - g.lastNudge < 0.7) return;
  g.lastNudge = g.t;
  for (const b of g.balls) {
    if (inShooterLane(b)) continue;
    b.vy -= 170;
    b.vx += (rand(g) - 0.5) * 160;
  }
}

// ---- Physics -------------------------------------------------------------------------
function clampSpeed(b: Ball) {
  const s = Math.hypot(b.vx, b.vy);
  if (s > MAX_SPEED) {
    b.vx *= MAX_SPEED / s;
    b.vy *= MAX_SPEED / s;
  }
}

function collideWalls(g: Game, b: Ball) {
  for (const w of WALLS) {
    const ax = w.a.x, ay = w.a.y, bx = w.b.x, by = w.b.y;
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy;
    let t = L2 > 0 ? ((b.x - ax) * dx + (b.y - ay) * dy) / L2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t, qy = ay + dy * t;
    let nx = b.x - qx, ny = b.y - qy;
    const d = Math.hypot(nx, ny);
    const min = w.r + BALL_R;
    if (d >= min) continue;
    if (d < 1e-6) {
      nx = -dy; ny = dx;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
    } else {
      nx /= d; ny /= d;
    }
    if (w.oneWayDown) {
      // Only a ball coming down from above meets the gate.
      if (b.vy <= 0 || ny > -0.5) continue;
    }
    b.x = qx + nx * min;
    b.y = qy + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + w.e) * vn * nx;
      b.vy -= (1 + w.e) * vn * ny;
      // A little rolling friction along the wall.
      const tx = -ny, ty = nx;
      const vt = b.vx * tx + b.vy * ty;
      b.vx -= vt * tx * 0.004;
      b.vy -= vt * ty * 0.004;
      if (-vn > 250 && w.kind === "wall") g.events.push({ k: "wall", speed: -vn });
    }
    if (w.kind === "sling" && w.id && t > 0.08 && t < 0.92 && cool(g, w.id, 0.12) && -vn > 20) {
      const jit = (rand(g) - 0.5) * 0.3;
      b.vx += (nx - ny * jit) * SLING_KICK;
      b.vy += (ny + nx * jit) * SLING_KICK;
      addScore(g, 10);
      g.events.push({ k: "sling", id: w.id, x: b.x, y: b.y });
    } else if (w.kind === "target" && w.id && cool(g, w.id, 0.25) && -vn > 40) {
      hitTarget(g, w.id, b);
    }
  }
}

/** True (and marks it) if `id` has not fired in the last `s` seconds. */
function cool(g: Game, id: string, s: number): boolean {
  const last = g.hit[id];
  if (last !== undefined && g.t - last < s) return false;
  g.hit[id] = g.t;
  return true;
}

function collidePosts(g: Game, b: Ball) {
  for (const p of POSTS) {
    let nx = b.x - p.c.x, ny = b.y - p.c.y;
    const d = Math.hypot(nx, ny);
    const min = p.r + BALL_R;
    if (d >= min) continue;
    if (d < 1e-6) { nx = 0; ny = 1; } else { nx /= d; ny /= d; }
    b.x = p.c.x + nx * min;
    b.y = p.c.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + p.e) * vn * nx;
      b.vy -= (1 + p.e) * vn * ny;
    }
    if (p.kind === "bumper" && cool(g, p.id, 0.08)) {
      // A pop bumper always throws the ball out hard, whatever came in.
      const out = b.vx * nx + b.vy * ny;
      const add = Math.max(BUMPER_KICK, BUMPER_KICK * 1.4 - out);
      b.vx += nx * add;
      b.vy += ny * add;
      const big = g.t < g.overdriveUntil;
      addScore(g, big ? 1000 : 100);
      g.events.push({ k: "bumper", id: p.id, x: p.c.x + nx * p.r, y: p.c.y + ny * p.r, big });
    } else if (p.kind === "vibey" && cool(g, p.id, 0.3) && -vn > 60) {
      b.vx += nx * 160;
      b.vy += ny * 160;
      hitVibey(g, b);
    } else if (p.kind === "dunk" && cool(g, p.id, 0.3) && -vn > 50) {
      hitDunk(g);
    }
  }
}

function collideFlippers(g: Game, b: Ball, h: number) {
  for (const f of g.flippers) {
    const def = f.def;
    const dir = flipperDir(def, f.angle);
    const rx = b.x - def.pivot.x, ry = b.y - def.pivot.y;
    let t = (rx * dir.x + ry * dir.y) / def.len;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = def.pivot.x + dir.x * def.len * t;
    const qy = def.pivot.y + dir.y * def.len * t;
    const rad = def.r0 + (def.r1 - def.r0) * t;
    let nx = b.x - qx, ny = b.y - qy;
    const d = Math.hypot(nx, ny);
    const min = rad + BALL_R;
    if (d >= min) continue;
    if (d < 1e-6) { nx = 0; ny = -1; } else { nx /= d; ny /= d; }
    // The flipper's own speed where it touches the ball.
    const pd = flipperDir(def, f.prev);
    const px = def.pivot.x + pd.x * def.len * t;
    const py = def.pivot.y + pd.y * def.len * t;
    const svx = (qx - px) / h, svy = (qy - py) / h;
    b.x = qx + nx * min;
    b.y = qy + ny * min;
    const rvx = b.vx - svx, rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx -= (1 + FLIP_E) * vn * nx;
      b.vy -= (1 + FLIP_E) * vn * ny;
    }
  }
}

function collideBalls(g: Game) {
  const bs = g.balls;
  for (let i = 0; i < bs.length; i++) {
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], c = bs[j];
      let nx = c.x - a.x, ny = c.y - a.y;
      const d = Math.hypot(nx, ny);
      if (d >= BALL_R * 2 || d < 1e-6) continue;
      nx /= d; ny /= d;
      const push = (BALL_R * 2 - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      c.x += nx * push; c.y += ny * push;
      const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
      if (rel < 0) {
        const imp = -rel * 0.95;
        a.vx -= imp * nx; a.vy -= imp * ny;
        c.vx += imp * nx; c.vy += imp * ny;
      }
    }
  }
}

// ---- Rules -------------------------------------------------------------------------------
function hitTarget(g: Game, id: string, b: Ball) {
  addScore(g, 500);
  charge(g);
  g.events.push({ k: "target", id, x: b.x, y: b.y });
  if (id === "t1") g.targets.t1 = true;
  if (id === "t2") g.targets.t2 = true;
  if (g.targets.t1 && g.targets.t2 && g.mult < 2) {
    g.mult = 2;
    g.events.push({ k: "mult", mult: 2 });
    say(g, "DOUBLE BONUS", "Now hit Vibey for triple");
  }
}

function hitVibey(g: Game, b: Ball) {
  g.mood = { kind: g.multiball ? "wow" : "dizzy", t: g.t };
  if (g.multiball) {
    addScore(g, 10_000);
    g.events.push({ k: "vibey", x: b.x, y: b.y, jackpot: true });
    say(g, "JACKPOT!", "10,000");
    return;
  }
  addScore(g, 1000);
  charge(g);
  g.events.push({ k: "vibey", x: b.x, y: b.y, jackpot: false });
  if (g.targets.t1 && g.targets.t2 && g.mult < 3) {
    g.mult = 3;
    g.events.push({ k: "mult", mult: 3 });
    say(g, "TRIPLE BONUS!", "Beep boop!");
  }
  g.boost++;
  if (g.boost >= BOOST_HITS) {
    g.boost = 0;
    g.multiball = true;
    g.saveUntil = Math.max(g.saveUntil, g.t + 8);
    g.mood = { kind: "wow", t: g.t };
    // Vibey spits a second ball out of his belly.
    const side = rand(g) < 0.5 ? -1 : 1;
    g.balls.push({
      id: g.nextBallId++,
      x: VIBEY.c.x + side * 4,
      y: VIBEY.c.y + VIBEY.r + BALL_R + 4,
      vx: side * 320,
      vy: 260,
      inside: new Set(),
    });
    g.events.push({ k: "boost" });
    say(g, "VIBEY BOOST!", "Multiball! Hit Vibey for jackpots");
  } else if (g.mult < 3 || !(g.targets.t1 && g.targets.t2)) {
    say(g, `BOOST ${g.boost}/${BOOST_HITS}`, "Hit Vibey to charge multiball");
  }
}

/** Seconds Vibey spends in the tank before he climbs back onto the seat. */
export const DUNK_TIME = 3.5;
/** Every third dunk on a ball is a DUNK MASTER: a big award and both kickbacks. */
export const DUNK_MASTER = 3;
export const dunked = (g: Game) => g.t - g.dunkAt < DUNK_TIME;

function hitDunk(g: Game) {
  if (dunked(g)) {
    addScore(g, 500);
    g.events.push({ k: "splash" });
    say(g, "SPLASH!", "He's already in the tank");
    return;
  }
  g.dunkAt = g.t;
  g.dunks++;
  const master = g.dunks % DUNK_MASTER === 0;
  const pts = (g.multiball ? 15_000 : 5_000) + (master ? 25_000 : 0);
  addScore(g, pts);
  charge(g, 2);
  g.mood = { kind: "wet", t: g.t };
  g.events.push({ k: "dunk", big: g.multiball, master });
  if (master) {
    g.kick = { kL: true, kR: true };
    say(g, "DUNK MASTER!", "25,000 and both kickbacks lit");
  } else {
    say(g, "DUNKED!", `${pts.toLocaleString("en-US")} · ${DUNK_MASTER - (g.dunks % DUNK_MASTER)} more for DUNK MASTER`);
  }
}

function hitLane(g: Game, i: number, b: Ball) {
  const lane = LANES[i];
  g.events.push({ k: "lane", id: lane.id, x: lane.c.x, y: lane.c.y });
  if (g.skillLane >= 0) {
    if (g.skillLane === i) {
      addScore(g, 5000);
      g.events.push({ k: "skill" });
      say(g, "SKILL SHOT!", "5,000");
      g.mood = { kind: "happy", t: g.t };
    }
    g.skillLane = -1;
  }
  addScore(g, 1000);
  charge(g);
  g.lanes[i] = true;
  if (g.lanes.every(Boolean)) {
    g.lanes = [false, false, false, false];
    addScore(g, 25_000);
    g.kick = { kL: true, kR: true };
    g.overdriveUntil = g.t + OVERDRIVE_S;
    g.events.push({ k: "vibe" });
    say(g, "V I B E !", "25,000 · kickbacks lit · bumpers OVERDRIVE");
    g.mood = { kind: "happy", t: g.t };
  }
  void b;
}

function sensors(g: Game, b: Ball) {
  const check = (id: string, c: Vec, r: number, fn: () => void) => {
    const inside = (b.x - c.x) ** 2 + (b.y - c.y) ** 2 < r * r;
    if (inside && !b.inside.has(id)) {
      b.inside.add(id);
      fn();
    } else if (!inside) b.inside.delete(id);
  };
  LANES.forEach((l, i) => check("lane" + l.id, l.c, l.r, () => hitLane(g, i, b)));
  for (const s of SIDE_ROLLS) {
    check(s.id, s.c, s.r, () => {
      addScore(g, 500);
      charge(g);
      g.hit[s.id] = g.t;
      g.events.push({ k: "roll", id: s.id, x: s.c.x, y: s.c.y });
    });
  }
  for (const k of KICKBACKS) {
    if (b.x > k.x0 && b.x < k.x1 && b.y > k.y && b.vy > 0) {
      const lit = k.id === "kL" ? g.kick.kL : g.kick.kR;
      if (!lit) continue;
      if (k.id === "kL") g.kick.kL = false; else g.kick.kR = false;
      b.y = k.y - 2;
      b.vx = 0;
      b.vy = -KICKBACK_SPEED;
      g.hit[k.id] = g.t;
      addScore(g, 500);
      g.events.push({ k: "kick", id: k.id, x: b.x, y: b.y });
      say(g, "KICKBACK!", "Saved by the bolt");
    }
  }
}

function drained(g: Game, b: Ball) {
  g.balls = g.balls.filter((x) => x !== b);
  if (g.phase === "attract" && g.balls.length === 0) {
    serveBall(g);
    return;
  }
  if (g.t < g.saveUntil && g.balls.length === 0) {
    // Ball save: straight back into play from the shooter lane.
    g.balls.push({ id: g.nextBallId++, x: SHOOTER.x, y: SHOOTER.y - 2, vx: 0, vy: -(LAUNCH_MIN + 900), inside: new Set() });
    g.saveUntil = g.t + 2;
    g.events.push({ k: "save" });
    say(g, "BALL SAVED", "Vibey's got you");
    return;
  }
  if (g.balls.length === 1 && g.multiball) {
    g.multiball = false;
    say(g, "Multiball over", "Charge Vibey again");
  }
  if (g.balls.length > 0) return;
  g.events.push({ k: "drain" });
  g.mood = { kind: "sad", t: g.t };
  g.phase = "bonus";
  g.count = { left: g.charge, next: g.t + 0.9, mult: g.mult };
  say(g, g.charge > 0 ? `BONUS ${g.charge},000 × ${g.mult}` : "Ball drained", undefined);
  for (const f of g.flippers) f.held = false;
}

function finishBall(g: Game) {
  g.count = null;
  const p = player(g);
  if (p.extraBalls > 0) {
    p.extraBalls--;
    say(g, "SHOOT AGAIN", `Player ${g.cur + 1}`);
  } else {
    p.ball++;
    // Next player who still has balls left.
    let next = g.cur;
    for (let i = 1; i <= g.players.length; i++) {
      const c = (g.cur + i) % g.players.length;
      if (g.players[c].ball <= BALLS_PER_GAME) { next = c; break; }
    }
    if (g.players.every((pl) => pl.ball > BALLS_PER_GAME)) {
      g.phase = "over";
      g.balls = [];
      g.events.push({ k: "over", scores: g.players.map((pl) => pl.score) });
      g.mood = { kind: "wow", t: g.t };
      say(g, "GAME OVER", ratingFor(Math.max(...g.players.map((pl) => pl.score))));
      return;
    }
    g.cur = next;
    if (g.players.length > 1) say(g, `PLAYER ${g.cur + 1}`, `Ball ${g.players[g.cur].ball}`);
    else say(g, `BALL ${p.ball}`, undefined);
  }
  g.phase = "play";
  g.mood = { kind: "idle", t: g.t };
  g.events.push({ k: "nextBall", player: g.cur, ball: player(g).ball });
  serveBall(g);
}

// ---- Autopilot -------------------------------------------------------------------------
/** Flip when a ball comes down onto a flipper; pull and launch on its own. */
function autopilot(g: Game, dt: number) {
  for (let i = 0; i < 2; i++) {
    const f = g.flippers[i];
    const tip = flipperTip(f.def, f.def.rest);
    let want = false;
    for (const b of g.balls) {
      if (inShooterLane(b)) continue;
      const mx = (f.def.pivot.x + tip.x) / 2;
      const near = Math.abs(b.x - (mx + (tip.x - mx) * 0.4)) < 46 && b.y > f.def.pivot.y - 70 && b.y < tip.y + 6;
      if (near && b.vy > -150) want = true;
    }
    if (want && !f.held && g.autoHold[i] <= 0) g.autoHold[i] = 0.2;
    g.autoHold[i] -= dt;
    const hold = g.autoHold[i] > 0;
    if (hold !== f.held) setFlipper(g, f.def.side, hold);
  }
  const lane = ballInLane(g);
  if (lane && Math.abs(lane.vy) < 5) {
    if (!g.pulling) pullPlunger(g, true);
    if (g.pull >= g.autoPull) pullPlunger(g, false);
  }
}

/** The Vortex drags a ball on it toward the disc's own surface speed. */
function spinDisc(g: Game, b: Ball, h: number) {
  const dx = b.x - DISC.c.x, dy = b.y - DISC.c.y;
  const inside = dx * dx + dy * dy < DISC.r * DISC.r;
  if (!inside) {
    b.inside.delete("disc");
    return;
  }
  if (!b.inside.has("disc")) {
    b.inside.add("disc");
    g.hit.disc = g.t;
    addScore(g, 100);
    g.events.push({ k: "disc", x: b.x, y: b.y });
  }
  const w = DISC.spin * (g.t < g.overdriveUntil ? 1.6 : 1);
  // Surface velocity of a disc turning clockwise on screen (y is down).
  const sx = -w * dy, sy = w * dx;
  const grip = Math.min(1, 9 * h);
  b.vx += (sx - b.vx) * grip * 0.5;
  b.vy += (sy - b.vy) * grip * 0.5;
  // And a fling outward, like a record throwing a coin off.
  const d = Math.hypot(dx, dy) || 1;
  b.vx += (dx / d) * 900 * h;
  b.vy += (dy / d) * 900 * h;
}

// ---- The step --------------------------------------------------------------------------------
export function step(g: Game, dt: number) {
  dt = Math.min(dt, 0.05);
  if (g.pulling) g.pull = Math.min(1, g.pull + dt / 1.1);
  dt *= g.speed;
  g.t += dt;
  if (g.auto && (g.phase === "play" || g.phase === "attract")) autopilot(g, dt);

  if (g.phase === "bonus" && g.count) {
    if (g.t >= g.count.next) {
      if (g.count.left > 0) {
        g.count.left--;
        g.charge = g.count.left;
        addScore(g, 1000 * g.count.mult);
        g.events.push({ k: "bonusTick", left: g.count.left });
        g.count.next = g.t + 0.11;
      } else {
        finishBall(g);
      }
    }
  }
  if (g.phase === "over") {
    for (const f of g.flippers) f.held = false;
  }

  const n = Math.max(1, Math.ceil(dt / SUB));
  const h = dt / n;
  for (let s = 0; s < n; s++) {
    for (const f of g.flippers) {
      f.prev = f.angle;
      const target = f.held ? f.def.up : f.def.rest;
      const speed = f.held ? FLIP_UP_SPEED : FLIP_DOWN_SPEED;
      if (f.angle > target) f.angle = Math.max(target, f.angle - speed * h);
      else if (f.angle < target) f.angle = Math.min(target, f.angle + speed * h);
    }
    for (const b of [...g.balls]) {
      // A ball resting on the plunger stays put.
      b.vy += GRAVITY * h;
      // Rolling resistance: without it a ball can ping between the slings forever.
      b.vx *= 1 - DRAG * h;
      b.vy *= 1 - DRAG * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      collideWalls(g, b);
      collidePosts(g, b);
      collideFlippers(g, b, h);
      spinDisc(g, b, h);
      clampSpeed(b);
      if (!inShooterLane(b)) sensors(g, b);
      if (b.y > DRAIN_Y || b.x < -40 || b.x > 600 || b.y < -60) drained(g, b);
    }
    if (g.balls.length > 1) collideBalls(g);
  }
}

/** Everything the HUD shows, in one place. */
export function summary(g: Game) {
  return {
    phase: g.phase,
    player: g.cur,
    players: g.players.length,
    scores: g.players.map((p) => p.score),
    ball: Math.min(BALLS_PER_GAME, player(g).ball),
    extra: player(g).extraBalls,
    mult: g.mult,
    charge: g.charge,
    lanes: g.lanes.slice(),
    kick: { ...g.kick },
    multiball: g.multiball,
    boost: g.boost,
    dunks: g.dunks,
    dunked: dunked(g),
    overdrive: g.t < g.overdriveUntil,
    inLane: !!ballInLane(g),
  };
}

export { CX, BUMPERS };
