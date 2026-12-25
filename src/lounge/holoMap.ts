/**
 * The map on the lounge table, without the light show: what is on it, where
 * you are looking, and how a place in Vibe City becomes a place over the
 * table. Pure: no three, no DOM. City metres in, lounge metres out.
 */
import { busAt } from "@/city/partyBus/route";
import { carAt } from "@/city/cableCar/layout";
import { RAIL, railAt, trainS } from "@/city/fair/layout";
import { bedHeight } from "@/city/ocean";

export type V3 = [number, number, number];
export interface HoloPlace {
  id: string; name: string; line: string;
  /** `/city?spawn=`, and other words somebody might look for it by. */ spawn: string; more?: string;
  /** Where its label hangs, and how many metres round it fill the table. */ at: V3; r: number;
  /** Shown from far away. */ big?: boolean; /** Floats: the map comes up to meet it, instead of keeping the ground on the table. */ sky?: boolean;
  /** For things that never stop: where it is, by the wall clock in seconds. */ now?(t: number): V3;
}
const cable = (t: number): V3 => { const c = carAt(t, 0); return [c.x, 14, c.z]; };
export const HOLO_PLACES: HoloPlace[] = [
  { id: "plaza", name: "Vibe Plaza", line: "The middle of everything. Every street starts here.", spawn: "hub", at: [0, 12, 0], r: 90, big: true },
  { id: "burj", name: "Burj Vibe", line: "The tallest tower. Walk off the board on the Sky Deck and land in the lake.", spawn: "burj", more: "tallest tower, Sky Deck and Sky Jump", at: [0, 250, -80], r: 235, big: true },
  { id: "heights", name: "Vibe Heights", line: "Forty storeys of homes. The Penthouse has a grand view and a grand price.", spawn: "heights", more: "apartment tower", at: [40, 182, 40], r: 180 },
  { id: "cntower", name: "CN Tower", line: "There is a glass floor. You will not want to stand on it. You will.", spawn: "cntower", at: [-120, 205, -120], r: 200 },
  { id: "chinatown", name: "Chinatown", line: "Lanterns wall to wall, dim sum at Auntie Mei's, and a dragon every ten minutes.", spawn: "chinatown", more: "dragon gate", at: [-60, 34, -52], r: 70 },
  { id: "market", name: "Night Market", line: "A farmers market until dark. Then it turns over.", spawn: "market", more: "Farmers Market by day", at: [-120, 18, -40], r: 60 },
  { id: "dude", name: "Dude Heaven", line: "Five floors of neon: a bar, a gym, a stage and courts on the roof.", spawn: "dudeheaven", more: "bar, gym, courts, barber, VR", at: [80, 46, 40], r: 70 },
  { id: "biz", name: "Vibe Biz Row", line: "Four little shops for sale. The till fills while you sleep.", spawn: "biz", more: "own a shop", at: [0, 14, -40], r: 60 },
  { id: "roadster", name: "Volt Skyport", line: "The flying car lives here. Hold the jump key and let go of the road.", spawn: "roadster", more: "flying car", at: [160, 26, -80], r: 80 },
  { id: "pier", name: "Vibe Pier", line: "One turn of the Sunset Wheel, timed for the sun.", spawn: "pier", more: "Sunset Wheel and carousel", at: [-325, 48, -60], r: 110, big: true },
  { id: "hill", name: "Vibe Hill", line: "Two cable cars and the most crooked street in the city.", spawn: "hill", more: "cable cars and the Crooked Street", at: [-268, 52, 128], r: 110 },
  { id: "opera", name: "Vibe Opera House", line: "White sails on the south shore. The seats are better than the singing.", spawn: "opera", at: [-60, 44, 262], r: 90 },
  { id: "flipper", name: "Flipper", line: "Step into the ring on the beach. Come out as a dolphin.", spawn: "flipper", more: "ride a dolphin, orca, shark, swordfish or otter", at: [-100, 12, 208], r: 70 },
  { id: "world", name: "The World", line: "You are here. The ship voted 82 to 81 to stay the winter.", spawn: "theworld", more: "residence ship off the south shore", at: [40, 48, 440], r: 130, big: true },
  { id: "park", name: "Vibe Park", line: "Hypernova climbs 54 metres and gives all of them back at once.", spawn: "park", more: "Hypernova coaster, Sky Drop, Star Swing", at: [285, 76, 325], r: 120, big: true },
  { id: "circus", name: "Vibe Circus", line: "Sir Pounce the lion takes riders. Sir Pounce decides which ones.", spawn: "circus", more: "big top", at: [285, 40, 100], r: 80 },
  { id: "island", name: "Vibe Island", line: "The floating island where a Wizard grants wishes, for everybody to see.", spawn: "island", at: [330, 158, -30], r: 100, big: true, sky: true },
  { id: "statue", name: "The Spirit of Vibes", line: "She has held that torch up for a very long time.", spawn: "statue", more: "harbour statue", at: [320, 70, -60], r: 70 },
  { id: "marina", name: "Vibe Marina", line: "Every boat drives. The Mielke Way is the one with her name in script.", spawn: "marina", at: [215, 34, -290], r: 130 },
  { id: "spaceport", name: "Vibe Spaceport", line: "Flights to Planet Nova. No luggage limit has ever been found.", spawn: "spaceport", more: "flights to Planet Nova", at: [344, 50, -384], r: 80 },
  { id: "nova", name: "Planet Nova", line: "A ringed world, one short flight from the marina.", spawn: "nova", at: [60, 402, -660], r: 200, big: true, sky: true },
  { id: "placida", name: "Placida", line: "An island village that has never once been in a hurry.", spawn: "placida", more: "island village", at: [140, 50, -400], r: 100 },
  { id: "airport", name: "Vibe Airport", line: "The security robot has seen everything. Except, possibly, you.", spawn: "airport", at: [-135, 66, -466], r: 130 },
  { id: "jungle", name: "The Glass Jungle", line: "A rainforest in a glass ball. Mango the jaguar is in no hurry to meet you.", spawn: "glassjungle", more: "floating rainforest dome", at: [-360, 146, -460], r: 110, big: true, sky: true },
  { id: "peak", name: "Powder Peak", line: "Snow all year, for reasons nobody has looked into.", spawn: "ski", more: "ski world", at: [-560, 168, -470], r: 190 },
  { id: "blueprint", name: "Planet Blueprint", line: "The Bureau ordered one perfect ball. A seed had other ideas.", spawn: "blueprint", more: "canyons, stairs, the round door", at: [-520, 226, 120], r: 140, big: true, sky: true },
  { id: "ballpark", name: "Vibe Ballpark", line: "Hit it over the short wall in right and it lands in the sea.", spawn: "ballpark", more: "Home Run Derby", at: [-420, 104, 330], r: 110, sky: true },
  { id: "lifestar", name: "The Life Star", line: "A blue planet that opens like a flower. There is a big red button.", spawn: "lifestar", more: "command center, the Cradle", at: [-70, 578, 450], r: 230, big: true, sky: true },
  { id: "safari", name: "Vibe Safari", line: "Lions, giraffes, and a path that is only mostly fenced.", spawn: "zoo", more: "zoo", at: [515, 26, -160], r: 110 },
  { id: "colosseum", name: "The Colosseum", line: "Four laps, three rivals, one gold chariot.", spawn: "colosseum", more: "chariot race", at: [595, 34, -20], r: 80 },
  { id: "pyramid", name: "The Great Pyramid", line: "The door is on the west face. The way out is through the top.", spawn: "pyramid", at: [860, 112, -60], r: 130, big: true },
  { id: "watchers", name: "The Watchers", line: "Fourteen stone heads. Seven are awake.", spawn: "watchers", more: "stone heads", at: [590, 22, -316], r: 80 },
  { id: "fair", name: "Vibe '64", line: "A World's Fair of tomorrow, with a monorail to prove it.", spawn: "fair", more: "World's Fair", at: [590, 44, 252], r: 100, big: true },
  { id: "falls", name: "Thunder Falls", line: "You hear it a long time before you see it.", spawn: "falls", at: [735, 40, 262], r: 100 },
  { id: "moon", name: "The Moon", line: "Bring a golf ball.", spawn: "moon", at: [360, 184, -200], r: 90, sky: true },
  { id: "bus", name: "The Party Bus", line: "On its rounds right now, with a dance floor on the roof. It will slow down for you.", spawn: "bus", at: [0, 10, 0], r: 60, now: (t) => { const b = busAt(t); return [b.x, 9, b.z]; } },
  { id: "cable", name: "Cable car", line: "Ringing its way up the hill this minute.", spawn: "cablecar", more: "cable cars and the Crooked Street", at: [-200, 14, 140], r: 60, now: cable },
  { id: "monorail", name: "Skyline Monorail", line: "One lap of tomorrow, then another.", spawn: "monorail", at: [540, 14, 230], r: 60, now: (t) => { const p = railAt(trainS(t)); return [p.x, RAIL.y + 4, p.z]; } },
];
/** How to hold the map for a place: the ground stays above the table top, sky things come down to eye level. */
export function viewOf(p: HoloPlace, t: number): Omit<View, "turn"> { const a = placeAt(p, t); return { x: a[0], z: a[2], r: p.r, y: p.sky ? a[1] - p.r * 0.45 : Math.max(5, Math.min(a[1] * 0.4, p.r * 0.24)) }; }
export const placeAt = (p: HoloPlace, t: number): V3 => (p.now ? p.now(t) : p.at);

/** What the table shows when you first open it. */
export const HOME = { x: 40, y: 18, z: 10, r: 430 };
export const NEAR = 55, FAR = 1050;
export interface View { x: number; y: number; z: number; /** City metres from the middle of the table to its rim. */ r: number; turn: number }
/** City to lounge: `reach` is the disc in lounge metres, `c` its middle. */
export function toTable(p: V3, v: View, reach: number, c: V3): V3 {
  const k = reach / v.r, x = (p[0] - v.x) * k, z = (p[2] - v.z) * k, a = Math.cos(v.turn), b = Math.sin(v.turn);
  return [c[0] + x * a + z * b, c[1] + (p[1] - v.y) * k, c[2] - x * b + z * a];
}
/** Lounge to city, for a finger on the disc. */
export function toCity(x: number, z: number, v: View, reach: number, c: V3): { x: number; z: number } {
  const k = v.r / reach, u = x - c[0], w = z - c[2], a = Math.cos(v.turn), b = Math.sin(v.turn); return { x: v.x + (u * a - w * b) * k, z: v.z + (u * b + w * a) * k };
}
/**
 * Hands on it. What was under each hand stays under it: one hand slides the
 * city, or turns it when it has hold of the rim, two also stretch and turn it.
 * Changes `v`; `from` and `to` are the hands a frame ago and now.
 */
export function heldTo(v: View, from: readonly (readonly [number, number, number])[], to: readonly (readonly [number, number, number])[], reach: number, c: V3): void {
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)); const angle = (x: number, z: number) => Math.atan2(z, x);
  if (!from.length || from.length !== to.length) return;
  if (from.length === 1) {
    const [a] = from, [b] = to; if (Math.hypot(a[0] - c[0], a[2] - c[2]) > reach * 0.86) { v.turn -= wrap(angle(b[0] - c[0], b[2] - c[2]) - angle(a[0] - c[0], a[2] - c[2])); return; }
    const p = toCity(a[0], a[2], v, reach, c), q = toCity(b[0], b[2], v, reach, c); v.x += p.x - q.x; v.z += p.z - q.z; return;
  }
  const [a, b] = from, [d, e] = to; const m = toCity((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, v, reach, c); const was = Math.hypot(b[0] - a[0], b[2] - a[2]), is = Math.hypot(e[0] - d[0], e[2] - d[2]);
  if (was > 0.04 && is > 0.04) { v.r = Math.max(NEAR, Math.min(FAR, (v.r * was) / is)); v.turn -= wrap(angle(e[0] - d[0], e[2] - d[2]) - angle(b[0] - a[0], b[2] - a[2])); }
  const n = toCity((d[0] + e[0]) / 2, (d[2] + e[2]) / 2, v, reach, c); v.x += m.x - n.x; v.z += m.z - n.z;
}
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "");
/** Places whose name or line has every word of the question, best first. */
export function findPlaces(q: string): HoloPlace[] {
  const w = plain(q).split(" ").filter((x) => x && !["the", "to", "take", "me", "go", "show"].includes(x)); if (!w.length) return HOLO_PLACES;
  const score = (p: HoloPlace) => { const n = plain(p.name), all = `${n} ${plain(p.line)} ${p.spawn} ${plain(p.more ?? "")}`; if (!w.every((x) => all.includes(x))) return 0; return n.startsWith(w[0]) ? 4 : n.includes(w[0]) ? 3 : 1; };
  return HOLO_PLACES.map((p) => [score(p), p] as const).filter((x) => x[0]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}
/** Is a point on the map land? For the sound a tap makes. */
export const isLand = (x: number, z: number) => bedHeight(x, z) > 0;
