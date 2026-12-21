/**
 * Gladiator bouts in the Colosseum (Kai, Dec 20 2026: "you can watch or
 * join, chariots, spears, swords"). Pure: two fighters on the sand, each with
 * a sword and shield or a spear, stepped by `stepFighter` and judged by
 * `swingLands`. `botInput` is the opponent and the exhibition's both sides,
 * and what `src/test/cityArena.test.ts` lets fight to a finish.
 *
 * Coordinates are the Colosseum's own (x along the long axis), on the sand
 * at the east end, clear of the spina.
 */

export type Weapon = "sword" | "spear";

export const RING = { x: 21, z: 0, r: 6.5 } as const;

export interface WeaponSpec {
  /** How far the point reaches from the body's centre, metres. */
  reach: number;
  /** Half the angle in front that a strike covers, radians. */
  arc: number;
  windup: number;
  strike: number;
  recover: number;
  dmg: number;
  speed: number;
  /** A shield: blocking is possible. */
  shield: boolean;
}

export const WEAPONS: Record<Weapon, WeaponSpec> = {
  sword: { reach: 1.9, arc: 1.0, windup: 0.2, strike: 0.14, recover: 0.36, dmg: 14, speed: 4.2, shield: true },
  spear: { reach: 3.0, arc: 0.5, windup: 0.3, strike: 0.16, recover: 0.5, dmg: 20, speed: 4.0, shield: false },
};

export const HP = 100;
/** A blocked hit does this share of its damage. A spear has no shield but parries with its shaft, worse. */
export const BLOCK_KEEP = { sword: 0.15, spear: 0.5 } as const;
export const BLOCK_SLOW = 0.45;
export const STAGGER = 0.35;
export const BOUT_PAY = { win: 20, lose: 4 } as const;

export interface Fighter {
  x: number;
  z: number;
  /** Heading: the way the body faces, radians (0 = +z). */
  yaw: number;
  hp: number;
  weapon: Weapon;
  /** "idle" | "windup" | "strike" | "recover"; `at` counts seconds in it. */
  act: "idle" | "windup" | "strike" | "recover";
  at: number;
  /** This strike already landed (one hit per swing). */
  hit: boolean;
  blocking: boolean;
  stagger: number;
  /** Walk cycle, for drawing. */
  stride: number;
}

export interface FighterInput {
  /** Toward the foe (+1) or away (-1). */
  fwd: number;
  /** Circle round the foe: +1 to its left (counter-clockwise), -1 the other way. */
  side: number;
  attack: boolean;
  block: boolean;
}

export function newFighter(weapon: Weapon, side: -1 | 1): Fighter {
  return { x: RING.x + side * 3.2, z: RING.z, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, hp: HP, weapon, act: "idle", at: 0, hit: false, blocking: false, stagger: 0, stride: 0 };
}

/** Facing from a to b. */
export function yawTo(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bx - ax, bz - az);
}

function wrap(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Move, turn to face the foe, advance the swing. Returns true on the frame a strike begins. */
export function stepFighter(f: Fighter, foe: Fighter, inp: FighterInput, dt: number): boolean {
  const w = WEAPONS[f.weapon];
  if (f.hp <= 0) return false;
  f.stagger = Math.max(0, f.stagger - dt);
  // Always square up to the foe (a lock-on, so steering is easy on a phone).
  const want = yawTo(f.x, f.z, foe.x, foe.z);
  f.yaw += wrap(want - f.yaw) * Math.min(1, dt * 10);
  f.blocking = inp.block && f.act === "idle" && f.stagger <= 0;
  // Movement in the foe's frame.
  const hx = Math.sin(f.yaw);
  const hz = Math.cos(f.yaw);
  const busy = f.act !== "idle" || f.stagger > 0;
  const sp = w.speed * (f.blocking ? BLOCK_SLOW : busy ? 0.25 : 1);
  let mx = hx * inp.fwd + hz * inp.side;
  let mz = hz * inp.fwd - hx * inp.side;
  const m = Math.hypot(mx, mz);
  if (m > 1) { mx /= m; mz /= m; }
  f.x += mx * sp * dt;
  f.z += mz * sp * dt;
  f.stride += Math.hypot(mx, mz) * sp * dt;
  // Keep apart from the foe, and inside the ring.
  const dx = f.x - foe.x;
  const dz = f.z - foe.z;
  const d = Math.hypot(dx, dz);
  if (d < 1.1 && d > 1e-6) {
    f.x = foe.x + (dx / d) * 1.1;
    f.z = foe.z + (dz / d) * 1.1;
  }
  const rx = f.x - RING.x;
  const rz = f.z - RING.z;
  const rr = Math.hypot(rx, rz);
  if (rr > RING.r) {
    f.x = RING.x + (rx / rr) * RING.r;
    f.z = RING.z + (rz / rr) * RING.r;
  }
  // The swing.
  let began = false;
  f.at += dt;
  if (f.act === "idle") {
    if (inp.attack && f.stagger <= 0) {
      f.act = "windup";
      f.at = 0;
      f.hit = false;
      began = true;
    }
  } else if (f.act === "windup" && f.at >= w.windup) {
    f.act = "strike";
    f.at = 0;
  } else if (f.act === "strike" && f.at >= w.strike) {
    f.act = "recover";
    f.at = 0;
  } else if (f.act === "recover" && f.at >= w.recover) {
    f.act = "idle";
    f.at = 0;
  }
  return began;
}

/** Does a's strike reach b this frame? (In range, b inside a's arc.) */
export function inReach(a: Fighter, b: Fighter): boolean {
  const w = WEAPONS[a.weapon];
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d > w.reach + 0.45) return false;
  const off = Math.abs(wrap(yawTo(a.x, a.z, b.x, b.z) - a.yaw));
  return off <= w.arc;
}

/** Resolve a's strike against b. Returns the damage done (0 if nothing landed). */
export function swingLands(a: Fighter, b: Fighter): { dmg: number; blocked: boolean } | null {
  if (a.act !== "strike" || a.hit || b.hp <= 0) return null;
  if (!inReach(a, b)) return null;
  a.hit = true;
  const w = WEAPONS[a.weapon];
  // A block only counts facing the blow.
  const facing = Math.abs(wrap(yawTo(b.x, b.z, a.x, a.z) - b.yaw)) < 1.2;
  const blocked = b.blocking && facing;
  // A spear's point finds the shield's edge more often than a sword's edge does.
  const keep = blocked ? BLOCK_KEEP[b.weapon] * (a.weapon === "spear" ? 2 : 1) : 1;
  const dmg = Math.round(w.dmg * keep);
  b.hp = Math.max(0, b.hp - dmg);
  if (a.weapon === "spear") {
    // The spear's length shoves you back out of reach, blocked or not.
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    b.x += ((b.x - a.x) / d) * 1.3;
    b.z += ((b.z - a.z) / d) * 1.3;
  }
  if (!blocked) {
    b.stagger = STAGGER;
    // Interrupt a windup: the hit lands first.
    if (b.act === "windup") { b.act = "recover"; b.at = 0; }
  } else {
    a.stagger = STAGGER * 0.6; // bounced off the shield
  }
  return { dmg, blocked };
}

/**
 * The opponent. A spear keeps its distance and pokes at the edge of its
 * reach; a sword closes in, circles and raises the shield when a strike is
 * coming. `seed` varies the rhythm so two bots do not mirror each other.
 */
export function botInput(f: Fighter, foe: Fighter, t: number, skill: number, seed = 0): FighterInput {
  const w = WEAPONS[f.weapon];
  const fw = WEAPONS[foe.weapon];
  const d = Math.hypot(foe.x - f.x, foe.z - f.z);
  const ideal = f.weapon === "spear" ? w.reach - 0.3 : w.reach - 0.6;
  const threat = (foe.act === "windup" || foe.act === "strike") && d < fw.reach + 0.8;
  const wave = Math.sin(t * (0.9 + seed * 0.37) + seed * 2.1);
  let fwd = Math.max(-1, Math.min(1, (d - ideal) * 1.4));
  // A spear backs off from a sword that gets inside.
  if (f.weapon === "spear" && foe.weapon === "sword" && d < fw.reach + 0.3) fwd = -1;
  const side = wave > 0.2 ? 1 : wave < -0.2 ? -1 : 0;
  const block = w.shield && threat && skill > 0.3 && Math.sin(t * 7.3 + seed) < skill * 0.8 - 0.3;
  const ready = f.act === "idle" && f.stagger <= 0;
  const inRange = d <= w.reach + 0.2;
  const nerve = Math.sin(t * 2.7 + seed * 5.3) > 0.55 - skill * 0.6;
  const attack = ready && inRange && !block && nerve;
  return { fwd, side, attack, block };
}

/** Step a whole bout one tick. Returns hits that landed (for sound and HUD). */
export function stepBout(a: Fighter, b: Fighter, ia: FighterInput, ib: FighterInput, dt: number): { by: 0 | 1; dmg: number; blocked: boolean }[] {
  stepFighter(a, b, ia, dt);
  stepFighter(b, a, ib, dt);
  const out: { by: 0 | 1; dmg: number; blocked: boolean }[] = [];
  const h1 = swingLands(a, b);
  if (h1) out.push({ by: 0, ...h1 });
  const h2 = swingLands(b, a);
  if (h2) out.push({ by: 1, ...h2 });
  return out;
}
