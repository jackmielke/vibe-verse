/**
 * Where Vibe Air may not fly: the islands, everything that floats, and the
 * carrier's airspace, which belongs to the jets.
 *
 * Pure numbers, copied rather than imported so the airport stays free of the
 * code that builds those places (the same reason layout.ts copies the
 * carrier's deck). If one of them moves, move it here too;
 * `src/test/cityAirport.test.ts` flies every route through this list.
 */

export interface NoFly {
  name: string;
  /** Centre. A box when hx/hz are set, else a cylinder of radius r. */
  x: number;
  z: number;
  r?: number;
  hx?: number;
  hz?: number;
  /** Floor and ceiling of the volume, metres. */
  y0: number;
  y1: number;
}

export const NO_FLY: readonly NoFly[] = [
  // The carrier VVS Daybreak (src/city/jets/show.ts CARRIER: x 200, deck z
  // 520..800) with room round it for the jets taking off, trapping and the
  // dragon on the deck. Airliners never come here.
  { name: "VVS Daybreak", x: 200, z: 660, hx: 85, hz: 230, y0: -30, y1: 220 },
  // The Sky Rings course round the carrier (src/city/jets/rings.ts).
  { name: "Sky Rings", x: 200, z: 705, hx: 345, hz: 255, y0: -30, y1: 110 },
  // The islands in the sea (src/city/ocean.ts SEA_ISLANDS), with a margin.
  // The Wilds (src/city/wilds/layout.ts): the land is low, the Great Pyramid
  // is 105 m, Thunder Falls' mesa 30 m and the Spirit of Vibes 52 m.
  { name: "The Wilds", x: 720, z: -20, hx: 300, hz: 380, y0: -30, y1: 60 },
  { name: "Great Pyramid", x: 860, z: -60, hx: 110, hz: 110, y0: -30, y1: 140 },
  { name: "Spirit of Vibes", x: 320, z: -60, r: 40, y0: -30, y1: 80 },
  { name: "Ashram", x: 140, z: 252, r: 60, y0: -30, y1: 70 },
  { name: "Placida", x: 140, z: -400, r: 70, y0: -30, y1: 80 },
  { name: "The Rock", x: -340, z: -300, r: 60, y0: -30, y1: 80 },
  { name: "Penguin Point", x: -492, z: -134, r: 70, y0: -30, y1: 70 },
  { name: "Vibe FM", x: -240, z: 240, r: 50, y0: -30, y1: 70 },
  { name: "Vibe Circus", x: 285, z: 100, r: 75, y0: -30, y1: 80 },
  // Burj Vibe (src/city/burj/layout.ts), 242 m to the tip of its spire, the
  // one thing in the city taller than the towers' ceiling below.
  { name: "Burj Vibe", x: 0, z: -80, r: 40, y0: -30, y1: 275 },
  // Planet Blueprint (src/city/blueprint/layout.ts), a 90 m ball low over the west sea.
  { name: "Planet Blueprint", x: -520, z: 120, r: 112, y0: -30, y1: 270 },
  // The Glass Jungle (src/city/jungle/layout.ts), a 64 m glass ball on a rock
  // over the sea west of the airport, and the Sky Bridge down to the runway's edge.
  { name: "The Glass Jungle", x: -360, z: -460, r: 95, y0: 20, y1: 170 },
  // Powder Peak, 150 m of mountain (src/components/city/skiWorld.ts).
  { name: "Powder Peak", x: -650, z: -550, r: 190, y0: -30, y1: 180 },
  // What floats: Vibe Island and Cape Vibe off its south rim (City.tsx
  // ISLAND_X/Z/TOP, launchSite), the Moon, the Vibe Star and Mars.
  { name: "Vibe Island", x: 330, z: -30, r: 85, y0: 30, y1: 210 },
  { name: "Cape Vibe", x: 352, z: 76, r: 60, y0: 90, y1: 300 },
  { name: "The Moon", x: 360, z: -200, r: 70, y0: 110, y1: 260 },
  { name: "The Vibe Star", x: -260, z: -240, r: 70, y0: 140, y1: 280 },
  // The Life Star and its moon Pip, off the south shore (src/city/lifestar).
  { name: "The Life Star", x: -70, z: 450, r: 185, y0: 240, y1: 620 },
  { name: "Pip", x: -162, z: 150, r: 40, y0: 420, y1: 490 },
  { name: "Mars", x: 820, z: -640, r: 90, y0: 170, y1: 320 },
];

/** The city plate's towers (CITY_HALF 180), the tallest about 150 m. */
export const CITY_TOWERS: NoFly = { name: "the towers", x: 0, z: 0, hx: 190, hz: 190, y0: -30, y1: 165 };

export function inside(v: NoFly, x: number, y: number, z: number, pad = 0) {
  if (y < v.y0 - pad || y > v.y1 + pad) return false;
  if (v.hx !== undefined && v.hz !== undefined) return Math.abs(x - v.x) < v.hx + pad && Math.abs(z - v.z) < v.hz + pad;
  return Math.hypot(x - v.x, z - v.z) < (v.r ?? 0) + pad;
}

/** The first no-fly volume the point is in, or null. `skip` names volumes to ignore. */
export function blockedBy(x: number, y: number, z: number, skip: readonly string[] = [], list: readonly NoFly[] = NO_FLY): NoFly | null {
  for (const v of list) if (!skip.includes(v.name) && inside(v, x, y, z)) return v;
  return null;
}
