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
export type Kind =
  | "sunny" | "fluff" | "boombox" | "zip" | "hugs" | "bubbles" | "rex" | "chill"
  | "grump" | "golem" | "buzzkill" | "whiner" | "sulk" | "static" | "king" | "bones" | "boohoo";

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
  /** A legendary friendie: total stars it takes to unlock. */
  legend?: number;
  /** Its hit throws everything it touches back. */
  shove?: boolean;
  /** Pops, then pulls itself back together once. */
  revive?: boolean;
  /** Single-target hits go half through it; area hits land in full. */
  ghostly?: boolean;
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
  zip: {
    kind: "zip", side: "good", name: "Zippy", blurb: "A hummingbird that gets there first",
    hp: 70, dmg: 14, range: 26, speed: 150, windup: 0.15, rest: 0.35, kb: 2, area: false, size: 12,
    cost: 50, cooldown: 1.2, reward: 0,
  },
  hugs: {
    kind: "hugs", side: "good", name: "Big Hugs", blurb: "A bear who hugs bad moods away, hard",
    hp: 520, dmg: 48, range: 30, speed: 50, windup: 0.45, rest: 1, kb: 3, area: false, size: 24,
    cost: 225, cooldown: 6, reward: 0,
  },
  bubbles: {
    kind: "bubbles", side: "good", name: "Bubbles", blurb: "Blows bubbles over the front line",
    hp: 170, dmg: 20, range: 120, speed: 46, windup: 0.5, rest: 1.1, kb: 2, area: true, size: 17,
    cost: 200, cooldown: 6, reward: 0,
  },
  rex: {
    kind: "rex", side: "good", name: "Rainbow Rex", blurb: "Legendary. A rainbow dinosaur who stomps the whole crowd",
    hp: 2600, dmg: 110, range: 42, speed: 40, windup: 0.6, rest: 1, kb: 4, area: true, size: 34,
    cost: 900, cooldown: 40, reward: 0, legend: 6,
  },
  chill: {
    kind: "chill", side: "good", name: "Captain Chill", blurb: "Legendary. A cool wave from far back that blows everything away",
    hp: 700, dmg: 150, range: 320, speed: 34, windup: 0.9, rest: 3.2, kb: 2, area: true, size: 22,
    cost: 750, cooldown: 35, reward: 0, legend: 12, shove: true,
  },
  whiner: {
    kind: "whiner", side: "bad", name: "Whiner", blurb: "Tiny, fast and never stops complaining",
    hp: 55, dmg: 9, range: 22, speed: 115, windup: 0.2, rest: 0.5, kb: 1, area: false, size: 11,
    cost: 0, cooldown: 0, reward: 15,
  },
  sulk: {
    kind: "sulk", side: "bad", name: "Sulk", blurb: "A rock that will not move on",
    hp: 420, dmg: 14, range: 26, speed: 30, windup: 0.5, rest: 1.1, kb: 2, area: false, size: 22,
    cost: 0, cooldown: 0, reward: 55,
  },
  static: {
    kind: "static", side: "bad", name: "Static", blurb: "Crackly fuzz that zaps a whole crowd",
    hp: 150, dmg: 18, range: 95, speed: 48, windup: 0.6, rest: 1.6, kb: 2, area: true, size: 16,
    cost: 0, cooldown: 0, reward: 60,
  },
  bones: {
    kind: "bones", side: "bad", name: "Rattles", blurb: "A graveyard skeleton that falls apart, then puts itself back together",
    hp: 110, dmg: 16, range: 24, speed: 62, windup: 0.35, rest: 0.8, kb: 1, area: false, size: 14,
    cost: 0, cooldown: 0, reward: 30, revive: true,
  },
  boohoo: {
    kind: "boohoo", side: "bad", name: "Boo-Hoo", blurb: "A sobbing graveyard ghost. Single hits go half through it",
    hp: 260, dmg: 24, range: 70, speed: 40, windup: 0.6, rest: 1.3, kb: 2, area: false, size: 18,
    cost: 0, cooldown: 0, reward: 70, ghostly: true,
  },
  king: {
    kind: "king", side: "bad", name: "King Gloom", blurb: "Boss. The gloomiest thing there is",
    hp: 1500, dmg: 60, range: 60, speed: 16, windup: 0.9, rest: 1.4, kb: 4, area: true, size: 40,
    cost: 0, cooldown: 0, reward: 500,
  },
};

export const ALL_KINDS = Object.keys(UNITS) as Kind[];
/** Every friendie, commons first, legendaries last. */
export const FRIENDIES: Kind[] = ["sunny", "zip", "fluff", "hugs", "bubbles", "boombox", "rex", "chill"];
export const LEGENDS: Kind[] = FRIENDIES.filter((k) => UNITS[k].legend);
export const BADDIES: Kind[] = ["grump", "whiner", "sulk", "buzzkill", "static", "golem", "bones", "boohoo", "king"];
/** How many friendies you take into a stage. */
export const SQUAD_SIZE = 5;
export const DEFAULT_SQUAD: Kind[] = ["sunny", "zip", "fluff", "hugs", "boombox"];

/** Is this friendie yours yet, with this many stars? */
export const unlocked = (k: Kind, totalStars: number) => (UNITS[k].legend ?? 0) <= totalStars;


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
  /** Chance a spawn is each kind; whatever is left over is a grump. */
  mix: Partial<Record<Kind, number>>;
  /** When the fort falls below half, it sends this many at once, once. */
  rush: number;
  /** Who leads the rush: a crowned golem, or King Gloom himself. */
  boss: "golem" | "king";
  /** Seconds for three stars. */
  par: number;
  /** Vibes in the jar at the start. */
  start: number;
}

export const STAGES: StageSpec[] = [
  { name: "Sunny Street", blurb: "A few grumps. Learn the ropes.", fortHp: 1600, power: 1, gapStart: 5.5, gapEnd: 3.4, ramp: 120, mix: { golem: 0.06, buzzkill: 0.08, whiner: 0.1 }, rush: 4, boss: "golem", par: 150, start: 150 },
  { name: "Grumble Hills", blurb: "Golems, buzzkills and the first sulks.", fortHp: 2800, power: 1.25, gapStart: 4.5, gapEnd: 2.4, ramp: 120, mix: { golem: 0.12, buzzkill: 0.2, whiner: 0.12, sulk: 0.06 }, rush: 6, boss: "golem", par: 210, start: 150 },
  { name: "Gloom Fort", blurb: "The bad vibes' home turf.", fortHp: 4500, power: 1.8, gapStart: 3.8, gapEnd: 1.8, ramp: 150, mix: { golem: 0.16, buzzkill: 0.22, sulk: 0.08, static: 0.06 }, rush: 8, boss: "golem", par: 270, start: 180 },
  { name: "Static Swamp", blurb: "Everything crackles. Keep your crowd spread.", fortHp: 5500, power: 2.0, gapStart: 3.4, gapEnd: 1.7, ramp: 150, mix: { golem: 0.12, buzzkill: 0.14, static: 0.2, whiner: 0.15, sulk: 0.08 }, rush: 9, boss: "golem", par: 300, start: 260 },
  { name: "Whiner Woods", blurb: "Swarms of whiners behind walls of sulks.", fortHp: 6500, power: 2.2, gapStart: 3, gapEnd: 1.4, ramp: 160, mix: { whiner: 0.3, sulk: 0.14, golem: 0.12, static: 0.12, buzzkill: 0.1 }, rush: 12, boss: "golem", par: 330, start: 320 },
  { name: "King Gloom's Castle", blurb: "The King comes out himself.", fortHp: 8000, power: 2.5, gapStart: 3, gapEnd: 1.4, ramp: 180, mix: { golem: 0.16, buzzkill: 0.14, static: 0.16, sulk: 0.12, whiner: 0.12 }, rush: 12, boss: "king", par: 360, start: 380 },
  { name: "Graveyard Gate", blurb: "Rattles and Boo-Hoo rise from the graves.", fortHp: 8500, power: 2.5, gapStart: 3, gapEnd: 1.4, ramp: 180, mix: { bones: 0.3, boohoo: 0.14, golem: 0.1, static: 0.1, whiner: 0.1 }, rush: 12, boss: "golem", par: 390, start: 420 },
  { name: "Gloom Crypt", blurb: "Under the graveyard, the King's last stand.", fortHp: 9500, power: 2.6, gapStart: 2.9, gapEnd: 1.35, ramp: 190, mix: { bones: 0.24, boohoo: 0.18, golem: 0.14, static: 0.12, sulk: 0.1, buzzkill: 0.08 }, rush: 12, boss: "king", par: 420, start: 460 },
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
/**
 * Captain Chill's cold snap (Kai, Dec 27 2026): every wave he blows has a 1 in
 * 4 chance to freeze one bad vibe solid where it stands. A boss thaws in half
 * the time.
 */
export const FREEZE = { chance: 0.25, secs: 5 };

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
  /** A skeleton that has already pulled itself back together. */
  revived?: boolean;
  /** Seconds left frozen solid by Captain Chill: no walking, no hitting. */
  frozen?: number;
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
  | { k: "rise"; x: number }
  | { k: "freeze"; x: number }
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
    vibes: s.start,
    jar: 1,
    ready: Object.fromEntries(ALL_KINDS.map((k) => [k, 0])) as Record<Kind, number>,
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

export function make(g: Game, kind: Kind, boss = false): Unit {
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
    hurt(g, u, BLAST.dmg, true);
    if ((u.state as Unit["state"]) !== "dead") {
      u.state = "knock";
      u.t = 0;
    }
  }
  return true;
}

export function hurt(g: Game, u: Unit, dmg: number, area: boolean) {
  if (u.state === "dead") return;
  const sp = spec(u);
  if (sp.ghostly && !area) dmg *= 0.5;
  u.hp -= dmg;
  if (u.hp <= 0 && sp.revive && !u.revived) {
    // Falls apart, then the bones roll back together a little way back.
    u.revived = true;
    u.hp = u.maxHp * 0.6;
    u.kbAt = [];
    u.state = "knock";
    u.t = 0;
    g.events.push({ k: "rise", x: u.x });
    return;
  }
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
  let r = rng(g);
  let kind: Kind = "grump";
  for (const [k, p] of Object.entries(s.mix) as Array<[Kind, number]>) {
    if (r < p) {
      if (!early || k === "whiner") kind = k;
      break;
    }
    r -= p;
  }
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
    if (s.boss === "king") make(g, "king");
    else make(g, "golem", true);
    const pack = (Object.keys(s.mix) as Kind[]).filter((k) => k !== "golem");
    for (let i = 0; i < s.rush; i++) {
      const u = make(g, i % 3 === 2 ? pack[Math.floor(i / 3) % pack.length] ?? "buzzkill" : "grump");
      u.x -= 12 + i * 14; // a little column behind the boss, still inside the fort
      u.x = Math.max(FORT_X - 20, u.x);
    }
  }

  for (const u of g.units) {
    u.age += dt;
    const sp = spec(u);
    if (u.frozen && u.frozen > 0 && u.state !== "dead") {
      u.frozen = Math.max(0, u.frozen - dt);
      continue;
    }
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
          // The one Captain Chill freezes, if this wave is a cold one.
          const live = t.units.filter((o) => o.side !== u.side);
          const ice = u.kind === "chill" && live.length && rng(g) < FREEZE.chance ? live[Math.floor(rng(g) * live.length)] : null;
          for (const o of t.units) {
            hurt(g, o, u.dmg, sp.area);
            if (o === ice && o.state !== "dead") {
              o.frozen = FREEZE.secs * (o.boss || o.kind === "king" ? 0.5 : 1);
              o.state = "walk";
              o.t = 0;
              g.events.push({ k: "freeze", x: o.x });
            } else if (sp.shove && o.state !== "dead") {
              o.state = "knock";
              o.t = 0;
            }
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
 * keeps a wall of tanks, fills in with cheap hitters, adds long range when
 * something out-ranges the front, and sends a legendary whenever it can.
 * It only uses the friendies in `squad`.
 */
export function autopilot(g: Game, squad: Kind[] = DEFAULT_SQUAD): void {
  if (g.over) return;
  const has = (k: Kind) => squad.includes(k);
  const bads = g.units.filter((u) => u.side === "bad" && u.state !== "dead");
  if (canBlast(g) && bads.some((u) => TOWER_X - u.x < 380)) blast(g);
  const goods = g.units.filter((u) => u.side === "good" && u.state !== "dead");
  const count = (k: Kind) => goods.filter((u) => u.kind === k).length;
  const go = (k: Kind) => has(k) && send(g, k);
  if (g.jar < 4 && canLevelJar(g) && goods.length >= 2) {
    levelJar(g);
    return;
  }
  for (const k of LEGENDS) if (bads.length >= 3 && go(k)) return;
  const ranged = bads.some((u) => u.kind === "buzzkill" || u.kind === "golem" || u.kind === "static" || u.kind === "king" || u.kind === "boohoo");
  const far: Kind | null = has("boombox") ? "boombox" : has("bubbles") ? "bubbles" : null;
  if (far && (ranged || count(far) < 2) && g.vibes >= UNITS[far].cost && go(far)) return;
  if (count("fluff") < 3 && go("fluff")) return;
  if (count("hugs") < 2 && go("hugs")) return;
  if (far !== "bubbles" && count("bubbles") < 2 && go("bubbles")) return;
  // Save for long range when something it is good against is out there.
  if (far && ranged && g.ready[far] < 3 && g.vibes < UNITS[far].cost + UNITS.sunny.cost) return;
  if (count("sunny") < 6 && go("sunny")) return;
  if (count("zip") < 3 && g.vibes > 200 && go("zip")) return;
  if (g.jar < JAR.maxLevel && g.vibes >= JAR.cap(g.jar) - 20) levelJar(g);
}

/** Stars for a win: faster is better. */
export function stars(stage: number, seconds: number): number {
  const par = STAGES[stage]?.par ?? 240;
  return seconds <= par ? 3 : seconds <= par * 1.5 ? 2 : 1;
}
