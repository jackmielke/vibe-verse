/**
 * When the Snow War is on. Pure, so everybody in Vibe City reads the same
 * clock and `src/test/snowWar.test.ts` can check it in node.
 *
 * The war comes round once an hour, on the UTC clock. It was every twenty
 * minutes until Jack found it came round too often (Dec 5):
 *
 *   0:00  warning   the Frostwing are sighted, the street fills with snow,
 *                   the crew's forts go up, snowmobiles roll out (2 min)
 *   2:00  battle    three waves march from the Ice Fortress (7 min)
 *   9:00  wrap      the result, and the street thaws (1 min)
 *  10:00  quiet     until the next one (50 min)
 *
 * `offsetMs` shifts the clock for one visitor (`?snowwar` pulls the next
 * battle to a few seconds away), so a demo never waits ten minutes.
 */

export const PERIOD_S = 60 * 60;
export const WARN_S = 120;
export const BATTLE_S = 420;
export const WRAP_S = 60;
/** Waves start this many seconds into the battle. */
export const WAVES = [
  { at: 0, count: 8, name: "Wave 1: the scouts" },
  { at: 140, count: 12, name: "Wave 2: the Frostwing" },
  { at: 280, count: 16, name: "Wave 3: the Admiral" },
] as const;

export type Phase = "quiet" | "warning" | "battle" | "wrap";

export interface WarClock {
  phase: Phase;
  /** Which war this is: the cycle's start, in ms since the epoch. Also the seed. */
  id: number;
  /** Seconds into the current phase. */
  t: number;
  /** Seconds until the phase ends. */
  left: number;
  /** Seconds into the battle (negative during the warning, past BATTLE_S after). */
  battleT: number;
  /** Index into WAVES of the latest wave out, or -1. */
  wave: number;
  /** Seconds until the next battle starts (0 while one is on). */
  untilNext: number;
}

export function warClock(nowMs: number, offsetMs = 0): WarClock {
  const ms = nowMs + offsetMs;
  const periodMs = PERIOD_S * 1000;
  const id = Math.floor(ms / periodMs) * periodMs;
  const s = (ms - id) / 1000;
  const battleT = s - WARN_S;
  let wave = -1;
  for (let i = 0; i < WAVES.length; i++) if (battleT >= WAVES[i].at && battleT < BATTLE_S) wave = i;
  const next = s < WARN_S ? WARN_S - s : PERIOD_S - s + WARN_S;
  if (s < WARN_S) return { phase: "warning", id, t: s, left: WARN_S - s, battleT, wave, untilNext: next };
  if (s < WARN_S + BATTLE_S) return { phase: "battle", id, t: battleT, left: BATTLE_S - battleT, battleT, wave, untilNext: 0 };
  if (s < WARN_S + BATTLE_S + WRAP_S) {
    const t = s - WARN_S - BATTLE_S;
    return { phase: "wrap", id, t, left: WRAP_S - t, battleT, wave: -1, untilNext: next };
  }
  const t = s - WARN_S - BATTLE_S - WRAP_S;
  return { phase: "quiet", id, t, left: PERIOD_S - s, battleT, wave: -1, untilNext: next };
}

/**
 * The offset that puts this visitor `leadS` seconds before a battle, for
 * `?snowwar`. `?snowwar=battle` skips the warning; `wave3` goes to the Admiral.
 */
export function forceOffset(nowMs: number, what: string | null, leadS = 8): number {
  const periodMs = PERIOD_S * 1000;
  const into = (nowMs % periodMs) / 1000;
  let want = WARN_S - leadS;
  if (what === "warning") want = 1;
  else if (what === "battle") want = WARN_S + 0.5;
  else if (what === "wave2") want = WARN_S + WAVES[1].at - 2;
  else if (what === "wave3") want = WARN_S + WAVES[2].at - 2;
  else if (what === "wrap") want = WARN_S + BATTLE_S + 1;
  return (want - into) * 1000;
}

/** "4:05" */
export function mmss(s: number): string {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

/** A small deterministic random stream, so every client lays out the same war. */
export function rng(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The street, east to west. Forts stand across it; the Frostwing march west. */
export const FIELD = {
  z: -20,
  /** Half the street's width, kerb to kerb. */
  half: 5.6,
  /** The Ice Fortress, across the street at the far east junction. */
  fortressX: 138,
  /** The crew's forts, east to west. */
  forts: [104, 72, 40],
  /** Past this the plaza is lost. */
  lineX: 14,
  /** The snowmobile depot and the crew's HQ. */
  depotX: -12,
  x0: -40,
  x1: 150,
};

/** True if (x, z) is on the battlefield street (with a little margin). */
export function inField(x: number, z: number, margin = 3): boolean {
  return x > FIELD.x0 - margin && x < FIELD.x1 + margin && Math.abs(z - FIELD.z) < FIELD.half + margin;
}

/**
 * Where a crew fort's wall stands: a 7 m arc across one side of the street,
 * alternating sides so there is always a lane past it.
 */
export function fortSide(i: number): 1 | -1 {
  return i % 2 === 0 ? 1 : -1;
}

export type Outcome = "victory" | "held" | "frozen";

/** How it ended: the fortress broke, a fort was still standing, or nothing was. */
export function outcomeOf(fortressHp: number, fortsStanding: number, plazaLost: boolean): Outcome {
  if (fortressHp <= 0) return "victory";
  if (plazaLost || fortsStanding === 0) return "frozen";
  return "held";
}
