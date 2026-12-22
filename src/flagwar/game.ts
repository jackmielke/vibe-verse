/**
 * FLAG WAR — the rules.
 *
 * Simultaneous turns, like the films: everybody draws their plan arrows, then
 * all the arrows go at once. Pure data in, pure data out, so the page only
 * draws and the AI can be tested in node.
 *
 *  - Every island grows troops and pays gold each turn (landscape decides how
 *    much, and how hard it is to take).
 *  - An arrow sends troops from your island to a linked island. Your own
 *    island: they move. Anyone else's: they attack.
 *  - Diplomacy: trade pacts (+gold for both), alliances (allies can't attack
 *    each other and you can see their plans), gifts, peace.
 *  - Betrayal: attack an ally and you hit with a +50% surprise bonus that
 *    turn, but every nation remembers. The computer does it to you, too, and
 *    its betrayal arrows are the one plan an ally hides from you.
 */
import { LANDS, NATION_DEFS, TRAITS, pactName, rng, type NationDef } from "./data";
import { makeMap, type Island, type MapSize } from "./map";

export type Status = "peace" | "war" | "ally";

export interface Nation extends NationDef {
  id: number;
  gold: number;
  alive: boolean;
  isPlayer: boolean;
  betrayals: number;
}

export interface Holding {
  owner: number; // -1 = natives
  troops: number;
}

export interface Order {
  nation: number;
  from: number;
  to: number;
  n: number;
  betray?: boolean;
}

export interface Headline {
  turn: number;
  text: string;
  kind: "war" | "ally" | "trade" | "betray" | "peace" | "capture" | "fall" | "info";
  nations: number[];
}

export interface Offer {
  from: number;
  /** who it is for (a human nation) */
  to: number;
  kind: "ally" | "trade" | "peace";
  text: string;
}

export interface Battle {
  order: Order;
  island: number;
  result: "captured" | "repelled" | "moved" | "returned";
  before: Holding;
  after: Holding;
}

export interface GameState {
  seed: number;
  turn: number;
  islands: Island[];
  hold: Holding[];
  nations: Nation[];
  status: Status[][];
  trade: boolean[][];
  /** trust[a][b]: how a feels about b, -100..100 */
  trust: number[][];
  /** when the current status started */
  since: number[][];
  aiOrders: Order[];
  playerOrders: Order[];
  log: Headline[];
  offers: Offer[];
  winner: number | null;
  lost: boolean;
  /** whose eyes the page draws with. Online, every device sets its own. */
  player: number;
  size?: MapSize;
  /** used for betrayals this turn: surprise bonus */
  rngState: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

let R: () => number = Math.random;
function roll(s: GameState): number {
  const v = R();
  s.rngState = (s.rngState + 1) | 0;
  return v;
}

export function newGame(opts: { seed: number; size: MapSize; player: number; humans?: number[] }): GameState {
  const humans = opts.humans ?? [opts.player];
  R = rng(opts.seed ^ 0x9e3779b9);
  const islands = makeMap(opts.seed, opts.size);
  const n = NATION_DEFS.length;
  const nations: Nation[] = NATION_DEFS.map((d, id) => ({ ...d, id, gold: 8, alive: true, isPlayer: humans.includes(id), betrayals: 0 }));
  const hold: Holding[] = islands.map(() => ({ owner: -1, troops: 2 + Math.floor(R() * 5) }));
  // capitals: spread out by farthest-point sampling, starting from a random island
  const caps: number[] = [Math.floor(R() * islands.length)];
  while (caps.length < n) {
    let best = 0;
    let bd = -1;
    for (const isl of islands) {
      if (caps.includes(isl.id)) continue;
      const d = Math.min(...caps.map((c) => Math.hypot(islands[c].x - isl.x, islands[c].y - isl.y)));
      if (d > bd) { bd = d; best = isl.id; }
    }
    caps.push(best);
  }
  // shuffle so the player is not always first pick
  for (let i = caps.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [caps[i], caps[j]] = [caps[j], caps[i]];
  }
  caps.forEach((c, id) => { hold[c] = { owner: id, troops: 10 }; });
  const grid = <T,>(v: T): T[][] => Array.from({ length: n }, () => new Array(n).fill(v));
  const s: GameState = {
    seed: opts.seed,
    turn: 1,
    islands,
    hold,
    nations,
    status: grid<Status>("peace"),
    trade: grid(false),
    trust: grid(0),
    since: grid(0),
    aiOrders: [],
    playerOrders: [],
    log: [{ turn: 1, kind: "info", nations: [opts.player], text: `${humans.length > 1 ? humans.map((h) => nations[h].name).join(", ") + " raise their flags" : nations[opts.player].name + " raises its flag"}. Six nations, ${islands.length} islands. Conquer, trade, ally, betray.` }],
    offers: [],
    winner: null,
    lost: false,
    player: opts.player,
    size: opts.size,
    rngState: 0,
  };
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) s.trust[a][b] = Math.round((R() - 0.5) * 60);
  planAll(s);
  return s;
}

// ---------------------------------------------------------------------------
// queries
// ---------------------------------------------------------------------------

export const islandsOf = (s: GameState, nation: number) => s.hold.filter((h) => h.owner === nation).length;
export const troopsOf = (s: GameState, nation: number) => s.hold.reduce((t, h) => t + (h.owner === nation ? h.troops : 0), 0);
export const strengthOf = (s: GameState, nation: number) => troopsOf(s, nation) + islandsOf(s, nation) * 3 + s.nations[nation].gold / 3;

export function incomeOf(s: GameState, nation: number): number {
  let g = 0;
  s.hold.forEach((h, i) => { if (h.owner === nation) g += 1 + LANDS[s.islands[i].land].gold; });
  s.nations.forEach((o) => { if (o.id !== nation && o.alive && s.trade[nation][o.id]) g += 3; });
  return g;
}

export const RECRUIT_COST = 6;
export const TROOP_CAP = 25;
export const RECRUIT_TROOPS = 3;
export const GIFT = 10;

/** Troops already sent away from an island by this nation's plan. */
export function committed(orders: Order[], from: number): number {
  return orders.reduce((t, o) => t + (o.from === from ? o.n : 0), 0);
}

export function canTarget(s: GameState, nation: number, from: number, to: number): { ok: boolean; why?: string; betray?: boolean } {
  if (from === to) return { ok: false };
  if (s.hold[from].owner !== nation) return { ok: false, why: "Not your island" };
  if (!s.islands[from].links.includes(to)) return { ok: false, why: "Too far: follow the sea lanes" };
  const tOwner = s.hold[to].owner;
  if (tOwner >= 0 && tOwner !== nation && s.status[nation][tOwner] === "ally") return { ok: true, betray: true };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// diplomacy (player-facing, instant)
// ---------------------------------------------------------------------------

function say(s: GameState, h: Omit<Headline, "turn">) {
  s.log.push({ ...h, turn: s.turn });
}

function setStatus(s: GameState, a: number, b: number, st: Status) {
  s.status[a][b] = s.status[b][a] = st;
  s.since[a][b] = s.since[b][a] = s.turn;
  if (st === "war") s.trade[a][b] = s.trade[b][a] = false;
}

function commonEnemy(s: GameState, a: number, b: number): number | null {
  for (const n of s.nations) if (n.alive && n.id !== a && n.id !== b && s.status[a][n.id] === "war" && s.status[b][n.id] === "war") return n.id;
  return null;
}

function bump(s: GameState, a: number, b: number, d: number) {
  const g = d < 0 ? TRAITS[s.nations[a].personality].grudge : 1;
  s.trust[a][b] = clamp(Math.round(s.trust[a][b] + d * g), -100, 100);
}

export type Proposal = "ally" | "trade" | "peace" | "gift" | "break" | "endtrade";

/** Ask an AI something. Returns its answer, already applied. */
export function propose(s: GameState, to: number, kind: Proposal, from = s.player): { ok: boolean; text: string } {
  const me = s.nations[from];
  const them = s.nations[to];
  const t = TRAITS[them.personality];
  const trust = s.trust[to][from] - me.betrayals * 12;
  const st = s.status[from][to];
  const ratio = strengthOf(s, from) / Math.max(1, strengthOf(s, to));
  if (them.isPlayer && (kind === "trade" || kind === "ally" || kind === "peace")) return askHuman(s, from, to, kind);
  let res: { ok: boolean; text: string };
  switch (kind) {
    case "gift": {
      if (me.gold < GIFT) return { ok: false, text: "You don't have 10 gold." };
      me.gold -= GIFT;
      them.gold += GIFT;
      bump(s, to, from, st === "war" ? 9 : 14);
      res = { ok: true, text: `${them.name} takes the gold. "${trust > 30 ? "Generous, friend." : "Hm. Noted."}"` };
      break;
    }
    case "trade": {
      if (st === "war") return { ok: false, text: `${them.name}: "Trade? We are at war."` };
      if (s.trade[from][to]) return { ok: false, text: "You already trade." };
      const yes = trust + t.trade * 40 + 10 > 20;
      if (yes) {
        s.trade[from][to] = s.trade[to][from] = true;
        bump(s, to, from, 6);
        say(s, { kind: "trade", nations: [from, to], text: `${me.name} and ${them.name} open a trade route. +3 gold a turn each.` });
        res = { ok: true, text: `${them.name}: "Ships will sail by morning."` };
      } else res = { ok: false, text: `${them.name}: "We don't trust your ships in our harbours."` };
      break;
    }
    case "ally": {
      if (st === "war") return { ok: false, text: `${them.name}: "Make peace first."` };
      if (st === "ally") return { ok: false, text: "Already allies." };
      const enemy = commonEnemy(s, from, to);
      const score = trust + (enemy !== null ? 30 : 0) + (ratio > 1.2 ? 15 : ratio < 0.6 ? -10 : 0) + (s.trade[from][to] ? 10 : 0) - (t.treachery > 0.6 ? -10 : 0);
      if (score > 22) {
        setStatus(s, from, to, "ally");
        bump(s, to, from, 8);
        say(s, { kind: "ally", nations: [from, to], text: `${me.name} and ${them.name} sign ${pactName(R)}.` });
        res = { ok: true, text: `${them.name}: "${enemy !== null ? `Together against ${s.nations[enemy].name}!` : "Our flags fly together."}"` };
      } else res = { ok: false, text: `${them.name}: "${trust < 0 ? "You? Never." : "Not yet. Prove yourself."}"` };
      break;
    }
    case "peace": {
      if (st !== "war") return { ok: false, text: "You aren't at war." };
      const tired = s.turn - s.since[from][to];
      const score = trust + (ratio > 1.3 ? 30 : 0) + tired * 4 - t.aggression * 30;
      if (score > 10) {
        setStatus(s, from, to, "peace");
        say(s, { kind: "peace", nations: [from, to], text: `${me.name} and ${them.name} make peace.` });
        res = { ok: true, text: `${them.name}: "Enough. The guns go quiet."` };
      } else res = { ok: false, text: `${them.name}: "${ratio < 1 ? "We are winning. No." : "Send gold, then we talk."}"` };
      break;
    }
    case "break": {
      if (st !== "ally") return { ok: false, text: "No alliance to break." };
      setStatus(s, from, to, "peace");
      bump(s, to, from, -18);
      say(s, { kind: "info", nations: [from, to], text: `${me.name} ends its alliance with ${them.name}. Politely.` });
      res = { ok: true, text: `${them.name}: "So be it."` };
      break;
    }
    case "endtrade": {
      if (!s.trade[from][to]) return { ok: false, text: "No trade route." };
      s.trade[from][to] = s.trade[to][from] = false;
      bump(s, to, from, -8);
      res = { ok: true, text: `Trade with ${them.name} closed.` };
      break;
    }
  }
  // a changed world means changed plans
  if (res.ok) planAll(s);
  return res;
}

/** A proposal to another person: it waits as an offer until they answer (or the turn ends). */
function askHuman(s: GameState, from: number, to: number, kind: "trade" | "ally" | "peace"): { ok: boolean; text: string } {
  const me = s.nations[from];
  const them = s.nations[to];
  const st = s.status[from][to];
  if (kind === "trade" && st === "war") return { ok: false, text: `You are at war with ${them.name}. Make peace first.` };
  if (kind === "trade" && s.trade[from][to]) return { ok: false, text: "You already trade." };
  if (kind === "ally" && st === "war") return { ok: false, text: "Make peace first." };
  if (kind === "ally" && st === "ally") return { ok: false, text: "Already allies." };
  if (kind === "peace" && st !== "war") return { ok: false, text: "You aren't at war." };
  if (s.offers.some((o) => o.from === from && o.to === to && o.kind === kind)) return { ok: false, text: `${them.name} hasn't answered yet.` };
  const text = kind === "trade" ? `${me.name} offers a trade route. +3 gold a turn each.`
    : kind === "ally" ? `${me.name} proposes an alliance.`
    : `${me.name} sends a white flag. "Peace?"`;
  s.offers.push({ from, to, kind, text });
  return { ok: true, text: `Sent to ${them.name}. They have until GO to answer.` };
}

/** Answer offer `idx`, as nation `who` (the offer must be for them). */
export function answerOffer(s: GameState, idx: number, accept: boolean, who = s.player): string {
  const o = s.offers[idx];
  if (!o || o.to !== who) return "";
  s.offers.splice(idx, 1);
  const them = s.nations[o.from];
  const me = s.nations[who];
  if (!them.alive || !me.alive) return "That offer has expired.";
  if (!accept) {
    bump(s, o.from, who, -4);
    return `You turn ${them.name} away.`;
  }
  if (o.kind === "trade" && s.status[o.from][who] !== "war" && !s.trade[o.from][who]) {
    s.trade[o.from][who] = s.trade[who][o.from] = true;
    say(s, { kind: "trade", nations: [who, o.from], text: `${me.name} and ${them.name} open a trade route.` });
  } else if (o.kind === "ally" && s.status[o.from][who] === "peace") {
    setStatus(s, o.from, who, "ally");
    say(s, { kind: "ally", nations: [who, o.from], text: `${me.name} and ${them.name} sign ${pactName(R)}.` });
  } else if (o.kind === "peace" && s.status[o.from][who] === "war") {
    setStatus(s, o.from, who, "peace");
    say(s, { kind: "peace", nations: [who, o.from], text: `${me.name} and ${them.name} make peace.` });
  } else return "That offer has expired.";
  bump(s, o.from, who, 8);
  planAll(s);
  return `Deal with ${them.name}.`;
}

export function recruit(s: GameState, island: number, who = s.player): boolean {
  const me = s.nations[who];
  if (s.hold[island].owner !== who || me.gold < RECRUIT_COST) return false;
  me.gold -= RECRUIT_COST;
  s.hold[island].troops += RECRUIT_TROOPS;
  return true;
}

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------

/** How many hops an island is from anyone who isn't us (border = 1). */
function frontDistance(s: GameState, nation: number): number[] {
  const d = s.islands.map(() => Infinity);
  const q: number[] = [];
  s.islands.forEach((isl, i) => {
    if (s.hold[i].owner !== nation) return;
    if (isl.links.some((j) => s.hold[j].owner !== nation)) { d[i] = 1; q.push(i); }
  });
  while (q.length) {
    const i = q.shift()!;
    for (const j of s.islands[i].links) if (s.hold[j].owner === nation && d[j] > d[i] + 1) { d[j] = d[i] + 1; q.push(j); }
  }
  return d;
}

export function planFor(s: GameState, me: number): Order[] {
  const nat = s.nations[me];
  const t = TRAITS[nat.personality];
  const orders: Order[] = [];
  const avail = s.hold.map((h) => (h.owner === me ? Math.max(0, h.troops - 1) : 0));

  // keep a little at home on the border with enemies
  s.islands.forEach((isl, i) => {
    if (s.hold[i].owner !== me) return;
    const threat = Math.max(0, ...isl.links.map((j) => {
      const o = s.hold[j].owner;
      return o >= 0 && o !== me && s.status[me][o] !== "ally" ? s.hold[j].troops : 0;
    }));
    const reserve = Math.round(threat * (nat.personality === "cautious" ? 0.6 : 0.3));
    avail[i] = Math.max(0, avail[i] - reserve);
  });

  // betrayal: a schemer with a juicy, weak allied neighbour
  const betrayTarget = (() => {
    if (s.turn < 5) return -1;
    for (const o of s.nations) {
      if (!o.alive || o.id === me || s.status[me][o.id] !== "ally") continue;
      if (s.turn - s.since[me][o.id] < 3) continue;
      const ratio = strengthOf(s, me) / Math.max(1, strengthOf(s, o.id));
      const chance = t.treachery * (ratio > 1.3 ? 0.6 : 0.2) * (s.trust[me][o.id] < 10 ? 1.4 : 0.6);
      if (roll(s) < chance) return o.id;
    }
    return -1;
  })();

  type Cand = { to: number; need: number; score: number; betray: boolean };
  const cands: Cand[] = [];
  s.islands.forEach((isl, j) => {
    const h = s.hold[j];
    if (h.owner === me) return;
    const touching = isl.links.filter((i) => s.hold[i].owner === me);
    if (!touching.length) return;
    let betray = false;
    let value = 4 + LANDS[isl.land].gold + LANDS[isl.land].grow * 2;
    if (h.owner >= 0) {
      const st = s.status[me][h.owner];
      if (st === "ally") {
        if (h.owner !== betrayTarget) return;
        betray = true;
        value += 4;
      } else if (st === "peace") {
        // starting a war: only if aggressive enough
        if (s.turn < 5 || roll(s) > t.aggression * 0.4 + s.turn / 70) return;
        value -= 2;
        if (s.trust[me][h.owner] > 30) return;
      } else value += 4; // at war
      // pile on whoever my allies are fighting
      for (const a of s.nations) if (a.alive && s.status[me][a.id] === "ally" && s.status[a.id][h.owner] === "war") value += 3;
      if (islandsOf(s, h.owner) === 1) value += 5; // finish them
    } else value += 1;
    const need = Math.ceil(h.troops * LANDS[isl.land].def * (betray ? 0.7 : 1.15) + 2);
    cands.push({ to: j, need, score: value / need, betray });
  });
  cands.sort((a, b) => b.score - a.score);

  for (const c of cands) {
    const srcs = s.islands[c.to].links.filter((i) => s.hold[i].owner === me && avail[i] > 0).sort((a, b) => avail[b] - avail[a]);
    const total = srcs.reduce((x, i) => x + avail[i], 0);
    if (total < c.need) continue;
    let left = Math.min(total, Math.ceil(c.need * (1.1 + t.aggression * 0.3)));
    for (const i of srcs) {
      if (left <= 0) break;
      const n = Math.min(avail[i], left);
      orders.push({ nation: me, from: i, to: c.to, n, betray: c.betray || undefined });
      avail[i] -= n;
      left -= n;
    }
  }

  // move idle troops from the interior to the front
  const fd = frontDistance(s, me);
  s.islands.forEach((isl, i) => {
    if (s.hold[i].owner !== me || fd[i] <= 1 || avail[i] < 2 || fd[i] === Infinity) return;
    const next = isl.links.filter((j) => s.hold[j].owner === me && fd[j] < fd[i]).sort((a, b) => fd[a] - fd[b])[0];
    if (next !== undefined) {
      orders.push({ nation: me, from: i, to: next, n: avail[i] });
      avail[i] = 0;
    }
  });
  return orders;
}

export function aiRecruit(s: GameState, me: number) {
  const nat = s.nations[me];
  const fd = frontDistance(s, me);
  const border = s.hold.map((h, i) => i).filter((i) => s.hold[i].owner === me && fd[i] === 1);
  const spots = border.length ? border : s.hold.map((h, i) => i).filter((i) => s.hold[i].owner === me);
  let k = 0;
  const keep = nat.personality === "merchant" ? 12 : 4;
  while (nat.gold >= RECRUIT_COST + keep && spots.length && k++ < 8) {
    // the most threatened
    spots.sort((a, b) => threat(s, me, b) - s.hold[b].troops - (threat(s, me, a) - s.hold[a].troops));
    nat.gold -= RECRUIT_COST;
    s.hold[spots[0]].troops += RECRUIT_TROOPS;
  }
}

function threat(s: GameState, me: number, i: number): number {
  return Math.max(0, ...s.islands[i].links.map((j) => {
    const o = s.hold[j].owner;
    return o >= 0 && o !== me && s.status[me][o] !== "ally" ? s.hold[j].troops : 0;
  }));
}

/** Everybody but the player decides what to do this turn. */
export function planAll(s: GameState) {
  s.aiOrders = [];
  for (const n of s.nations) if (n.alive && !n.isPlayer) s.aiOrders.push(...planFor(s, n.id));
  // people's arrows may now point at something they can't (status changed)
  s.playerOrders = fixOrders(s, s.playerOrders);
}

/** Drop arrows that no longer make sense and refresh their betrayal flag. */
export function fixOrders(s: GameState, orders: Order[]): Order[] {
  const out = orders.filter((o) => canTarget(s, o.nation, o.from, o.to).ok);
  for (const o of out) o.betray = canTarget(s, o.nation, o.from, o.to).betray || undefined;
  return out;
}

/** Plans `who` can see of their allies' (computer and human), minus betrayals aimed at them. */
export function visibleAllyOrders(s: GameState, who = s.player, humanPlans: Order[] = []): Order[] {
  return [...s.aiOrders, ...humanPlans].filter((o) => o.nation !== who && s.status[who][o.nation] === "ally" && !(o.betray && s.hold[o.to].owner === who));
}

// ---------------------------------------------------------------------------
// resolution
// ---------------------------------------------------------------------------

function fight(s: GameState, att: number, def: number, defMult: number, attMult: number): { win: boolean; left: number } {
  const A = att * attMult * (0.85 + roll(s) * 0.3);
  const D = def * defMult * (0.85 + roll(s) * 0.3) + 0.3;
  if (A > D) return { win: true, left: Math.max(1, Math.round(att * Math.sqrt(1 - (D / A) ** 2))) };
  return { win: false, left: Math.max(1, Math.round(def * Math.sqrt(1 - (A / D) ** 2))) };
}

export interface TurnResult {
  orders: Order[];
  battles: Battle[];
  before: Holding[];
  headlines: Headline[];
}

export function endTurn(s: GameState): TurnResult {
  const before = s.hold.map((h) => ({ ...h }));
  const logStart = s.log.length;
  // validate and clamp
  const orders: Order[] = [];
  for (const o of [...s.playerOrders, ...s.aiOrders]) {
    if (s.hold[o.from].owner !== o.nation) continue;
    const room = s.hold[o.from].troops - 1 - committed(orders.filter((x) => x.nation === o.nation), o.from);
    const n = Math.min(o.n, room);
    if (n <= 0) continue;
    orders.push({ ...o, n });
  }
  // declarations: betrayals and new wars, announced before the shooting
  const declared = new Set<string>();
  const betrayed = new Set<string>();
  for (const o of orders) {
    const tgt = s.hold[o.to].owner;
    if (tgt < 0 || tgt === o.nation) continue;
    const key = `${o.nation}:${tgt}`;
    if (declared.has(key)) continue;
    const st = s.status[o.nation][tgt];
    const A = s.nations[o.nation];
    const B = s.nations[tgt];
    if (st === "ally") {
      declared.add(key);
      betrayed.add(key);
      A.betrayals++;
      setStatus(s, o.nation, tgt, "war");
      bump(s, tgt, o.nation, -75);
      for (const w of s.nations) if (w.id !== o.nation && w.id !== tgt) bump(s, w.id, o.nation, -18);
      say(s, { kind: "betray", nations: [o.nation, tgt], text: `BETRAYAL! ${A.name} turns on its ally ${B.name} at ${s.islands[o.to].name}.` });
    } else if (st === "peace") {
      declared.add(key);
      setStatus(s, o.nation, tgt, "war");
      bump(s, tgt, o.nation, -35);
      say(s, { kind: "war", nations: [o.nation, tgt], text: `${A.name} declares war on ${B.name}!` });
    }
  }
  for (const o of orders) {
    const tgt = s.hold[o.to].owner;
    if (tgt >= 0 && betrayed.has(`${o.nation}:${tgt}`)) o.betray = true;
  }

  // everyone leaves at once
  for (const o of orders) s.hold[o.from].troops -= o.n;

  const battles: Battle[] = [];
  const targets = [...new Set(orders.map((o) => o.to))];
  for (let i = targets.length - 1; i > 0; i--) {
    const j = Math.floor(roll(s) * (i + 1));
    [targets[i], targets[j]] = [targets[j], targets[i]];
  }
  for (const to of targets) {
    const inbound = orders.filter((o) => o.to === to);
    const isl = s.islands[to];
    // reinforcements for whoever holds it land first
    const owner0 = s.hold[to].owner;
    for (const o of inbound.filter((o) => o.nation === owner0)) {
      const b = { ...s.hold[to] };
      s.hold[to].troops += o.n;
      battles.push({ order: o, island: to, result: "moved", before: b, after: { ...s.hold[to] } });
    }
    const attackers = inbound.filter((o) => o.nation !== owner0).sort((a, b) => b.n - a.n);
    for (const o of attackers) {
      const h = s.hold[to];
      const b = { ...h };
      if (h.owner === o.nation) {
        h.troops += o.n;
        battles.push({ order: o, island: to, result: "moved", before: b, after: { ...h } });
        continue;
      }
      if (h.owner >= 0 && s.status[o.nation][h.owner] === "ally") {
        // an ally got there first: stand down, sail home
        if (s.hold[o.from].owner === o.nation) s.hold[o.from].troops += o.n;
        battles.push({ order: o, island: to, result: "returned", before: b, after: { ...h } });
        continue;
      }
      if (h.owner >= 0 && s.status[o.nation][h.owner] !== "war") setStatus(s, o.nation, h.owner, "war");
      const f = fight(s, o.n, h.troops, LANDS[isl.land].def, o.betray ? 1.5 : 1);
      if (f.win) {
        const prev = h.owner;
        h.owner = o.nation;
        h.troops = f.left;
        battles.push({ order: o, island: to, result: "captured", before: b, after: { ...h } });
        if (s.nations[o.nation].isPlayer || prev >= 0) {
          say(s, { kind: "capture", nations: [o.nation, prev], text: `${s.nations[o.nation].name} takes ${isl.name}${prev >= 0 ? ` from ${s.nations[prev].name}` : ""}.` });
        }
      } else {
        h.troops = f.left;
        battles.push({ order: o, island: to, result: "repelled", before: b, after: { ...h } });
        if (s.nations[o.nation].isPlayer || (h.owner >= 0 && s.nations[h.owner].isPlayer)) say(s, { kind: "info", nations: [h.owner, o.nation], text: `${isl.name} holds! ${s.nations[o.nation].name} is thrown back.` });
      }
    }
  }

  // eliminations
  for (const n of s.nations) {
    if (n.alive && islandsOf(s, n.id) === 0) {
      n.alive = false;
      for (const o of s.nations) {
        s.status[n.id][o.id] = s.status[o.id][n.id] = "peace";
        s.trade[n.id][o.id] = s.trade[o.id][n.id] = false;
      }
      say(s, { kind: "fall", nations: [n.id], text: `The flag of ${n.name} falls. ${n.name} is no more.` });
    }
  }

  upkeep(s);
  aiDiplomacy(s);
  checkEnd(s);
  s.turn++;
  s.playerOrders = [];
  if (!s.winner && !s.lost) {
    for (const n of s.nations) if (n.alive && !n.isPlayer) aiRecruit(s, n.id);
    planAll(s);
  }
  return { orders, battles, before, headlines: s.log.slice(logStart) };
}

function upkeep(s: GameState) {
  for (const n of s.nations) if (n.alive) n.gold += incomeOf(s, n.id);
  s.hold.forEach((h, i) => {
    if (h.owner < 0) return;
    // islands grow to a cap; gold can buy past it
    const cap = TROOP_CAP + LANDS[s.islands[i].land].grow * 5;
    if (h.troops < cap) h.troops = Math.min(cap, h.troops + 1 + LANDS[s.islands[i].land].grow);
  });
  // feelings drift
  const N = s.nations.length;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
    if (a === b) continue;
    let d = -Math.sign(s.trust[a][b]) * 0.5;
    if (s.status[a][b] === "ally") d += 2;
    if (s.trade[a][b]) d += 1.5;
    if (s.status[a][b] === "war") d -= 3;
    s.trust[a][b] = clamp(s.trust[a][b] + d, -100, 100);
  }
}

function aiDiplomacy(s: GameState) {
  const ais = s.nations.filter((n) => n.alive && !n.isPlayer);
  s.offers = []; // offers last one turn
  for (const a of ais) {
    const ta = TRAITS[a.personality];
    for (const b of s.nations) {
      if (!b.alive || b.id === a.id) continue;
      const st = s.status[a.id][b.id];
      const trust = s.trust[a.id][b.id] - b.betrayals * 12;
      if (b.isPlayer) {
        // offers to the player
        if (roll(s) > 0.35) continue;
        if (st === "war" && s.turn - s.since[a.id][b.id] > 3 && strengthOf(s, a.id) < strengthOf(s, b.id) * 0.9 && roll(s) < 0.5)
          s.offers.push({ from: a.id, to: b.id, kind: "peace", text: `${a.name} sends a white flag. "Peace?"` });
        else if (st === "peace" && !s.trade[a.id][b.id] && trust + ta.trade * 40 > 25)
          s.offers.push({ from: a.id, to: b.id, kind: "trade", text: `${a.name} offers a trade route. +3 gold a turn each.` });
        else if (st === "peace" && (trust > 35 || (commonEnemy(s, a.id, b.id) !== null && trust > 0)))
          s.offers.push({ from: a.id, to: b.id, kind: "ally", text: `${a.name} proposes an alliance${commonEnemy(s, a.id, b.id) !== null ? ` against ${s.nations[commonEnemy(s, a.id, b.id)!].name}` : ""}.` });
        continue;
      }
      if (b.id < a.id) continue; // AI pairs decide once
      const tb = TRAITS[b.personality];
      const mutual = (trust + s.trust[b.id][a.id] - a.betrayals * 12) / 2;
      if (st === "peace" && !s.trade[a.id][b.id] && mutual + (ta.trade + tb.trade) * 20 > 30 && roll(s) < 0.25) {
        s.trade[a.id][b.id] = s.trade[b.id][a.id] = true;
        say(s, { kind: "trade", nations: [a.id, b.id], text: `${a.name} and ${b.name} open a trade route.` });
      } else if (st === "peace" && (mutual > 18 || (commonEnemy(s, a.id, b.id) !== null && mutual > -8)) && roll(s) < 0.35) {
        setStatus(s, a.id, b.id, "ally");
        say(s, { kind: "ally", nations: [a.id, b.id], text: `${a.name} and ${b.name} sign ${pactName(R)}.` });
      } else if (st === "war" && s.turn - s.since[a.id][b.id] > 4 && roll(s) < 0.12 + (1 - ta.aggression) * 0.1) {
        setStatus(s, a.id, b.id, "peace");
        say(s, { kind: "peace", nations: [a.id, b.id], text: `${a.name} and ${b.name} make peace.` });
      } else if (st === "ally" && mutual < -10 && roll(s) < 0.3) {
        setStatus(s, a.id, b.id, "peace");
        say(s, { kind: "info", nations: [a.id, b.id], text: `The alliance of ${a.name} and ${b.name} quietly ends.` });
      }
    }
  }
}

export const WIN_SHARE = 0.6;

function checkEnd(s: GameState) {
  const total = s.islands.length;
  // every person's flag has fallen (one person: theirs)
  const people = s.nations.filter((n) => n.isPlayer);
  if (people.length && people.every((n) => !n.alive)) {
    s.lost = true;
    return;
  }
  for (const n of s.nations) {
    if (!n.alive) continue;
    const others = s.nations.filter((o) => o.alive && o.id !== n.id);
    if (islandsOf(s, n.id) >= Math.ceil(total * WIN_SHARE) || others.length === 0) {
      s.winner = n.id;
      if (!n.isPlayer) s.lost = true;
      say(s, { kind: "info", nations: [n.id], text: `${n.name} rules the archipelago.` });
      return;
    }
  }
}

/** After loading a saved game: the dice need a seed again. */
export function resume(s: GameState) {
  R = rng((s.seed ^ (s.turn * 7919) ^ s.rngState) >>> 0);
}
