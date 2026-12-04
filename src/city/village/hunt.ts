/**
 * The Missing Hands: Placida's scavenger hunt.
 *
 * The bell tower's clock has no hands, and the Office of Gentle Guidance says
 * it never did. Five brass pieces of it are hidden round the village, one at a
 * time: each one you pick up gives the clue to the next, and the last sends you
 * into the room nobody mentions, the workshop under the tower, where the clock
 * is put back together and starts telling the real time again.
 *
 * Pure data and one pure step function, so the order and the words can be
 * tested without a renderer. Spots are island-local (the piazza fountain is
 * 0, 0; north is -z, the tower) and stand on open paving.
 */

export interface HuntPiece {
  /** What you find. */
  name: string;
  /** Island-local position; y is above the plateau. */
  x: number;
  y: number;
  z: number;
  /** The clue that leads here, shown before it is found. */
  clue: string;
  /** Said when you pick it up. */
  found: string;
}

/** The arch stands R - 4.5 south of the fountain; R is 44. */
const ARCH_Z = 39.5;

export const HUNT_PIECES: HuntPiece[] = [
  {
    name: "the hour hand",
    x: -12.8, y: 0.9, z: 2,
    clue: "Clue 1 of 5: where there is only one flavour, and it is the best one, look between the parasols.",
    found: "🕐 The hour hand, tucked under a café parasol. Somebody wanted it found.",
  },
  {
    name: "the minute hand",
    x: 0, y: 1.3, z: 3.1,
    clue: "Clue 2 of 5: where the water never stops talking, on the side that faces the sea.",
    found: "🕑 The minute hand, glinting on the fountain's rim.",
  },
  {
    name: "the brass spring",
    x: 15.6, y: 1.2, z: 5.6,
    clue: "Clue 3 of 5: the Office keeps its suggestions sealed with a ribbon. Look beside the box.",
    found: "🌀 A brass spring, wedged behind the suggestion box. Nobody has suggested anything in years.",
  },
  {
    name: "the winding key",
    x: 4.6, y: 0.9, z: ARCH_Z - 2.1,
    clue: "Clue 4 of 5: follow the signpost whose every arm points somewhere unhelpful.",
    found: "🗝️ The winding key, hanging off the signpost. It points, at last, somewhere useful.",
  },
  {
    name: "the escapement",
    x: 0, y: 1.1, z: ARCH_Z - 1.2,
    clue: "Clue 5 of 5: where everybody arrives and nobody seems to leave.",
    found: "⚙️ The escapement, under the arch. That is everything a clock needs.",
  },
];

/** Shown once every piece is found and you have not reached the workshop yet. */
export const HUNT_TO_WORKSHOP = "Take the pieces to the room nobody mentions. Its door is on the north side of the bell tower.";

/** Shown at the start, the first time you set foot on the island. */
export const HUNT_INTRO = "🕰️ The clock in the tower has no hands. The Office says it never had any. Somebody hid the pieces round the village.";

/** Shown when the clock is mended. */
export const HUNT_DONE = "🕰️ You fit the hands, wind the spring, and the tower clock starts ticking for the first time in years. Every villager looks up.";

/** Coins for mending the clock, once per device. */
export const HUNT_REWARD = 40;

/**
 * Progress is one number: 0..5 is how many pieces you hold, 6 is mended.
 * `pickupAt` says which piece (if any) is in reach for this step.
 */
export const HUNT_MENDED = HUNT_PIECES.length + 1;

export function huntClue(step: number): string | null {
  if (step < HUNT_PIECES.length) return HUNT_PIECES[step].clue;
  if (step === HUNT_PIECES.length) return HUNT_TO_WORKSHOP;
  return null;
}

/** True when a player at island-local (x, y above the plateau, z) can take the piece for this step. */
export function canPickUp(step: number, x: number, y: number, z: number): boolean {
  const p = HUNT_PIECES[step];
  if (!p) return false;
  return Math.hypot(x - p.x, z - p.z) < 1.9 && Math.abs(y - p.y) < 3;
}
