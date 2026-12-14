/**
 * The Vibe Safari's plan: where everything stands, the jeep's road, who lives
 * where, and when the Golden Giraffe is out.
 *
 * Pure: no three.js, no DOM, so `src/test/cityZoo.test.ts` can check that the
 * road stays on the island, misses the waterhole and the lion rock, and that
 * every device agrees on where the Golden Giraffe is.
 *
 * Local coordinates throughout: x east, z south, origin at the island's
 * centre, metres. North (towards Placida) is -z.
 */
import { routeCurve, type RouteCurve } from "@/city/sealife/route";

/** Where the savanna's centre sits: on The Wilds' west coast since Dec 9 2026 (it was an island at 300, -160). */
export const ZOO_AT: [number, number] = [515, -160];
/** The savanna's radius, and its level. */
export const ZOO_R = 70;
/**
 * 3.4 m, not the 1.6 it was built at: the open sea's crests reach about
 * 1.7 m out here (the Gerstner amplitudes in ocean.ts sum to 1.66), and the
 * water plane runs right under the island, so at 1.6 the swell rolled up
 * through the grass. This keeps every crest under the turf, with the pond's
 * bowl (1.4 m deep) still clear of it.
 */
export const GY = 3.4;

/**
 * The causeway runs east along the street at world z = -140 (local z = 20),
 * from just inside the city plate to the island's west rim.
 */
export const CAUSE_Z = -140 - ZOO_AT[1];
export const CAUSE_X0 = 176 - ZOO_AT[0];
export const CAUSE_HALF = 4;
/** Where the causeway meets the island. */
export const CAUSE_X1 = -Math.sqrt(ZOO_R * ZOO_R - CAUSE_Z * CAUSE_Z) + 1.5;
/** The gate arch stands across the causeway just before the island. */
export const GATE_X = CAUSE_X1 + 2;

/** The waterhole: an ellipse, its water a little under the grass. */
export const POND = { x: 2, z: -24, rx: 15, rz: 9.5 };
export const POND_Y = GY - 0.35;
/** The lions' kopje: a pile of granite with a flat ledge, fenced. */
export const KOPJE = { x: 36, z: -6, r: 8 };
export const LION_FENCE = { x0: 24, x1: 48, z0: -18, z1: 6 };
/** The giraffe feeding tower: a deck at giraffe-head height. */
export const TOWER = { x: -34, z: -14, hw: 3.2, hd: 2.6, deck: GY + 4.2 };
/** The jeep shelter, a thatched canopy over the road at the lodge stop. */
export const LODGE = { x: -46, z: 18, hw: 5.5, hd: 6 };
/** The ranger hut beside the plaza. */
export const HUT = { x: -57, z: 6 };
/** The great baobab. */
export const BAOBAB = { x: -24, z: 44 };

/**
 * The jeep's road, a closed loop. It leaves the lodge heading north, past the
 * giraffes, round the north shore of the waterhole where the elephants drink,
 * down the east side past the lions, through the rhino and ostrich plains,
 * along the south through the zebras, past the baobab and home.
 */
export const TRACK: Array<[number, number]> = [
  [-46, 18],
  [-50, 2],
  [-48, -18],
  [-40, -34],
  [-24, -46],
  [-2, -52],
  [22, -48],
  [42, -36],
  [56, -16],
  [58, 6],
  [52, 24],
  [38, 40],
  [18, 50],
  [-4, 52],
  [-26, 52],
  [-40, 42],
  [-46, 30],
];

let trackCurve: RouteCurve | null = null;
export function track(): RouteCurve {
  if (!trackCurve) trackCurve = routeCurve(TRACK, 1600);
  return trackCurve;
}

/** Where along the loop (0 to 1) the lodge stop is: the first waypoint. */
export const STATION_U = 0;

export type Species = "giraffe" | "elephant" | "zebra" | "lion" | "rhino" | "hippo" | "flamingo" | "ostrich";

export const SPECIES: Species[] = ["giraffe", "elephant", "zebra", "lion", "rhino", "hippo", "flamingo", "ostrich"];

export const SPECIES_INFO: Record<Species, { name: string; emoji: string; fact: string }> = {
  giraffe: { name: "Giraffe", emoji: "🦒", fact: "A giraffe's tongue is about half a metre long, and dark so it doesn't sunburn." },
  elephant: { name: "Elephant", emoji: "🐘", fact: "Elephants can hear a storm two hundred kilometres away, through their feet." },
  zebra: { name: "Zebra", emoji: "🦓", fact: "No two zebras have the same stripes. Foals learn their mum's pattern by heart." },
  lion: { name: "Lion", emoji: "🦁", fact: "Lions nap up to twenty hours a day. Respect." },
  rhino: { name: "Rhino", emoji: "🦏", fact: "A rhino's horn is made of keratin, the same stuff as your fingernails." },
  hippo: { name: "Hippo", emoji: "🦛", fact: "Hippos can't really swim. They bounce along the bottom like moonwalkers." },
  flamingo: { name: "Flamingo", emoji: "🦩", fact: "Flamingos are pink because of what they eat. They're born grey." },
  ostrich: { name: "Ostrich", emoji: "🐦", fact: "An ostrich can sprint at seventy kilometres an hour, which is faster than this jeep." },
};

/**
 * Where each herd roams: an ellipse it wanders inside. The numbers are
 * checked against the pond, the kopje, the tower and the lodge by the test.
 */
export interface Range {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export const HERDS: Array<{ species: Species; count: number; range: Range; babies?: number }> = [
  { species: "giraffe", count: 5, range: { x: -28, z: -34, rx: 13, rz: 9 }, babies: 1 },
  { species: "elephant", count: 4, range: { x: 0, z: -40, rx: 14, rz: 3.5 }, babies: 1 },
  { species: "zebra", count: 8, range: { x: -6, z: 36, rx: 15, rz: 8 }, babies: 2 },
  { species: "lion", count: 3, range: { x: KOPJE.x, z: KOPJE.z, rx: 3, rz: 3 } },
  { species: "rhino", count: 2, range: { x: 30, z: 26, rx: 11, rz: 8 } },
  { species: "hippo", count: 3, range: { x: POND.x - 2, z: POND.z + 1, rx: 8, rz: 4 } },
  { species: "flamingo", count: 12, range: { x: POND.x + 8, z: POND.z + 1, rx: 3, rz: 3.5 } },
  { species: "ostrich", count: 3, range: { x: 14, z: 30, rx: 9, rz: 5 } },
];

/** True inside an ellipse (with an optional margin, in metres). */
export function inEllipse(x: number, z: number, e: { x: number; z: number; rx: number; rz: number }, margin = 0) {
  const dx = (x - e.x) / (e.rx + margin);
  const dz = (z - e.z) / (e.rz + margin);
  return dx * dx + dz * dz <= 1;
}

// ---- The Golden Giraffe -----------------------------------------------------------

/**
 * Where she might be: the quiet corners of the island, never inside a fence.
 * She is never in the same place two windows running.
 */
export const GOLDEN_SPOTS: Array<{ x: number; z: number; hint: string }> = [
  { x: -16, z: 40, hint: "beside the great baobab" },
  { x: 64, z: -6, hint: "on the far east bluff, past the lions" },
  { x: -52, z: -34, hint: "in the acacias at the north-west corner" },
  { x: 8, z: 62, hint: "down on the southern point" },
  { x: -10, z: -62, hint: "out on the northern tip, beyond the waterhole" },
  { x: 52, z: 38, hint: "at the edge of the rhino plains, by the sea" },
  { x: -18, z: 12, hint: "in the middle of the island, under the big acacia" },
];

/** How long each window lasts, and how often she is out. */
export const GOLDEN_WINDOW = 10 * 60;
export const GOLDEN_ODDS = 3;

function mix32(n: number) {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Is the Golden Giraffe out, and where? A pure function of the wall clock in
 * seconds, so everybody on the island is hunting the same giraffe in the same
 * place. Out one window in three on average, ten minutes at a time.
 */
export function goldenAt(tSec: number, force = false): { out: boolean; spot: number; window: number; left: number } {
  const window = Math.floor(tSec / GOLDEN_WINDOW);
  const left = (window + 1) * GOLDEN_WINDOW - tSec;
  const h = mix32(window * 2654435761 + 17);
  // Steps round the corners three at a time (seven is prime, so she visits
  // every corner and never the same one twice in a row); whether she is out
  // at all is the random part.
  const n = GOLDEN_SPOTS.length;
  const spot = (((window * 3 + 5) % n) + n) % n;
  const out = force || (h >>> 8) % GOLDEN_ODDS === 0;
  return { out, spot, window, left };
}

// ---- The ranger's commentary ------------------------------------------------------

/**
 * What Ranger Kiki says, and where on the loop she says it. `u` is filled in
 * from the nearest point on the road to `at`, so moving a waypoint never
 * leaves a line pointing at empty grass.
 */
export const COMMENTARY: Array<{ at: [number, number]; line: string; slow?: boolean; lead?: number }> = [
  { at: [-46, 18], line: "Welcome aboard! Hands inside the jeep, cameras out. 📸 Snap any animal you see for your Safari Log." },
  { at: [-30, -34], line: "On your right, the giraffes. Each one eats about thirty kilos of acacia a day. Wave at Gerald, he's the tall one.", slow: true },
  { at: [0, -40], line: "The waterhole! The elephants come down every afternoon. Watch the little one, she's still figuring out her trunk.", slow: true },
  { at: [6, -26], line: "See the bumps in the water? Hippos. They look sleepy. They are not to be trusted.", lead: 0.015 },
  { at: [36, -6], line: "Up on the rocks, the pride. That's Big Rufus with the mane. Twenty hours of napping a day. Life goals.", slow: true },
  { at: [30, 26], line: "Rhinos to the right. Two tonnes each, and they're both called Doris. Long story.", slow: true },
  { at: [14, 32], line: "Ostriches! If one starts running, don't race it. You'll lose. I have.", lead: 0.01 },
  { at: [-6, 38], line: "And the zebras. Black on white or white on black? Scientists say black on white. The zebras won't say.", slow: true },
  { at: [-24, 44], line: "The great baobab. It's older than the city. Rumour says something golden likes to hide around here.", lead: 0.01 },
  { at: [-46, 30], line: "That's the loop! Thanks for riding the Vibe Safari. Tip your ranger in vibes. 🦒" },
];

/** Fraction of the loop nearest a point. */
export function nearestU(curve: RouteCurve, x: number, z: number, samples = 800) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < samples; i++) {
    const u = i / samples;
    const [px, pz] = curve.at(u);
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return { u: best, dist: Math.sqrt(bd) };
}

// ---- The Safari Log (this device only) ---------------------------------------------

export interface SafariLog {
  /** Species snapped at least once. */
  seen: Species[];
  /** Golden Giraffe photographs, ever. */
  golden: number;
  /** Windows she was photographed in, so a window pays once. */
  paidWindows: number[];
  /** Rides finished. */
  rides: number;
  /** Day stamp and coins paid today, for the daily cap. */
  day: string;
  paidToday: number;
}

export const LOG_KEY = "city.safariLog";
export const GOLDEN_PAY = 100;
export const SPECIES_PAY = 10;
export const COMPLETE_PAY = 50;
export const DAILY_CAP = 300;

export function emptyLog(): SafariLog {
  return { seen: [], golden: 0, paidWindows: [], rides: 0, day: "", paidToday: 0 };
}

export function parseLog(raw: string | null): SafariLog {
  if (!raw) return emptyLog();
  try {
    const j = JSON.parse(raw) as Partial<SafariLog>;
    const e = emptyLog();
    return {
      seen: Array.isArray(j.seen) ? j.seen.filter((s): s is Species => SPECIES.includes(s as Species)) : e.seen,
      golden: typeof j.golden === "number" ? j.golden : 0,
      paidWindows: Array.isArray(j.paidWindows) ? j.paidWindows.filter((n) => typeof n === "number").slice(-20) : [],
      rides: typeof j.rides === "number" ? j.rides : 0,
      day: typeof j.day === "string" ? j.day : "",
      paidToday: typeof j.paidToday === "number" ? j.paidToday : 0,
    };
  } catch {
    return emptyLog();
  }
}

/** How much a reward may actually pay today, after the cap. */
export function capPay(log: SafariLog, want: number, today: string): number {
  if (log.day !== today) {
    log.day = today;
    log.paidToday = 0;
  }
  const n = Math.max(0, Math.min(want, DAILY_CAP - log.paidToday));
  log.paidToday += n;
  return n;
}
