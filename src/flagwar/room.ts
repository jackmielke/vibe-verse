/**
 * FLAG WAR online — the room.
 *
 * Up to six people, each holding one flag; the computer plays the rest. The
 * game is already simultaneous turns, which is exactly what a network wants:
 * everybody draws arrows, presses Ready, and the turn resolves once.
 *
 *  - **One host decides.** The room's creator runs the rules (`game.ts`) and
 *    broadcasts a snapshot after anything changes: a turn, a deal, a recruit.
 *    Everybody else only asks (`act`) and draws. So the dice live in one place
 *    and nobody can disagree about who won a battle.
 *  - **Arrows go to everybody** (`plan`), so allies see each other's dashed
 *    plans while they draw, like the computer's allies always did. The host
 *    takes the latest plan of each flag when it resolves.
 *  - **The host can leave.** Every snapshot is on every device, so when the
 *    host goes quiet for `HOST_GONE_MS`, the lowest id among the seated people
 *    still here takes over with the state it already has.
 *  - **People can leave.** A flag whose person has been gone `AUTOPILOT_MS`
 *    is played by the computer until they come back, and anybody arriving
 *    late can take over a computer flag that nobody holds.
 *  - **Nobody waits forever.** Once half the flags are ready, the rest have
 *    `HURRY_MS` before the turn goes without them (their arrows still count).
 *
 * Pure apart from `send` and `now`, so `src/test/flagwarRoom.test.ts` plays
 * whole games between several rooms on a fake wire.
 */
import {
  answerOffer, endTurn, fixOrders, newGame, planAll, propose, recruit, resume,
  type GameState, type Offer, type Order, type Proposal, type TurnResult,
} from "./game";
import { makeMap, type Island, type MapSize } from "./map";

export interface Seat {
  id: string;
  name: string;
  nation: number;
}

export interface Lobby {
  host: string;
  seats: Seat[];
  size: MapSize;
  started: boolean;
  /** ms epoch: when the turn goes even if not everybody is ready */
  deadline: number | null;
  v: number;
}

export type Act =
  | { k: "recruit"; island: number }
  | { k: "propose"; to: number; kind: Proposal }
  | { k: "answer"; from: number; kind: Offer["kind"]; accept: boolean };

export type WireState = Omit<GameState, "islands">;

export type Wire =
  | { t: "here"; id: string; name: string }
  | { t: "lobby"; lobby: Lobby }
  | { t: "sit"; id: string; name: string; nation: number | null }
  | { t: "size"; id: string; size: MapSize }
  | { t: "start"; id: string }
  | { t: "plan"; id: string; nation: number; turn: number; orders: Order[]; ready: boolean }
  | { t: "act"; id: string; nation: number; turn: number; a: Act }
  | { t: "note"; to: string; text: string }
  | { t: "state"; v: number; st: WireState; result?: TurnResult }
  | { t: "bye"; id: string };

export const HEARTBEAT_MS = 5000;
export const GONE_MS = 16000;
export const HOST_GONE_MS = 16000;
export const AUTOPILOT_MS = 45000;
export const HURRY_MS = 60000;
/** how long a lone arrival listens for a host before it becomes one */
export const LISTEN_MS = 3500;
export const MAX_LOG = 80;

const islandCache = new Map<string, Island[]>();
function islandsFor(seed: number, size: MapSize): Island[] {
  const k = `${seed}:${size}`;
  let m = islandCache.get(k);
  if (!m) {
    m = makeMap(seed, size);
    islandCache.set(k, m);
  }
  return m;
}

export interface Plan {
  orders: Order[];
  ready: boolean;
  turn: number;
}

export class Room {
  readonly id: string;
  name: string;
  lobby: Lobby | null = null;
  /** this device's copy; `player` is this device's flag (or the first person's, watching) */
  state: GameState | null = null;
  v = 0;
  plans = new Map<number, Plan>();
  seen = new Map<string, { name: string; at: number }>();
  myReady = false;

  onChange: () => void = () => {};
  onNote: (text: string) => void = () => {};
  onResult: (result: TurnResult, state: GameState) => void = () => {};

  private send: (w: Wire) => void;
  private now: () => number;
  private born: number;
  private lastBeat = -Infinity;

  constructor(opts: { id: string; name: string; send: (w: Wire) => void; now?: () => number; create?: boolean; size?: MapSize }) {
    this.id = opts.id;
    this.name = opts.name;
    this.send = opts.send;
    this.now = opts.now ?? (() => Date.now());
    this.born = this.now();
    if (opts.create) this.lobby = { host: this.id, seats: [], size: opts.size ?? "medium", started: false, deadline: null, v: 1 };
    this.seen.set(this.id, { name: this.name, at: this.born });
    this.beat();
  }

  // ------------------------------------------------------------------ queries

  isHost(): boolean {
    return this.lobby?.host === this.id;
  }
  mySeat(): Seat | undefined {
    return this.lobby?.seats.find((s) => s.id === this.id);
  }
  myNation(): number | null {
    return this.mySeat()?.nation ?? null;
  }
  live(id: string, ms = GONE_MS): boolean {
    if (id === this.id) return true;
    const s = this.seen.get(id);
    return !!s && this.now() - s.at < ms;
  }
  seatOf(nation: number): Seat | undefined {
    return this.lobby?.seats.find((s) => s.nation === nation);
  }
  /** Other people's arrows this turn (drawn only where they are allies). */
  humanPlans(): Order[] {
    const st = this.state;
    if (!st) return [];
    const out: Order[] = [];
    for (const [n, p] of this.plans) if (n !== this.myNation() && p.turn === st.turn) out.push(...p.orders);
    return out;
  }
  /** Flags that must press Ready this turn. */
  waitingOn(): number[] {
    const st = this.state;
    if (!st || st.winner !== null || st.lost) return [];
    return st.nations.filter((n) => n.alive && n.isPlayer).map((n) => n.id);
  }
  isReady(nation: number): boolean {
    const st = this.state;
    const p = this.plans.get(nation);
    return !!st && !!p && p.ready && p.turn === st.turn;
  }

  // ------------------------------------------------------------------ actions

  sit(nation: number | null) {
    const w: Wire = { t: "sit", id: this.id, name: this.name, nation };
    if (this.isHost()) this.hostSit(w);
    else this.send(w);
  }

  rename(name: string) {
    this.name = name.slice(0, 24) || this.name;
    this.seen.set(this.id, { name: this.name, at: this.now() });
    const seat = this.mySeat();
    if (seat && this.isHost()) {
      seat.name = this.name;
      this.pushLobby();
    } else if (seat) this.send({ t: "sit", id: this.id, name: this.name, nation: seat.nation });
    this.beat();
  }

  setSize(size: MapSize) {
    if (!this.lobby || this.lobby.started) return;
    if (this.isHost()) {
      this.lobby.size = size;
      this.pushLobby();
    } else this.send({ t: "size", id: this.id, size });
  }

  /** Host only: start (or restart) the war with whoever is seated. */
  start(seed = (Math.random() * 1e9) | 0): boolean {
    const L = this.lobby;
    if (!L || !this.isHost() || !L.seats.length) return false;
    const humans = L.seats.map((s) => s.nation);
    const st = newGame({ seed, size: L.size, player: this.myNation() ?? humans[0], humans });
    L.started = true;
    L.deadline = null;
    this.plans.clear();
    this.myReady = false;
    this.state = st;
    this.v++;
    this.pushLobby();
    this.pushState();
    this.onChange();
    return true;
  }

  /** My arrows (and whether I'm done), sent to everybody. */
  setPlan(orders: Order[], ready: boolean) {
    const st = this.state;
    const me = this.myNation();
    if (!st || me === null) return;
    const mine = orders.filter((o) => o.nation === me);
    this.myReady = ready;
    const p: Plan = { orders: mine.map((o) => ({ ...o })), ready, turn: st.turn };
    this.plans.set(me, p);
    this.send({ t: "plan", id: this.id, nation: me, turn: st.turn, orders: p.orders, ready });
    if (this.isHost()) this.hostCheckTurn();
    this.onChange();
  }

  act(a: Act) {
    const st = this.state;
    const me = this.myNation();
    if (!st || me === null) return;
    if (this.isHost()) this.hostAct(this.id, me, a);
    else this.send({ t: "act", id: this.id, nation: me, turn: st.turn, a });
  }

  leave() {
    this.send({ t: "bye", id: this.id });
  }

  // ------------------------------------------------------------------ clock

  tick() {
    const t = this.now();
    if (t - this.lastBeat >= HEARTBEAT_MS) this.beat();
    // nobody answered: an empty room is mine
    if (!this.lobby && t - this.born > LISTEN_MS) {
      this.lobby = { host: this.id, seats: [], size: "medium", started: false, deadline: null, v: 1 };
      this.pushLobby();
      this.onChange();
    }
    const L = this.lobby;
    if (!L) return;
    if (!this.isHost()) {
      if (!this.live(L.host, HOST_GONE_MS) && this.heir() === this.id) this.takeOver();
      return;
    }
    this.hostAutopilot();
    this.hostCheckTurn();
  }

  /** Whoever would host if the host vanished: the lowest id of the seated people still here, else of anybody here. */
  heir(): string {
    const L = this.lobby;
    const here = [...this.seen.keys()].filter((id) => this.live(id) && id !== L?.host);
    const seated = here.filter((id) => L?.seats.some((s) => s.id === id));
    const pool = seated.length ? seated : here;
    return pool.sort()[0] ?? this.id;
  }

  private takeOver() {
    const L = this.lobby!;
    L.host = this.id;
    L.v++;
    if (this.state) resume(this.state);
    this.v++;
    this.pushLobby();
    if (this.state) this.pushState();
    this.onNote("The host left. You're running the war now.");
    this.onChange();
  }

  private beat() {
    this.lastBeat = this.now();
    this.send({ t: "here", id: this.id, name: this.name });
  }

  // ------------------------------------------------------------------ wire in

  receive(w: Wire) {
    const t = this.now();
    switch (w.t) {
      case "here": {
        const fresh = !this.live(w.id);
        this.seen.set(w.id, { name: w.name, at: t });
        if (fresh && this.isHost()) {
          // somebody new (or back): show them the room
          this.pushLobby();
          if (this.state) this.pushState();
          this.hostAutopilot();
        }
        this.onChange();
        return;
      }
      case "bye":
        this.seen.delete(w.id);
        this.onChange();
        return;
      case "lobby": {
        this.seen.set(w.lobby.host, { name: this.seen.get(w.lobby.host)?.name ?? "Host", at: t });
        const mine = this.lobby;
        const take = !mine || w.lobby.v > mine.v || (w.lobby.v === mine.v && w.lobby.host < mine.host);
        if (!take) {
          // two hosts saw each other: the one that loses the tiebreak hears the winner's lobby
          if (this.isHost()) this.pushLobby();
          return;
        }
        this.lobby = w.lobby;
        this.onChange();
        return;
      }
      case "state": {
        if (w.v <= this.v && this.state) return;
        this.v = w.v;
        this.adopt(w.st, w.result);
        return;
      }
      case "plan": {
        const st = this.state;
        if (!st || w.turn !== st.turn) return;
        const seat = this.seatOf(w.nation);
        if (!seat || seat.id !== w.id) return;
        this.plans.set(w.nation, { orders: w.orders.filter((o) => o.nation === w.nation), ready: w.ready, turn: w.turn });
        if (this.isHost()) this.hostCheckTurn();
        this.onChange();
        return;
      }
      case "note":
        if (w.to === this.id) this.onNote(w.text);
        return;
      case "sit":
        this.seen.set(w.id, { name: w.name, at: t });
        if (this.isHost()) this.hostSit(w);
        return;
      case "size":
        if (this.isHost() && this.lobby && !this.lobby.started) {
          this.lobby.size = w.size;
          this.pushLobby();
          this.onChange();
        }
        return;
      case "start":
        if (this.isHost()) this.start();
        return;
      case "act": {
        if (!this.isHost() || !this.state || w.turn !== this.state.turn) return;
        const seat = this.seatOf(w.nation);
        if (!seat || seat.id !== w.id) return;
        this.hostAct(w.id, w.nation, w.a);
        return;
      }
    }
  }

  /** A snapshot arrived: make it this device's view, keeping my half-drawn arrows. */
  private adopt(ws: WireState, result?: TurnResult) {
    const prevTurn = this.state?.turn;
    const prevDraft = this.state?.playerOrders ?? [];
    const st: GameState = { ...ws, islands: islandsFor(ws.seed, ws.size ?? "medium") } as GameState;
    const me = this.myNation();
    st.player = me ?? this.lobby?.seats[0]?.nation ?? st.player;
    if (prevTurn !== st.turn) {
      this.myReady = false;
      for (const [n, p] of this.plans) if (p.turn !== st.turn) this.plans.delete(n);
      st.playerOrders = [];
    } else st.playerOrders = me === null ? [] : fixOrders(st, prevDraft.filter((o) => o.nation === me));
    this.state = st;
    if (result) this.onResult(result, st);
    this.onChange();
  }

  // ------------------------------------------------------------------ host

  private note(id: string, text: string) {
    if (!text) return;
    if (id === this.id) this.onNote(text);
    else this.send({ t: "note", to: id, text });
  }

  private pushLobby() {
    if (this.lobby) this.send({ t: "lobby", lobby: this.lobby });
  }

  private pushState(result?: TurnResult) {
    const st = this.state;
    if (!st) return;
    // islands are rebuilt from the seed; other people's arrows travel as `plan`
    const { islands: _i, ...rest } = st;
    void _i;
    const wire: WireState = { ...rest, playerOrders: [], log: st.log.slice(-MAX_LOG) };
    this.send({ t: "state", v: this.v, st: JSON.parse(JSON.stringify(wire)), result: result && JSON.parse(JSON.stringify(result)) });
  }

  private changed(result?: TurnResult) {
    this.v++;
    this.pushState(result);
    this.onChange();
  }

  private hostSit(w: Extract<Wire, { t: "sit" }>) {
    const L = this.lobby;
    if (!L) return;
    const st = this.state;
    const name = (w.name || "Someone").slice(0, 24);
    const current = L.seats.find((s) => s.id === w.id);
    if (w.nation === null) {
      if (L.started || !current) return;
      L.seats = L.seats.filter((s) => s.id !== w.id);
    } else {
      const holder = L.seats.find((s) => s.nation === w.nation);
      if (holder && holder.id !== w.id) {
        this.note(w.id, `${holder.name} already holds that flag.`);
        return;
      }
      if (L.started) {
        if (!st || !st.nations[w.nation]?.alive) return;
        if (current && current.nation !== w.nation) {
          this.note(w.id, "You already hold a flag in this war.");
          return;
        }
        if (!current) {
          L.seats.push({ id: w.id, name, nation: w.nation });
          st.nations[w.nation].isPlayer = true;
          planAll(st);
          this.changed();
        } else current.name = name;
      } else if (current) {
        current.nation = w.nation;
        current.name = name;
      } else {
        if (L.seats.length >= 6) return;
        L.seats.push({ id: w.id, name, nation: w.nation });
      }
    }
    L.v++;
    this.pushLobby();
    this.onChange();
  }

  /** A person gone a while has the computer play their flag; back, they get it back. */
  private hostAutopilot() {
    const L = this.lobby;
    const st = this.state;
    if (!L?.started || !st || st.winner !== null || st.lost) return;
    let flipped = false;
    for (const seat of L.seats) {
      const n = st.nations[seat.nation];
      if (!n?.alive) continue;
      const here = this.live(seat.id, AUTOPILOT_MS);
      if (n.isPlayer !== here) {
        n.isPlayer = here;
        flipped = true;
        if (!here) st.log.push({ turn: st.turn, kind: "info", nations: [n.id], text: `${seat.name} has left. The computer steers ${n.name} until they're back.` });
        else st.log.push({ turn: st.turn, kind: "info", nations: [n.id], text: `${seat.name} is back at the helm of ${n.name}.` });
      }
    }
    if (flipped) {
      planAll(st);
      this.changed();
    }
  }

  private hostCheckTurn() {
    const L = this.lobby;
    const st = this.state;
    if (!L?.started || !st || st.winner !== null || st.lost) return;
    const need = this.waitingOn();
    if (!need.length) return;
    const ready = need.filter((n) => this.isReady(n));
    const t = this.now();
    let deadline = L.deadline;
    if (ready.length === need.length) {
      this.resolve();
      return;
    }
    if (ready.length * 2 >= need.length && ready.length > 0) {
      if (deadline === null) deadline = t + HURRY_MS;
    } else deadline = null;
    if (deadline !== null && t >= deadline) {
      this.resolve();
      return;
    }
    if (deadline !== L.deadline) {
      L.deadline = deadline;
      L.v++;
      this.pushLobby();
      this.onChange();
    }
  }

  private resolve() {
    const st = this.state!;
    const L = this.lobby!;
    const orders: Order[] = [];
    for (const n of st.nations) {
      if (!n.alive || !n.isPlayer) continue;
      const p = n.id === this.myNation() ? { orders: st.playerOrders, turn: st.turn } : this.plans.get(n.id);
      if (!p || p.turn !== st.turn) continue;
      orders.push(...p.orders.filter((o) => o.nation === n.id));
    }
    st.playerOrders = fixOrders(st, orders.map((o) => ({ ...o })));
    const result = endTurn(st);
    this.plans.clear();
    this.myReady = false;
    L.deadline = null;
    L.v++;
    this.pushLobby();
    this.changed(result);
    this.onResult(result, st);
  }

  private hostAct(id: string, nation: number, a: Act) {
    const st = this.state;
    if (!st || !st.nations[nation]?.alive || st.winner !== null || st.lost) return;
    // keep the host's own half-drawn arrows out of the way of planAll's tidy-up
    const mine = st.playerOrders;
    st.playerOrders = mine.filter((o) => o.nation === this.myNation());
    let text = "";
    let ok = false;
    if (a.k === "recruit") {
      ok = recruit(st, a.island, nation);
      text = ok ? `+3 troops on ${st.islands[a.island].name}` : "Not enough gold.";
    } else if (a.k === "propose") {
      if (a.to === nation || !st.nations[a.to]?.alive) return;
      const r = propose(st, a.to, a.kind, nation);
      ok = r.ok || a.kind === "gift";
      text = r.text;
      if (r.ok && st.nations[a.to].isPlayer && a.kind !== "gift") {
        const seat = this.seatOf(a.to);
        if (seat) this.note(seat.id, `${st.nations[nation].name} has an offer for you.`);
      }
      if (r.ok && a.kind === "gift" && st.nations[a.to].isPlayer) {
        const seat = this.seatOf(a.to);
        if (seat) this.note(seat.id, `${st.nations[nation].name} sends you 10 gold.`);
      }
    } else if (a.k === "answer") {
      const idx = st.offers.findIndex((o) => o.from === a.from && o.to === nation && o.kind === a.kind);
      if (idx < 0) return this.note(id, "That offer has expired.");
      text = answerOffer(st, idx, a.accept, nation);
      ok = true;
      const seat = this.seatOf(a.from);
      if (seat && st.nations[a.from].isPlayer) this.note(seat.id, `${st.nations[nation].name} ${a.accept ? "accepts" : "turns down"} your ${a.kind === "ally" ? "alliance" : a.kind === "trade" ? "trade route" : "peace"}.`);
    }
    this.note(id, text);
    if (ok) this.changed();
    else this.onChange();
  }
}
