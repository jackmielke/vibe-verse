/**
 * The raid: Life versus Death, in the Bloom Dock.
 *
 * Skeletons fly in at the mouth in ships of their own, pour out and open fire.
 * They cannot aim. The Green Hats, small round robots, come out of the two
 * doors nobody is ever let through and hold the line with seed blasters. A
 * skeleton that takes a seed turns into a flower bed; a robot that takes a
 * bolt has a nap until somebody wakes it. One bar decides it: every skeleton
 * on its feet drags it toward death, every flower bed pushes it back.
 *
 * It goes on whether you fight, watch or leave, and it does not always end the
 * same way: each raid is dealt one twist, and there are six endings.
 *
 * Pure: no three.js, no canvas (`src/test/cityLifeStarRaid.test.ts` plays it
 * to the end). Coordinates are the station's own.
 */
import { CRATES, DECK, MOUTH, PODS, R, SEALED, type V3 } from "./layout";

export const RAID = {
  /** Seconds from the button to the first ships setting down. */
  land: 12,
  /** When the doors nobody goes through open. */
  doors: 8.4,
  between: 3,
  start: 0.5,
  bloom: 0.022,
  bossHit: 0.006,
  hit: 0.035,
  nap: 0.035,
  wake: 0.02,
  drain: 0.0026,
  /** The share of shots that are even meant for you, and for a robot. */
  luck: 0.022,
  luckBot: 0.075,
  boltSpeed: 15,
  seedSpeed: 38,
  reload: 0.2,
  bossHp: 22,
  /** A Green Hat: seconds between seeds, and the share that land (Kai, Dec 27 2026: they were too good a shot). */
  botEvery: 3,
  botAim: 0.36,
  /** After the end: how long before the dock is as it was. */
  after: 34,
} as const;

export type Kind = "grunt" | "pot" | "captain";
export const WAVES: Kind[][] = [
  ["grunt", "grunt", "grunt", "grunt", "pot", "grunt"],
  ["grunt", "pot", "grunt", "grunt", "pot", "grunt", "pot", "grunt", "grunt"],
  ["captain", "grunt", "pot", "grunt", "grunt", "pot", "grunt", "pot", "grunt", "grunt"],
];
const AT_ONCE = [5, 6, 6];

/**
 * Hard mode, the black button beside the red one (Jack, Dec 27 2026: "this is
 * too easy, we need a harder mode"). The skeletons have had a lesson in
 * aiming, bring friends and come faster; the Green Hats are no better a shot.
 * Everybody in the dock plays the same one: the mode travels in the share.
 */
export const HARD = {
  luck: 0.06,
  luckBot: 0.2,
  /** Wave one is no longer a free one. */
  luckFirst: 0.04,
  botAim: 0.26,
  drain: 1.25,
  hit: 0.05,
  extra: 1,
  bossHp: 34,
  more: [["grunt", "pot", "grunt"], ["pot", "grunt", "grunt", "pot"], ["grunt", "pot", "grunt", "grunt"]] as Kind[][],
} as const;

/** One a raid. What it is, you find out. */
export type Twist = "none" | "bonk" | "nightshift" | "blackout" | "danceoff" | "soup" | "wrong";
const DEAL: Twist[] = ["none", "bonk", "nightshift", "nightshift", "blackout", "danceoff", "soup", "soup", "wrong"];
export const twistOf = (seed: number): Twist => DEAL[Math.floor(rngFrom(seed * 7 + 3)() * DEAL.length)];

export type Ending = "bloom" | "line" | "nap" | "soup" | "wrong" | "lost";
export const ENDINGS: Record<Ending, { name: string; text: string; won: boolean; css: string }> = {
  bloom: { name: "Full Bloom", text: "Every last one of them is a flower bed. The dock has never smelled better.", won: true, css: "#7dffa0" },
  line: { name: "They Held the Line", text: "It was close. The Green Hats would like it known that they were never worried.", won: true, css: "#8fe8ff" },
  nap: { name: "The Big Nap", text: "Every robot was asleep by the end. Somebody still won it. Nobody saw who.", won: true, css: "#ffd166" },
  soup: { name: "They Came for the Soup", text: "The last skeletons put their blasters down and asked about lunch. They have hats now.", won: true, css: "#ffb36b" },
  wrong: { name: "Wrong Address", text: "The Captain checked the map. They wanted a different station. They were very embarrassed.", won: true, css: "#b79bff" },
  lost: { name: "Under New Management", text: "The skeletons took the dock. They have no idea what to do with it.", won: false, css: "#c08bff" },
};
export const ENDING_IDS = Object.keys(ENDINGS) as Ending[];

export type Mode = "arrive" | "walk" | "aim" | "pile" | "cheer" | "leave";
export interface Skeleton {
  id: number;
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  mode: Mode;
  /** Seconds in this mode. */
  t: number;
  hp: number;
  to: [number, number];
  /** Shots still to come in this volley, and at whom: a robot's index, or -1 for you. */
  volley: number;
  mark: number;
  next: number;
  /** Metres walked, for the legs. */
  stride: number;
  /** Fades after a shot or a hit, for the drawing. */
  kick: number;
  hurt: number;
  scale: number;
  /** Given a green hat, and lunch. */
  hat?: boolean;
}
/** A Green Hat. */
export interface Bot {
  x: number;
  z: number;
  yaw: number;
  to: [number, number];
  /** Asleep. */
  nap: boolean;
  /** Seconds you have stood by it. */
  nudge: number;
  next: number;
  hop: number;
  kick: number;
  t: number;
  /** Not out of its door yet. */
  wait: number;
}
export interface Shot {
  p: V3;
  v: V3;
  t: number;
  /** Bolts: who fired it. Seeds: who it is after, or -1. */
  who: number;
  /** Seeds: yours. */
  mine?: boolean;
  /** Bolts: it has already gone by you. */
  past?: boolean;
}
export type Phase = "coming" | "fight" | "over";
export type Ev =
  | { k: "doors"; night: boolean }
  | { k: "wave"; n: number }
  | { k: "arrive"; s: Skeleton }
  | { k: "shoot"; s: Skeleton }
  | { k: "spit"; mine: boolean }
  | { k: "near"; s: number }
  | { k: "ouch"; s: number }
  | { k: "nap"; bot: number }
  | { k: "wake"; bot: number }
  | { k: "oops"; s: Skeleton; by: number }
  | { k: "trip"; s: Skeleton }
  | { k: "clang"; s: Skeleton }
  | { k: "bloom"; s: Skeleton; mine: boolean }
  | { k: "splat"; at: V3; seed: boolean }
  | { k: "dark"; on: boolean }
  | { k: "dance"; on: boolean }
  | { k: "end"; how: Ending };

const LO: V3 = [-39, DECK, -152];
const HI: V3 = [39, 27, -84.4];

// ---- Their ships --------------------------------------------------------------------------

/** Where each sets down: two raiders, and the Captain's, which is bigger. Nose to the hall. */
export const BERTHS: Array<{ x: number; z: number; scale: number }> = [
  { x: -11, z: -134, scale: 1 },
  { x: 11, z: -134, scale: 1 },
  { x: 0, z: -143, scale: 1.32 },
];
export const SHIP_Y = DECK + 2.9;
/** Once round the planet and in at the mouth, station coordinates. */
const ROUTE: V3[] = [
  [70, 80, -520], [70, 44, -330], [125, 22, -165], [184, 14, -20], [140, 34, 130], [0, 46, 194], [-140, 34, 130], [-186, 14, -20], [-130, 8, -170], [-34, 5, -248], [0, 3, -188],
];
const FLY = RAID.land - 0.6;

const spline = (pts: V3[], u: number): V3 => {
  const n = pts.length - 1;
  const k = Math.max(0, Math.min(n - 1e-6, u * n));
  const i = Math.floor(k), f = k - i;
  const g = (j: number) => pts[Math.max(0, Math.min(n, j))];
  const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
  return [0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f)) as V3;
};

/**
 * Where raider `i` (0 and 1, or 2 for the Captain) is, `t` seconds into its own
 * flight. The Captain skips the lap. Null before it starts.
 */
export function shipAt(i: number, t: number): { p: V3; down: number } | null {
  if (t < 0) return null;
  const b = BERTHS[i];
  const last: V3[] = [[b.x * 0.55, 2, -164], [b.x, SHIP_Y + 3 * b.scale, b.z - 2], [b.x, SHIP_Y + (b.scale - 1) * 2.4, b.z]];
  const pts = i === 2 ? [[-20, 60, -520] as V3, [-14, 24, -330] as V3, [0, 5, -215] as V3, ...last] : [...ROUTE.map(([x, y, z], j): V3 => (j > 8 ? [x + b.x * 0.4, y, z + i * 4] : [x + b.x * 0.9, y + (i ? 9 : -5), z])), ...last];
  const T = i === 2 ? 5 : FLY;
  const k = Math.min(1, t / T);
  // A long rush, then brakes.
  const u = k < 0.8 ? k * 1.06 : 0.848 + 0.152 * (1 - (1 - (k - 0.8) / 0.2) ** 2);
  return { p: spline(pts, u), down: Math.max(0, Math.min(1, (t - T) / 0.7)) };
}
/** The one that misses the door, bounces off the planet and goes home (the "bonk" twist). */
export const BONK = { at: 11, spot: [-52, 52, -148] as V3 } as const;
export function bonkAt(t: number): V3 | null {
  if (t < 0 || t > BONK.at + 5) return null;
  if (t < BONK.at) return spline([...ROUTE.slice(0, 9).map(([x, y, z]): V3 => [x, y + 26, z]), [-96, 60, -205], BONK.spot], t / BONK.at);
  const q = t - BONK.at;
  return [BONK.spot[0] - 34 * q, BONK.spot[1] + 30 * q - 11 * q * q, BONK.spot[2] - 46 * q];
}
/** How far a point is from the hull. */
export const offHull = (p: V3) => Math.hypot(...p) - R;
export const inMouthAt = (p: V3) => Math.hypot(p[0], p[1] - MOUTH.y) < MOUTH.r;

// ---- The floor ----------------------------------------------------------------------------

/** What everybody walks round: the seedships, the raiders, the crates. */
const ROUND: Array<[number, number, number]> = [
  ...PODS.map(([x, z]): [number, number, number] => [x, z, 4.8]),
  ...BERTHS.map((b): [number, number, number] => [b.x, b.z, 4 * b.scale]),
  ...CRATES.map(([x, z, w]): [number, number, number] => [x, z, w * 0.72]),
];
const FLOOR = { x: 20, z0: -127, z1: -88 } as const;
/** Where they step out of each ship. */
const HATCH: Array<{ at: [number, number]; first: [number, number] }> = BERTHS.map((b) => ({ at: [b.x, b.z + 5.6 * b.scale], first: [b.x * 1.1, b.z + 5.6 * b.scale + 3] }));

export function rngFrom(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
}

export type Battle = ReturnType<typeof createBattle>;

/** Where the Green Hats stand: a line across the dock in front of the hall. */
const LINE: Array<[number, number]> = [[-2.6, -103.4], [2.6, -103.4], [-7.4, -102.2], [7.4, -102.2], [-12.2, -100.4], [12.2, -100.4], [-16.6, -98], [16.6, -98], [-5, -98.6], [5, -98.6], [-10, -96.4], [10, -96.4]];
const CREW = 8;

const turnTo = (a: number, want: number, k: number) => a + Math.atan2(Math.sin(want - a), Math.cos(want - a)) * Math.min(1, k);

export function createBattle(seed: number, hard = false) {
  const rand = rngFrom(seed);
  const twist = twistOf(seed);
  const waves = WAVES.map((w, i) => (hard ? [...w, ...HARD.more[i]] : [...w]));
  const bossHp = hard ? HARD.bossHp : RAID.bossHp;
  const atOnce = AT_ONCE.map((n) => n + (hard ? HARD.extra : 0));
  // The ship that missed the door had two of them on board.
  if (twist === "bonk") waves[0].splice(-2);
  const list: Skeleton[] = [];
  const bots: Bot[] = [];
  const bolts: Shot[] = [];
  const seeds: Shot[] = [];
  /** Turned to flowers here or on a friend's screen, whether or not it has arrived yet. */
  const gone = new Set<number>();
  let events: Ev[] = [];
  let phase: Phase = "coming";
  let how: Ending | null = null;
  let t = 0;
  let wave = -1;
  let waveT = 0;
  let endT = 0;
  let sent = 0;
  let rest = 0;
  let gap = 0;
  let life: number = RAID.start;
  let reload = 0;
  let shots = 0;
  let hits = 0;
  let blooms = 0;
  let mine = 0;
  let safe = 0;
  /** The twist, once it has begun: seconds into it. */
  let twistT = -1;
  /** When the Captain's ship set out. */
  let captainAt: number | null = null;

  const crew = (from: number, n: number) => {
    for (let i = from; i < from + n; i++) {
      const door = SEALED[i % 2];
      bots.push({ x: door.x + door.side * -1.2, z: door.z + (rand() - 0.5) * 1.6, yaw: (door.side * Math.PI) / 2, to: LINE[i % LINE.length], nap: false, nudge: 0, next: 1.5 + rand() * 2, hop: rand() * 6, kick: 0, t: 0, wait: Math.floor((i - from) / 2) * 0.55 + rand() * 0.2 });
    }
  };
  const free = (x: number, z: number) => ROUND.every(([cx, cz, r]) => Math.hypot(x - cx, z - cz) > r + 0.8);
  /** Somewhere to shoot from: nearer the hall the worse it is going for you. */
  const spot = (): [number, number] => {
    const front = -109 + (1 - life) * 6;
    for (let i = 0; i < 20; i++) {
      const x = (rand() * 2 - 1) * FLOOR.x;
      const z = Math.min(FLOOR.z1, front - rand() * 13);
      if (free(x, z)) return [x, z];
    }
    return [rand() < 0.5 ? -6 : 6, -121];
  };
  const chest = (s: Skeleton): V3 => [s.x, DECK + (s.mode === "pile" ? 0.4 : 1.25) * s.scale, s.z];
  const set = (s: Skeleton, mode: Mode) => {
    s.mode = mode;
    s.t = 0;
  };
  const dancing = () => twist === "danceoff" && twistT >= 0 && twistT < 8;
  const dark = () => twist === "blackout" && twistT >= 0 && twistT < 10;

  const send = () => {
    const kind = waves[wave][sent];
    const id = wave * 100 + sent;
    const h = HATCH[kind === "captain" ? 2 : (sent + wave) % 2];
    sent++;
    if (gone.has(id)) return;
    const s: Skeleton = {
      id, kind, x: h.at[0], z: h.at[1], yaw: 0, mode: "arrive", t: 0,
      hp: kind === "captain" ? bossHp : kind === "pot" ? 2 : 1,
      to: h.first, volley: 0, mark: -1, next: 0, stride: rand() * 6, kick: 0, hurt: 0,
      scale: kind === "captain" ? 2.15 : 1.12 + rand() * 0.16,
    };
    list.push(s);
    events.push({ k: "arrive", s });
  };

  /** One bolt at `at`. `ring` is the Captain's special: all the way round you, and never you. */
  const shoot = (s: Skeleton, at: V3, luck: number, ring = -1) => {
    const from: V3 = [s.x + Math.sin(s.yaw) * 0.9 * s.scale, DECK + 1.28 * s.scale, s.z + Math.cos(s.yaw) * 0.9 * s.scale];
    const aim: V3 = [at[0], at[1] + 0.9, at[2]];
    const flat = Math.hypot(aim[0] - from[0], aim[2] - from[2]) || 1;
    const side: [number, number] = [(aim[2] - from[2]) / flat, -(aim[0] - from[0]) / flat];
    let off = 0, up = 0;
    if (ring >= 0) {
      off = Math.cos(ring) * 1.5;
      up = Math.sin(ring) * 1.7 + 0.5;
    } else if (rand() >= luck) {
      off = (rand() < 0.5 ? -1 : 1) * (1.4 + rand() * rand() * 6);
      up = -0.3 + rand() * 3.4;
    }
    aim[0] += side[0] * off;
    aim[1] += up;
    aim[2] += side[1] * off;
    const d = Math.hypot(aim[0] - from[0], aim[1] - from[1], aim[2] - from[2]) || 1;
    const v = RAID.boltSpeed;
    bolts.push({ p: from, v: [((aim[0] - from[0]) / d) * v, ((aim[1] - from[1]) / d) * v, ((aim[2] - from[2]) / d) * v], t: 0, who: s.id });
    if (bolts.length > 90) bolts.shift();
    shots++;
    s.kick = 1;
  };

  const flower = (s: Skeleton, byYou: boolean) => {
    const i = list.indexOf(s);
    if (i < 0) return;
    list.splice(i, 1);
    gone.add(s.id);
    blooms++;
    if (byYou) mine++;
    life = Math.min(1, life + RAID.bloom * (s.kind === "captain" ? 4 : 1));
    events.push({ k: "bloom", s, mine: byYou });
  };
  const wound = (s: Skeleton, byYou: boolean) => {
    s.hp--;
    s.hurt = 1;
    if (s.kind === "captain") life = Math.min(1, life + RAID.bossHit);
    if (s.hp <= 0) flower(s, byYou);
    else events.push({ k: "clang", s });
  };

  const finish = (e: Ending) => {
    if (phase === "over") return;
    phase = "over";
    how = e;
    endT = 0;
    bolts.length = 0;
    seeds.length = 0;
    life = e === "lost" ? 0 : Math.max(life, 0.6);
    if (e === "nap") bots.forEach((b) => (b.nap = true));
    for (const s of list) {
      if (e === "lost") set(s, "cheer");
      else {
        // Lunch is by the canteen door; everybody else goes back to the ship.
        s.hat = e === "soup";
        const h = HATCH[Math.abs(s.id) % 2].at;
        s.to = e === "soup" ? [22 + (s.id % 3) * 3, -99 - (s.id % 4) * 1.6] : h;
        set(s, "leave");
      }
    }
    events.push({ k: "end", how: e });
  };

  const walk = (s: { x: number; z: number; yaw: number; to: [number, number] }, dt: number, speed: number, size = 1) => {
    let dx = s.to[0] - s.x, dz = s.to[1] - s.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return true;
    dx /= d;
    dz /= d;
    for (const [cx, cz, r0] of ROUND) {
      const r = r0 + 0.5 * size;
      const ox = s.x - cx, oz = s.z - cz;
      const o = Math.hypot(ox, oz) || 1;
      if (o > r + 1.4 || ox * dx + oz * dz > 0) continue;
      // Go round, on whichever side is shorter.
      const turn = ox * dz - oz * dx >= 0 ? 1 : -1;
      dx = (-oz / o) * turn + (ox / o) * Math.max(0, r + 0.4 - o);
      dz = (ox / o) * turn + (oz / o) * Math.max(0, r + 0.4 - o);
      const n = Math.hypot(dx, dz) || 1;
      dx /= n;
      dz /= n;
    }
    s.x += dx * speed * dt;
    s.z += dz * speed * dt;
    s.yaw = turnTo(s.yaw, Math.atan2(dx, dz), dt * 7);
    return false;
  };

  /** Waves, the bar, the twist and the end. */
  const stepRound = (dt: number) => {
    if (phase === "coming") {
      if (!bots.length && t >= RAID.doors) {
        crew(0, CREW);
        events.push({ k: "doors", night: false });
      }
      if (t >= RAID.land) {
        phase = "fight";
        wave = 0;
        events.push({ k: "wave", n: 0 });
      }
      return;
    }
    if (phase === "over") {
      endT += dt;
      return;
    }
    waveT += dt;
    gap -= dt;
    const left = waves[wave].length - sent;
    const last = wave === waves.length - 1;
    const captainDue = last && sent === 0 && waveT < 5.8;
    if (left > 0 && list.length < atOnce[wave] && gap <= 0 && !captainDue && !dancing()) {
      send();
      gap = wave === 0 ? 1.4 : 0.95;
    } else if (left === 0 && list.length === 0) {
      rest += dt;
      if (last) {
        const up = bots.filter((b) => !b.nap).length;
        finish(up <= 2 ? "nap" : life >= 0.72 ? "bloom" : "line");
        return;
      }
      if (rest > RAID.between) {
        wave++;
        waveT = 0;
        sent = 0;
        rest = 0;
        if (wave === waves.length - 1) captainAt = t;
        events.push({ k: "wave", n: wave });
      }
    }
    if (!dancing()) life -= RAID.drain * (hard ? HARD.drain : 1) * dt * list.filter((s) => s.mode !== "pile").length;

    if (twistT >= 0) {
      const was = twistT;
      twistT += dt;
      if (twist === "blackout" && was < 10 && twistT >= 10) events.push({ k: "dark", on: false });
      if (twist === "danceoff" && was < 8 && twistT >= 8) {
        events.push({ k: "dance", on: false });
        list.forEach((s) => s.mode === "cheer" && set(s, "walk"));
      }
    } else if (twist === "blackout" && wave === 1 && waveT > 5) {
      twistT = 0;
      events.push({ k: "dark", on: true });
    } else if (twist === "danceoff" && wave === 1 && waveT > 7 && list.length > 2) {
      twistT = 0;
      bolts.length = 0;
      list.forEach((s) => set(s, "cheer"));
      events.push({ k: "dance", on: true });
    } else if (twist === "nightshift" && wave > 0 && life < 0.36) {
      twistT = 0;
      life += 0.1;
      crew(CREW, 4);
      events.push({ k: "doors", night: true });
    } else if (twist === "soup" && last && left === 0 && list.length > 0 && list.length <= 3) {
      finish("soup");
      return;
    } else if (twist === "wrong" && last) {
      const c = list.find((s) => s.kind === "captain");
      if (c && c.hp < bossHp * 0.45) {
        finish("wrong");
        return;
      }
    }
    if (life <= 0) finish("lost");
  };

  const stepSkeleton = (s: Skeleton, dt: number, me: V3 | null) => {
    s.t += dt;
    s.kick = Math.max(0, s.kick - dt * 6);
    s.hurt = Math.max(0, s.hurt - dt * 4);
    const captain = s.kind === "captain";
    if (s.mode === "arrive") {
      if (s.t > 0.9) set(s, "walk");
    } else if (s.mode === "leave") {
      const pace = 2.6;
      if (walk(s, dt, pace, s.scale)) {
        if (s.hat) set(s, "cheer");
        else list.splice(list.indexOf(s), 1);
      } else s.stride += pace * dt;
    } else if (s.mode === "walk") {
      const pace = captain ? 2.4 : 3.3;
      const there = walk(s, dt, pace, s.scale);
      if (!there) s.stride += pace * dt;
      if (!captain && rand() < (dark() ? 0.24 : 0.035) * dt) {
        set(s, "pile");
        events.push({ k: "trip", s });
      } else if (there || s.t > 7) {
        set(s, "aim");
        s.volley = captain ? 6 : 2 + Math.floor(rand() * 2);
        s.next = 0.75 + rand() * 0.5;
        const up = bots.map((_, i) => i).filter((i) => !bots[i].nap && bots[i].wait <= 0);
        s.mark = me && (rand() < 0.45 || !up.length) ? -1 : up.length ? up[Math.floor(rand() * up.length)] : -1;
      }
    } else if (s.mode === "aim") {
      const b = s.mark >= 0 ? bots[s.mark] : null;
      const at: V3 = b ? [b.x, DECK, b.z] : (me ?? [0, DECK, -88]);
      s.yaw = turnTo(s.yaw, Math.atan2(at[0] - s.x, at[2] - s.z), dt * 6);
      s.next -= dt;
      if (s.next <= 0 && phase === "fight") {
        if (s.volley > 0) {
          if (captain && s.volley === 6 && s.hp < bossHp * 0.6) {
            // Everything he has, in a perfect outline of his target.
            for (let i = 0; i < 14; i++) shoot(s, at, 0, (i / 14) * Math.PI * 2);
            s.volley = 1;
          } else shoot(s, at, dark() ? 0 : b ? (hard ? HARD.luckBot : RAID.luckBot) : wave === 0 ? (hard ? HARD.luckFirst : 0) : hard ? HARD.luck : RAID.luck);
          events.push({ k: "shoot", s });
          s.volley--;
          s.next = s.volley > 0 ? 0.24 + rand() * 0.12 : 0.6 + rand() * 0.7;
        } else {
          s.to = spot();
          set(s, "walk");
        }
      }
    } else if (s.mode === "pile" && s.t > 2.6) set(s, "walk");
  };

  const stepBot = (b: Bot, i: number, dt: number, me: V3 | null) => {
    if (b.wait > 0) {
      b.wait -= dt;
      return;
    }
    b.t += dt;
    b.kick = Math.max(0, b.kick - dt * 5);
    if (b.nap) {
      const by = me && phase === "fight" && Math.hypot(me[0] - b.x, me[2] - b.z) < 2.2;
      b.nudge = by ? b.nudge + dt : Math.max(0, b.nudge - dt);
      if (b.nudge > 0.8) {
        b.nap = false;
        b.nudge = 0;
        b.next = 0.6;
        life = Math.min(1, life + RAID.wake);
        events.push({ k: "wake", bot: i });
      }
      return;
    }
    if (!walk(b, dt, 5.2, 0.8)) {
      b.hop += dt * 9;
      if (b.t < 2.5) return;
    }
    const near = list.filter((s) => s.mode !== "arrive").sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z));
    const s = near[Math.floor(rand() * Math.min(3, near.length))];
    b.yaw = turnTo(b.yaw, near[0] ? Math.atan2(near[0].x - b.x, near[0].z - b.z) : Math.PI, dt * 6);
    b.next -= dt;
    if (!s || b.next > 0 || phase !== "fight" || dancing()) return;
    b.next = RAID.botEvery * (0.7 + rand() * 0.6);
    b.kick = 1;
    const c = chest(s);
    const on = rand() < (hard ? HARD.botAim : RAID.botAim);
    if (!on) {
      c[0] += (rand() < 0.5 ? -1 : 1) * (1 + rand() * 2);
      c[1] += rand() * 1.6;
    }
    const from: V3 = [b.x + Math.sin(b.yaw) * 0.8, DECK + 0.9, b.z + Math.cos(b.yaw) * 0.8];
    const d = Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2]) || 1;
    const v = RAID.seedSpeed * 0.7;
    seeds.push({ p: from, v: [((c[0] - from[0]) / d) * v, ((c[1] - from[1]) / d) * v, ((c[2] - from[2]) / d) * v], t: 0, who: on ? s.id : -1 });
    events.push({ k: "spit", mine: false });
  };

  const stepShots = (dt: number, me: V3 | null) => {
    const outside = (p: V3) => ([0, 1, 2] as const).some((a) => p[a] < LO[a] || p[a] > HI[a]);
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.t += dt;
      for (const a of [0, 1, 2] as const) b.p[a] += b.v[a] * dt;
      if (me && !b.past) {
        const d = Math.hypot(b.p[0] - me[0], b.p[2] - me[2]);
        const dy = b.p[1] - me[1];
        if (d < 0.6 && dy > 0 && dy < 1.9) {
          if (safe <= 0) {
            hits++;
            life = Math.max(0, life - (hard ? HARD.hit : RAID.hit));
            safe = 0.7;
            events.push({ k: "ouch", s: b.who });
          }
          bolts.splice(i, 1);
          continue;
        }
        if ((me[0] - b.p[0]) * b.v[0] + (me[2] - b.p[2]) * b.v[2] < 0) {
          b.past = true;
          if (d < 9) events.push({ k: "near", s: b.who });
        }
      }
      const n = bots.findIndex((q) => !q.nap && q.wait <= 0 && b.p[1] - DECK < 1.8 && Math.hypot(q.x - b.p[0], q.z - b.p[2]) < 0.6);
      if (n >= 0) {
        bots[n].nap = true;
        bots[n].nudge = 0;
        life = Math.max(0, life - RAID.nap);
        events.push({ k: "nap", bot: n });
        bolts.splice(i, 1);
        continue;
      }
      // They do hit things. Each other, mostly.
      const pal = list.find((s) => s.id !== b.who && s.kind !== "captain" && (s.mode === "walk" || s.mode === "aim") && Math.hypot(s.x - b.p[0], s.z - b.p[2]) < 0.45 && b.p[1] - DECK < 1.9);
      if (pal) {
        set(pal, "pile");
        events.push({ k: "oops", s: pal, by: b.who });
        bolts.splice(i, 1);
        continue;
      }
      if (b.t > 5 || outside(b.p)) {
        events.push({ k: "splat", at: [...b.p], seed: false });
        bolts.splice(i, 1);
      }
    }
    for (let i = seeds.length - 1; i >= 0; i--) {
      const q = seeds[i];
      q.t += dt;
      const s = q.who >= 0 ? list.find((x) => x.id === q.who) : undefined;
      if (s) {
        const c = chest(s);
        const v = Math.hypot(...q.v);
        const d = Math.hypot(c[0] - q.p[0], c[1] - q.p[1], c[2] - q.p[2]) || 1;
        if (d < v * dt + 0.7 * s.scale) {
          seeds.splice(i, 1);
          wound(s, !!q.mine);
          continue;
        }
        for (const a of [0, 1, 2] as const) q.v[a] = ((c[a] - q.p[a]) / d) * v;
      }
      for (const a of [0, 1, 2] as const) q.p[a] += q.v[a] * dt;
      if (q.t > 2.5 || outside(q.p)) {
        events.push({ k: "splat", at: [...q.p], seed: true });
        seeds.splice(i, 1);
      }
    }
  };

  const step1 = (dt: number, me: V3 | null) => {
    t += dt;
    reload = Math.max(0, reload - dt);
    safe = Math.max(0, safe - dt);
    stepRound(dt);
    for (const s of [...list]) stepSkeleton(s, dt, me);
    bots.forEach((b, i) => stepBot(b, i, dt, me));
    stepShots(dt, me);
  };

  return {
    twist,
    hard,
    list,
    bots,
    bolts,
    seeds,
    /** Time passes. `me` is your feet, or null when you are not in the dock. */
    step(dt: number, me: V3 | null): Ev[] {
      events = [];
      let left = dt;
      while (left > 1e-6) {
        const h = Math.min(left, 1 / 30);
        step1(h, me);
        left -= h;
      }
      return events;
    },
    /**
     * Spit a seed from `from`. `eye` and `dir` are where you are looking from
     * and at; the seed goes for whoever is nearest that line, within `wide`
     * radians, else straight along it. True when one left.
     */
    fire(from: V3, eye: V3, dir: V3, wide: number): boolean {
      if (reload > 0 || phase !== "fight" || dancing()) return false;
      reload = RAID.reload;
      let who = -1, best = Infinity;
      for (const s of list) {
        const c = chest(s);
        const d = Math.hypot(c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]) || 1;
        const dot = ((c[0] - eye[0]) * dir[0] + (c[1] - eye[1]) * dir[1] + (c[2] - eye[2]) * dir[2]) / d;
        // A little kinder close up, where one is wider than the line.
        const a = Math.acos(Math.max(-1, Math.min(1, dot))) - (0.6 * s.scale) / d;
        // With a wide aim, the near ones first.
        const k = wide > 0.3 ? a * 0.5 + d * 0.012 : a;
        if (a < wide && k < best) {
          best = k;
          who = s.id;
        }
      }
      const v = RAID.seedSpeed;
      const s = list.find((x) => x.id === who);
      const to: V3 = s ? chest(s) : [eye[0] + dir[0] * 40, eye[1] + dir[1] * 40, eye[2] + dir[2] * 40];
      const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1;
      seeds.push({ p: [...from], v: [((to[0] - from[0]) / d) * v, ((to[1] - from[1]) / d) * v, ((to[2] - from[2]) / d) * v], t: 0, who, mine: true });
      events.push({ k: "spit", mine: true });
      return true;
    },
    /** A friend in the room turned this one to flowers. */
    friendBloom(id: number) {
      if (!Number.isInteger(id) || gone.has(id) || id < 0 || id >= WAVES.length * 100) return;
      const s = list.find((x) => x.id === id);
      if (s) flower(s, false);
      else if (phase === "coming" || (phase === "fight" && Math.floor(id / 100) >= wave)) gone.add(id);
    },
    /** Skip to a wave, for a photo or a test. */
    jump(n: number) {
      if (!bots.length) crew(0, CREW);
      bots.forEach((b) => ((b.wait = 0), (b.x = b.to[0]), (b.z = b.to[1])));
      phase = "fight";
      t = Math.max(t, RAID.land + 1);
      wave = Math.max(0, Math.min(waves.length - 1, n));
      waveT = 0;
      sent = 0;
      rest = 0;
      gap = 0;
      captainAt = wave === waves.length - 1 ? t : null;
      list.length = 0;
      bolts.length = 0;
    },
    /** Straight to an ending, for a photo. */
    end: finish,
    state: () => ({
      phase, how, t, endT, wave, life, shots, hits, blooms, mine, dark: dark(), dancing: dancing(),
      captainT: captainAt === null ? -1 : t - captainAt,
      awake: bots.filter((b) => !b.nap).length, crew: bots.length,
      left: phase === "fight" ? waves[wave].length - sent + list.length : 0,
      boss: list.find((s) => s.kind === "captain")?.hp ?? null,
    }),
  };
}

/** What they say about their own shooting. */
export const QUIPS = {
  miss: ["Did I get it?", "That was a warning shot.", "The sun was in my eyes. I have no eyes.", "I had you. Spiritually.", "Close enough!", "Is this end the front?", "Stop standing where I am not aiming!", "I am a leg guy, not an aim guy.", "We trained for this. Once.", "Very good wall. Very good shot.", "I blinked. Which is impossible.", "My wrist is just a bone, you know."],
  ouch: ["I HIT ONE? I HIT ONE!", "Somebody write that down!", "I meant to do that!", "Mum is going to be so proud."],
  oops: ["Sorry, Greg!", "Friendly fire! Very friendly!", "You walked into it!", "That one was Greg's fault."],
  trip: ["I am fine. Give me a second.", "Has anybody seen my leg?", "Do not look at me."],
  bloom: ["Ooh. Daisies.", "Tell Greg he can have my bike.", "I feel... springy.", "Finally, a promotion.", "Is this lavender?"],
  captain: ["Hold STILL. This is embarrassing.", "Aim for the wall behind them. Good. GOOD.", "Four hundred years of training!", "My soldiers could not hit a planet from inside it.", "I will do it myself. Watch and learn."],
} as const;
