/**
 * Vibe Marina, every number. Pure: no three.js, so `src/test/cityMarina.test.ts`
 * can hold the whole harbour to the seabed in node.
 *
 * The marina used to be one timber pier off the west beach at z = 60, pinned
 * between Vibe Hill and Vibe Pier with nowhere to grow (Jack, Dec 20 2026:
 * "pinned up against this random mountain thing ... it could be way bigger").
 * It lives now in the open north-east bay, off the city's north edge street
 * at x = 160, under the Moon, where the ballpark stood before it floated:
 *
 *   - the Marina Plaza, a timber deck over the beach with the sign arch,
 *   - the Promenade, an 8 m boardwalk running 150 m north,
 *   - four finger docks east off it with the slips and the moored fleet,
 *   - the Grand Pier across the north of the basin, where the Mielke Way
 *     (a 1983 Tollycraft 48 cockpit motor yacht, Jack's family's boat) lies
 *     stern-to so her transom faces everybody walking by,
 *   - the stone breakwater on the east with the lighthouse at its tip,
 *   - the Vibe Yacht Club on its own platform at the Grand Pier's east end,
 *   - the hydroplane race dock outside the breakwater and the course of buoy
 *     gates in the open bay south of it,
 *   - and out past the Club, up a causeway, the Vibe Spaceport: an offshore
 *     launch platform whose ship flies to Planet Nova, hanging in the north
 *     sky over the sea.
 *
 * World axes as everywhere in /city: +x east, -z north, y up, sea level 0.
 */

/** Every walkable deck is this high above mean sea level. */
export const DECK = 1.5;

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Deck = Rect & { name: string; y?: number };

/** Where the boardwalk leaves the north edge street. */
export const ENTRANCE = { x: 160, z: -171 } as const;
/** The ramp from the road (y 0) up to the deck, along -z. */
export const RAMP = { x0: 156, x1: 164, zRoad: -170.5, zDeck: -179 } as const;

export const PROM: Deck = { name: "Promenade", x0: 156, x1: 164, z0: -347, z1: -179 };
export const PLAZA: Deck = { name: "Marina Plaza", x0: 142, x1: 206, z0: -228, z1: -186 };
/** Finger docks: z centres, running east from the Promenade. */
export const FINGER_Z = [-250, -272, -294, -316] as const;
export const FINGER = { x0: 164, x1: 234, half: 1.2 } as const;
export const GRAND: Deck = { name: "Grand Pier", x0: 156, x1: 300, z0: -347, z1: -335 };
/** The Vibe Yacht Club's platform, east end of the Grand Pier. */
export const CLUB_DECK: Deck = { name: "Yacht Club", x0: 240, x1: 300, z0: -377, z1: -347 };
/** The clubhouse itself on that platform (a building, solid to walk into). */
export const CLUBHOUSE = { x0: 252, x1: 288, z0: -372, z1: -356, h: 9 } as const;
/** Stone breakwater, walkable along its crown, with a round head for the lighthouse. */
export const BREAKWATER: Deck = { name: "Breakwater", x0: 295, x1: 301, z0: -335, z1: -244 };
export const BREAK_HEAD: Deck = { name: "Lighthouse", x0: 291, x1: 305, z0: -246, z1: -232 };
export const LIGHTHOUSE = { x: 298, z: -239, r: 2.4, h: 17 } as const;
/** The race dock, outside the breakwater, where the hydroplanes wait. */
export const RACE_DOCK: Deck = { name: "Race Dock", x0: 301, x1: 336, z0: -320, z1: -316 };

export const FINGERS: Deck[] = FINGER_Z.map((z, i) => ({ name: `Dock ${String.fromCharCode(65 + i)}`, x0: FINGER.x0, x1: FINGER.x1, z0: z - FINGER.half, z1: z + FINGER.half }));

/** Every low deck: collision boxes at DECK, and walls for the boats. */
export const DECKS: Deck[] = [PROM, PLAZA, ...FINGERS, GRAND, CLUB_DECK, BREAKWATER, BREAK_HEAD, RACE_DOCK];

// ---- The spaceport ------------------------------------------------------------------

/** The offshore launch platform, on legs, its deck this high. */
export const PAD_Y = 4;
export const PLATFORM: Deck = { name: "Vibe Spaceport", x0: 322, x1: 382, z0: -422, z1: -362, y: PAD_Y };
/** The causeway from the Club to the platform, climbing DECK to PAD_Y in steps. */
export const CAUSEWAY = { x0: 300, x1: 322, z0: -372, z1: -364, steps: 14 } as const;
/** The launch pad's centre and radius, on the platform. */
export const PAD = { x: 364, z: -402, r: 11 } as const;
/** The departures gate: E here flies you to Nova. */
export const GATE = { x: 344, z: -386 } as const;
/** The terminal building (Googie, swoopy roof), solid. */
export const TERMINAL = { x0: 326, x1: 350, z0: -418, z1: -404, h: 6 } as const;

/** Planet Nova: a small world in the north sky with a flat sky city on top. */
export const NOVA = {
  x: 60,
  z: -660,
  /** The plaza's floor. */
  top: 300,
  /** Plaza radius. */
  plaza: 46,
  /** The planet's sphere; its top is cut flat at the plaza. */
  r: 95,
  /** Where the ship lands, local to the plaza centre. */
  pad: { x: 0, z: 24 },
} as const;
/** The sphere's centre height: the plaza is the circle where it is cut. */
export const NOVA_CY = NOVA.top - Math.sqrt(NOVA.r * NOVA.r - NOVA.plaza * NOVA.plaza);

/** Strips of floor (boxes) that cover Nova's round plaza, inside its rim. */
export function novaFloor(): Rect[] {
  const out: Rect[] = [];
  const R = NOVA.plaza - 0.5;
  const band = 8;
  for (let z0 = -R; z0 < R - 0.01; z0 += band) {
    const z1 = Math.min(R, z0 + band);
    // The narrower end of the band decides the width, so no box overhangs.
    const zz = Math.max(Math.abs(z0), Math.abs(z1));
    const hw = Math.sqrt(Math.max(0, R * R - zz * zz));
    if (hw < 2) continue;
    out.push({ x0: NOVA.x - hw, x1: NOVA.x + hw, z0: NOVA.z + z0, z1: NOVA.z + z1 });
  }
  return out;
}

// ---- The boats -----------------------------------------------------------------------

export interface Home {
  x: number;
  z: number;
  /** Heading: forward is (sin yaw, cos yaw), so 0 is bow south (+z). */
  yaw: number;
}

/** 48 ft 2 in on deck: the Tollycraft's hull length in metres. */
export const TOLLY_LEN = 14.68;
/** Beam 15 ft 2 in. */
export const TOLLY_BEAM = 4.62;
/** Draught 3 ft 8 in. */
export const TOLLY_DRAFT = 1.12;
/** Swim step behind the transom. */
export const TOLLY_STEP = 0.62;

export const HOMES = {
  // The speedboat lies alongside Dock A's south face, bow east.
  speedboat: { x: 222, z: FINGER_Z[0] + FINGER.half + 1.45, yaw: Math.PI / 2 },
  // The Mielke Way lies stern-to the Grand Pier, bow south into the basin,
  // so her name faces the pier. A 0.5 m gap and the swim step behind her.
  mielke: { x: 262, z: GRAND.z1 + 0.5 + TOLLY_STEP + TOLLY_LEN / 2, yaw: 0 },
  // The hydroplanes on either side of the race dock, bows to the open bay.
  hydro1: { x: 322, z: RACE_DOCK.z1 + 1.9, yaw: Math.PI / 2 },
  hydro7: { x: 322, z: RACE_DOCK.z0 - 1.9, yaw: Math.PI / 2 },
} satisfies Record<string, Home>;

/** Moored boats that only ride the swell: kind, where, heading, length, beam. */
export type MooredKind = "sail" | "cruiser" | "sportfish" | "trawler" | "superyacht";
export interface Moored extends Home {
  kind: MooredKind;
  len: number;
  beam: number;
  /** The name on her transom, and on the "Take her out" prompt. */
  name: string;
}

/** Alongside a finger: `side` -1 is its north face, +1 its south face. */
function along(i: number, x: number, side: -1 | 1, kind: MooredKind, len: number, beam: number, name: string, flip = false): Moored {
  return { kind, len, beam, name, x, z: FINGER_Z[i] + side * (FINGER.half + beam / 2 + 0.35), yaw: flip ? -Math.PI / 2 : Math.PI / 2 };
}

export const MOORED: Moored[] = [
  along(0, 186, -1, "sail", 10, 3.2, "Salt Shaker"),
  along(0, 206, -1, "cruiser", 12, 3.8, "Nauti Buoy", true),
  along(1, 184, 1, "sportfish", 13, 4.2, "Reel Vibes"),
  along(1, 220, 1, "sail", 11, 3.4, "Knot Today", true),
  along(1, 192, -1, "trawler", 12, 4.2, "Slow Poke"),
  along(1, 224, -1, "cruiser", 11, 3.6, "Wake Up Call"),
  along(2, 182, 1, "sail", 9, 3, "Breeze Louise", true),
  along(2, 206, 1, "sportfish", 12, 4, "Hooked on Vibes"),
  along(2, 196, -1, "cruiser", 14, 4.2, "Aqua Holic"),
  along(3, 186, 1, "trawler", 13, 4.4, "Tug of Love", true),
  along(3, 214, 1, "sail", 12, 3.6, "Seas the Day"),
  // The superyacht along the breakwater's inner face, bow south.
  { kind: "superyacht", len: 40, beam: 8, name: "Stargazer", x: 289, z: -296, yaw: 0 },
];

// ---- The hydroplane course ------------------------------------------------------------

/** An oval of buoy gates in the open bay south of the race dock. Gate 0 (north) is start and finish. */
export const COURSE = { x: 360, z: -222, rx: 38, rz: 60, gates: 8, half: 8, start: -Math.PI / 2 } as const;

export function gateAt(i: number) {
  const a = COURSE.start + (i / COURSE.gates) * Math.PI * 2;
  const x = COURSE.x + Math.cos(a) * COURSE.rx;
  const z = COURSE.z + Math.sin(a) * COURSE.rz;
  // Radial direction: the gate spans across the course.
  const nx = Math.cos(a) / COURSE.rx;
  const nz = Math.sin(a) / COURSE.rz;
  const nl = Math.hypot(nx, nz);
  return { x, z, rx: nx / nl, rz: nz / nl };
}

/**
 * Where a hull can never go: decks, the platform and the causeway. The moored
 * boats used to be walls here too; since they can be driven (Jack, Dec 22)
 * they are craft, and hulls keep off each other in `marina.ts`.
 */
export function boatWalls(): Rect[] {
  const walls: Rect[] = DECKS.map(({ x0, x1, z0, z1 }) => ({ x0, x1, z0, z1 }));
  walls.push({ x0: PLATFORM.x0, x1: PLATFORM.x1, z0: PLATFORM.z0, z1: PLATFORM.z1 });
  walls.push({ x0: CAUSEWAY.x0, x1: CAUSEWAY.x1, z0: CAUSEWAY.z0, z1: CAUSEWAY.z1 });
  return walls;
}

/** A walkable box in a boat's own space (x across, z forward, y up from the waterline). */
export interface Slab {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  base: number;
  top: number;
}

/** How far a moored hull sits under the swell: big hulls sit deeper. */
export const mooredSink = (m: Pick<Moored, "kind">) => (m.kind === "superyacht" ? 0.6 : 0.25);
/** Hull height of each kind, keel to sheer plus 0.5 (`hull()` in harbor.ts). */
export const mooredHullH = (m: Pick<Moored, "kind">) => (m.kind === "sail" ? 1.6 : m.kind === "trawler" ? 2.2 : m.kind === "superyacht" ? 3.4 : 1.8);

/**
 * Half the width of a moored hull at a point along it (`zn` -1 stern to +1
 * bow), from the outline in harbor.ts: near full beam aft, closing to the
 * stem over the last `bow` of the length.
 */
export function mooredHalfBeam(m: Pick<Moored, "kind" | "beam">, zn: number) {
  const bow = m.kind === "sail" ? 0.5 : m.kind === "superyacht" ? 0.36 : 0.45;
  const B = m.beam / 2;
  const k = 1 - bow;
  if (zn <= k) return B * 0.92;
  return B * 0.92 * Math.sqrt(Math.max(0, (1 - zn) / bow));
}

/**
 * What you can stand on aboard a moored boat, in the boat's own space with
 * the waterline at 0 (before it sinks by `mooredSink`): the deck in slices
 * that follow the hull in to the bow, the cabin roofs, a sportfisher's tower,
 * a trawler's and a cruiser's canvas tops, a superyacht's three decks.
 */
export function mooredSlabs(m: Moored): Slab[] {
  const out: Slab[] = [];
  const L = m.len;
  const B = m.beam;
  const deck = mooredHullH(m) - 0.4;
  const N = 6;
  for (let i = 0; i < N; i++) {
    const a = -1 + (2 * i) / N;
    const b = -1 + (2 * (i + 1)) / N;
    const w = Math.min(mooredHalfBeam(m, a), mooredHalfBeam(m, b)) - 0.05;
    if (w < 0.25) continue;
    out.push({ x0: -w, x1: w, z0: (a * L) / 2, z1: (b * L) / 2, base: -0.6, top: deck });
  }
  const box = (w: number, d: number, zc: number, base: number, top: number) => out.push({ x0: -w / 2, x1: w / 2, z0: zc - d / 2, z1: zc + d / 2, base, top });
  if (m.kind === "sail") {
    box(B * 0.55, L * 0.3, L * 0.02, deck, 1.725);
  } else if (m.kind === "superyacht") {
    box(B * 0.86, L * 0.62, -L * 0.04, deck, 5.9);
    box(B * 0.74, L * 0.44, -L * 0.08, 5.9, 8.2);
    box(B * 0.6, L * 0.26, -L * 0.06, 8.2, 10.2);
  } else {
    const cabW = B * 0.72;
    const lift = m.kind === "trawler" ? 0.3 : 0;
    box(cabW, L * 0.42, L * 0.02, deck, 2.6 + lift);
    if (m.kind === "sportfish") box(cabW * 0.8, 1.6, L * 0.05, 5.36, 5.44);
    else if (m.kind === "trawler") box(cabW * 0.9, L * 0.3, 0, 4.25, 4.35);
    else box(cabW * 0.9, L * 0.28, -L * 0.05, 3.86, 3.94);
  }
  return out;
}

/** Where the skipper stands aboard a moored boat, in the same space as `mooredSlabs`. */
export function mooredHelm(m: Moored): [number, number, number] {
  if (m.kind === "superyacht") return [0, 10.2, m.len * 0.03];
  return [0, mooredHullH(m) - 0.4, -m.len * (m.kind === "sail" ? 0.36 : 0.33)];
}

// ---- The flight to Nova ----------------------------------------------------------------

/** Seconds into a flight: countdown, climb, cruise, descent, landed. */
export const FLIGHT = { countdown: 6, climb: 9, cruise: 13, descent: 8 } as const;
export const FLIGHT_T = FLIGHT.countdown + FLIGHT.climb + FLIGHT.cruise + FLIGHT.descent;
/** Height the ship climbs to over the pad, and starts its descent from over the destination. */
export const CLIMB_H = 150;
export const DESCENT_H = 110;

export type V3 = [number, number, number];
export const PORT_PAD: V3 = [PAD.x, PAD_Y, PAD.z];
export const NOVA_PAD: V3 = [NOVA.x + NOVA.pad.x, NOVA.top, NOVA.z + NOVA.pad.z];

export type FlightPhase = "countdown" | "climb" | "cruise" | "descent" | "landed";

const ease = (t: number) => t * t * (3 - 2 * t);
const easeIn = (t: number) => t * t;
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

function bez(a: number, b: number, c: number, d: number, u: number) {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
}

/**
 * Where the ship is `t` seconds into a flight from `from` to `to` (both pad
 * centres, on the floor). Pure, so a seek is the same as waiting. The ship
 * goes straight up, arcs over on a Bezier whose ends are vertical (so the
 * climb and the descent meet it without a kink) and settles straight down.
 */
export function flightAt(t: number, from: V3, to: V3): { p: V3; phase: FlightPhase } {
  const { countdown, climb, cruise, descent } = FLIGHT;
  if (t < countdown) return { p: [...from], phase: "countdown" };
  let s = t - countdown;
  const top0: V3 = [from[0], from[1] + CLIMB_H, from[2]];
  const top1: V3 = [to[0], to[1] + DESCENT_H, to[2]];
  if (s < climb) {
    // Accelerating off the pad; the last stretch blends into the arc's speed.
    const k = easeIn(s / climb) * 0.7 + (s / climb) * 0.3;
    return { p: [from[0], from[1] + CLIMB_H * k, from[2]], phase: "climb" };
  }
  s -= climb;
  if (s < cruise) {
    // Half linear, half eased: it leaves the climb and meets the descent at
    // about the speed they run at, rather than stopping dead at either end.
    const u = 0.5 * (s / cruise) + 0.5 * ease(s / cruise);
    const apex = Math.max(top0[1], top1[1]) + 80;
    const p: V3 = [
      bez(top0[0], top0[0], top1[0], top1[0], u),
      bez(top0[1], apex, apex, top1[1], u),
      bez(top0[2], top0[2], top1[2], top1[2], u),
    ];
    return { p, phase: "cruise" };
  }
  s -= cruise;
  if (s < descent) {
    const k = easeOut(s / descent);
    return { p: [to[0], to[1] + DESCENT_H * (1 - k), to[2]], phase: "descent" };
  }
  return { p: [...to], phase: "landed" };
}

// ---- The Nova Beam: a way up without the ship ------------------------------------------

/**
 * A glowing tractor beam from a pad on the spaceport's north-east corner up to
 * the rim of Nova's plaza (Kai, Dec 20 2026: a way up into Planet Nova). You
 * ride it standing, no seat, no countdown; E on either pad.
 */
export const BEAM_T = 20;
export const BEAM_PORT: V3 = [374, PAD_Y, -370];
/** On Nova's plaza, toward the port, clear of the ship's pad. */
export const BEAM_NOVA: V3 = (() => {
  const dx = PORT_PAD[0] - NOVA.x;
  const dz = PORT_PAD[2] - NOVA.z;
  const d = Math.hypot(dx, dz);
  return [NOVA.x + (dx / d) * 36, NOVA.top, NOVA.z + (dz / d) * 36] as V3;
})();

/** A point on the beam, u from 0 (the port's pad) to 1 (Nova's). */
export function beamPoint(u: number): V3 {
  const a = BEAM_PORT;
  const b = BEAM_NOVA;
  return [
    bez(a[0], a[0], b[0], b[0], u),
    bez(a[1], a[1] + 230, b[1] + 90, b[1], u),
    bez(a[2], a[2], b[2], b[2], u),
  ];
}

/** Where a rider is `t` seconds into a ride, up (to Nova) or down. Eased at both ends. */
export function beamAt(t: number, up: boolean): V3 {
  const k = Math.max(0, Math.min(1, t / BEAM_T));
  const e = k * k * (3 - 2 * k);
  return beamPoint(up ? e : 1 - e);
}
