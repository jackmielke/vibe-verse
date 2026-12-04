/**
 * Vibe Heights: every number for the tower, and nothing that draws.
 *
 * World metres. The tower stands on block (5, 5) of the district, between the
 * Vibe Arcade (north, across the street) and the Eiffel Tower (south), and
 * faces north onto the street that runs past the Arcade, so it is in view
 * from the plaza.
 */

export const HEIGHTS_RESERVE = { gx: 5, gz: 5, ground: "pave" as const, trees: false };

/** Block centre. `cell(g) = (g - 4) * 40`. */
export const C = { x: 40, z: 40 } as const;

/** The podium, which holds the lobby. Local to C. North (−z) is the front. */
export const LOBBY = { x0: -12, x1: 12, z0: -10, z1: 10.2, h: 8 } as const;
/** The glass front doors, centred on the north face. */
export const DOORWAY = { half: 2.6, h: 4.2 } as const;

/** The shaft above the podium, and the glass crown (the penthouse floor) on top. */
export const SHAFT = { x0: -10, x1: 10, z0: -8, z1: 10, y0: 8.6, y1: 122 } as const;
export const CROWN = { x0: -8, x1: 8, z0: -6, z1: 8, y0: 122, y1: 146 } as const;
/** The Sky Deck is the crown's roof. */
export const DECK_Y = CROWN.y1;
export const SPIRE_TOP = 176;

/** Storey height of the residential floors (the lobby is double height). */
export const STOREY = 3.5;

/** The two elevators, in the lobby's back (south) wall, facing north. Local x. */
export const LIFTS = [-3.2, 3.2] as const;
export const LIFT = { w: 2.0, h: 2.7, depth: 2.4 } as const;
/** The elevator on the roof, in a little headhouse. Local to C. */
export const HEADHOUSE = { x: 0, z: 5.6, w: 4.2, d: 3.0, h: 3.2 } as const;

/** The concierge desk on the east side, the lounge on the west. Local. */
export const DESK = { x: 8.2, z: 0.5, w: 1.1, d: 5.2, h: 1.1 } as const;
export const CONCIERGE = { x: 10.2, z: 0.5 } as const;

/** Where you stand to use things, local, at floor level. */
export const SPOTS = {
  /** In front of each elevator door. */
  lift: LIFTS.map((x) => ({ x, z: LOBBY.z1 - 1.6 })),
  /** Inside the cab while it rides. */
  cab: LIFTS.map((x) => ({ x, z: LOBBY.z1 + 1.1 })),
  desk: { x: DESK.x - 1.6, z: DESK.z },
  deckLift: { x: HEADHOUSE.x, z: HEADHOUSE.z - HEADHOUSE.d / 2 - 1.4 },
  deckCab: { x: HEADHOUSE.x, z: HEADHOUSE.z },
  /** Just inside the front doors, facing the elevators. */
  arrive: { x: 0, z: LOBBY.z0 + 2.2 },
} as const;

/** How close you have to be to a spot to get its prompt. */
export const REACH = 1.9;

/** Inside the lobby: what the chase camera has to come in close for. */
export function inLobby(x: number, y: number, z: number): boolean {
  const lx = x - C.x, lz = z - C.z;
  return y > -1 && y < LOBBY.h - 0.4 && lx > LOBBY.x0 && lx < LOBBY.x1 && lz > LOBBY.z0 && lz < LOBBY.z1 + LIFT.depth;
}

/** On the Sky Deck. */
export function onDeck(x: number, y: number, z: number): boolean {
  const lx = x - C.x, lz = z - C.z;
  return y > DECK_Y - 1 && y < DECK_Y + 6 && lx > CROWN.x0 && lx < CROWN.x1 && lz > CROWN.z0 && lz < CROWN.z1;
}

/** Floor number shown on the indicator for a height (1 is the lobby). */
export function floorAt(y: number): number {
  if (y < LOBBY.h) return 1;
  return Math.min(41, 2 + Math.floor((y - LOBBY.h) / STOREY));
}
