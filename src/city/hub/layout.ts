/**
 * Dude Heaven: every number for the building, and nothing that draws.
 *
 * World metres. The building stands on block (6, 5), across the street east
 * of Vibe Heights, and faces north onto the street that runs past the
 * warehouse, so it is in view from the plaza. Five levels stacked on one
 * 26 m footprint, joined by an elevator (a teleport behind closed doors):
 *
 *   1  the Grand Lobby, with the barber shop and the VR lab off the back
 *   2  the bar, the dance floor and the stage
 *   3  the gym
 *   4  the game room: pool and ping pong
 *   R  the courts, on the roof, inside a cage
 *
 * Everything local is relative to `C`, with north (-z) the front.
 */

export const HUB_RESERVE = { gx: 6, gz: 5, ground: "pave" as const, trees: false };

/** Block centre. `cell(g) = (g - 4) * 40`. */
export const C = { x: 80, z: 40 } as const;

/** Half the footprint: the outside walls stand on x = ±HALF and z = ±HALF. */
export const HALF = 13;
export const WALL = 0.35;

export type FloorKey = "lobby" | "club" | "gym" | "games" | "roof";

export interface FloorDef {
  key: FloorKey;
  /** What the elevator panel and the lobby screens call it. */
  name: string;
  /** Under the name on the panel. */
  blurb: string;
  emoji: string;
  /** The number on the button. */
  label: string;
  /** Height of the floor's walking surface. */
  y: number;
  /** Clear height to the ceiling (the roof has sky). */
  h: number;
  accent: string;
}

export const FLOORS: FloorDef[] = [
  { key: "lobby", label: "1", name: "Grand Lobby", blurb: "Barber shop, VR lab, the directory", emoji: "🛎️", y: 0.04, h: 7.9, accent: "#53f3ff" },
  { key: "club", label: "2", name: "The Bar & Stage", blurb: "Drinks, the dance floor, live music", emoji: "🎸", y: 8.2, h: 7.0, accent: "#ff4fd8" },
  { key: "gym", label: "3", name: "Iron Temple", blurb: "Squats, presses, curls, treadmills", emoji: "🏋️", y: 15.5, h: 5.0, accent: "#ffb547" },
  { key: "games", label: "4", name: "Game Room", blurb: "Pool tables and ping pong", emoji: "🎱", y: 20.8, h: 5.0, accent: "#7cff6b" },
  { key: "roof", label: "R", name: "Rooftop Courts", blurb: "Full court, half court, the shootout", emoji: "🏀", y: 26.1, h: 30, accent: "#ff7a3d" },
];

export const floorByKey = (k: FloorKey): FloorDef => FLOORS.find((f) => f.key === k)!;
/** Slab under a floor: its walking surface is the top. */
export const SLAB = 0.3;
/** The parapet round the roof, and the cage on top of it. */
export const PARAPET = 1.2;
export const CAGE = 4.2;
export const ROOF_Y = floorByKey("roof").y;

/** Which floor a height is on (the lowest whose floor is under your feet). */
export function floorAt(y: number): FloorKey {
  let k: FloorKey = "lobby";
  for (const f of FLOORS) if (y >= f.y - 0.6) k = f.key;
  return k;
}

/** The elevator core: the same square on every floor, doors on its north face. */
export const CORE = { x0: -2.6, x1: 2.6, z0: 9, z1: HALF } as const;
/** Where you stand to call it, and where the doors let you out. */
export const LIFT_SPOT = { x: 0, z: 7.4 } as const;

/** The front doors, centred on the north wall of the lobby. */
export const DOOR = { half: 3, h: 4.4 } as const;

/* ------------------------------------------------------------------ */
/* Level 1: the lobby, the barber shop and the VR lab                  */
/* ------------------------------------------------------------------ */

/** The back rooms share the wall at z = BACK_Z with the lobby. */
export const BACK_Z = 1;
export const BARBER = { x0: -HALF, x1: CORE.x0, z0: BACK_Z, z1: HALF, door: { x: -7.6, half: 1.1 } } as const;
export const VR = { x0: CORE.x1, x1: HALF, z0: BACK_Z, z1: HALF, door: { x: 7.6, half: 1.1 } } as const;
/** The directory pylon just inside the doors, a little to the right. */
export const DIRECTORY = { x: 4.2, z: -8.6 } as const;
/** The front desk, left of the doors, facing them. */
export const DESK = { x: -7.5, z: -5.5, w: 5.2, d: 1.2 } as const;
/** Barber chairs face the mirror on the west wall; the spot is the chair. */
export const BARBER_CHAIRS = [{ x: -11.2, z: 4.0 }, { x: -11.2, z: 7.0 }, { x: -11.2, z: 10.0 }] as const;
/** VR pods: round platforms with a ring overhead. */
export const VR_PODS = [{ x: 6.0, z: 5.0 }, { x: 10.2, z: 5.0 }, { x: 6.0, z: 10.0 }, { x: 10.2, z: 10.0 }] as const;
export const POD_R = 1.25;

/* ------------------------------------------------------------------ */
/* Level 2: the bar and the club                                       */
/* ------------------------------------------------------------------ */

/** The bar runs down the west wall; the counter's front face is at x = BAR.x. */
export const BAR = { x: -10.2, z0: -10.5, z1: 4.5, h: 1.12, depth: 0.8 } as const;
/** Stools along the counter, at standing-room x. */
export const STOOL_X = -9.25;
export const STOOLS = [-9.4, -7.8, -6.2, 0.2, 1.8, 3.4] as const;
/** Where you order: the gap in the stools, in front of the taps. */
export const ORDER = { x: -9.3, z: -3.0 } as const;
/** The stage: east wall, facing west. */
export const STAGE = { x0: 6.2, x1: HALF - WALL, z0: -9.5, z1: 5.5, h: 1.0 } as const;
/** The steps up to the stage, on its north-west corner. */
export const STAGE_STEPS = { x: STAGE.x0 - 0.9, z0: -9.5, z1: -7.9 } as const;
/** The dance floor: a grid of light tiles. */
export const DANCE = { x0: -6.8, x1: 4.4, z0: -9, z1: 3, tile: 0.8 } as const;
/** The DJ booth on the north wall, centred over the floor. */
export const DJ = { x: -1.2, z: -11.6 } as const;
/** Booths along the south wall, west of the core. */
export const BOOTHS = [-11, -7.6, -4.2] as const;
export const BOOTH_Z = 10.8;

/* ------------------------------------------------------------------ */
/* Level 3: the gym                                                    */
/* ------------------------------------------------------------------ */

export type Lift = "squat" | "press" | "curl" | "run";
export interface GymStation {
  id: string;
  lift: Lift;
  x: number;
  z: number;
  /** Which way you face while lifting (model yaw: forward is (sin, cos)). */
  yaw: number;
}
/** Mirrors on the north wall: the racks face them. Treadmills face the east windows. */
export const GYM: GymStation[] = [
  { id: "squat-1", lift: "squat", x: -9.6, z: -8.6, yaw: Math.PI },
  { id: "squat-2", lift: "squat", x: -5.4, z: -8.6, yaw: Math.PI },
  { id: "press-1", lift: "press", x: 2.0, z: -8.6, yaw: Math.PI },
  { id: "press-2", lift: "press", x: 6.0, z: -8.6, yaw: Math.PI },
  { id: "curl-1", lift: "curl", x: -10.4, z: -1.6, yaw: -Math.PI / 2 },
  { id: "curl-2", lift: "curl", x: -10.4, z: 2.0, yaw: -Math.PI / 2 },
  { id: "run-1", lift: "run", x: 10.6, z: -3.6, yaw: Math.PI / 2 },
  { id: "run-2", lift: "run", x: 10.6, z: -0.6, yaw: Math.PI / 2 },
  { id: "run-3", lift: "run", x: 10.6, z: 2.4, yaw: Math.PI / 2 },
  { id: "run-4", lift: "run", x: 10.6, z: 5.4, yaw: Math.PI / 2 },
];
export const LIFT_NAMES: Record<Lift, { name: string; emoji: string }> = {
  squat: { name: "Squat", emoji: "🏋️" },
  press: { name: "Overhead press", emoji: "💪" },
  curl: { name: "Dumbbell curls", emoji: "💪" },
  run: { name: "Treadmill sprint", emoji: "🏃" },
};
/** The punching bag in the corner. */
export const BAG = { x: 9.6, z: 9.6 } as const;

/* ------------------------------------------------------------------ */
/* Level 4: the game room                                              */
/* ------------------------------------------------------------------ */

/** Pool tables, long side along z. */
export const POOL_TABLES = [{ x: -8.4, z: -6.0 }, { x: -8.4, z: 2.6 }] as const;
export const POOL = { w: 1.5, l: 2.7, h: 0.8 } as const;
/** Ping pong tables, long side along x. You play from the west end. */
export const PONG_TABLES = [{ x: 6.4, z: -6.4 }, { x: 6.4, z: 2.0 }] as const;
export const PONG = { l: 2.74, w: 1.525, h: 0.76 } as const;

/* ------------------------------------------------------------------ */
/* The roof                                                            */
/* ------------------------------------------------------------------ */

/** The main court, long side along x. Hoops at each end. */
export const COURT = { x0: -11.5, x1: 11.5, z0: -11.2, z1: 1.2 } as const;
export const COURT_CZ = (COURT.z0 + COURT.z1) / 2;
/** Rim centres, metres from C, at rim height. */
export const RIM_Y = 3.05;
export const RIM_R = 0.23;
export const HOOP_E = { x: COURT.x1 - 1.6, z: COURT_CZ } as const;
export const HOOP_W = { x: COURT.x0 + 1.6, z: COURT_CZ } as const;
/** The half court in the south-west corner, its hoop on the south wall. */
export const HALF_COURT = { x0: -12.4, x1: -3.4, z0: 2.6, z1: 12.4 } as const;
export const HOOP_H = { x: (HALF_COURT.x0 + HALF_COURT.x1) / 2, z: HALF_COURT.z1 - 1.4 } as const;
/** The ball rack for the shootout, on the main court's south sideline, near the east hoop. */
export const RACK = { x: 6.0, z: COURT.z1 + 0.9 } as const;
/** The scorer's table, where a full game of Vibe Hoops starts. */
export const SCORER = { x: -1.2, z: COURT.z1 + 1.0 } as const;
/** Bleachers in the south-east corner. */
export const BLEACHERS = { x0: 4.2, x1: 12.2, z0: 4.4, z1: 11.6 } as const;

/** Shootout: five spots round the east hoop's arc, three balls each. */
export const SHOOT_R = 6.4;
export const SHOOT_SPOTS = [-80, -40, 0, 40, 80].map((deg) => {
  const a = (deg * Math.PI) / 180;
  // Round the east hoop, toward the west (into the court).
  return { x: HOOP_E.x - Math.cos(a) * SHOOT_R, z: HOOP_E.z + Math.sin(a) * SHOOT_R };
});
export const BALLS_PER_SPOT = 3;
export const SHOOT_SECONDS = 50;

/* ------------------------------------------------------------------ */
/* The VR arena                                                        */
/* ------------------------------------------------------------------ */

/** Far under the building: a black room with a glowing grid. World coordinates. */
export const HOLO = { x: 80, y: -180, z: 40, half: 18, h: 14 } as const;
export const VR_SECONDS = 60;

/* ------------------------------------------------------------------ */
/* Where you stand to use things                                       */
/* ------------------------------------------------------------------ */

export const REACH = 1.7;

/** `?spawn=hub`: just inside the front doors, looking in. */
export const SPAWN = { x: 0, z: -10.6 } as const;

/** Inside the walls and under the roof slab: the chase camera comes in close. */
export function insideHub(x: number, y: number, z: number): boolean {
  const lx = x - C.x, lz = z - C.z;
  return Math.abs(lx) < HALF && Math.abs(lz) < HALF && y > -1 && y < ROOF_Y - SLAB - 0.2;
}

/** On the roof, inside the cage. */
export function onRoof(x: number, y: number, z: number): boolean {
  const lx = x - C.x, lz = z - C.z;
  return Math.abs(lx) < HALF && Math.abs(lz) < HALF && y >= ROOF_Y - 0.6 && y < ROOF_Y + CAGE + 3;
}

/** Anywhere the building owns: inside, on the roof, or in the VR arena. */
export function inHub(x: number, y: number, z: number): boolean {
  return insideHub(x, y, z) || onRoof(x, y, z) || inHolo(x, y, z);
}

export function inHolo(x: number, y: number, z: number): boolean {
  return Math.abs(x - HOLO.x) < HOLO.half + 2 && Math.abs(z - HOLO.z) < HOLO.half + 2 && y > HOLO.y - 4 && y < HOLO.y + HOLO.h;
}

/** Daily coin cap for everything in the building, per device. */
export const COIN_CAP = 150;

/**
 * The secret (Jack, Dec 6): around Dude Heaven the police are good guys.
 * The circle reaches across the street to the doors; the curb spots are in
 * the near lane of the street in front (z = 20), either side of the canopy,
 * facing east. The officers stand on the building's side of their cars.
 */
export const HAVEN = {
  x: C.x,
  z: C.z,
  r: 34,
  spots: [
    [C.x - 16, C.z - 17.4, Math.PI / 2],
    [C.x + 10, C.z - 17.4, Math.PI / 2],
    [C.x - 22, C.z - 17.4, Math.PI / 2],
    [C.x + 16, C.z - 17.4, Math.PI / 2],
  ] as Array<[number, number, number]>,
};
