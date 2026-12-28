/**
 * Vibe Biz Row's numbers and rules, kept pure so a test can hold them.
 *
 * Block (4, 3), straight across the parade street from the plaza (centre
 * x 0, z -40). Four storefronts face the street, each for sale. Buy one and it
 * is yours: your name on the sign, the shutter rolls up, customers start to
 * queue. The till fills on the wall clock while you are away (up to
 * `TILL_HOURS`), you collect it at the counter, and you can step behind the
 * counter and serve the queue yourself for tips. Upgrades hire a helper and
 * then make the place famous.
 *
 * A prototype: ownership lives on this device (localStorage `city.biz`), and
 * coins go through the city jar mirror like every other city payout, capped
 * at `DAY_CAP` a UTC day from businesses.
 */

export const BIZ_CENTRE = { x: 0, z: -40 } as const;
export const BIZ_RESERVE = { gx: 4, gz: 3, ground: "pave" as const, trees: false };

/** Each storefront's width along the street, and the gap between neighbours. */
export const SHOP_W = 6.3;
export const SHOP_GAP = 0.3;
/** The shop fronts' face, the open side toward the parade street (+z). */
export const FRONT_Z = BIZ_CENTRE.z + 10;
/** How deep the open shop is, front to back wall. */
export const ROOM_D = 5;
/** The counter runs across the room this far inside the front. */
export const COUNTER_IN = 1.3;
export const COUNTER_H = 1.05;
/** The building goes back to here (the block's north kerb). */
export const BACK_Z = BIZ_CENTRE.z - 12.8;
/** The gap at the counter's east end, to walk behind it. */
export const FLAP_W = 1.0;
/** Close enough to the shop to buy, collect or upgrade. */
export const ACT_R = 3.6;
/** Things that move stop when nobody is this close. */
export const WAKE_R = 150;

import { BIZ, type BizId } from "../../../supabase/functions/vibe-biz/rules.ts";

export * from "../../../supabase/functions/vibe-biz/rules.ts";

export function shopX(i: number): number {
  const span = BIZ.length * SHOP_W + (BIZ.length - 1) * SHOP_GAP;
  return BIZ_CENTRE.x - span / 2 + SHOP_W / 2 + i * (SHOP_W + SHOP_GAP);
}

export function bizIndex(id: BizId): number {
  return BIZ.findIndex((b) => b.id === id);
}

/** Where the first customer in line stands, and the ones behind them. */
export function queueSpot(i: number, k: number): { x: number; z: number } {
  return { x: shopX(i) - 0.6 - k * 0.85, z: FRONT_Z + 0.75 + k * 0.25 };
}

/** Behind the counter: where you stand to serve. */
export function behindCounter(i: number, x: number, z: number): boolean {
  const cx = shopX(i);
  return Math.abs(x - cx) < SHOP_W / 2 - 0.2 && z < FRONT_Z - COUNTER_IN - 0.15 && z > FRONT_Z - ROOM_D + 0.1;
}

/** The shop you are at (in front of it or inside it), or -1. */
export function shopAt(x: number, z: number): number {
  if (z > FRONT_Z + ACT_R || z < FRONT_Z - ROOM_D) return -1;
  for (let i = 0; i < BIZ.length; i++) if (Math.abs(x - shopX(i)) < SHOP_W / 2 + 0.1) return i;
  return -1;
}



export function fmtWait(sec: number): string {
  if (sec < 0) return "closed this shift";
  if (sec === 0) return "full";
  const h = Math.floor(sec / 3600);
  const m = Math.ceil((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** Spawn on the plaza side of the parade street, looking at the row. */
export const SPAWN = { x: BIZ_CENTRE.x + 2, z: FRONT_Z + 9, yaw: Math.PI } as const;
