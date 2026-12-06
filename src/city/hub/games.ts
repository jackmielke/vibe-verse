/**
 * Dude Heaven's games, as plain state machines: the gym's sets, the rooftop
 * shootout, ping pong, and the VR orb run. No three.js, no DOM, no clock of
 * their own (every step is handed `dt`), so they run the same in a test, in
 * SwiftShader at one frame a second, and on a phone at sixty.
 *
 * `index.ts` draws what these say and feeds them the button.
 */

/* ------------------------------------------------------------------ */
/* Small deterministic RNG                                             */
/* ------------------------------------------------------------------ */

export function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* The gym                                                             */
/* ------------------------------------------------------------------ */

export const SET_REPS = 10;
/** Seconds a rep takes to move, up and back. */
export const REP_TIME = 0.75;

export interface Workout {
  lift: "squat" | "press" | "curl" | "run";
  /** The power needle, 0..1, swinging. Press when it is in the zone. */
  needle: number;
  /** Centre and half width of the green zone. */
  zone: { c: number; half: number };
  reps: number;
  clean: number;
  /** 0..1 through the current rep's motion; -1 when resting. */
  motion: number;
  /** Last press: how it went, and how long ago. */
  last: { kind: "clean" | "grind" | "miss"; ago: number } | null;
  done: boolean;
  /** Treadmill: metres run and current speed (m/s). */
  dist: number;
  speed: number;
  /** Treadmill target. */
  goal: number;
  elapsed: number;
}

export const SPRINT_M = 200;

export function newWorkout(lift: Workout["lift"]): Workout {
  return { lift, needle: 0, zone: { c: 0.62, half: 0.13 }, reps: 0, clean: 0, motion: -1, last: null, done: false, dist: 0, speed: 0, goal: SPRINT_M, elapsed: 0 };
}

/** How fast the needle swings: faster as the set wears on. */
export const needleSpeed = (reps: number) => 0.55 + reps * 0.06;

/** The needle's position at time t for a given speed: a triangle wave, 0..1..0. */
export const needleAt = (t: number, speed: number) => {
  const p = (t * speed) % 2;
  return p < 1 ? p : 2 - p;
};

export function stepWorkout(w: Workout, dt: number): void {
  if (w.done) return;
  w.elapsed += dt;
  if (w.last) w.last.ago += dt;
  if (w.lift === "run") {
    // The belt drags you down to a walk unless you keep tapping.
    w.speed = Math.max(0, w.speed - dt * 1.6);
    w.dist += w.speed * dt;
    w.motion = (w.motion < 0 ? 0 : w.motion + dt * (0.6 + w.speed * 0.32)) % 1;
    if (w.dist >= w.goal) { w.dist = w.goal; w.done = true; }
    return;
  }
  w.needle = needleAt(w.elapsed, needleSpeed(w.reps));
  if (w.motion >= 0) {
    const dur = w.last?.kind === "grind" ? REP_TIME * 1.9 : REP_TIME;
    w.motion += dt / dur;
    if (w.motion >= 1) {
      w.motion = -1;
      if (w.reps >= SET_REPS) w.done = true;
    }
  }
}

/** The button. Returns what the press was, or null if it did nothing (mid-rep). */
export function pressWorkout(w: Workout): "clean" | "grind" | "miss" | "step" | null {
  if (w.done) return null;
  if (w.lift === "run") {
    w.speed = Math.min(9.5, w.speed + 1.15);
    return "step";
  }
  if (w.motion >= 0) return null;
  const off = Math.abs(w.needle - w.zone.c);
  let kind: "clean" | "grind" | "miss";
  if (off <= w.zone.half) kind = "clean";
  else if (off <= w.zone.half * 2.2) kind = "grind";
  else kind = "miss";
  w.last = { kind, ago: 0 };
  if (kind === "miss") return kind;
  w.reps++;
  if (kind === "clean") w.clean++;
  w.motion = 0;
  // The zone moves and tightens a little every rep.
  w.zone = { c: 0.35 + ((w.reps * 0.37) % 0.45), half: Math.max(0.07, 0.13 - w.reps * 0.005) };
  return kind;
}

/** The lift's motion, 0..1..0 over a rep (0 at rest). */
export const repCurve = (motion: number) => (motion < 0 ? 0 : Math.sin(Math.PI * Math.min(1, motion)));

/** How much a finished set pumps you up (0..1 added). */
export const setPump = (w: Workout) => (w.lift === "run" ? 0.25 : 0.15 + 0.25 * (w.clean / SET_REPS));

/** Pump wears off over about three minutes. */
export const PUMP_DECAY = 1 / 180;

/** Coins for a finished set. */
export function workoutCoins(w: Workout): number {
  if (!w.done) return 0;
  if (w.lift === "run") return w.elapsed < 40 ? 6 : w.elapsed < 60 ? 4 : 2;
  return 2 + Math.round((w.clean / SET_REPS) * 4);
}

/* ------------------------------------------------------------------ */
/* The shootout                                                        */
/* ------------------------------------------------------------------ */

export const POWER_RISE = 1.15; // seconds from 0 to full
export const SHOT_FLIGHT = 1.05;

export interface ShotResult {
  kind: "swish" | "rim-in" | "short" | "long" | "rim-out";
  made: boolean;
}

/** The sweet spot moves a little with distance: further spots want more power. */
export const idealPower = (spot: number) => 0.66 + (spot === 0 || spot === 4 ? -0.03 : spot === 2 ? 0.04 : 0);
export const SWEET = 0.075;

/** Charge meter at time t of holding: rises to 1, then falls back (no camping at full). */
export const chargeAt = (t: number) => {
  const p = (t / POWER_RISE) % 2;
  return p < 1 ? p : 2 - p;
};

export function judgeShot(power: number, spot: number, roll: number): ShotResult {
  const d = power - idealPower(spot);
  const a = Math.abs(d);
  if (a <= SWEET * 0.45) return { kind: "swish", made: true };
  if (a <= SWEET) return roll < 0.78 ? { kind: "rim-in", made: true } : { kind: "rim-out", made: false };
  if (a <= SWEET * 1.5) return roll < 0.22 ? { kind: "rim-in", made: true } : { kind: "rim-out", made: false };
  return { kind: d < 0 ? "short" : "long", made: false };
}

export interface Shootout {
  spot: number;
  ball: number;
  score: number;
  made: number;
  shots: number;
  clock: number;
  /** Seconds the button has been held, or -1. */
  charging: number;
  /** A ball in the air: its result and how far through its flight. */
  flight: { res: ShotResult; t: number; power: number; money: boolean; from: number } | null;
  done: boolean;
  streak: number;
}

export function newShootout(seconds: number): Shootout {
  return { spot: 0, ball: 0, score: 0, made: 0, shots: 0, clock: seconds, charging: -1, flight: null, done: false, streak: 0 };
}

/** The last ball at each spot is the money ball: two points. */
export const isMoneyBall = (ball: number, perSpot: number) => ball === perSpot - 1;

export function stepShootout(s: Shootout, dt: number, perSpot: number, spots: number): ShotResult | null {
  if (s.done) return null;
  s.clock = Math.max(0, s.clock - dt);
  if (s.charging >= 0) s.charging += dt;
  let landed: ShotResult | null = null;
  if (s.flight) {
    s.flight.t += dt / SHOT_FLIGHT;
    if (s.flight.t >= 1) {
      const f = s.flight;
      s.flight = null;
      landed = f.res;
      if (f.res.made) {
        s.made++;
        s.streak++;
        s.score += f.money ? 2 : 1;
      } else s.streak = 0;
      s.ball++;
      if (s.ball >= perSpot) {
        s.ball = 0;
        s.spot++;
        if (s.spot >= spots) s.done = true;
      }
    }
  }
  if (s.clock <= 0 && !s.flight) s.done = true;
  return landed;
}

export function startCharge(s: Shootout): boolean {
  if (s.done || s.flight || s.charging >= 0) return false;
  s.charging = 0;
  return true;
}

export function releaseShot(s: Shootout, roll: number, perSpot: number): ShotResult | null {
  if (s.charging < 0 || s.done) return null;
  const power = chargeAt(s.charging);
  s.charging = -1;
  const res = judgeShot(power, s.spot, roll);
  s.flight = { res, t: 0, power, money: isMoneyBall(s.ball, perSpot), from: s.spot };
  s.shots++;
  return res;
}

export const shootoutCoins = (s: Shootout) => (s.done ? Math.min(20, s.score) : 0);

/**
 * Where the ball is, `t` 0..1 through its flight, from `a` (the hands) to the
 * rim `b`: a lob whose apex is `arc` metres over the higher end. Misses end
 * short of or past the rim, and a rim-out kicks off sideways.
 */
export function ballPath(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  res: ShotResult,
  t: number,
  out: { x: number; y: number; z: number },
): void {
  const arc = 2.1;
  // Where the ball "aims" for the lob.
  let k = 1;
  if (res.kind === "short") k = 0.86;
  if (res.kind === "long") k = 1.12;
  const tx = a.x + (b.x - a.x) * k, tz = a.z + (b.z - a.z) * k;
  const fly = Math.min(1, t / 0.78);
  const top = Math.max(a.y, b.y) + arc;
  // A quadratic Bezier through the apex.
  const mx = (a.x + tx) / 2, mz = (a.z + tz) / 2, my = 2 * top - (a.y + b.y) / 2;
  const u = fly, iu = 1 - u;
  out.x = iu * iu * a.x + 2 * iu * u * mx + u * u * tx;
  out.z = iu * iu * a.z + 2 * iu * u * mz + u * u * tz;
  out.y = iu * iu * a.y + 2 * iu * u * my + u * u * b.y;
  if (t <= 0.78) return;
  // After the rim: through the net, or off it.
  const after = (t - 0.78) / 0.22;
  if (res.made) {
    out.x = tx; out.z = tz;
    out.y = b.y - after * 2.2;
  } else {
    const side = res.kind === "rim-out" ? 1 : 0.4;
    const dx = (b.x - a.x), dz = (b.z - a.z);
    const len = Math.hypot(dx, dz) || 1;
    out.x = tx + (-dz / len) * side * after * 1.4 + (dx / len) * (res.kind === "long" ? 0.8 : -0.5) * after;
    out.z = tz + (dx / len) * side * after * 1.4 + (dz / len) * (res.kind === "long" ? 0.8 : -0.5) * after;
    out.y = b.y + Math.sin(after * Math.PI) * 0.8 - after * 2.6;
  }
}

/* ------------------------------------------------------------------ */
/* Ping pong                                                           */
/* ------------------------------------------------------------------ */

export const PONG_TO = 7;

export interface Pong {
  you: number;
  them: number;
  /** Which way the ball is flying: "you" means toward you (your swing is due). */
  toward: "you" | "them";
  /** 0..1 through the current crossing. */
  t: number;
  /** Seconds a crossing takes (shrinks as the rally goes on). */
  leg: number;
  rally: number;
  /** Lateral offsets (metres across the table) at the start and end of the crossing. */
  z0: number;
  z1: number;
  /** Your swing, seconds since you pressed, or -1. */
  swing: number;
  /** Their swing, ditto. */
  theirSwing: number;
  /** Between points: seconds until the next serve. */
  pause: number;
  /** What the last point was, for the HUD. */
  call: string;
  done: boolean;
  /** You missed or they did, this crossing (the ball flies on past). */
  dead: boolean;
  server: "you" | "them";
  smash: boolean;
}

/** How early or late a swing can be and still hit, seconds. Tighter in long rallies. */
export const pongWindow = (rally: number) => Math.max(0.12, 0.24 - rally * 0.01);
export const pongLeg = (rally: number) => Math.max(0.62, 1.05 - rally * 0.035);

export function newPong(): Pong {
  return { you: 0, them: 0, toward: "them", t: 0, leg: pongLeg(0), rally: 0, z0: 0, z1: 0, swing: -1, theirSwing: -1, pause: 1.4, call: "You serve", done: false, dead: false, server: "you", smash: false };
}

/**
 * Advance. `roll` is a fresh random number each call. Returns an event for
 * the sounds: a paddle hit, a bounce on the table, or a point.
 */
export function stepPong(p: Pong, dt: number, roll: () => number): Array<"hit-you" | "hit-them" | "bounce" | "point-you" | "point-them"> {
  const ev: Array<"hit-you" | "hit-them" | "bounce" | "point-you" | "point-them"> = [];
  if (p.done) return ev;
  if (p.swing >= 0) p.swing += dt;
  if (p.theirSwing >= 0) p.theirSwing += dt;
  if (p.swing > 0.5) p.swing = -1;
  if (p.theirSwing > 0.5) p.theirSwing = -1;
  if (p.pause > 0) {
    p.pause -= dt;
    if (p.pause <= 0) {
      // Serve: from the server's end toward the other.
      p.toward = p.server === "you" ? "them" : "you";
      p.t = 0;
      p.rally = 0;
      p.leg = pongLeg(0);
      p.z0 = 0;
      p.z1 = (roll() - 0.5) * 0.9;
      p.dead = false;
      p.smash = false;
      if (p.server === "you") { p.swing = 0; ev.push("hit-you"); } else { p.theirSwing = 0; ev.push("hit-them"); }
    }
    return ev;
  }
  const before = p.t;
  p.t += dt / p.leg;
  if (before < 0.62 && p.t >= 0.62) ev.push("bounce");
  const win = pongWindow(p.rally) / p.leg;
  if (p.toward === "them") {
    // Their return happens at t = 1 unless they miss.
    if (!p.dead && p.t >= 1) {
      const missChance = 0.05 + p.rally * 0.022 + (p.smash ? 0.42 : 0);
      if (roll() < missChance) {
        p.dead = true;
      } else {
        p.theirSwing = 0;
        ev.push("hit-them");
        crossing(p, "you", roll);
      }
    }
    if (p.dead && p.t >= 1.35) point(p, "you", ev, "They missed it");
  } else {
    // Yours: a press within the window around t = 1 hits it (see `swingPong`).
    if (!p.dead && p.t >= 1 + win) {
      p.dead = true;
    }
    if (p.dead && p.t >= 1.35) point(p, "them", ev, "Too slow");
  }
  return ev;
}

function crossing(p: Pong, toward: "you" | "them", roll: () => number) {
  p.toward = toward;
  p.t = 0;
  p.rally++;
  p.leg = pongLeg(p.rally) * (p.smash && toward === "them" ? 0.7 : 1);
  p.z0 = p.z1;
  p.z1 = (roll() - 0.5) * 1.0;
}

function point(p: Pong, who: "you" | "them", ev: string[], call: string) {
  if (who === "you") p.you++; else p.them++;
  ev.push(who === "you" ? "point-you" : "point-them");
  p.call = who === "you" ? (p.smash ? "Smash! Your point" : `${call}. Your point`) : `${call}. Their point`;
  p.pause = 1.6;
  p.dead = false;
  p.smash = false;
  // Serve changes every two points, like the real thing.
  if ((p.you + p.them) % 2 === 0) p.server = p.server === "you" ? "them" : "you";
  if ((p.you >= PONG_TO || p.them >= PONG_TO) && Math.abs(p.you - p.them) >= 2) {
    p.done = true;
    p.call = p.you > p.them ? "You win!" : "They win this one";
  }
}

/** You press the button. Returns how the swing went. */
export function swingPong(p: Pong, roll: () => number): "hit" | "smash" | "whiff" | null {
  if (p.done || p.pause > 0) return null;
  if (p.swing >= 0) return null;
  p.swing = 0;
  if (p.toward !== "you" || p.dead) return "whiff";
  const win = pongWindow(p.rally) / p.leg;
  const off = p.t - 1;
  if (Math.abs(off) > win) {
    if (off < -win && p.t > 0.5) return "whiff";
    return "whiff";
  }
  const q = 1 - Math.abs(off) / win;
  p.smash = q > 0.78;
  crossing(p, "them", roll);
  return p.smash ? "smash" : "hit";
}

export const pongCoins = (p: Pong) => (p.done ? (p.you > p.them ? 12 : 3) : 0);

/**
 * Where the ball is over the table for a crossing, in table space: x along
 * the table from your end (-L/2) to theirs (+L/2), y over the floor.
 * The ball leaves a paddle, bounces once at 62% of the way, rises to the other.
 */
export function pongBall(p: Pong, L: number, top: number, out: { x: number; y: number; z: number }): void {
  const from = p.toward === "them" ? -L / 2 - 0.25 : L / 2 + 0.25;
  const to = -from;
  const t = Math.min(1.4, Math.max(0, p.t));
  out.x = from + (to - from) * t;
  out.z = p.z0 + (p.z1 - p.z0) * Math.min(1, t);
  const hand = top + 0.22;
  if (t < 0.62) {
    const u = t / 0.62;
    out.y = hand + (top - hand) * u + Math.sin(u * Math.PI) * 0.32;
  } else {
    const u = (t - 0.62) / 0.38;
    out.y = top + (hand - top) * Math.min(1, u) + Math.sin(Math.min(1, u) * Math.PI) * 0.28;
    if (t > 1) out.y = hand - (t - 1) * 2.4;
  }
}

/* ------------------------------------------------------------------ */
/* VR: the orb run                                                     */
/* ------------------------------------------------------------------ */

export interface Orb { x: number; y: number; z: number; gold: boolean; age: number }
export interface Drone { x: number; z: number; vx: number; vz: number; stun: number }

export interface OrbRun {
  clock: number;
  score: number;
  orbs: Orb[];
  drones: Drone[];
  /** Haptic pulse 0..1, decays: the suit buzzing. */
  buzz: number;
  hits: number;
  collected: number;
  done: boolean;
}

export const ORBS_LIVE = 7;
export const ORB_REACH = 1.25;
export const DRONE_REACH = 1.0;

export function newOrbRun(seconds: number, half: number, roll: () => number): OrbRun {
  const r: OrbRun = { clock: seconds, score: 0, orbs: [], drones: [], buzz: 0, hits: 0, collected: 0, done: false };
  for (let i = 0; i < ORBS_LIVE; i++) r.orbs.push(spawnOrb(half, roll));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    r.drones.push({ x: Math.cos(a) * half * 0.8, z: Math.sin(a) * half * 0.8, vx: 0, vz: 0, stun: 2 });
  }
  return r;
}

export function spawnOrb(half: number, roll: () => number): Orb {
  const rr = Math.sqrt(roll()) * (half - 2.5);
  const a = roll() * Math.PI * 2;
  return { x: Math.cos(a) * rr, z: Math.sin(a) * rr, y: 0.9 + roll() * 1.3, gold: roll() < 0.12, age: 0 };
}

/**
 * Advance the run. `p` is the player in arena space (feet). Returns the
 * events for sound and haptics.
 */
export function stepOrbRun(r: OrbRun, dt: number, p: { x: number; y: number; z: number }, half: number, roll: () => number): Array<"orb" | "gold" | "zap"> {
  const ev: Array<"orb" | "gold" | "zap"> = [];
  if (r.done) return ev;
  r.clock = Math.max(0, r.clock - dt);
  r.buzz = Math.max(0, r.buzz - dt * 2.5);
  for (let i = 0; i < r.orbs.length; i++) {
    const o = r.orbs[i];
    o.age += dt;
    const dy = (p.y + 1.0) - o.y;
    if (Math.hypot(o.x - p.x, o.z - p.z) < ORB_REACH && Math.abs(dy) < 1.6) {
      r.score += o.gold ? 5 : 1;
      r.collected++;
      r.buzz = Math.max(r.buzz, o.gold ? 0.8 : 0.35);
      ev.push(o.gold ? "gold" : "orb");
      r.orbs[i] = spawnOrb(half, roll);
    }
  }
  const t = 60 - r.clock;
  const speed = 2.2 + Math.min(2.4, t * 0.04);
  for (const d of r.drones) {
    if (d.stun > 0) { d.stun -= dt; continue; }
    const dx = p.x - d.x, dz = p.z - d.z;
    const len = Math.hypot(dx, dz) || 1;
    d.vx += ((dx / len) * speed - d.vx) * Math.min(1, dt * 1.6);
    d.vz += ((dz / len) * speed - d.vz) * Math.min(1, dt * 1.6);
    d.x = Math.max(-half + 1, Math.min(half - 1, d.x + d.vx * dt));
    d.z = Math.max(-half + 1, Math.min(half - 1, d.z + d.vz * dt));
    if (len < DRONE_REACH && p.y < 2.2) {
      r.score = Math.max(0, r.score - 3);
      r.hits++;
      r.buzz = 1;
      ev.push("zap");
      d.stun = 2.2;
      // Knocked back to a far corner so it has to come again.
      d.x = -Math.sign(p.x || 1) * (half - 2);
      d.z = -Math.sign(p.z || 1) * (half - 2);
      d.vx = d.vz = 0;
    }
  }
  if (r.clock <= 0) r.done = true;
  return ev;
}

export const orbCoins = (r: OrbRun) => (r.done ? Math.min(20, Math.floor(r.score / 2)) : 0);
