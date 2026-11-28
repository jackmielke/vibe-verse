/**
 * VOLT VOLLEY: the rules. Pure, so `src/test/volley.test.ts` can play whole
 * matches in node.
 *
 * The court is always portrait in these coordinates: W wide, H tall, +y down.
 * Side 0 (player one, cyan) defends the bottom edge, side 1 (player two,
 * pink) the top. The page decides how that is drawn (turned sideways on a
 * landscape screen), so nothing here knows about pixels.
 *
 * The feel comes from three things:
 *  - where the ball meets the paddle sets its angle, up to 60 degrees off
 *    straight, so you aim with the edge of the paddle;
 *  - a paddle moving as it hits puts spin on the ball, which bends it in the
 *    air for a moment;
 *  - every hit is a little faster, and a long rally goes into OVERDRIVE.
 */

export const W = 9;
export const BALL_R = 0.24;
export const PADDLE_T = 0.38;
export const PADDLE_W = 2.3;
/** How far each paddle's face sits from its own end. */
export const PADDLE_INSET = 1.5;
export const START_SPEED = 9;
export const SPEED_STEP = 0.42;
export const MAX_SPEED = 24;
/** A rally this long goes into overdrive. */
export const OVERDRIVE_AT = 8;
/** Fastest a hand-driven paddle moves, so a jump of the finger still has a speed. */
const HUMAN_SPEED = 55;
const STEP = 1 / 240;

export type Side = 0 | 1;
export type Level = "easy" | "normal" | "hard";

export interface Paddle {
  x: number;
  /** Where the hand (or the computer) wants it. */
  target: number;
  /** Measured speed, units per second; becomes spin on a hit. */
  vx: number;
  /** Seconds since its last hit, for the flash. */
  flash: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  speed: number;
  /** Not moving: waiting for a serve. */
  live: boolean;
}

export type GameEvent =
  | { type: "hit"; side: Side; x: number; y: number; speed: number; rally: number }
  | { type: "wall"; x: number; y: number }
  | { type: "overdrive" }
  | { type: "point"; side: Side; score: [number, number] }
  | { type: "serve"; toward: Side }
  | { type: "win"; side: Side };

interface Brain {
  level: Level;
  /** Seconds until it reacts to the ball's new heading. */
  wait: number;
  /** Its read of where the ball will cross its line, with its own error. */
  guess: number;
  /** Offset it tries to hit with, to send the ball somewhere awkward. */
  aim: number;
  heading: number;
}

export interface Game {
  H: number;
  paddles: [Paddle, Paddle];
  ball: Ball;
  score: [number, number];
  /** First to this many wins. */
  target: number;
  /** Seconds left before the ball is served. */
  serveIn: number;
  /** The side the next serve travels toward. */
  toward: Side;
  rally: number;
  longest: number;
  hits: number;
  overdrive: boolean;
  winner: Side | null;
  /** Who is the computer, if anybody. */
  cpu: [Brain | null, Brain | null];
  t: number;
  seed: number;
  /** Drained by the page each frame, for sound and sparks. */
  events: GameEvent[];
}

export interface NewGameOpts {
  H?: number;
  target?: number;
  /** A level for each side the computer plays, or null for a person. */
  cpu?: [Level | null, Level | null];
  seed?: number;
}

const LEVELS: Record<Level, { speed: number; react: number; err: number; aim: number }> = {
  easy: { speed: 6.5, react: 0.34, err: 1.35, aim: 0.15 },
  normal: { speed: 10, react: 0.2, err: 0.7, aim: 0.45 },
  hard: { speed: 16, react: 0.1, err: 0.26, aim: 0.8 },
};

function rand(g: Game): number {
  // mulberry32
  let t = (g.seed = (g.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The y of a paddle's centre line. */
export const paddleY = (g: Game, side: Side) => (side === 0 ? g.H - PADDLE_INSET : PADDLE_INSET);

function brain(level: Level | null | undefined): Brain | null {
  return level ? { level, wait: 0, guess: W / 2, aim: 0, heading: 0 } : null;
}

export function newGame(opts: NewGameOpts = {}): Game {
  const H = clamp(opts.H ?? 16, 13, 21);
  const g: Game = {
    H,
    paddles: [
      { x: W / 2, target: W / 2, vx: 0, flash: 9 },
      { x: W / 2, target: W / 2, vx: 0, flash: 9 },
    ],
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, speed: START_SPEED, live: false },
    score: [0, 0],
    target: Math.max(1, Math.round(opts.target ?? 7)),
    serveIn: 1.4,
    toward: 0,
    rally: 0,
    longest: 0,
    hits: 0,
    overdrive: false,
    winner: null,
    cpu: [brain(opts.cpu?.[0]), brain(opts.cpu?.[1])],
    t: 0,
    seed: (opts.seed ?? 1) | 0,
    events: [],
  };
  g.toward = rand(g) < 0.5 ? 0 : 1;
  return g;
}

/** Change the court's length between points (a phone turned on its side). */
export function setLength(g: Game, H: number) {
  const nh = clamp(H, 13, 21);
  if (Math.abs(nh - g.H) < 0.01) return;
  const k = nh / g.H;
  g.H = nh;
  g.ball.y *= k;
}

/** A person's hand: where they want their paddle. */
export function steer(g: Game, side: Side, x: number) {
  g.paddles[side].target = clamp(x, PADDLE_W / 2, W - PADDLE_W / 2);
}

/** Nudge a paddle by keyboard: -1, 0 or 1, for this frame of `dt` seconds. */
export function nudge(g: Game, side: Side, dir: number, dt: number) {
  if (!dir) return;
  const p = g.paddles[side];
  steer(g, side, p.target + dir * 14 * dt);
}

/** Where a ball now at (x, y) moving (vx, vy) crosses the line y = ly, folded off the side walls. */
export function crossing(x: number, y: number, vx: number, vy: number, ly: number): number {
  if (Math.abs(vy) < 1e-6) return x;
  const t = (ly - y) / vy;
  if (t < 0) return x;
  const raw = x + vx * t;
  const lo = BALL_R;
  const L = W - 2 * BALL_R;
  const u = ((((raw - lo) % (2 * L)) + 2 * L) % (2 * L));
  return u <= L ? lo + u : lo + 2 * L - u;
}

function think(g: Game, side: Side, dt: number) {
  const b = g.cpu[side];
  if (!b) return;
  const spec = LEVELS[b.level];
  const ball = g.ball;
  const coming = ball.live && (side === 0 ? ball.vy > 0 : ball.vy < 0);
  const heading = coming ? Math.sign(ball.vx) * 2 + Math.sign(ball.vy) : 0;
  if (heading !== b.heading) {
    b.heading = heading;
    b.wait = spec.react * (0.6 + rand(g) * 0.8);
    const ly = paddleY(g, side) + (side === 0 ? -1 : 1) * (PADDLE_T / 2 + BALL_R);
    const err = (rand(g) * 2 - 1) * spec.err * (0.6 + ball.speed / MAX_SPEED);
    b.guess = coming ? crossing(ball.x, ball.y, ball.vx, ball.vy, ly) + err : W / 2 + (rand(g) - 0.5) * 1.2;
    // Aim: hit off the edge that sends it away from the other paddle.
    const other = g.paddles[side === 0 ? 1 : 0].x;
    const away = other > W / 2 ? 1 : -1; // want the ball going toward -away... offset sign flips it
    b.aim = coming ? away * spec.aim * (PADDLE_W / 2) * (0.5 + rand(g) * 0.5) : 0;
  }
  if (b.wait > 0) {
    b.wait -= dt;
    return;
  }
  const p = g.paddles[side];
  const want = clamp(b.guess + b.aim, PADDLE_W / 2, W - PADDLE_W / 2);
  const d = want - p.target;
  const max = spec.speed * dt;
  p.target = clamp(p.target + clamp(d, -max, max), PADDLE_W / 2, W - PADDLE_W / 2);
}

function serve(g: Game) {
  const ball = g.ball;
  const ang = (rand(g) * 2 - 1) * (Math.PI / 7);
  ball.x = W / 2;
  ball.y = g.H / 2;
  ball.speed = START_SPEED;
  ball.vx = Math.sin(ang) * ball.speed;
  ball.vy = Math.cos(ang) * ball.speed * (g.toward === 0 ? 1 : -1);
  ball.spin = 0;
  ball.live = true;
  g.rally = 0;
  g.overdrive = false;
  g.events.push({ type: "serve", toward: g.toward });
}

function hit(g: Game, side: Side, xAtFace: number) {
  const ball = g.ball;
  const p = g.paddles[side];
  const off = clamp((xAtFace - p.x) / (PADDLE_W / 2 + BALL_R), -1, 1);
  g.rally++;
  g.hits++;
  g.longest = Math.max(g.longest, g.rally);
  const boost = g.rally >= OVERDRIVE_AT ? 1.6 : 1;
  ball.speed = Math.min(MAX_SPEED, ball.speed + SPEED_STEP * boost);
  const ang = off * (Math.PI / 3);
  const dirY = side === 0 ? -1 : 1;
  ball.vx = Math.sin(ang) * ball.speed + clamp(p.vx, -20, 20) * 0.12;
  ball.vy = Math.cos(ang) * ball.speed * dirY;
  // Keep it from going nearly flat across the court, which is just waiting.
  const minVy = ball.speed * 0.45;
  if (Math.abs(ball.vy) < minVy) ball.vy = minVy * dirY;
  ball.spin = clamp(p.vx * 0.09, -2.2, 2.2);
  p.flash = 0;
  g.events.push({ type: "hit", side, x: xAtFace, y: ball.y, speed: ball.speed, rally: g.rally });
  if (g.rally === OVERDRIVE_AT && !g.overdrive) {
    g.overdrive = true;
    g.events.push({ type: "overdrive" });
  }
}

function point(g: Game, side: Side) {
  const ball = g.ball;
  ball.live = false;
  ball.vx = ball.vy = 0;
  g.score[side]++;
  g.events.push({ type: "point", side, score: [g.score[0], g.score[1]] });
  if (g.score[side] >= g.target) {
    g.winner = side;
    g.events.push({ type: "win", side });
    return;
  }
  // The side that lost the point receives the next serve.
  g.toward = side === 0 ? 1 : 0;
  g.serveIn = 1.1;
}

function tick(g: Game, dt: number) {
  g.t += dt;
  think(g, 0, dt);
  think(g, 1, dt);
  for (const side of [0, 1] as const) {
    const p = g.paddles[side];
    const max = (g.cpu[side] ? 40 : HUMAN_SPEED) * dt;
    const before = p.x;
    p.x += clamp(p.target - p.x, -max, max);
    // Smooth the measured speed a little so one frame's jump is not a cannon.
    p.vx = p.vx * 0.8 + ((p.x - before) / dt) * 0.2;
    p.flash += dt;
  }
  if (g.winner !== null) return;
  const ball = g.ball;
  if (!ball.live) {
    g.serveIn -= dt;
    if (g.serveIn <= 0) serve(g);
    return;
  }
  // Spin bends the flight, then wears off.
  ball.vx += ball.spin * 6 * dt;
  ball.spin *= Math.exp(-1.6 * dt);
  const px = ball.x;
  const py = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.x < BALL_R) {
    ball.x = 2 * BALL_R - ball.x;
    ball.vx = Math.abs(ball.vx);
    ball.spin *= -0.5;
    g.events.push({ type: "wall", x: 0, y: ball.y });
  } else if (ball.x > W - BALL_R) {
    ball.x = 2 * (W - BALL_R) - ball.x;
    ball.vx = -Math.abs(ball.vx);
    ball.spin *= -0.5;
    g.events.push({ type: "wall", x: W, y: ball.y });
  }
  // Paddles: a swept test against the face the ball is heading for.
  for (const side of [0, 1] as const) {
    const towardIt = side === 0 ? ball.vy > 0 : ball.vy < 0;
    if (!towardIt) continue;
    const face = paddleY(g, side) + (side === 0 ? -1 : 1) * (PADDLE_T / 2 + BALL_R);
    const crossed = side === 0 ? py <= face && ball.y >= face : py >= face && ball.y <= face;
    if (!crossed) continue;
    const f = (face - py) / (ball.y - py || 1e-9);
    const xc = px + (ball.x - px) * f;
    const p = g.paddles[side];
    if (Math.abs(xc - p.x) <= PADDLE_W / 2 + BALL_R * 0.9) {
      ball.y = face;
      ball.x = xc;
      hit(g, side, xc);
    }
  }
  if (ball.y > g.H + BALL_R * 3) point(g, 1);
  else if (ball.y < -BALL_R * 3) point(g, 0);
}

/** Advance the match by `dt` seconds, in fixed slices. */
export function step(g: Game, dt: number) {
  let left = Math.min(dt, 0.25);
  while (left > 1e-9) {
    const s = Math.min(STEP, left);
    tick(g, s);
    left -= s;
  }
}

/** Hand a side to the computer, or take it back (null). */
export function setCpu(g: Game, side: Side, level: Level | null) {
  g.cpu[side] = brain(level);
}
