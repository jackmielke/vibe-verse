/**
 * The Vibe Circus's plan: where everything stands, the ring's hoops, the
 * knife booth's balloons, and the arithmetic of a throw.
 *
 * Pure: no three.js, no DOM, so `src/test/cityCircus.test.ts` can check that
 * the island stays clear of its neighbours, that a hoop is only "jumped" when
 * you actually go through it, and that a thrown knife lands where you aimed.
 *
 * Local coordinates throughout: x east, z south, origin at the island's
 * centre, metres. The causeway arrives from the west along local z = 0.
 */

/** Where the island's centre sits in the world, off the east shore. */
export const CIRCUS_AT: [number, number] = [285, 100];
/** The island's radius, and the level of its lawn: high enough that the surf-zone swell (up to about 2.6 m here) never breaks through it. */
export const CIRCUS_R = 50;
export const GY = 2.8;

/**
 * The causeway runs east along the street at world z = 100 (local z = 0),
 * from just inside the city plate to the island's west rim.
 */
export const CAUSE_Z = 100 - CIRCUS_AT[1];
export const CAUSE_X0 = 176 - CIRCUS_AT[0];
export const CAUSE_HALF = 3.6;
export const CAUSE_X1 = -CIRCUS_R + 1.5;
/** The marquee arch over the causeway's end. */
export const GATE_X = CAUSE_X1 + 2.5;

/** The big top: a round tent, its ring, its seats and its doors. */
export const TENT = {
  x: 12,
  z: 0,
  /** Canvas wall radius. */
  r: 22,
  /** Eave height (top of the side wall). */
  wallH: 5.4,
  /** The four king poles stand at this radius, outside the ring curb. */
  poleR: 9.2,
  /** Peak of the cupola. */
  peak: 19,
  /** Half-width of the two doorways (west: the midway, east: backstage). */
  doorHalf: 3.2,
} as const;
export const RING = { x: TENT.x, z: TENT.z, r: 7 } as const;
/** Bleachers: tiers from the aisle out to the wall. */
export const SEATS = { r0: 10.6, depth: 1.9, rise: 0.55, tiers: 4 } as const;
/** The path the animals run round the ring, and where the hoops stand on it. */
export const LAP_R = 4.8;
export interface Hoop {
  /** Angle round the ring (0 = east, +z is south, so PI/2 = south). */
  a: number;
  fire: boolean;
  /** Ring centre height above the sawdust, and the hoop's radius. */
  y: number;
  r: number;
}
export const HOOPS: Hoop[] = [
  { a: 0, fire: false, y: 2.25, r: 1.55 },
  { a: Math.PI, fire: true, y: 2.25, r: 1.55 },
];
/** The drum pedestal the elephant stands on, at the ring's middle. */
export const DRUM = { x: RING.x, z: RING.z, r: 1.15, h: 0.85 } as const;
/** The ringmaster's podium, on the aisle at the ring's north edge. */
export const PODIUM = { x: RING.x, z: RING.z - 8.6 } as const;

/** Balloon Blades, the knife booth on the midway's north side. */
export const BOOTH = {
  x: -24,
  /** The counter you throw from (its front edge). */
  counterZ: -11,
  /** The target board's face. */
  boardZ: -20.5,
  hw: 6.2,
} as const;
/** Where your eyes are at the counter. */
export const THROW_EYE = { x: BOOTH.x, y: GY + 1.62, z: BOOTH.counterZ + 0.6 };
/** The spinning wheel of balloons, centred on the board. */
export const WHEEL = { x: BOOTH.x, y: GY + 2.75, r: 1.25, n: 8, spin: 0.9 };

/** The snack stands on the midway's south side. */
export const STANDS: Array<{ x: number; z: number; kind: "popcorn" | "candy" | "lemonade" }> = [
  { x: -36, z: 11, kind: "popcorn" },
  { x: -24, z: 12, kind: "candy" },
  { x: -12, z: 13.5, kind: "lemonade" },
];

/** The circus train's wagons, parked behind the tent. */
export const WAGONS: Array<{ x: number; z: number; yaw: number; color: number }> = [
  { x: 40, z: -24, yaw: 0.5, color: 0xd6342b },
  { x: 44, z: -12, yaw: 0.25, color: 0x2a62c9 },
  { x: 41, z: 22, yaw: -0.4, color: 0xe9b524 },
];

/**
 * The human cannonball (Kai, Dec 6 2026): a cannon on the north lawn by the
 * midway fires you over the big top into a net on the east lawn.
 */
export const CANNON = { x: -6, z: -24 } as const;
export const NET = { x: 38, z: 6, hw: 3.4, hd: 2.8, h: 1.2 } as const;
/** How high over the cannon's mouth the arc tops out (the tent peaks at 19). */
export const CANNON_ARC = 24;
export const CANNON_FLIGHT = 3.4;

// ---- Where things are ---------------------------------------------------------------

export const ringDist = (x: number, z: number) => Math.hypot(x - RING.x, z - RING.z);

/** On the island or the causeway (local), for showing the circus card. */
export function nearCircus(x: number, z: number) {
  return Math.hypot(x, z) < CIRCUS_R + 8 || (x > CAUSE_X0 - 6 && x < 0 && Math.abs(z - CAUSE_Z) < CAUSE_HALF + 8);
}

/** Inside the big top's wall. */
export const inTent = (x: number, z: number) => ringDist(x, z) < TENT.r;

/**
 * Where a ridden animal may stand: the ring and its aisle, the west doorway
 * out to the midway, and the island's lawn outside the tent and its booths.
 * The bleachers and the canvas are not, and neither is the sea.
 */
export function rideable(x: number, z: number, pad = 0) {
  const d = ringDist(x, z);
  if (d < SEATS.r0 - 0.4 - pad) return true;
  // The west doorway: a corridor from the aisle out through the wall.
  if (x < RING.x && Math.abs(z - RING.z) < TENT.doorHalf - 0.9 - pad && d < TENT.r + 2) return true;
  if (d < TENT.r + 1.4 + pad) return false;
  if (Math.hypot(x, z) > CIRCUS_R - 3 - pad) return false;
  // The knife booth and the snack stands.
  if (x > BOOTH.x - BOOTH.hw - 0.8 - pad && x < BOOTH.x + BOOTH.hw + 0.8 + pad && z > BOOTH.boardZ - 2.5 - pad && z < BOOTH.counterZ + 0.9 + pad) return false;
  for (const s of STANDS) if (Math.abs(x - s.x) < 2.4 + pad && Math.abs(z - s.z) < 2 + pad) return false;
  for (const w of WAGONS) if (Math.hypot(x - w.x, z - w.z) < 4.2 + pad) return false;
  // The arch's posts.
  if (Math.abs(x - GATE_X) < 1.2 && Math.abs(Math.abs(z) - (CAUSE_HALF + 1.1)) < 1) return false;
  return true;
}

/** A hoop's centre on the floor plan, and the way through it (unit vector). */
export function hoopFrame(h: Hoop) {
  const x = RING.x + Math.cos(h.a) * LAP_R;
  const z = RING.z + Math.sin(h.a) * LAP_R;
  // Tangent to the lap: through the hoop is round the ring.
  return { x, z, nx: -Math.sin(h.a), nz: Math.cos(h.a) };
}

/**
 * Did a step from (x0,z0) to (x1,z1) pass through hoop `h`? True only for a
 * step that crosses its plane within `slack` of its middle, whichever way.
 */
export function crossedHoop(h: Hoop, x0: number, z0: number, x1: number, z1: number, slack = h.r * 0.8) {
  const f = hoopFrame(h);
  const s0 = (x0 - f.x) * f.nx + (z0 - f.z) * f.nz;
  const s1 = (x1 - f.x) * f.nx + (z1 - f.z) * f.nz;
  if (s0 === s1 || Math.sign(s0) === Math.sign(s1)) return false;
  const t = s0 / (s0 - s1);
  const cx = x0 + (x1 - x0) * t;
  const cz = z0 + (z1 - z0) * t;
  // Lateral offset along the hoop's plane.
  const lat = Math.abs((cx - f.x) * -f.nz + (cz - f.z) * f.nx);
  return lat < slack;
}

/**
 * Is somebody at (x,z) heading `yaw` lined up to go through hoop `h` in the
 * next `ahead` metres? Used to start the leap a stride early, so the body is
 * at the top of its arc as it passes the ring.
 */
export function hoopAhead(h: Hoop, x: number, z: number, yaw: number, ahead: number) {
  return crossedHoop(h, x, z, x + Math.sin(yaw) * ahead, z + Math.cos(yaw) * ahead, h.r * 0.7);
}

// ---- The knife booth's balloons -----------------------------------------------------

export interface Balloon {
  /** "wheel" balloons ride the wheel; "row" ones slide; "grid" ones stay put. */
  kind: "wheel" | "row" | "grid";
  /** Wheel: angle slot. Row: phase. Grid: fixed spot. */
  i: number;
  x: number;
  y: number;
  color: number;
  golden: boolean;
}

export const BALLOON_COLORS = [0xff3b5c, 0x2fa7ff, 0xffd43b, 0x3ddc84, 0xb36bff, 0xff8a2a];
export const BALLOON_R = 0.27;
export const KNIVES = 15;
export const ROUND_SECONDS = 60;

/** A fresh board. `golden` picks which balloon is the golden one. */
export function freshBoard(golden: number): Balloon[] {
  const out: Balloon[] = [];
  for (let i = 0; i < WHEEL.n; i++) out.push({ kind: "wheel", i, x: 0, y: 0, color: BALLOON_COLORS[i % BALLOON_COLORS.length], golden: false });
  // Two panels of five either side of the wheel.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const col = k % 2;
      const row = Math.floor(k / 2);
      const x = BOOTH.x + side * (2.9 + col * 1.0 + (row === 2 ? 0.5 : 0));
      const y = GY + 1.85 + row * 0.85;
      out.push({ kind: "grid", i: k, x, y, color: BALLOON_COLORS[(k + (side > 0 ? 3 : 0)) % BALLOON_COLORS.length], golden: false });
    }
  }
  for (let i = 0; i < 4; i++) out.push({ kind: "row", i, x: 0, y: GY + 1.12, color: BALLOON_COLORS[(i * 2 + 1) % BALLOON_COLORS.length], golden: false });
  const g = ((golden % out.length) + out.length) % out.length;
  out[g].golden = true;
  return out;
}

/** Where balloon `b` is at time `t` (seconds into the round), on the board's face. */
export function balloonAt(b: Balloon, t: number): { x: number; y: number } {
  if (b.kind === "wheel") {
    const a = (b.i / WHEEL.n) * Math.PI * 2 + t * WHEEL.spin;
    return { x: WHEEL.x + Math.cos(a) * WHEEL.r, y: WHEEL.y + Math.sin(a) * WHEEL.r };
  }
  if (b.kind === "row") {
    // Four ducks-in-a-row balloons sliding along the bottom rail, wrapping.
    const span = 9;
    const u = (((b.i / 4) * span + t * 1.7) % span + span) % span;
    return { x: BOOTH.x - span / 2 + u, y: b.y + Math.sin(t * 3 + b.i) * 0.06 };
  }
  return { x: b.x, y: b.y + Math.sin(t * 1.6 + b.i * 1.3 + b.x) * 0.05 };
}

export const KNIFE_SPEED = 24;
export const KNIFE_G = 7;

/**
 * The launch velocity that carries a knife from `from` to `to` at about
 * `speed`, allowing for gravity, so it lands where you tapped.
 */
export function aimVelocity(from: [number, number, number], to: [number, number, number], speed = KNIFE_SPEED, g = KNIFE_G): [number, number, number] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const d = Math.hypot(dx, dy, dz) || 1;
  const t = d / speed;
  return [dx / t, dy / t + 0.5 * g * t, dz / t];
}

/** Where a knife thrown from `p0` with `v0` is after `t` seconds. */
export function knifeAt(p0: [number, number, number], v0: [number, number, number], t: number, g = KNIFE_G): [number, number, number] {
  return [p0[0] + v0[0] * t, p0[1] + v0[1] * t - 0.5 * g * t * t, p0[2] + v0[2] * t];
}

/** Points for a pop: golden balloons are worth five. */
export const popScore = (b: Balloon) => (b.golden ? 5 : 1);

/** A round's coin prize: a coin a point, ten more for a clean board. */
export function knifePrize(score: number, popped: number, total: number) {
  return score + (popped >= total ? 10 : 0);
}

export function knifeRank(popped: number, total: number) {
  const f = popped / total;
  if (f >= 1) return "🏆 Clean board! The crowd goes wild.";
  if (f >= 0.7) return "🎯 Sharp shooter!";
  if (f >= 0.4) return "🎈 Nice throwing!";
  if (popped > 0) return "😅 A few pops. Again?";
  return "🙈 The balloons win this round.";
}

// ---- Tricks and the crowd -----------------------------------------------------------

export type Trick = "hoop" | "roar" | "drum" | "spray" | "bow" | "leap" | "rear";

export const TRICK_INFO: Record<Trick, { label: string; emoji: string; pay: number; who: "lion" | "elephant" | "both" }> = {
  hoop: { label: "Hoop of fire", emoji: "🔥", pay: 5, who: "lion" },
  roar: { label: "Roar", emoji: "🦁", pay: 2, who: "lion" },
  drum: { label: "Up on the drum", emoji: "🥁", pay: 4, who: "elephant" },
  spray: { label: "Trunk fountain", emoji: "💦", pay: 3, who: "elephant" },
  bow: { label: "Take a bow", emoji: "🙇", pay: 2, who: "both" },
  leap: { label: "Leap", emoji: "💫", pay: 1, who: "both" },
  rear: { label: "Rear up", emoji: "🐘", pay: 2, who: "elephant" },
};

/** The ringmaster's buttons, in order. */
export const RINGMASTER_TRICKS: Trick[] = ["hoop", "roar", "drum", "spray", "bow"];

/** Different tricks inside this many seconds of each other build a streak. */
export const STREAK_WINDOW = 25;
/** A streak this long is a standing ovation. */
export const OVATION_AT = 4;
export const OVATION_PAY = 15;

export const SAVE_KEY = "city.circus";
export const DAILY_CAP = 150;

export interface CircusSave {
  day: string;
  paid: number;
  /** Best knife-booth score ever. */
  best: number;
  /** Hoops jumped, all time. */
  hoops: number;
  ovations: number;
}

export function emptySave(): CircusSave {
  return { day: "", paid: 0, best: 0, hoops: 0, ovations: 0 };
}

export function parseSave(raw: string | null): CircusSave {
  const s = emptySave();
  if (!raw) return s;
  try {
    const o = JSON.parse(raw) as Partial<CircusSave>;
    if (typeof o.day === "string") s.day = o.day;
    if (typeof o.paid === "number" && o.paid >= 0) s.paid = Math.floor(o.paid);
    if (typeof o.best === "number" && o.best >= 0) s.best = Math.floor(o.best);
    if (typeof o.hoops === "number" && o.hoops >= 0) s.hoops = Math.floor(o.hoops);
    if (typeof o.ovations === "number" && o.ovations >= 0) s.ovations = Math.floor(o.ovations);
  } catch {
    /* a bad save is an empty one */
  }
  return s;
}

/** How much of `want` may be paid today, with the day rolled over if it changed. */
export function capPay(s: CircusSave, want: number, today: string): number {
  if (s.day !== today) {
    s.day = today;
    s.paid = 0;
  }
  const n = Math.max(0, Math.min(want, DAILY_CAP - s.paid));
  s.paid += n;
  return n;
}
