/**
 * The Night Market's numbers and words, kept pure so a test can hold them.
 *
 * One city block west of Chinatown, block (1, 3): centred at x -120, z -40,
 * 28 m square, its open side on the parade street (z = -20). By day it is the
 * Vibe Farmers Market; when San Francisco's real sun is down (the same clock
 * as the sky, `src/city/sfClock.ts`) the same stalls turn into the Night
 * Market. Every stall has a day self and a night self, and so does what you
 * can do at it.
 */

export const MARKET = { x: -120, z: -40 } as const;
/** Half the block (28 m), inside the kerb. */
export const MARKET_HALF = 13.4;
/** Things that move stop when nobody is this close. */
export const MARKET_WAKE_R = 140;
/** How near a counter you have to be for E. */
export const ACT_R = 2.6;
/** Ground level inside a reserved block. */
export const GY = 0.02;

export type StallId = "gloves" | "lanterns" | "fortune" | "food1" | "food2" | "food3" | "food4" | "food5";

export interface StallSide {
  name: string;
  emoji: string;
  /** What E does, on the button. */
  verb: string;
  /** Awning colours: [stripe a, stripe b]. */
  awning: [string, string];
}

export interface Stall {
  id: StallId;
  /** Centre of the counter's front edge, where the shopper stands. */
  x: number;
  z: number;
  /** Direction the stall faces (toward the aisle), radians about +y, 0 = +z. */
  face: number;
  day: StallSide;
  night: StallSide;
}

// Rows face each other across a 12 m aisle running north from the parade
// street; two more close the north end.
const W = MARKET.x - 8.5;
const E = MARKET.x + 8.5;
const RIGHT = Math.PI / 2; // facing +x
const LEFT = -Math.PI / 2; // facing -x
const SOUTH = 0; // facing +z, toward the parade street

export const STALLS: Stall[] = [
  {
    id: "gloves",
    x: W, z: MARKET.z + 6, face: RIGHT,
    day: { name: "Big Foam Hands", emoji: "🖐️", verb: "Try on foam hands", awning: ["#ffd23f", "#2f6fdb"] },
    night: { name: "Glow Gloves", emoji: "🧤", verb: "Put on Glow Gloves", awning: ["#21e6ff", "#ff3fd1"] },
  },
  {
    id: "lanterns",
    x: E, z: MARKET.z + 6, face: LEFT,
    day: { name: "Balloon Cart", emoji: "🎈", verb: "Let a balloon go", awning: ["#ff6b8b", "#ffffff"] },
    night: { name: "Sky Lanterns", emoji: "🏮", verb: "Float a sky lantern", awning: ["#c8102e", "#ffb000"] },
  },
  {
    id: "fortune",
    x: W, z: MARKET.z - 1, face: RIGHT,
    day: { name: "Free Advice", emoji: "👵", verb: "Ask Grandma Vee", awning: ["#9be15d", "#ffffff"] },
    night: { name: "Fortune Cat", emoji: "🐱", verb: "Get a fortune", awning: ["#ffcf3f", "#c8102e"] },
  },
  {
    id: "food1",
    x: E, z: MARKET.z - 1, face: LEFT,
    day: { name: "Fresh Fruit", emoji: "🍑", verb: "Grab a sample", awning: ["#ff8a3d", "#ffffff"] },
    night: { name: "Dumpling Cart", emoji: "🥟", verb: "Eat a dumpling", awning: ["#ff3b3b", "#2a1a12"] },
  },
  {
    id: "food2",
    x: W, z: MARKET.z - 8, face: RIGHT,
    day: { name: "Fresh Bread", emoji: "🥖", verb: "Smell the bread", awning: ["#d9a066", "#fff3d6"] },
    night: { name: "Takoyaki", emoji: "🐙", verb: "Eat takoyaki", awning: ["#ff7a1a", "#1a1a2a"] },
  },
  {
    id: "food3",
    x: E, z: MARKET.z - 8, face: LEFT,
    day: { name: "Honey & Jam", emoji: "🍯", verb: "Taste the honey", awning: ["#ffb700", "#ffffff"] },
    night: { name: "Boba Lab", emoji: "🧋", verb: "Order a boba", awning: ["#b46cff", "#1a1030"] },
  },
  {
    id: "food4",
    x: MARKET.x - 4, z: MARKET.z - 11, face: SOUTH,
    day: { name: "Coffee Bike", emoji: "☕", verb: "Get a coffee", awning: ["#6b4226", "#f5e6cc"] },
    night: { name: "Glow Candy", emoji: "🍭", verb: "Buy glow candy", awning: ["#39ff88", "#ff3fd1"] },
  },
  {
    id: "food5",
    x: MARKET.x + 4, z: MARKET.z - 11, face: SOUTH,
    day: { name: "Flower Stall", emoji: "💐", verb: "Smell the flowers", awning: ["#ff9ad5", "#ffffff"] },
    night: { name: "Neon Noodles", emoji: "🍜", verb: "Slurp noodles", awning: ["#ff2d55", "#00e5ff"] },
  },
];

/** Stall width along its front, depth back from the front, counter height. */
export const STALL_W = 4.4;
export const STALL_D = 2.4;
export const COUNTER_H = 1.0;

/** Where you stand to shop at a stall (just in front of its counter). */
export function standAt(s: Stall): { x: number; z: number } {
  return { x: s.x + Math.sin(s.face) * 1.2, z: s.z + Math.cos(s.face) * 1.2 };
}

/** The nearest stall you are close enough to use, if any. */
export function nearestStall(x: number, z: number, r = ACT_R): Stall | null {
  let best: Stall | null = null;
  let bd = r * r;
  for (const s of STALLS) {
    const p = standAt(s);
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d <= bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

export function inMarket(x: number, z: number, pad = 0): boolean {
  return Math.abs(x - MARKET.x) <= MARKET_HALF + pad && Math.abs(z - MARKET.z) <= MARKET_HALF + pad;
}

/** The arrival point for `?spawn=market`: inside the south entrance, looking up the aisle. */
export const SPAWN = { x: MARKET.x, z: MARKET.z + 11.5, yaw: Math.PI } as const;

// ---- Words -----------------------------------------------------------------
// Scripted, no model: free to run and the same for everybody.

export const FOOD_LINES: Record<Exclude<StallId, "gloves" | "lanterns" | "fortune">, { day: string[]; night: string[] }> = {
  food1: {
    day: [
      "A peach sample. It was so good you said 'wow' out loud, alone.",
      "You tried a grape. The farmer watched you like it was a job interview.",
      "Free melon cube. You took three. The farmer saw. The farmer always sees.",
    ],
    night: [
      "Six dumplings. You ate seven. Nobody can explain it.",
      "Soup dumpling. You burned your tongue and regret nothing.",
      "The dumpling cart lady says you are too skinny. You are a game character.",
    ],
  },
  food2: {
    day: [
      "You smelled the sourdough for eleven seconds. The baker allowed it.",
      "A baguette under each arm. You are now legally French.",
      "Warm bread. You feel like a cartoon floating toward a windowsill.",
    ],
    night: [
      "Takoyaki. The bonito flakes are dancing. You dance back.",
      "Hot octopus balls. You say 'hot hot hot' and keep going.",
      "The takoyaki guy flips forty at once without looking. Show off.",
    ],
  },
  food3: {
    day: [
      "Lavender honey. A bee followed you for half a block.",
      "Strawberry jam on a tiny spoon. You licked the tiny spoon. Bold.",
      "The honey man says his bees are 'very chill'. You believe him.",
    ],
    night: [
      "Taro boba, extra pearls. You are now 40 percent tapioca.",
      "You sucked up a pearl so hard it hit the back of your throat. Worth it.",
      "Mango boba with popping pearls. Every sip is a tiny surprise party.",
    ],
  },
  food4: {
    day: [
      "Oat milk latte. The barista drew a heart. Or a butt. Hard to say.",
      "Cold brew. You can now see sounds.",
      "The coffee bike guy pedals to grind the beans. Calves of steel.",
    ],
    night: [
      "Glow candy. Your tongue is green now. It will be green for a while.",
      "You bit a light-up lollipop. Your face glows from the inside.",
      "Neon gummy worms. One of them moved. Probably.",
    ],
  },
  food5: {
    day: [
      "You smelled a rose. It smelled like a rose. Incredible.",
      "Sunflowers taller than you. You feel judged by them.",
      "The flower lady tucked a daisy behind your ear. You look great.",
    ],
    night: [
      "Neon noodles. You slurped so loud the whole market turned around.",
      "Spicy noodles. Your soul left your body for a second and came back.",
      "Noodle so long it is still going. You are still eating it. Help.",
    ],
  },
};

/** Grandma Vee, by day: unasked-for, mostly sound. */
export const ADVICE_LINES = [
  "Grandma Vee: Wear a jacket. The fog does not care about your plans.",
  "Grandma Vee: Call your mother. Or your robot. Whoever raised you.",
  "Grandma Vee: Never trust a pigeon that makes eye contact.",
  "Grandma Vee: If the cable car is full, walk. Your legs work.",
  "Grandma Vee: Drink water. You look like a raisin with a jetpack.",
  "Grandma Vee: Do not jetpack into the bay again. I saw that.",
  "Grandma Vee: Eat a vegetable. The flower stall does not count.",
  "Grandma Vee: The best parking spot is the one you walk from.",
  "Grandma Vee: Be nice to the dumpling lady. She remembers faces.",
  "Grandma Vee: Sleep is free. Take some.",
];

/** The Fortune Cat, by night: waves, then decides your future. */
export const FORTUNE_LINES = [
  "Fortune Cat: A stranger will high five you. Do not leave them hanging.",
  "Fortune Cat: Tonight you will find a coin. Tomorrow you will lose it at Balloon Blades.",
  "Fortune Cat: Your lucky number is the number of dumplings you can eat.",
  "Fortune Cat: Something big is coming. Probably the party bus.",
  "Fortune Cat: The fog hides many things. Mostly other fog.",
  "Fortune Cat: You will dance at the club. Badly. With joy.",
  "Fortune Cat: Look up. A lantern is carrying somebody's wish.",
  "Fortune Cat: The Wizard knows your name. He will not say how.",
  "Fortune Cat: Great fortune awaits those who pet cats. Pet me.",
  "Fortune Cat: Help! I am trapped in a fortune cat factory.",
  "Fortune Cat: The moon is watching you dance. It approves.",
  "Fortune Cat: Your gloves will glow brighter than your future. Both are bright.",
];

export const GLOVE_LINES = {
  foamOn: "Big Foam Hands on. You are now number one at everything.",
  glowOn: "Glow Gloves on. Wave them around, they leave trails.",
  off: "Gloves off. Your hands feel small and ordinary again.",
  clapFoam: "FOAM CLAP. It made no sound at all.",
  clapGlow: "GLOW CLAP!",
} as const;

/** Pick a line deterministically from a counter, so repeats cycle rather than clump. */
export function pickLine(lines: readonly string[], n: number): string {
  return lines[((n % lines.length) + lines.length) % lines.length];
}

// ---- Things in the air -----------------------------------------------------

/** How long a released lantern or balloon stays up before it fades out. */
export const FLOAT_LIFE = 70;
/** Most lanterns/balloons in the air at once (the pool). */
export const FLOAT_MAX = 24;
/** Seconds between lanterns other shoppers let go, at night. */
export const AMBIENT_EVERY = 7;

/**
 * Where a released lantern (or balloon) is `t` seconds after letting go from
 * (x, y, z). Pure, so a frozen frame and a live one agree. It rises steadily,
 * drifts east on the sea breeze and wobbles.
 */
export function floatAt(x: number, y: number, z: number, t: number, seed: number, balloon: boolean): { x: number; y: number; z: number; fade: number } {
  const rise = balloon ? 1.6 : 1.05;
  const drift = 0.35 + (seed % 7) * 0.04;
  const wob = Math.sin(t * 0.9 + seed) * (0.6 + t * 0.02);
  const fade = t < 1 ? t : t > FLOAT_LIFE - 8 ? Math.max(0, (FLOAT_LIFE - t) / 8) : 1;
  return {
    x: x + t * drift + wob,
    y: y + t * rise * (1 - Math.exp(-t * 0.8)) + Math.min(t, 1) * 0.6,
    z: z + Math.cos(t * 0.7 + seed * 1.3) * (0.5 + t * 0.015) - t * 0.08,
    fade,
  };
}

/** The district block the market takes over (see `reserve` in `src/city/district.ts`). */
export const MARKET_RESERVE = { gx: 1, gz: 3, ground: "pave" as const, trees: false };
