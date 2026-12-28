/**
 * Odd Jobs: every number and every line, kept pure so a test can hold them.
 *
 * Gigi runs a kiosk in the north-east corner of Vibe Plaza and hands out
 * three little jobs: walk a dog round the plaza, run a pizza across town, or
 * drive a cab. They all pay into the one wallet through the city jar
 * (`host.earn`), and the device keeps a daily ceiling so a script cannot
 * farm them; the server's `city_earn` cap (800 a UTC day) sits above that.
 */

export type JobKind = "walk" | "pizza" | "taxi";

/** Gigi's kiosk, and which way she faces (toward the middle of the plaza). */
// The plaza's west edge (it was in the north-east corner, in the arrival view).
export const KIOSK = { x: -11.4, z: 0.2 };

/** Coins a device can earn from odd jobs in one UTC day. */
export const JOBS_DAILY_CAP = 300;

/** Hydrants just inside the plaza's edge, clear of the helicopter, the tree and the truck. */
export const SNIFF_STOPS: Array<{ x: number; z: number; name: string }> = [
  { x: 3, z: -12.8, name: "the north edge" },
  { x: 13, z: 4, name: "the east edge" },
  { x: 13, z: 13, name: "the south-east corner" },
  { x: 5, z: 13, name: "the south edge" },
  { x: -13, z: -3, name: "the west edge" },
  { x: -4, z: -12.8, name: "the north-west side, past the helicopter" },
];

/**
 * Sidewalk spots beside a street, so a cab can pull up and a pizza has a
 * door. Each sits on the sidewalk just inside a block's edge, about a metre
 * from the road.
 */
export const ADDRESSES: Array<{ x: number; z: number; place: string }> = [
  { x: 26.9, z: 2, place: "the Vibe Arcade" },
  { x: -66.9, z: 4, place: "the Police Station" },
  { x: 6, z: 66.9, place: "the Eiffel Tower" },
  { x: 90, z: -26.9, place: "the Space Needle" },
  { x: -45, z: -66.9, place: "the Empire State" },
  { x: -84, z: 66.9, place: "Vibe Commons" },
  { x: -66.9, z: -34, place: "Chinatown" },
  { x: 66.9, z: 40, place: "Dude Heaven" },
  { x: 40, z: 26.9, place: "Vibe Heights" },
  { x: -106.9, z: -40, place: "the Night Market" },
];

export const DOGS: Array<{ name: string; fur: string; dark: string; scale: [number, number, number]; bark: string }> = [
  { name: "Meatball", fur: "#d8b88a", dark: "#2b231d", scale: [1.15, 1.15, 1.15], bark: "Snort. Snort. WOOF." },
  { name: "Noodle", fur: "#8a4b22", dark: "#3a1c0b", scale: [0.95, 0.8, 1.9], bark: "Yip yip yip yip yip!" },
  { name: "Sir Barksalot", fur: "#efe7da", dark: "#6b5a48", scale: [1.7, 1.7, 1.7], bark: "BORF." },
  { name: "Princess Waffles", fur: "#f7d6e0", dark: "#b0607a", scale: [0.9, 0.9, 0.9], bark: "Arf! (She would like a treat.)" },
];

export const CUSTOMERS = ["Kevin", "Dot", "Marcus", "Priya", "Big Lou", "Tamsin", "Hector", "June"];

/** What a pizza customer says at the door, by how hot it got there. */
export function pizzaLine(heat: number, name: string): string {
  if (heat > 0.85) return `${name}: "Still steaming! You're a legend."`;
  if (heat > 0.5) return `${name}: "Nice and warm. Thanks!"`;
  if (heat > 0.15) return `${name}: "Bit lukewarm, but I'm starving."`;
  return `${name}: "It's cold. I'll microwave it. Again."`;
}

/** Things a passenger says on the way, one every few seconds. */
export const PASSENGER_LINES = [
  "Is that the Space Needle? I have never seen it from a car.",
  "My cousin says this city has a wizard. Is that true?",
  "Take the scenic route. Actually no, I'm late.",
  "Do you also do weddings?",
  "I left my umbrella at the Night Market. Long story.",
  "Love what you've done with the car.",
  "Can you honk? Just once. For me.",
  "I'm a dentist. Smile! Okay, good, keep driving.",
];

/** Heat left in a pizza, 1 to 0: full for the first half of par, gone at twice par. */
export function pizzaHeat(elapsed: number, par: number): number {
  if (elapsed <= par / 2) return 1;
  return Math.max(0, Math.min(1, 1 - (elapsed - par / 2) / (par * 1.5)));
}

/** Seconds a run of `dist` metres should take on foot, a little generous. */
export const pizzaPar = (dist: number) => Math.round(18 + dist / 4.5);

export function pizzaPay(dist: number, heat: number): { base: number; tip: number } {
  return { base: 8 + Math.round(dist / 10), tip: Math.round(12 * Math.max(0, Math.min(1, heat))) };
}

/** Seconds a cab ride of `dist` metres should take. */
export const taxiPar = (dist: number) => Math.round(14 + dist / 9);

export function taxiPay(dist: number, elapsed: number): { base: number; tip: number } {
  const par = taxiPar(dist);
  const k = elapsed <= par ? 1 : Math.max(0, 1 - (elapsed - par) / par);
  return { base: 6 + Math.round(dist / 8), tip: Math.round(10 * k) };
}

export function walkPay(bagged: boolean | null): { base: number; tip: number } {
  // null: the dog never went. Lucky you.
  return { base: 20, tip: bagged === false ? 0 : 10 };
}

/** What is left of today's ceiling, given what has been paid. */
export function capRoom(paidToday: number): number {
  return Math.max(0, JOBS_DAILY_CAP - paidToday);
}

/** Three distinct stops for a walk, in a loop that starts near the kiosk. */
export function walkRoute(seed: number): number[] {
  const n = SNIFF_STOPS.length;
  // Start at one of the stops nearest the kiosk, go round the plaza either way.
  const dir = seed % 2 ? 1 : -1;
  const start = (seed >> 1) % 3; // 0, 1 or 2 steps round from the north edge
  const skip = 1 + ((seed >> 3) % 2); // every stop or every other
  const out: number[] = [];
  let i = ((start * dir) % n + n) % n;
  while (out.length < 3) {
    if (!out.includes(i)) out.push(i);
    i = (((i + dir * skip) % n) + n) % n;
  }
  return out;
}

/** A pizza address or a fare, between `min` and `max` metres from (x, z), chosen by `seed`. */
export function pickAddress(x: number, z: number, seed: number, min: number, max: number, not = -1): number {
  const ok: number[] = [];
  ADDRESSES.forEach((a, i) => {
    const d = Math.hypot(a.x - x, a.z - z);
    if (i !== not && d >= min && d <= max) ok.push(i);
  });
  if (!ok.length) {
    // Nothing in the band: the farthest one that is not `not`.
    let best = -1;
    let bd = -1;
    ADDRESSES.forEach((a, i) => {
      const d = Math.hypot(a.x - x, a.z - z);
      if (i !== not && d > bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }
  return ok[((seed % ok.length) + ok.length) % ok.length];
}
