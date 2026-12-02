/**
 * The dragon's visits: every twelve minutes the dragon leaves its spot on
 * Vibe Island's lawn, flies over the city and perches on the deck of the VVS
 * Daybreak for five minutes, where anybody on the carrier can walk up and
 * ride it. Then it flies home.
 *
 * A pure function of the wall clock, like the airshow, so everybody sees the
 * dragon in the same place and `?dragon` (or `seek`) can stand it on the
 * carrier for a photograph.
 */

export interface DragonPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bank: number;
  flap: boolean;
}

export type DragonWhere = "island" | "toCarrier" | "carrier" | "toIsland";

export const DRAGON_CYCLE = 720;
const FLY = 30;
const STAY = 300;

/** Its spot on Vibe Island, matching the island's own layout. */
export const islandPerch = (ix: number, iy: number, iz: number): DragonPose => ({ x: ix + 12, y: iy + 2.5, z: iz + 8, yaw: Math.PI, bank: 0, flap: false });
/** On the port side of the deck just aft of the narrow bow, clear of both take-off lanes, facing aft. */
export const CARRIER_PERCH: DragonPose = { x: 180, y: 16 + 2.5, z: 600, yaw: 0, bank: 0, flap: false };

/** Where in its cycle the dragon is at `t` seconds. */
export function dragonPhase(t: number): { where: DragonWhere; u: number; left: number } {
  const c = ((t % DRAGON_CYCLE) + DRAGON_CYCLE) % DRAGON_CYCLE;
  if (c < FLY) return { where: "toCarrier", u: c / FLY, left: FLY - c };
  if (c < FLY + STAY) return { where: "carrier", u: (c - FLY) / STAY, left: FLY + STAY - c };
  if (c < FLY * 2 + STAY) return { where: "toIsland", u: (c - FLY - STAY) / FLY, left: FLY * 2 + STAY - c };
  return { where: "island", u: (c - FLY * 2 - STAY) / (DRAGON_CYCLE - FLY * 2 - STAY), left: DRAGON_CYCLE - c };
}

const ease = (u: number) => u * u * (3 - 2 * u);

/** A flight from a to b: eased along, arcing up over the city in the middle. */
function flight(a: DragonPose, b: DragonPose, u: number): DragonPose {
  const e = ease(u);
  const x = a.x + (b.x - a.x) * e;
  const z = a.z + (b.z - a.z) * e;
  const y = a.y + (b.y - a.y) * e + Math.sin(Math.PI * u) * 45;
  // Facing the way it is going (forward is (sin yaw, cos yaw)); it turns to
  // its resting heading over the last second or two.
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  const settle = Math.max(0, (u - 0.92) / 0.08);
  const lift = Math.max(0, (0.08 - u) / 0.08);
  let yaw = heading;
  const blend = (from: number, to: number, k: number) => {
    let d = to - from;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return from + d * k;
  };
  if (settle > 0) yaw = blend(heading, b.yaw, settle);
  if (lift > 0) yaw = blend(heading, a.yaw, lift);
  return { x, y, z, yaw, bank: Math.sin(Math.PI * 2 * u) * 0.25, flap: true };
}

/** The dragon's pose at `t` seconds, given its island perch. */
export function dragonPoseAt(t: number, island: DragonPose): { pose: DragonPose; where: DragonWhere } {
  const ph = dragonPhase(t);
  if (ph.where === "island") return { pose: island, where: ph.where };
  if (ph.where === "carrier") return { pose: CARRIER_PERCH, where: ph.where };
  if (ph.where === "toCarrier") return { pose: flight(island, CARRIER_PERCH, ph.u), where: ph.where };
  return { pose: flight(CARRIER_PERCH, island, ph.u), where: ph.where };
}
