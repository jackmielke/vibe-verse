/**
 * Boomtown's bots: the practice crowd that fills a round to six.
 *
 * Pure, so `src/test/boomtown.test.ts` can run a whole round of them in node.
 * Exactly one device steps them (the round's host) and broadcasts where they
 * are and what they fired; everybody else just draws them.
 *
 * A bot walks between corners of the town, and when it can see somebody it
 * keeps about a dozen metres away, sidesteps, and fires short bursts that get
 * steadier the longer it has been looking. It is meant to be beatable.
 */
import {
  BALLOON, EYE_HEIGHT, GRAVITY, MARKER, MAX_HP, REGEN_MS, RESPAWN_MS, RUN_SPEED, SPAWN_SHIELD_MS,
  hash, lineOfSight, pickSpawn, solve, standHeight, type BallKind, type Body,
} from "./rules";

export const BOT_NAMES = ["Dot", "Buzz", "Cookie", "Skip", "Lulu", "Hank", "Peggy", "Duke", "Midge", "Sonny", "Bev", "Rusty"];

/** Corners of the town a bot walks between when nobody is in sight. */
export const WAYPOINTS: Array<{ x: number; z: number }> = [
  { x: -24, z: 0 }, { x: -12, z: 0 }, { x: -4.6, z: -6.4 }, { x: 4.6, z: -6.4 }, { x: 12, z: 0 }, { x: 24, z: 0 },
  { x: 0, z: -12 }, { x: 0, z: 9 }, { x: -4.6, z: 6.4 }, { x: 4.6, z: 6.4 },
  { x: -15, z: -4 }, { x: 14, z: -5 }, { x: -12, z: 8 }, { x: 14, z: 9 }, { x: 5, z: 18 }, { x: -6, z: 20 },
  { x: -7, z: -19 }, { x: 9.5, z: -9.5 }, { x: -27, z: -14 }, { x: 28, z: -6 }, { x: 28, z: 10 }, { x: -28, z: 9 },
  { x: 9, z: 20 }, { x: -9, z: -8 },
];

export interface BotShot { from: string; kind: BallKind; x: number; y: number; z: number; dx: number; dy: number; dz: number }

export interface Bot {
  id: string;
  name: string;
  char: string;
  x: number; y: number; z: number; vy: number;
  yaw: number;
  vx: number; vz: number;
  hp: number;
  alive: boolean;
  /** ms epoch */
  respawnAt: number;
  shieldUntil: number;
  lastHitAt: number;
  target: string | null;
  /** Seconds spent looking at the current target; aim steadies with it. */
  sighted: number;
  nextShot: number;
  burst: number;
  balloonReady: number;
  strafe: number;
  strafeFor: number;
  way: number;
  stuck: number;
}

export function makeBot(id: string, index: number, chars: string[], now: number): Bot {
  const h = hash(id);
  const sp = pickSpawn([], h);
  return {
    id,
    name: BOT_NAMES[index % BOT_NAMES.length],
    char: chars.length ? chars[h % chars.length] : "",
    x: sp.x, y: 0, z: sp.z, vy: 0, yaw: sp.yaw, vx: 0, vz: 0,
    hp: MAX_HP, alive: true, respawnAt: 0, shieldUntil: now + SPAWN_SHIELD_MS, lastHitAt: 0,
    target: null, sighted: 0, nextShot: 0, burst: 0, balloonReady: 3,
    strafe: h & 1 ? 1 : -1, strafeFor: 1, way: h % WAYPOINTS.length, stuck: 0,
  };
}

export function botBody(b: Bot): Body {
  return { id: b.id, x: b.x, y: b.y, z: b.z, alive: b.alive };
}

/** Paint landed on a bot. Returns true if that splatted it. */
export function hitBot(b: Bot, damage: number, now: number): boolean {
  if (!b.alive || now < b.shieldUntil) return false;
  b.hp -= damage;
  b.lastHitAt = now;
  if (b.hp > 0) return false;
  b.hp = 0;
  b.alive = false;
  b.respawnAt = now + RESPAWN_MS;
  return true;
}

export interface BotWorld {
  now: number;
  /** Everybody it may shoot at (people and other bots), itself included is fine. */
  bodies: Body[];
  playing: boolean;
  rand(): number;
}

/** Step one bot. Returns anything it fired. */
export function stepBot(b: Bot, dt: number, w: BotWorld): BotShot[] {
  const shots: BotShot[] = [];
  if (!b.alive) {
    if (w.now >= b.respawnAt) {
      const sp = pickSpawn(w.bodies.filter((o) => o.id !== b.id && o.alive), hash(b.id) ^ Math.floor(w.now / 1000));
      b.x = sp.x; b.z = sp.z; b.y = 0; b.vy = 0; b.yaw = sp.yaw;
      b.hp = MAX_HP; b.alive = true; b.shieldUntil = w.now + SPAWN_SHIELD_MS; b.target = null; b.sighted = 0;
    }
    return shots;
  }
  if (b.hp < MAX_HP && w.now - b.lastHitAt > REGEN_MS) b.hp = MAX_HP;

  // Who can it see?
  let best: Body | null = null;
  let bestD = 34;
  if (w.playing) {
    for (const o of w.bodies) {
      if (o.id === b.id || !o.alive) continue;
      const d = Math.hypot(o.x - b.x, o.z - b.z);
      if (d >= bestD) continue;
      // Sticking with the current target is cheaper than switching.
      const bias = o.id === b.target ? 4 : 0;
      if (d - bias < bestD && lineOfSight(b.x, b.y + EYE_HEIGHT, b.z, o.x, o.y + 1.1, o.z)) { best = o; bestD = d - bias; }
    }
  }
  if (!best || best.id !== b.target) { b.target = best?.id ?? null; b.sighted = 0; }

  let wantX = 0, wantZ = 0;
  if (best) {
    b.sighted += dt;
    const dx = best.x - b.x, dz = best.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    b.yaw = Math.atan2(dx, dz);
    // Keep a dozen metres, and sidestep.
    const close = d < 9 ? -1 : d > 15 ? 1 : 0;
    b.strafeFor -= dt;
    if (b.strafeFor <= 0) { b.strafe = w.rand() < 0.5 ? -1 : 1; b.strafeFor = 0.6 + w.rand() * 1.2; }
    wantX = (dx / d) * close + (-dz / d) * b.strafe * 0.9;
    wantZ = (dz / d) * close + (dx / d) * b.strafe * 0.9;

    // Fire: a reaction delay, then bursts of three.
    b.nextShot -= dt;
    if (b.sighted > 0.6 && b.nextShot <= 0) {
      const steady = Math.min(1, b.sighted / 3);
      const err = (0.11 - steady * 0.07) * (0.6 + d / 25);
      const ty = best.y + 1.0 + (w.rand() - 0.5) * 0.6;
      const ex = best.x + (w.rand() - 0.5) * err * d;
      const ez = best.z + (w.rand() - 0.5) * err * d;
      const ox = b.x + Math.sin(b.yaw) * 0.5, oz = b.z + Math.cos(b.yaw) * 0.5, oy = b.y + 1.3;
      const flat = Math.hypot(ex - ox, ez - oz);
      // Allow for the drop: aim a little high over distance.
      const lift = (MARKER.gravity * (flat / MARKER.speed) ** 2) / 2;
      shots.push({ from: b.id, kind: "m", x: ox, y: oy, z: oz, dx: ex - ox, dy: ty - oy + lift, dz: ez - oz });
      b.burst++;
      if (b.burst >= 3) { b.burst = 0; b.nextShot = 0.75 + w.rand() * 0.75; } else b.nextShot = MARKER.every * 1.2;
    }
    // Now and then a water balloon at mid range.
    b.balloonReady -= dt;
    if (b.balloonReady <= 0 && d > 7 && d < 17 && w.rand() < dt * 0.6) {
      b.balloonReady = BALLOON.cooldown * 1.6;
      const ox = b.x, oz = b.z, oy = b.y + 1.6;
      // A lob: 35 to 45 degrees up, sized for the distance.
      const vh = Math.sqrt((BALLOON.gravity * d) / Math.sin(2 * 0.7));
      const s = Math.min(1, vh / BALLOON.speed);
      shots.push({ from: b.id, kind: "b", x: ox, y: oy, z: oz, dx: (dx / d) * Math.cos(0.7) * s, dy: Math.sin(0.7) * s, dz: (dz / d) * Math.cos(0.7) * s });
    }
  } else {
    // Wander between corners.
    const wp = WAYPOINTS[b.way];
    const dx = wp.x - b.x, dz = wp.z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.5 || b.stuck > 1.2) {
      b.way = Math.floor(w.rand() * WAYPOINTS.length);
      b.stuck = 0;
    } else {
      wantX = dx / d; wantZ = dz / d;
      b.yaw = Math.atan2(dx, dz);
    }
  }

  const l = Math.hypot(wantX, wantZ);
  const speed = RUN_SPEED * (best ? 0.62 : 0.8);
  const vx = l > 0 ? (wantX / l) * speed : 0;
  const vz = l > 0 ? (wantZ / l) * speed : 0;
  b.vx += (vx - b.vx) * Math.min(1, dt * 8);
  b.vz += (vz - b.vz) * Math.min(1, dt * 8);
  const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
  const p = solve(nx, nz, b.y);
  const moved = Math.hypot(p.x - b.x, p.z - b.z);
  if (l > 0 && moved < speed * dt * 0.3) {
    b.stuck += dt;
    // Hop when blocked by something low; often that is all it takes.
    if (b.vy === 0 && b.stuck > 0.3) b.vy = 6.6;
  } else b.stuck = Math.max(0, b.stuck - dt);
  b.x = p.x; b.z = p.z;
  // Gravity and floors.
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  const floor = standHeight(b.x, b.z, b.y);
  if (b.y <= floor) { b.y = floor; b.vy = 0; }
  return shots;
}
