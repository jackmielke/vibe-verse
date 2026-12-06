/**
 * Every number the Volt Roadster's corner of the city is built from. Pure,
 * so the test can hold it to the street grid.
 *
 * The Volt Skyport takes block (8, 2): the north-east corner of the
 * district, x 146..174, z -94..-66, with the sea a street away to the east.
 * Streets run between blocks at 20 + 40k on both axes, so the course below
 * keeps to those corridors (or flies well over the roofs) and never asks you
 * to thread a building you cannot see round.
 */

export const SKYPORT_RESERVE = { gx: 8, gz: 2, ground: "pave" as const, trees: false };

/** Block centre. */
export const SKYPORT = { x: 160, z: -80 };
/** The showroom turntable, where the car waits. */
export const TURNTABLE = { x: 154, z: -86, r: 4.2 };
/** The landing pad (and charger): finish line for both games. */
export const PAD = { x: 165, z: -73, r: 5.5 };
/** Standing within this of the car shows "Get in". */
export const REACH = 4.2;

/** A ring in the sky: centre and radius. Direction is worked out from its neighbours. */
export interface RingDef {
  x: number;
  y: number;
  z: number;
}

export const RING_R = 7;

/**
 * The Skyway: through the start ring over the Skyport, west down the
 * z = -100 street climbing past the Empire State, south down x = -60 over
 * Chinatown's lanterns, east along the parade street at rooftop height,
 * a climb round the Space Needle's block and home. Then land on the pad to
 * stop the clock, because the landing is the hard part.
 */
export const SKYWAY: RingDef[] = [
  { x: 140, y: 18, z: -100 },
  { x: 100, y: 14, z: -100 },
  { x: 60, y: 26, z: -100 },
  { x: 20, y: 42, z: -100 },
  { x: -20, y: 62, z: -100 },
  { x: -60, y: 80, z: -100 },
  { x: -60, y: 56, z: -60 },
  { x: -60, y: 30, z: -20 },
  { x: -20, y: 20, z: -20 },
  { x: 20, y: 34, z: -20 },
  { x: 60, y: 58, z: -20 },
  { x: 100, y: 46, z: -20 },
  { x: 140, y: 28, z: -20 },
  { x: 140, y: 20, z: -60 },
];

/** How many rooftops a courier run asks for. */
export const COURIER_STOPS = 4;
/** Land within this of a rooftop pad's centre. */
export const COURIER_R = 6;
/** Rooftops further than this from the Skyport are not picked. */
export const COURIER_RANGE = 230;

/** Give up a run after this long without progress. */
export const GIVE_UP_S = 90;

/** Coins: a finish pays a little, a new record more. One wallet, capped a day on this device. */
export const PAY = {
  skyway: { finish: 10, record: 25, slowerThan: 150 },
  courier: { finish: 12, record: 30, slowerThan: 200 },
  dailyCap: 120,
};

/** Coins still allowed today on this device, given what has been paid. */
export function payToday(ask: number, paidToday: number): number {
  return Math.max(0, Math.min(ask, PAY.dailyCap - paidToday));
}

/**
 * Pick `n` rooftop pads for a courier run: a chain of near neighbours,
 * starting from the pad nearest a random point, so each hop is a short
 * flight and the run ends somewhere near home.
 */
export function courierRoute(pads: Array<{ x: number; z: number; y: number }>, rand: () => number, n = COURIER_STOPS) {
  const pool = pads.filter((p) => Math.hypot(p.x - SKYPORT.x, p.z - SKYPORT.z) < COURIER_RANGE && p.y > 14);
  if (pool.length === 0) return [];
  const route: Array<{ x: number; z: number; y: number }> = [];
  let at = pool[Math.floor(rand() * pool.length)];
  route.push(at);
  const left = pool.filter((p) => p !== at);
  while (route.length < n && left.length) {
    // Near, but not next door: between 40 and 140 m, nearest first.
    left.sort((a, b) => hop(at, a) - hop(at, b));
    const pick = left.find((p) => hop(at, p) > 40 && hop(at, p) < 140) ?? left[0];
    route.push(pick);
    left.splice(left.indexOf(pick), 1);
    at = pick;
  }
  return route;
}

function hop(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
