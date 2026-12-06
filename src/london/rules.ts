/**
 * Defend London: the rules, and nothing that draws.
 *
 * The Admiral's Frostwing (the penguins from the Snow War) raid London by
 * night with zeppelins, bombers and fighter escorts. Their bombs are giant
 * snowballs: a hit freezes a building solid and chills the city's spirit.
 * Shoot them down and the crew bail out under little umbrellas, because
 * nobody gets hurt in the Vibe Verse.
 *
 * Everything here is pure, so `src/test/defendLondon.test.ts` can check the
 * waves, the scoring and the upgrades without a renderer.
 */

export type RaiderKind = "zeppelin" | "bomber" | "fighter";

export interface RaiderStats {
  hp: number;
  /** Metres a second. */
  speed: number;
  /** Cruise altitude, metres. */
  alt: number;
  points: number;
  /** Seconds between bombs while over a target; 0 never bombs. */
  bombEvery: number;
  /** Hit radius for a shell, metres. */
  radius: number;
  /** Penguins who bail out when it goes down. */
  crew: number;
}

export const RAIDER: Record<RaiderKind, RaiderStats> = {
  zeppelin: { hp: 46, speed: 10, alt: 150, points: 400, bombEvery: 2.6, radius: 15, crew: 4 },
  bomber: { hp: 9, speed: 27, alt: 100, points: 140, bombEvery: 1.6, radius: 6, crew: 2 },
  fighter: { hp: 4, speed: 44, alt: 75, points: 90, bombEvery: 0, radius: 4, crew: 1 },
};

/** The city's spirit: every frozen building chills it. Zero and London is an ice rink. */
export const CITY_HP = 100;
/** Spirit lost to one snow bomb that lands on the city. */
export const BOMB_CHILL = 2;
/** Clear this many waves and London holds. After that it is endless. */
export const WAVES_TO_WIN = 5;
/** Damage one shell does. */
export const SHELL_DAMAGE = 1;
/** Damage from the plane's guns, per bullet. */
export const GUN_DAMAGE = 0.5;
/** Seconds between the end of one wave and the siren of the next. */
export const LULL = 6;

export interface WaveSpec {
  n: number;
  zeppelins: number;
  bombers: number;
  fighters: number;
  /** Bearing (radians) the raid comes from. */
  from: number;
  /** Seconds between arrivals within the wave. */
  spacing: number;
}

/** Deterministic random from a seed, so a wave is the same wave everywhere. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What wave `n` (from 1) sends. It grows gently, then keeps growing. */
export function waveSpec(n: number, seed = 1917): WaveSpec {
  const r = rng(seed * 31 + n * 977);
  const k = Math.max(1, n);
  return {
    n: k,
    zeppelins: k === 1 ? 0 : Math.min(4, Math.floor((k + 1) / 2)),
    bombers: Math.min(14, 2 + k * 2),
    fighters: k < 2 ? 0 : Math.min(10, (k - 1) * 2),
    from: r() * Math.PI * 2,
    spacing: Math.max(1.2, 3.4 - k * 0.3),
  };
}

/** The arrival list for a wave, in order: what comes and when. */
export function waveSchedule(spec: WaveSpec): Array<{ kind: RaiderKind; at: number; bearing: number }> {
  const r = rng(spec.n * 7919 + 3);
  const out: Array<{ kind: RaiderKind; at: number; bearing: number }> = [];
  const kinds: RaiderKind[] = [];
  for (let i = 0; i < spec.bombers; i++) kinds.push("bomber");
  for (let i = 0; i < spec.fighters; i++) kinds.push("fighter");
  // Zeppelins come in the middle of the raid, the escorts with them.
  const zAt = Math.floor(kinds.length / 2);
  for (let i = 0; i < spec.zeppelins; i++) kinds.splice(zAt + i * 2, 0, "zeppelin");
  kinds.forEach((kind, i) => {
    out.push({ kind, at: 2 + i * spec.spacing, bearing: spec.from + (r() - 0.5) * 1.2 });
  });
  return out;
}

export function totalRaiders(spec: WaveSpec) {
  return spec.zeppelins + spec.bombers + spec.fighters;
}

// ---- Upgrades: pick one between waves -----------------------------------

export type UpgradeId = "crew" | "aim" | "lights" | "balloons" | "repair" | "rapid";

export interface Upgrades {
  /** AI gun crews at the batteries round the city. */
  crews: number;
  /** 0..3: each step tightens the crews' aim. */
  aim: number;
  /** Searchlights that lock on (lit raiders take extra damage). */
  lights: number;
  /** Barrage balloons on cables. */
  balloons: number;
  /** 0..3: faster firing guns. */
  rapid: number;
}

export const START_UPGRADES: Upgrades = { crews: 1, aim: 0, lights: 2, balloons: 4, rapid: 0 };
export const MAX = { crews: 6, aim: 3, lights: 6, balloons: 12, rapid: 3 } as const;

export const UPGRADE_INFO: Record<UpgradeId, { name: string; emoji: string; blurb: string }> = {
  crew: { name: "Hire a gun crew", emoji: "🎖️", blurb: "Another battery opens up across the city." },
  aim: { name: "Sharper crews", emoji: "🎯", blurb: "Every gun crew leads its targets better." },
  lights: { name: "Searchlights", emoji: "🔦", blurb: "Two more beams. A lit raider takes extra damage." },
  balloons: { name: "Barrage balloons", emoji: "🎈", blurb: "Four more balloons. Raiders that clip a cable go down." },
  repair: { name: "Thaw the city", emoji: "🔥", blurb: "Warm cocoa for everyone: city spirit back up 25." },
  rapid: { name: "Faster guns", emoji: "⚡", blurb: "Your gun fires faster." },
};

/** Which upgrades are still worth offering. */
export function available(u: Upgrades, hp: number): UpgradeId[] {
  const out: UpgradeId[] = [];
  if (u.crews < MAX.crews) out.push("crew");
  if (u.aim < MAX.aim) out.push("aim");
  if (u.lights < MAX.lights) out.push("lights");
  if (u.balloons < MAX.balloons) out.push("balloons");
  if (u.rapid < MAX.rapid) out.push("rapid");
  if (hp < CITY_HP) out.push("repair");
  return out;
}

/** Three picks after wave `n` (fewer if fewer are left). */
export function offer(u: Upgrades, hp: number, n: number): UpgradeId[] {
  const pool = available(u, hp);
  const r = rng(n * 104729 + 11);
  // A badly frozen city is always offered the cocoa.
  const out: UpgradeId[] = [];
  if (hp < CITY_HP * 0.5 && pool.includes("repair")) out.push("repair");
  const rest = pool.filter((p) => !out.includes(p));
  while (out.length < 3 && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]);
  return out;
}

export function apply(u: Upgrades, hp: number, id: UpgradeId): { u: Upgrades; hp: number } {
  const n = { ...u };
  let h = hp;
  if (id === "crew") n.crews = Math.min(MAX.crews, n.crews + 1);
  if (id === "aim") n.aim = Math.min(MAX.aim, n.aim + 1);
  if (id === "lights") n.lights = Math.min(MAX.lights, n.lights + 2);
  if (id === "balloons") n.balloons = Math.min(MAX.balloons, n.balloons + 4);
  if (id === "rapid") n.rapid = Math.min(MAX.rapid, n.rapid + 1);
  if (id === "repair") h = Math.min(CITY_HP, h + 25);
  return { u: n, hp: h };
}

/** Seconds between shots from the player's gun. */
export function fireInterval(rapid: number) {
  return 0.13 * Math.pow(0.8, rapid);
}

/** Aim error (radians) of an AI crew's shot. */
export function crewSpread(aim: number) {
  return 0.05 * Math.pow(0.6, aim);
}

/** Damage multiplier for a raider caught in a searchlight. */
export const LIT_BONUS = 1.5;

// ---- The end ----------------------------------------------------------------

export type Medal = "gold" | "silver" | "bronze" | "none";

export function medal(wavesCleared: number, hp: number): Medal {
  if (wavesCleared < WAVES_TO_WIN) return "none";
  if (hp >= 75) return "gold";
  if (hp >= 40) return "silver";
  return "bronze";
}

export function score(kind: RaiderKind, lit: boolean, byPlayer: boolean) {
  const base = RAIDER[kind].points;
  return Math.round(base * (lit ? 1.25 : 1) * (byPlayer ? 1 : 0.4));
}

/** Where shells meet a moving target: the lead for a straight-line shot. */
export function lead(
  from: [number, number, number],
  target: [number, number, number],
  vel: [number, number, number],
  speed: number,
): [number, number, number] {
  let t = 0;
  for (let i = 0; i < 4; i++) {
    const px = target[0] + vel[0] * t;
    const py = target[1] + vel[1] * t;
    const pz = target[2] + vel[2] * t;
    t = Math.hypot(px - from[0], py - from[1], pz - from[2]) / speed;
  }
  return [target[0] + vel[0] * t, target[1] + vel[1] * t, target[2] + vel[2] * t];
}

/** Does the segment a..b pass within r of c? (Shell sweeps, so fast shots never tunnel.) */
export function segHits(
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  r: number,
) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len2 = dx * dx + dy * dy + dz * dz || 1e-9;
  let t = ((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const px = ax + dx * t - cx, py = ay + dy * t - cy, pz = az + dz * t - cz;
  return px * px + py * py + pz * pz <= r * r;
}
