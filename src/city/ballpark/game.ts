/**
 * Team games at the Vibe Ballpark: the Vibe Signs against the Column Killers
 * (Jack, Dec 22 2026: "sometimes there's a team that plays against another
 * team"), three innings, on the wall clock.
 *
 * Pure, like the rest of the park's rules: a game is a seed, the seed makes
 * a timeline of plate appearances (`playGame`), and what is happening at any
 * second of it is a lookup (`gameAt`). So everybody at the park sees the
 * same game at the same moment with nothing sent between them, a late
 * arrival walks in on the right inning, and `src/test/cityBallparkGame.test.ts`
 * can play hundreds of them in node.
 */
import { BASE_GAP, FENCE, FOUL, MOUND, PLATE, WINDUP, sprayDir, type Hit } from "./layout";

export interface Team {
  name: string;
  short: string;
  jersey: number;
  pants: number;
  cap: number;
  /** For the scoreboard and the HUD. */
  css: string;
}

/** Visitors bat first. Original names; the spellings are a guess at what was said, and easy to change. */
export const TEAMS: [Team, Team] = [
  { name: "Column Killers", short: "CK", jersey: 0x23252b, pants: 0x8b8f98, cap: 0xe2463c, css: "#ff6b5e" },
  { name: "Vibe Signs", short: "VS", jersey: 0x6a4cff, pants: 0xf2efe6, cap: 0xffd43b, css: "#b9a8ff" },
];

/** A game starts every this many seconds on the UTC clock, at this offset into the slot. */
export const GAME_EVERY = 20 * 60;
export const GAME_OFFSET = 5 * 60;
export const INNINGS = 3;
/** Extra innings stop here, and a tie stands. */
export const MAX_INNINGS = 5;

/** One pitch, windup to the ball dying in the mitt. */
export const PITCH_CYCLE = WINDUP + 0.9 + 1.1;
/** Between half innings, and before the first pitch. */
export const CHANGEOVER = 7;
export const PREGAME = 10;
/** The final score stays up this long. */
export const POSTGAME = 25;

export type PAKind = "strikeout" | "walk" | "groundout" | "flyout" | "single" | "double" | "triple" | "homer";

export interface Move {
  /** Base the runner starts on (0 is the batter at home) and where they finish (4 scores). */
  from: number;
  to: number;
  /** Out on the way (the batter on a groundout). */
  out?: boolean;
}

export interface PA {
  t0: number;
  /** Pitches, and seconds of play after the last one is hit. */
  pitches: number;
  play: number;
  dur: number;
  kind: PAKind;
  /** The half inning: inning number from 1, and 0 for the top (visitors bat), 1 for the bottom. */
  inning: number;
  half: 0 | 1;
  /** The batter's number in the order (0..8), and whether he bats left. */
  batter: number;
  lefty: boolean;
  outsBefore: number;
  outsAfter: number;
  basesBefore: [boolean, boolean, boolean];
  basesAfter: [boolean, boolean, boolean];
  scoreBefore: [number, number];
  scoreAfter: [number, number];
  moves: Move[];
  /** The ball off the bat (in-play kinds only). */
  hit: Hit | null;
  /** Which fielder makes the play (0 P, 1 C, 2 1B, 3 2B, 4 SS, 5 3B, 6 LF, 7 CF, 8 RF). */
  fielder: number;
}

export interface Game {
  seed: number;
  pas: PA[];
  /** Halves: start time of each half inning's changeover. */
  halves: Array<{ t0: number; inning: number; half: 0 | 1 }>;
  /** Seconds, first pitch to the final out (plus the pregame). */
  length: number;
  final: [number, number];
}

/** Where everybody stands, local to the park (x, z). */
export const FIELD_SPOTS: Array<[number, number]> = (() => {
  const at = (phi: number, r: number): [number, number] => {
    const [dx, dz] = sprayDir(phi);
    return [PLATE.x + dx * r, PLATE.z + dz * r];
  };
  return [
    [MOUND.x, MOUND.z],
    [PLATE.x, PLATE.z + 1.3],
    at(0.66, 25),
    at(0.24, 36),
    at(-0.24, 36),
    at(-0.66, 25),
    at(-0.5, FENCE.lf * 0.76),
    at(0, FENCE.cf * 0.76),
    at(0.5, FENCE.rf * 0.76),
  ];
})();

/** The bases (local x, z): 0 home, 1 first (toward right field), 2 second, 3 third. */
export function baseAt(b: number): [number, number] {
  const k = ((b % 4) + 4) % 4;
  if (k === 0) return [PLATE.x, PLATE.z];
  const phi = k === 1 ? Math.PI / 4 : k === 2 ? 0 : -Math.PI / 4;
  const r = k === 2 ? BASE_GAP * Math.SQRT2 : BASE_GAP;
  const [dx, dz] = sprayDir(phi);
  return [PLATE.x + dx * r, PLATE.z + dz * r];
}

function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The ball for each kind of contact, aimed at a fielder or between two. */
function ballFor(kind: PAKind, r: () => number): { hit: Hit; fielder: number } {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  if (kind === "homer") {
    const phi = (r() - 0.5) * 1.1;
    return { hit: { ev: 47 + r() * 5, theta: 0.47 + r() * 0.08, phi, q: 1 }, fielder: phi < -0.25 ? 6 : phi > 0.25 ? 8 : 7 };
  }
  if (kind === "groundout") {
    const f = pick([2, 3, 4, 4, 5]);
    const phi = [0, 0, 0.62, 0.22, -0.22, -0.62][f] + (r() - 0.5) * 0.12;
    return { hit: { ev: 24 + r() * 8, theta: -0.05 - r() * 0.1, phi, q: 0.5, spin: -0.08 }, fielder: f };
  }
  if (kind === "flyout") {
    const f = pick([3, 4, 6, 7, 7, 8]);
    const phi = [0, 0, 0, 0.24, -0.24, 0, -0.5, 0, 0.5][f] + (r() - 0.5) * 0.15;
    const infield = f < 6;
    return { hit: { ev: infield ? 22 + r() * 4 : 30 + r() * 5, theta: infield ? 1.05 + r() * 0.12 : 0.62 + r() * 0.15, phi, q: 0.6 }, fielder: f };
  }
  // Hits find a gap: between the outfielders, or a liner over the infield.
  const gaps = [-0.72, -0.27, 0.27, 0.72];
  const phi = Math.max(-FOUL + 0.06, Math.min(FOUL - 0.06, pick(gaps) + (r() - 0.5) * 0.15));
  const fielder = phi < -0.4 ? 6 : phi > 0.4 ? 8 : 7;
  if (kind === "single") return { hit: { ev: 30 + r() * 5, theta: 0.2 + r() * 0.1, phi, q: 0.7 }, fielder };
  if (kind === "double") return { hit: { ev: 38 + r() * 4, theta: 0.28 + r() * 0.08, phi, q: 0.85 }, fielder };
  return { hit: { ev: 42 + r() * 3, theta: 0.32 + r() * 0.05, phi: phi < 0 ? -0.72 : 0.72, q: 0.9 }, fielder };
}

const PLAY: Record<PAKind, number> = { strikeout: 1.5, walk: 4, groundout: 5.5, flyout: 6.5, single: 6, double: 8, triple: 10, homer: 15 };

/** Plays a whole game from a seed. */
export function playGame(seed: number): Game {
  const r = rng(seed * 7919 + 17);
  const pas: PA[] = [];
  const halves: Game["halves"] = [];
  const score: [number, number] = [0, 0];
  const order = [0, 0];
  // Each team's lineup: a couple of lefties.
  const lefties = [Array.from({ length: 9 }, () => r() < 0.35), Array.from({ length: 9 }, () => r() < 0.35)];
  let t = PREGAME;
  for (let inning = 1; inning <= MAX_INNINGS; inning++) {
    for (const half of [0, 1] as const) {
      // The home side does not bat in the last inning if it is already ahead.
      if (half === 1 && inning >= INNINGS && score[1] > score[0]) break;
      halves.push({ t0: t, inning, half });
      t += CHANGEOVER;
      let outs = 0;
      let bases: [boolean, boolean, boolean] = [false, false, false];
      let guard = 0;
      while (outs < 3 && guard++ < 14) {
        const x = r();
        // Pitchers ahead of hitters, with the odd blast.
        const kind: PAKind =
          x < 0.2 ? "strikeout" : x < 0.27 ? "walk" : x < 0.46 ? "groundout" : x < 0.66 ? "flyout" : x < 0.84 ? "single" : x < 0.91 ? "double" : x < 0.925 ? "triple" : "homer";
        const pitches = kind === "strikeout" ? 3 + Math.floor(r() * 3) : kind === "walk" ? 4 + Math.floor(r() * 2) : 1 + Math.floor(r() * 3);
        const before: [boolean, boolean, boolean] = [...bases];
        const sBefore: [number, number] = [...score];
        const outsBefore = outs;
        const moves: Move[] = [];
        let runs = 0;
        const runners = [3, 2, 1].filter((b) => bases[b - 1]);
        const advance = (n: number, forcedOnly = false) => {
          for (const b of runners) {
            let to = b + n;
            if (forcedOnly) {
              // Only pushed along by the runners behind.
              let forced = true;
              for (let k = 1; k < b; k++) if (!bases[k - 1]) forced = false;
              to = forced ? b + 1 : b;
            }
            moves.push({ from: b, to: Math.min(4, to) });
          }
        };
        let hit: Hit | null = null;
        let fielder = 0;
        if (kind === "strikeout") outs++;
        else if (kind === "walk") {
          advance(1, true);
          moves.push({ from: 0, to: 1 });
        } else {
          const b = ballFor(kind, r);
          hit = b.hit;
          fielder = b.fielder;
          if (kind === "groundout") {
            outs++;
            if (outs < 3) advance(1, true);
            moves.push({ from: 0, to: 1, out: true });
          } else if (kind === "flyout") {
            outs++;
            // Tag up from third on a deep one.
            if (outs < 3 && bases[2] && fielder >= 6) moves.push({ from: 3, to: 4 });
            for (const b2 of [2, 1]) if (bases[b2 - 1]) moves.push({ from: b2, to: b2 });
          } else {
            const n = kind === "single" ? 1 : kind === "double" ? 2 : kind === "triple" ? 3 : 4;
            // On a single a runner on second scores.
            for (const b2 of runners) moves.push({ from: b2, to: Math.min(4, b2 + (kind === "single" && b2 === 2 ? 2 : n)) });
            moves.push({ from: 0, to: n });
          }
        }
        // Apply the moves.
        if (outs < 3 || kind === "flyout") {
          const next: [boolean, boolean, boolean] = [false, false, false];
          const moved = new Set(moves.map((m) => m.from));
          for (let b2 = 1; b2 <= 3; b2++) if (bases[b2 - 1] && !moved.has(b2)) next[b2 - 1] = true;
          for (const m of moves) {
            if (m.out) continue;
            if (m.to >= 4) runs++;
            else if (m.to >= 1) next[m.to - 1] = true;
          }
          bases = outs >= 3 ? [false, false, false] : next;
        } else bases = [false, false, false];
        score[half] += outs >= 3 && kind === "groundout" ? 0 : runs;
        const play = PLAY[kind] + (kind === "flyout" && hit && hit.theta < 0.8 ? 1 : 0);
        const dur = pitches * PITCH_CYCLE + play;
        pas.push({
          t0: t,
          pitches,
          play,
          dur,
          kind,
          inning,
          half,
          batter: order[half],
          lefty: lefties[half][order[half]],
          outsBefore,
          outsAfter: outs,
          basesBefore: before,
          basesAfter: [...bases],
          scoreBefore: sBefore,
          scoreAfter: [...score],
          moves,
          hit,
          fielder,
        });
        order[half] = (order[half] + 1) % 9;
        t += dur;
        // A walk-off ends it on the spot.
        if (half === 1 && inning >= INNINGS && score[1] > score[0]) break;
      }
    }
    if (inning >= INNINGS && score[0] !== score[1]) break;
  }
  return { seed, pas, halves, length: t + POSTGAME, final: [...score] };
}

/** Which game is on at `nowSec` (UTC seconds), if any, and how far into it. */
export function gameSlot(nowSec: number): { seed: number; start: number } {
  const slot = Math.floor((nowSec - GAME_OFFSET) / GAME_EVERY);
  return { seed: slot, start: slot * GAME_EVERY + GAME_OFFSET };
}

export interface GameNow {
  game: Game;
  /** Seconds since the game began. */
  t: number;
  /** The plate appearance on (or the last one, after the final out). */
  pa: PA | null;
  /** Seconds into it. */
  tp: number;
  /** Pitch number in it, and seconds into that pitch; -1 once the ball is in play. */
  pitch: number;
  tPitch: number;
  /** Seconds since the ball was put in play (or the final pitch, for a walk or strikeout). */
  tPlay: number;
  inning: number;
  half: 0 | 1;
  outs: number;
  score: [number, number];
  bases: [boolean, boolean, boolean];
  /** "pregame", "changeover", "live", "final". */
  stage: "pregame" | "changeover" | "live" | "final";
}

const cache = new Map<number, Game>();
export function gameFor(seed: number): Game {
  let g = cache.get(seed);
  if (!g) {
    g = playGame(seed);
    cache.set(seed, g);
    if (cache.size > 4) cache.delete(cache.keys().next().value as number);
  }
  return g;
}

/** What is happening `t` seconds into `game`. */
export function gameAt(game: Game, t: number): GameNow {
  const base = { game, t, pa: null, tp: 0, pitch: -1, tPitch: 0, tPlay: 0 };
  if (t < PREGAME) return { ...base, inning: 1, half: 0, outs: 0, score: [0, 0], bases: [false, false, false], stage: "pregame" };
  const last = game.pas[game.pas.length - 1];
  if (!last || t >= last.t0 + last.dur) {
    return { ...base, pa: null, inning: last?.inning ?? 1, half: last?.half ?? 0, outs: 3, score: [...game.final], bases: [false, false, false], stage: "final" };
  }
  // The plate appearance at t (binary search on t0).
  let lo = 0;
  let hi = game.pas.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (game.pas[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  const pa = game.pas[lo];
  if (t < pa.t0) {
    // In the changeover before this half's first batter.
    return { ...base, inning: pa.inning, half: pa.half, outs: 0, score: [...pa.scoreBefore], bases: [false, false, false], stage: "changeover" };
  }
  const tp = t - pa.t0;
  if (tp >= pa.dur) {
    // Between this half's last out and the next half's first pitch.
    return { ...base, pa, tp, inning: pa.inning, half: pa.half, outs: 3, score: [...pa.scoreAfter], bases: [false, false, false], stage: "changeover" };
  }
  const pitchesT = pa.pitches * PITCH_CYCLE;
  const hitAt = WINDUP + GAME_PITCH_FLIGHT;
  let pitch = -1;
  let tPitch = 0;
  let tPlay = 0;
  if (tp < pitchesT) {
    pitch = Math.floor(tp / PITCH_CYCLE);
    tPitch = tp - pitch * PITCH_CYCLE;
    // The last pitch of a ball in play ends at contact.
    if (pa.hit && pitch === pa.pitches - 1 && tPitch > hitAt) {
      tPlay = tPitch - hitAt;
      pitch = -1;
    }
  } else tPlay = tp - pitchesT + (pa.hit ? PITCH_CYCLE - hitAt : 0);
  return {
    ...base,
    pa,
    tp,
    pitch,
    tPitch,
    tPlay,
    inning: pa.inning,
    half: pa.half,
    outs: pa.outsBefore,
    score: [...pa.scoreBefore],
    bases: [...pa.basesBefore],
    stage: "live",
  };
}

/** The pitch in a team game takes this long from release to the plate. */
export const GAME_PITCH_FLIGHT = 0.68;

/** The game on now, or null between games. */
export function liveGame(nowSec: number): GameNow | null {
  const { seed, start } = gameSlot(nowSec);
  const g = gameFor(seed);
  const t = nowSec - start;
  if (t < 0 || t > g.length) return null;
  return gameAt(g, t);
}

/** Seconds until the next first pitch. */
export function nextGameIn(nowSec: number): number {
  const { start } = gameSlot(nowSec);
  const next = start + GAME_EVERY;
  return Math.max(0, next + PREGAME - nowSec);
}
