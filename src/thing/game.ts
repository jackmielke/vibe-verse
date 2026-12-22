/**
 * THAT'S A THING: the rules. Pure, no DOM, tested in
 * `src/test/thatsAThing.test.ts`.
 *
 * Good vibes against bad vibes down one lane. The Vibe Tower stands on the
 * right, the Gloom Fort on the left. You spend Vibes (they trickle in on their
 * own) to send a friendie out of the tower; it walks left, stops at the first
 * bad vibe it can reach and fights it. The fort sends bad vibes the other way
 * on its own schedule. Knock the fort down to win; lose the tower and you lose.
 *
 * Units are knocked back a little every time they lose a slice of their
 * health, so a fight surges back and forth instead of standing still. The
 * Vibe Jar can be levelled up (more Vibes, faster) and the Good Vibes Blast
 * charges up and shoves everything near the tower back.
 *
 * Lane x runs from 0 (the fort) to LANE (the tower). Good units walk toward
 * 0, bad units toward LANE.
 */

export type Side = "good" | "bad";
export type Kind = "sunny" | "fluff" | "boombox" | "grump" | "golem" | "buzzkill";

export interface UnitSpec {
  kind: Kind;
  side: Side;
  name: string;
  /** One line for the button and the title screen. */
  blurb: string;
  hp: number;
  /** Damage per hit. */
  dmg: number;
  /** Reach from the unit's front, in lane units. */
  range: number;
  speed: number;
  /** Wind-up before the hit lands, seconds. */
  windup: number;
  /** Rest after the hit, seconds. */
  rest: number;
  /** How many times it is knocked back over its life. */
  kb: number;
  /** Hits everything in reach instead of only the nearest. */
  area: boolean;
  /** Half its body width, so two bodies meet face to face. */
  size: number;
  /** Friendies: what it costs and how long before you can send another. */
  cost: number;
  cooldown: number;
  /** Bad vibes: Vibes you get for popping one. */
  reward: number;
}

export const LANE = 1000;
export const TOWER_X = LANE - 40;
export const FORT_X = 40;

export const UNITS: Record<Kind, UnitSpec> = {
  sunny: {
    kind: "sunny", side: "good", name: "Sunny", blurb: "Cheap, quick, always smiling",
    hp: 130, dmg: 22, range: 30, speed: 80, windup: 0.25, rest: 0.55, kb: 3, area: false, size: 16,
    cost: 75, cooldown: 1.8, reward: 0,
  },
  fluff: {
    kind: "fluff", side: "good", name: "Fluff", blurb: "A big soft cloud that soaks up hits",
    hp: 700, dmg: 12, range: 28, speed: 42, windup: 0.4, rest: 0.9, kb: 2, area: true, size: 26,
    cost: 150, cooldown: 5, reward: 0,
  },
  boombox: {
    kind: "boombox", side: "good", name: "Boombox", blurb: "Blasts the whole crowd from far back",
    hp: 240, dmg: 60, range: 215, speed: 38, windup: 0.7, rest: 1.8, kb: 2, area: true, size: 18,
    cost: 300, cooldown: 9, reward: 0,
  },
  grump: {
    kind: "grump", side: "bad", name: "Grump", blurb: "A little storm cloud in a bad mood",
    hp: 110, dmg: 16, range: 28, speed: 62, windup: 0.3, rest: 0.75, kb: 3, area: false, size: 15,
    cost: 0, cooldown: 0, reward: 25,
  },
  golem: {
    kind: "golem", side: "bad", name: "Gloom Golem", blurb: "Slow, heavy, and stomps everyone near it",
    hp: 950, dmg: 42, range: 34, speed: 24, windup: 0.8, rest: 1.3, kb: 2, area: true, size: 28,
    cost: 0, cooldown: 0, reward: 120,
  },
  buzzkill: {
    kind: "buzzkill", side: "bad", name: "Buzzkill", blurb: "Stings you from out of reach",
    hp: 120, dmg: 26, range: 120, speed: 58, windup: 0.5, rest: 1.8, kb: 2, area: false, size: 15,
    cost: 0, cooldown: 0, reward: 60,
  },
};

export const FRIENDIES: Kind[] = ["sunny", "fluff", "boombox"];
export const BADDIES: Kind[] = ["grump", "golem", "buzzkill"];

export interface StageSpec {
  name: string;
  blurb: string;
  fortHp: number;
  /** Bad vibes get this much tougher (health and damage). */
  power: number;
  /** Seconds between fort spawns at the start and at the end of the ramp. */
  gapStart: number;
  gapEnd: number;
  /** Seconds the ramp takes. */
  ramp: number;
  /** Chance a spawn is a golem / a buzzkill (the rest are grumps). */
  golem: number;
  buzz: number;
  /** When the fort falls below half, it sends this many at once, once. */
  rush: number;
}

export const STAGES: StageSpec[] = [
  { name: "Sunny Street", blurb: "A few grumps. Learn the ropes.", fortHp: 1600, power: 1, gapStart: 5.5, gapEnd: 3.4, ramp: 120, golem: 0.06, buzz: 0.08, rush: 4 },
  { name: "Grumble Hills", blurb: "Golems and buzzkills show up.", fortHp: 2800, power: 1.25, gapStart: 4.5, gapEnd: 2.4, ramp: 120, golem: 0.13, buzz: 0.22, rush: 6 },
  { name: "Gloom Fort", blurb: "The bad vibes' home turf.", fortHp: 4500, power: 1.8, gapStart: 3.8, gapEnd: 1.8, ramp: 150, golem: 0.18, buzz: 0.27, rush: 8 },
];

export const TOWER_HP = 2000;
/** The Vibe Jar: cap and income per level. */
export const JAR = {
  maxLevel: 8,
  cap: (l: number) => 500 + 300 * (l - 1),
  rate: (l: number) => 22 + 9 * (l - 1),
  /** Cost to go from l to l + 1. */
  cost: (l: number) => 120 + 90 * (l - 1),
};
export const BLAST = { charge: 22, reach: 520, dmg: 80, push: 70 };

export interface Unit {
  id: number;
  kind: Kind;
  side: Side;
  x: number;
  hp: number;
  maxHp: number;
  dmg: number;
  /** "walk" | "windup" (a hit is coming) | "rest" | "knock" (flying back) | "dead" (popping). */
  state: "walk" | "windup" | "rest" | "knock" | "dead";
  t: number;
  /** Knockbacks still to come, and the health they trigger at. */
  kbAt: number[];
  /** A boss: bigger and tougher. */
  boss: boolean;
  /** Seconds alive, for animation. */
  age: number;
}

export type GameEvent =
  | { k: "spawn"; side: Side; kind: Kind; x: number }
  | { k: "hit"; side: Side; kind: Kind; x: number; dmg: number; area: boolean }
  | { k: "knock"; x: number; side: Side }
  | { k: "pop"; x: number; side: Side; kind: Kind; reward: number }
  | { k: "base"; side: Side; dmg: number }
  | { k: "blast" }
  | { k: "jar"; level: number }
  | { k: "rush" }
  | { k: "over"; won: boolean };

export interface Game {
  stage: number;
  time: number;
  vibes: number;
  jar: number;
  /** Seconds until each friendie can be sent again. */
  ready: Record<Kind, number>;
  blast: number;
  towerHp: number;
  fortHp: number;
  fortMax: number;
  units: Unit[];
  nextId: number;
  nextSpawn: number;
  rushed: boolean;
  seed: number;
  over: null | { won: boolean; time: number };
  /** Popped bad vibes, for the result card. */
  pops: number;
  sent: number;
  events: GameEvent[];
}

export function rng(g: Game): number {
  // mulberry32
  g.seed = (g.seed + 0x6d2b79f5) | 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function newGame(stage = 0, seed = 1): Game {
  const s = STAGES[Math.max(0, Math.min(STAGES.length - 1, stage))];
  return {
    stage: STAGES.indexOf(s),
    time: 0,
    vibes: 150,
    jar: 1,
    ready: { sunny: 0, fluff: 0, boombox: 0, grump: 0, golem: 0, buzzkill: 0 },
    blast: 0,
    towerHp: TOWER_HP,
    fortHp: s.fortHp,
    fortMax: s.fortHp,
    units: [],
    nextId: 1,
    nextSpawn: 3,
    rushed: false,
    seed: seed | 0,
    over: null,
    pops: 0,
    sent: 0,
    events: [],
  };
}

const spec = (u: Unit) => UNITS[u.kind];
const size = (u: Unit) => spec(u).size * (u.boss ? 1.6 : 1);
/** Where a unit's front is: good units face -x, bad +x. */
const front = (u: Unit) => (u.side === "good" ? u.x - size(u) : u.x + size(u));

function make(g: Game, kind: Kind, boss = false): Unit {
  const sp = UNITS[kind];
  const power = sp.side === "bad" ? STAGES[g.stage].power : 1;
  const mul = boss ? 3 : 1;
  const hp = Math.round(sp.hp * power * mul);
  const kbAt: number[] = [];
  for (let i = 1; i < sp.kb; i++) kbAt.push(hp * (1 - i / sp.kb));
  const u: Unit = {
    id: g.nextId++, kind, side: sp.side,
    x: sp.side === "good" ? TOWER_X - 30 : FORT_X + 30,
    hp, maxHp: hp, dmg: sp.dmg * power * (boss ? 1.5 : 1),
    state: "walk", t: 0, kbAt, boss, age: 0,
  };
  g.units.push(u);
  g.events.push({ k: "spawn", side: sp.side, kind, x: u.x });
  return u;
}

export function canSend(g: Game, kind: Kind): boolean {
  const sp = UNITS[kind];
  return !g.over && sp.side === "good" && g.ready[kind] <= 0 && g.vibes >= sp.cost;
}

export function send(g: Game, kind: Kind): boolean {
  if (!canSend(g, kind)) return false;
  const sp = UNITS[kind];
  g.vibes -= sp.cost;
  g.ready[kind] = sp.cooldown;
  g.sent++;
  make(g, kind);
  return true;
}

export function canLevelJar(g: Game): boolean {
  return !g.over && g.jar < JAR.maxLevel && g.vibes >= JAR.cost(g.jar);
}

export function levelJar(g: Game): boolean {
  if (!canLevelJar(g)) return false;
  g.vibes -= JAR.cost(g.jar);
  g.jar++;
  g.events.push({ k: "jar", level: g.jar });
  return true;
}

export function canBlast(g: Game): boolean {
  return !g.over && g.blast >= BLAST.charge;
}

export function blast(g: Game): boolean {
  if (!canBlast(g)) return false;
  g.blast = 0;
  g.events.push({ k: "blast" });
  for (const u of g.units) {
    if (u.side !== "bad" || u.state === "dead") continue;
    if (TOWER_X - u.x > BLAST.reach) continue;
    hurt(g, u, BLAST.dmg);
    if ((u.state as Unit["state"]) !== "dead") {
      u.state = "knock";
      u.t = 0;
    }
  }
  return true;
}

function hurt(g: Game, u: Unit, dmg: number) {
  if (u.state === "dead") return;
  u.hp -= dmg;
  if (u.hp <= 0) {
    u.hp = 0;
    u.state = "dead";
    u.t = 0;
    if (u.side === "bad") {
      const reward = Math.round(spec(u).reward * (u.boss ? 3 : 1));
      g.vibes = Math.min(JAR.cap(g.jar), g.vibes + reward);
      g.pops++;
      g.events.push({ k: "pop", x: u.x, side: u.side, kind: u.kind, reward });
    } else {
      g.events.push({ k: "pop", x: u.x, side: u.side, kind: u.kind, reward: 0 });
    }
    return;
  }
  if (u.kbAt.length && u.hp <= u.kbAt[0]) {
    while (u.kbAt.length && u.hp <= u.kbAt[0]) u.kbAt.shift();
    u.state = "knock";
    u.t = 0;
    g.events.push({ k: "knock", x: u.x, side: u.side });
  }
}

/** The nearest living enemy in front of `u` within its reach, or the base. */
function targets(g: Game, u: Unit): { units: Unit[]; base: boolean } {
  const sp = spec(u);
  const f = front(u);
  const reach = sp.range;
  const out: Unit[] = [];
  let nearest: Unit | null = null;
  let nd = Infinity;
  for (const o of g.units) {
    if (o.side === u.side || o.state === "dead") continue;
    // Distance from my front to their body's near edge, in my walking direction.
    const d = u.side === "good" ? f - (o.x + size(o)) : (o.x - size(o)) - f;
    if (d > reach || d < -size(o) * 2 - size(u) * 2) continue;
    if (sp.area) out.push(o);
    if (d < nd) {
      nd = d;
      nearest = o;
    }
  }
  const baseD = u.side === "good" ? f - (FORT_X + 30) : (TOWER_X - 30) - f;
  const base = baseD <= reach;
  if (!sp.area) return { units: nearest ? [nearest] : [], base: !nearest && base };
  return { units: out, base };
}

const gap = (g: Game) => {
  const s = STAGES[g.stage];
  const k = Math.min(1, g.time / s.ramp);
  return s.gapStart + (s.gapEnd - s.gapStart) * k;
};

function fortSpawn(g: Game) {
  const s = STAGES[g.stage];
  // Nothing tough for the first half minute, so a new player can find the buttons.
  const early = g.time < 30;
  const r = rng(g);
  const kind: Kind = !early && r < s.golem ? "golem" : !early && r < s.golem + s.buzz ? "buzzkill" : "grump";
  make(g, kind);
}

export function step(g: Game, dt: number): void {
  if (g.over) return;
  dt = Math.min(dt, 0.1);
  g.time += dt;
  g.vibes = Math.min(JAR.cap(g.jar), g.vibes + JAR.rate(g.jar) * dt);
  g.blast = Math.min(BLAST.charge, g.blast + dt);
  for (const k of FRIENDIES) g.ready[k] = Math.max(0, g.ready[k] - dt);

  // The fort sends its bad vibes.
  g.nextSpawn -= dt;
  if (g.nextSpawn <= 0) {
    fortSpawn(g);
    g.nextSpawn = gap(g) * (0.75 + rng(g) * 0.5);
  }
  if (!g.rushed && g.fortHp < g.fortMax * 0.5) {
    g.rushed = true;
    g.events.push({ k: "rush" });
    const s = STAGES[g.stage];
    make(g, "golem", true);
    for (let i = 0; i < s.rush; i++) {
      const u = make(g, i % 3 === 2 ? "buzzkill" : "grump");
      u.x -= 12 + i * 14; // a little column behind the boss, still inside the fort
      u.x = Math.max(FORT_X - 20, u.x);
    }
  }

  for (const u of g.units) {
    u.age += dt;
    const sp = spec(u);
    u.t += dt;
    const dir = u.side === "good" ? -1 : 1;
    switch (u.state) {
      case "dead":
        break;
      case "knock": {
        // Thrown back over 0.45 s, then up again.
        u.x -= dir * 110 * dt;
        u.x = Math.max(FORT_X - 10, Math.min(TOWER_X + 10, u.x));
        if (u.t >= 0.45) {
          u.state = "walk";
          u.t = 0;
        }
        break;
      }
      case "walk": {
        const t = targets(g, u);
        if (t.units.length || t.base) {
          u.state = "windup";
          u.t = 0;
        } else {
          u.x += dir * sp.speed * dt;
        }
        break;
      }
      case "windup": {
        if (u.t >= sp.windup) {
          const t = targets(g, u);
          let any = false;
          for (const o of t.units) {
            hurt(g, o, u.dmg);
            any = true;
          }
          if (t.base) {
            any = true;
            const d = u.dmg;
            if (u.side === "good") g.fortHp = Math.max(0, g.fortHp - d);
            else g.towerHp = Math.max(0, g.towerHp - d);
            g.events.push({ k: "base", side: u.side === "good" ? "bad" : "good", dmg: d });
          }
          if (any) g.events.push({ k: "hit", side: u.side, kind: u.kind, x: front(u) + dir * Math.min(sp.range, 40) * 0.5, dmg: u.dmg, area: sp.area });
          u.state = "rest";
          u.t = 0;
        }
        break;
      }
      case "rest":
        if (u.t >= sp.rest) {
          u.state = "walk";
          u.t = 0;
        }
        break;
    }
  }
  // Popped units linger 0.5 s for their burst, then go.
  g.units = g.units.filter((u) => u.state !== "dead" || u.t < 0.5);

  if (g.fortHp <= 0 || g.towerHp <= 0) {
    const won = g.fortHp <= 0;
    g.over = { won, time: g.time };
    g.events.push({ k: "over", won });
  }
}

/** Drains and returns this frame's events. */
export function drain(g: Game): GameEvent[] {
  const e = g.events;
  g.events = [];
  return e;
}

/**
 * A simple player for the test and the attract screen: levels the jar early,
 * keeps a wall of Fluff, fills in with Sunny, and adds a Boombox when it can.
 */
export function autopilot(g: Game): void {
  if (g.over) return;
  const bads = g.units.filter((u) => u.side === "bad" && u.state !== "dead");
  if (canBlast(g) && bads.some((u) => TOWER_X - u.x < 380)) blast(g);
  const goods = g.units.filter((u) => u.side === "good" && u.state !== "dead");
  const count = (k: Kind) => goods.filter((u) => u.kind === k).length;
  if (g.jar < 4 && canLevelJar(g) && goods.length >= 2) {
    levelJar(g);
    return;
  }
  const ranged = bads.some((u) => u.kind === "buzzkill" || u.kind === "golem");
  if ((ranged || count("boombox") < 2) && g.vibes >= UNITS.boombox.cost && send(g, "boombox")) return;
  if (count("fluff") < 3 && send(g, "fluff")) return;
  // Save for a boombox when something it is good against is out there.
  if (ranged && g.ready.boombox < 3 && g.vibes < UNITS.boombox.cost + UNITS.sunny.cost) return;
  if (count("sunny") < 6) send(g, "sunny");
  if (g.jar < JAR.maxLevel && g.vibes >= JAR.cap(g.jar) - 20) levelJar(g);
}

/** Stars for a win: faster is better. */
export function stars(stage: number, seconds: number): number {
  const par = [150, 210, 270][stage] ?? 240;
  return seconds <= par ? 3 : seconds <= par * 1.5 ? 2 : 1;
}
