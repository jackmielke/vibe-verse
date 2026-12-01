/**
 * Benches you can sit on, wherever they stand in Vibe City.
 *
 * Every building that puts a bench down also lists it here as one plain
 * record, in world coordinates, and the page does the rest: E (or the pill)
 * near one puts you on the nearest spot along it, facing out, holding the
 * `rest-bench` pose from `dances.ts`. Any movement key stands you up, because
 * walking already ends a dance.
 *
 * The cinema and the opera have their own seats (they also move the camera
 * to the screen or the stage) and the ashram's cushions start a meditation,
 * so those stay theirs. This is for the plain benches: the gallery, the park,
 * the zen garden.
 *
 * Pure on purpose, so `src/test/citySeats.test.ts` can check it in node.
 */

export interface Bench {
  /** Centre of the seat, world metres. */
  x: number;
  z: number;
  /** Height of the seat's top surface. */
  top: number;
  /**
   * Which way a sitter faces, as the page's model yaw (forward is
   * `(sin yaw, cos yaw)`). The bench runs across this direction.
   */
  yaw: number;
  /** Half the bench's length, along its run. */
  half: number;
  /** Half its depth, front to back. */
  depth: number;
  /** No back: you can sit facing either way, and the one you look toward wins. */
  backless?: boolean;
  /**
   * Where on the depth axis a sitter's feet go, from the centre toward the
   * front (metres). A backed bench sits you a little forward of its back.
   */
  sitOffset?: number;
}

export interface BenchSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bench: Bench;
}

/** How close you have to be to a bench's edge to sit on it, metres. */
export const BENCH_REACH = 1.1;
/** A body is about this wide; spots stop this far short of a bench's ends. */
const HIP = 0.32;

/**
 * The spot you would sit on: the nearest bench within reach of `p` (and at
 * about the same height), the point along it closest to you, and which way
 * you would face. `lookYaw` (the camera's forward, as a model yaw) picks the
 * side of a backless bench. Null when nothing is in reach.
 */
export function findBench(
  benches: readonly Bench[],
  p: { x: number; y: number; z: number },
  lookYaw = 0,
  reach = BENCH_REACH,
): BenchSpot | null {
  let best: BenchSpot | null = null;
  let bestD = Infinity;
  for (const b of benches) {
    // Feet between a little under the seat (standing beside it) and a little
    // over it (standing on it).
    if (p.y < b.top - 1.2 || p.y > b.top + 0.9) continue;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    // The run is the facing turned a quarter.
    const rx = fz;
    const rz = -fx;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const along = dx * rx + dz * rz;
    const across = dx * fx + dz * fz;
    const outRun = Math.max(0, Math.abs(along) - b.half);
    const outDepth = Math.max(0, Math.abs(across) - b.depth);
    const d = Math.hypot(outRun, outDepth);
    if (d > reach || d >= bestD) continue;
    const room = Math.max(0, b.half - HIP);
    const a = Math.max(-room, Math.min(room, along));
    let yaw = b.yaw;
    let off = b.sitOffset ?? 0;
    if (b.backless) {
      // Face whichever way you are looking, front or back.
      const lx = Math.sin(lookYaw);
      const lz = Math.cos(lookYaw);
      if (lx * fx + lz * fz < 0) {
        yaw = b.yaw + Math.PI;
        off = -off;
      }
    }
    bestD = d;
    best = {
      x: b.x + rx * a + fx * off,
      y: b.top,
      z: b.z + rz * a + fz * off,
      yaw: normYaw(yaw),
      bench: b,
    };
  }
  return best;
}

function normYaw(y: number): number {
  const t = Math.PI * 2;
  let r = y % t;
  if (r > Math.PI) r -= t;
  if (r <= -Math.PI) r += t;
  return r;
}
