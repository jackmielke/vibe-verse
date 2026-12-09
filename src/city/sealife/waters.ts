/**
 * Where the big animals are allowed to swim.
 *
 * Pure: no three.js, no DOM. The sea around Vibe City is one analytic depth
 * function (`waterDepthAt`), but the things standing IN it are not part of
 * that function: Penguin Point, The Rock, the ashram and opera islands, the
 * carrier, the bridge towers. A whale that swims through any of them is the
 * kind of bug a still frame never shows and a player notices in a second, so
 * the obstacles are listed here and the routes are checked against them by
 * `src/test/citySeaLife.test.ts`.
 */
import { waterDepthAt } from "@/city/ocean";
import { CARRIER } from "@/city/jets/show";
import { ROCK_X, ROCK_Z, PENGUIN_R, PRISON_X, PRISON_Z } from "@/city/bay";
import { ASHRAM_AT } from "@/city/ashram";
import { OPERA_AT } from "@/city/opera";
import { ZOO_AT } from "@/city/zoo/layout";
import { CIRCUS_AT, CIRCUS_R } from "@/city/circus/layout";
import { BALLPARK_AT, BALLPARK_R } from "@/city/ballpark/layout";
import { WILDS, STATUE, sdRoundRect } from "@/city/wilds/layout";

export interface Disc {
  x: number;
  z: number;
  r: number;
  name: string;
}

/**
 * Everything solid in the sea, as discs with room to spare. The islets'
 * cliffs flare out to r + 14 at the seabed, hence the generous margins.
 */
export const OBSTACLES: Disc[] = [
  { x: ROCK_X, z: ROCK_Z, r: PENGUIN_R + 26, name: "Penguin Point" },
  { x: PRISON_X, z: PRISON_Z, r: 34 + 24, name: "The Rock" },
  { x: ASHRAM_AT[0], z: ASHRAM_AT[1], r: 62, name: "Ashram" },
  { x: OPERA_AT[0], z: OPERA_AT[1], r: 62, name: "Opera" },
  { x: ZOO_AT[0], z: ZOO_AT[1], r: 92, name: "Vibe Safari" },
  { x: STATUE.x, z: STATUE.z, r: STATUE.r + 24, name: "Spirit of Vibes" },
  { x: CIRCUS_AT[0], z: CIRCUS_AT[1], r: CIRCUS_R + 22, name: "Vibe Circus" },
  { x: BALLPARK_AT[0], z: BALLPARK_AT[1], r: BALLPARK_R + 22, name: "Vibe Ballpark" },
  // Bridge towers (the deck is 11 m up, so swimming under it is fine).
  { x: -262, z: -140, r: 16, name: "Bridge east tower" },
  { x: -402, z: -140, r: 16, name: "Bridge west tower" },
];

/** The carrier is long, so it is a capsule rather than a disc. */
const CARRIER_PAD = 46;
function carrierDist(x: number, z: number) {
  const cz = Math.min(CARRIER.stern, Math.max(CARRIER.bow, z));
  return Math.hypot(x - CARRIER.x, z - cz) - CARRIER.half;
}

/** Metres of clearance from the nearest obstacle (negative = inside one). */
export function clearance(x: number, z: number): number {
  let best = carrierDist(x, z) - CARRIER_PAD;
  for (const o of OBSTACLES) best = Math.min(best, Math.hypot(x - o.x, z - o.z) - o.r);
  // The Wilds is a whole land, so a rounded rectangle, with its coast's
  // wobble (8 m) and the shoal's flare to spare.
  best = Math.min(best, sdRoundRect(x, z, WILDS.x, WILDS.z, WILDS.hx, WILDS.hz, WILDS.r) - 40);
  return best;
}

/** Deep enough for an animal that needs `minDepth` metres, and clear of everything. */
export function openWater(x: number, z: number, minDepth: number): boolean {
  return waterDepthAt(x, z) >= minDepth && clearance(x, z) > 0;
}

export type Route = Array<[number, number]>;

/**
 * The blue whale's loop: out past the Pacific side, round the north, down the
 * far side of The Wilds, and back west between the islands and the carrier, where it passes
 * close enough to the opera and the ashram to be seen from their terraces.
 * About 5 km: a lap is a little over twenty minutes.
 */
export const BLUE_ROUTE: Route = [
  [-660, 330],
  [-760, -60],
  [-700, -470],
  [-380, -680],
  [60, -700],
  [470, -600],
  [880, -560],
  [1110, -330],
  [1150, 40],
  [1080, 420],
  [820, 520],
  [520, 480],
  [300, 425],
  [60, 430],
  [-200, 440],
  [-450, 430],
];

/**
 * The whale shark's beat: a slow figure round the bay west of the city,
 * under the bridge between its towers, round Penguin Point's outer side,
 * between The Rock and Penguin Point, and back. Whale sharks feed at the
 * surface, so it is close enough to the ferry's crossing to be seen from the
 * deck.
 */
export const SHARK_ROUTE: Route = [
  [-330, -30],
  [-470, 10],
  [-600, -40],
  [-650, -170],
  [-610, -300],
  [-470, -400],
  [-400, -240],
  [-340, -160],
];
