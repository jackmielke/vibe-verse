/**
 * Vibe Pier: every number, pure, so `src/test/cityPier.test.ts` can hold it.
 *
 * A seaside amusement pier off the west beach at the end of the street at
 * z = -60, pointing straight into the sunset (the sky's low sun sits at -x,
 * a touch toward +z). Vibe Hill is north of it (the marina moved to the
 * north-east bay in Dec 2026), the
 * Vibe Gate Bridge leaves at z = -140, so the whole thing lives in z -88..-32
 * and meets none of them. (The Crystal Isle floats over it at 85 m.)
 *
 *  - The boardwalk: x -182 to -300, 20 m wide, three carnival booths on its
 *    south rail and a taffy cart and benches on the north rail.
 *  - The end platform: x -300 to -352, z 112 to 168, holding the Sunset
 *    Wheel (a Ferris wheel, face-on to the beach, the sun setting behind it)
 *    and the Seaside Carousel.
 */

export const PIER_Z = -60;
/** Deck height, the same as the marina's, so the calm-water field covers it. */
export const DECK = 1.5;
/** Where the ramp meets the road and where it meets the boards. */
export const RAMP_X1 = -169.5;
export const RAMP_X0 = -182;
/** Half the ramp's width: the street is 12 m between kerbs. */
export const RAMP_HALF = 6;
export const WALK = { x0: -300, x1: -182, z0: PIER_Z - 10, z1: PIER_Z + 10 } as const;
export const HEAD = { x0: -352, x1: -300, z0: PIER_Z - 28, z1: PIER_Z + 28 } as const;
export const RAIL_H = 1.05;
/** Nobody nearer than this: nothing moves, nothing is checked. */
export const PIER_WAKE_R = 190;

export const WHEEL = {
  x: -330,
  z: PIER_Z,
  /** Axle height above the deck. */
  axle: 20.5,
  r: 17,
  gondolas: 12,
  /** Seconds per revolution, which is also one ride. */
  period: 72,
  /** Gondola floor hangs this far under its pin on the rim. */
  hang: 2.8,
  /** Half the gap between the two rims, along x (the gondolas hang between them). */
  half: 1.5,
} as const;

export const CAROUSEL = {
  x: -312,
  z: PIER_Z + 16,
  r: 8,
  horses: 12,
  /** Seconds per turn. */
  period: 16,
  /** One ride. */
  ride: 48,
} as const;

export type BoothId = "rings" | "bottles" | "ducks";
export interface Booth {
  id: BoothId;
  name: string;
  emoji: string;
  verb: string;
  /** Centre of the counter's front edge. The player stands just north of it. */
  x: number;
  z: number;
  awning: [string, string];
}
export const BOOTH_W = 7;
export const BOOTH_D = 4.5;
export const COUNTER_H = 1.05;
export const BOOTHS: Booth[] = [
  { id: "rings", name: "Ring Toss", emoji: "⭕", verb: "Toss rings", x: -222, z: WALK.z0 + BOOTH_D, awning: ["#e63946", "#fdf0d5"] },
  { id: "bottles", name: "Bottle Smash", emoji: "🍼", verb: "Knock the bottles", x: -246, z: WALK.z0 + BOOTH_D, awning: ["#1d70b8", "#fdf0d5"] },
  { id: "ducks", name: "Lucky Ducks", emoji: "🦆", verb: "Pick a duck", x: -270, z: WALK.z0 + BOOTH_D, awning: ["#f4a300", "#fdf0d5"] },
];
export const BOOTH_REACH = 3.2;

/** Where a ride is boarded, and how near you need to be. */
export const WHEEL_GATE = { x: WHEEL.x + 5, z: PIER_Z } as const;
export const CAROUSEL_GATE = { x: CAROUSEL.x + CAROUSEL.r + 2.4, z: CAROUSEL.z - 3 } as const;
export const GATE_REACH = 3;

export const SPAWN = { x: -196, z: PIER_Z, yaw: Math.PI / 2 } as const;
export const ENTRANCE = { x: -178, z: PIER_Z } as const;

// ---------------------------------------------------------------------------
// Games

/** Three throws a game; two hits wins a prize. */
export const THROWS = 3;
export const HITS_TO_WIN = 2;
/** The power meter swings 0..1..0; a hit is within `zone` of the middle. */
export const METER_HZ = 0.55;
export const ZONES = [0.16, 0.12, 0.09];
export function meterAt(t: number) {
  return 0.5 - 0.5 * Math.cos(t * METER_HZ * Math.PI * 2);
}
export function isHit(meter: number, throwIndex: number) {
  return Math.abs(meter - 0.5) <= ZONES[Math.min(throwIndex, ZONES.length - 1)];
}

export const PRIZES = [
  { name: "a giant plush Vibey", emoji: "🤖", big: true },
  { name: "a plush great white shark", emoji: "🦈", big: true },
  { name: "a rainbow unicorn plush", emoji: "🦄", big: true },
  { name: "a goldfish in a bag", emoji: "🐠", big: false },
  { name: "a plush octopus", emoji: "🐙", big: false },
  { name: "a tiny rubber duck", emoji: "🦆", big: false },
  { name: "a glow stick crown", emoji: "👑", big: false },
  { name: "a plush penguin", emoji: "🐧", big: false },
] as const;
/** Coins for a prize, and the most the pier pays one device in a day. */
export const PAY = { big: 12, small: 5, dailyCap: 60 } as const;

/** Lucky Ducks: what the number under a duck pays. `r` in [0, 1). */
export function duckPrize(r: number) {
  if (r < 0.18) return PRIZES[Math.floor((r / 0.18) * 3)];
  return PRIZES[3 + Math.floor(((r - 0.18) / 0.82) * (PRIZES.length - 3))];
}
/** Ring Toss and Bottle Smash: the better the game, the bigger the prize. */
export function gamePrize(hits: number, r: number) {
  if (hits >= THROWS) return PRIZES[Math.floor(r * 3)];
  return PRIZES[3 + Math.floor(r * (PRIZES.length - 3))];
}
/** Coins to pay now, given what was already paid today. */
export function payout(big: boolean, paidToday: number) {
  return Math.max(0, Math.min(big ? PAY.big : PAY.small, PAY.dailyCap - paidToday));
}

export const BARKER_LINES = [
  "Step right up, three throws, two hits takes a prize!",
  "Everybody's a winner at the Vibe Pier! Well, most people.",
  "Watch the needle, throw on the green!",
];
export const TAFFY_LINES = [
  "Saltwater taffy, pulled this morning. Try the sunset swirl.",
  "Churros! Cinnamon sugar, extra crunchy, no refunds for seagulls.",
  "Fresh lemonade. The wheel looks better with a lemonade.",
];
export const WHEEL_LINES = {
  board: "Sunset Wheel, one full turn. Look west at the top.",
  top: "Top of the wheel. That's the whole Vibe Verse down there.",
  off: "Thanks for riding the Sunset Wheel!",
};
export const CAROUSEL_LINES = {
  board: "Hold on to the pole, round we go.",
  off: "Thanks for riding the Seaside Carousel!",
};

// ---------------------------------------------------------------------------
// Geometry helpers, pure

export function onPier(x: number, z: number) {
  const inWalk = x >= RAMP_X0 && x <= RAMP_X1 && Math.abs(z - PIER_Z) <= RAMP_HALF;
  const inBoard = x >= WALK.x0 && x <= WALK.x1 && z >= WALK.z0 && z <= WALK.z1;
  const inHead = x >= HEAD.x0 && x <= HEAD.x1 && z >= HEAD.z0 && z <= HEAD.z1;
  return inWalk || inBoard || inHead;
}

/** Angle of gondola `i` at time `t` (seconds), 0 = straight down. */
export function gondolaAngle(i: number, t: number) {
  return (i / WHEEL.gondolas) * Math.PI * 2 - (t / WHEEL.period) * Math.PI * 2;
}
/**
 * World position of gondola `i`'s floor at time `t`. The wheel stands in the
 * z-y plane, so from the beach it is face-on with the sun going down behind it.
 */
export function gondolaPos(i: number, t: number) {
  const a = gondolaAngle(i, t);
  return {
    x: WHEEL.x,
    y: DECK + WHEEL.axle - Math.cos(a) * WHEEL.r - WHEEL.hang,
    z: WHEEL.z + Math.sin(a) * WHEEL.r,
  };
}
/** The gondola nearest the bottom right now: the one you board. */
export function bottomGondola(t: number) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < WHEEL.gondolas; i++) {
    const a = gondolaAngle(i, t);
    const d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Carousel horse `i` at time `t`: where it is and how high it bobs. */
export function horsePos(i: number, t: number) {
  const a = (i / CAROUSEL.horses) * Math.PI * 2 + (t / CAROUSEL.period) * Math.PI * 2;
  const rr = i % 2 ? CAROUSEL.r - 2.2 : CAROUSEL.r - 4.4;
  return {
    x: CAROUSEL.x + Math.cos(a) * rr,
    z: CAROUSEL.z - Math.sin(a) * rr,
    y: DECK + 0.55 + 1.0 + 0.35 * Math.sin(t * 2.2 + i * 1.7),
    /** Facing along the direction of travel. */
    yaw: a + Math.PI,
  };
}

export function nearestBooth(x: number, z: number): Booth | null {
  let best: Booth | null = null;
  let bestD = BOOTH_REACH;
  for (const b of BOOTHS) {
    const d = Math.hypot(x - b.x, z - (b.z + 1.2));
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function pickLine(lines: readonly string[], seed: number) {
  return lines[((Math.floor(seed) % lines.length) + lines.length) % lines.length];
}
