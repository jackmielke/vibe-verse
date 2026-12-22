/**
 * The Bureau Strikes: every number and rule, pure, so every client in Vibe
 * City reaches the same raid from the same clock and
 * `src/test/cityBureau.test.ts` can play one in node.
 *
 * Once an hour, half past on the UTC clock (the Snow War has the top of the
 * hour), the Bureau's last hardliners file out of the Building Department
 * (cell 5,3) behind Undersecretary Stamford. Squads of penguin inspectors
 * walk the streets to five buildings, picked from the seed, and stamp each
 * one ON HOLD. Players knock inspectors over (snowballs, paint, water) and
 * rip the tape off a held building once no inspector is guarding it. Each
 * raid draws one Directive that changes the rules, so no two play alike.
 *
 *   0:00  warning   sirens, the doors open, Stamford reads the Directive (1 min)
 *   1:00  raid      three waves of squads go out (5 min)
 *   6:00  wrap      the result, and the Bureau Report goes to print (1 min)
 *
 * What is still ON HOLD when the raid ends stays taped up until somebody
 * frees it, between raids too. That is the ledger (`Ledger`), shared through
 * one `world_settings` row, and the Bureau Report comic is drawn from it.
 */

export const PERIOD_S = 60 * 60;
/** Half past: the Snow War owns minutes 0 to 10. */
export const OFFSET_S = 30 * 60;
export const WARN_S = 60;
export const RAID_S = 300;
export const WRAP_S = 60;

export type Phase = "quiet" | "warning" | "raid" | "wrap";

export interface RaidClock {
  phase: Phase;
  /** Which raid: its start in ms since the epoch. Also the seed. */
  id: number;
  /** Seconds into the current phase. */
  t: number;
  /** Seconds left in the phase. */
  left: number;
  /** Seconds into the raid (negative in the warning). */
  raidT: number;
  /** Seconds until the next raid starts (0 while one is on). */
  untilNext: number;
}

export function raidClock(nowMs: number, offsetMs = 0): RaidClock {
  const ms = nowMs + offsetMs - OFFSET_S * 1000;
  const periodMs = PERIOD_S * 1000;
  const base = Math.floor(ms / periodMs) * periodMs;
  const id = base + OFFSET_S * 1000;
  const s = (ms - base) / 1000;
  const raidT = s - WARN_S;
  const next = s < WARN_S ? WARN_S - s : PERIOD_S - s + WARN_S;
  if (s < WARN_S) return { phase: "warning", id, t: s, left: WARN_S - s, raidT, untilNext: next };
  if (s < WARN_S + RAID_S) return { phase: "raid", id, t: raidT, left: RAID_S - raidT, raidT, untilNext: 0 };
  if (s < WARN_S + RAID_S + WRAP_S) {
    const t = s - WARN_S - RAID_S;
    return { phase: "wrap", id, t, left: WRAP_S - t, raidT, untilNext: next };
  }
  const t = s - WARN_S - RAID_S - WRAP_S;
  return { phase: "quiet", id, t, left: PERIOD_S - s, raidT, untilNext: next };
}

/** `?bureau` pulls the next raid to a few seconds away for one visitor. */
export function forceOffset(nowMs: number, what: string | null, leadS = 8): number {
  const periodMs = PERIOD_S * 1000;
  const into = ((((nowMs - OFFSET_S * 1000) % periodMs) + periodMs) % periodMs) / 1000;
  let want = WARN_S - leadS;
  if (what === "warning") want = 1;
  else if (what === "raid") want = WARN_S + 0.5;
  else if (what === "late") want = WARN_S + 170;
  else if (what === "end") want = WARN_S + RAID_S - 3;
  else if (what === "wrap") want = WARN_S + RAID_S + 1;
  return (want - into) * 1000;
}

export function mmss(s: number): string {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

/** A small deterministic random stream (the same one the Snow War uses). */
export function rng(seed: number): () => number {
  let a = (seed ^ 0x2545f491) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- The city --------------------------------------------------------------

/** Cell (c, r) centre: the city is 9 by 9 cells of 40 m, centred on the plaza. */
export const cellX = (c: number) => c * 40 - 160;

/** Where the inspectors come out: the Building Department's forecourt. */
export const HQ = { x: 44, z: -27, street: -20 } as const;
/** The Bureau Report's board on the forecourt, facing the parade street. */
export const HQ_BOARD = { x: 48.6, z: -26.6, yaw: 0 } as const;

export interface Target {
  key: string;
  name: string;
  /** Block centre. */
  cx: number;
  cz: number;
  /** Which face of the block the barricade goes on: the street it faces. */
  face: "n" | "s" | "e" | "w";
}

/**
 * Buildings the Bureau goes after. Each has a face toward a street; the
 * barricade stands on that sidewalk, `SPOT` metres from the block centre.
 */
export const TARGETS: Target[] = [
  { key: "arcade", name: "the Vibe Arcade", cx: cellX(5), cz: cellX(4), face: "e" },
  { key: "bizrow", name: "Vibe Biz Row", cx: cellX(4), cz: cellX(3), face: "s" },
  { key: "chinatown", name: "Chinatown", cx: cellX(3), cz: cellX(3), face: "s" },
  { key: "market", name: "the Night Market", cx: cellX(1), cz: cellX(3), face: "s" },
  { key: "burj", name: "Burj Vibe", cx: cellX(4), cz: cellX(2), face: "s" },
  { key: "heights", name: "Vibe Heights", cx: cellX(5), cz: cellX(5), face: "n" },
  { key: "dude", name: "Dude Heaven", cx: cellX(6), cz: cellX(5), face: "n" },
  { key: "eiffel", name: "the Eiffel Tower", cx: cellX(5), cz: cellX(6), face: "w" },
  { key: "skyport", name: "the Volt Skyport", cx: cellX(8), cz: cellX(2), face: "s" },
  { key: "cntower", name: "the CN Tower", cx: cellX(1), cz: cellX(1), face: "s" },
  { key: "gallery", name: "the Vibe Gallery", cx: cellX(7), cz: cellX(8), face: "w" },
];

/** Sidewalk distance from the block centre (the block edge is 14). */
export const SPOT = 16.5;

export function spotOf(t: Target): { x: number; z: number; nx: number; nz: number } {
  const n = t.face === "n" ? [0, -1] : t.face === "s" ? [0, 1] : t.face === "e" ? [1, 0] : [-1, 0];
  return { x: t.cx + n[0] * SPOT, z: t.cz + n[1] * SPOT, nx: n[0], nz: n[1] };
}

/**
 * The walk from the forecourt to a building, on street centrelines only, so
 * a squad never cuts through a block: out to the parade street, along it to
 * the nearest cross street, up or down that to the target's own street,
 * along to the spot.
 */
export function routeTo(t: Target): Array<{ x: number; z: number }> {
  const s = spotOf(t);
  const pts: Array<{ x: number; z: number }> = [{ x: HQ.x, z: HQ.z }, { x: HQ.x, z: HQ.street }];
  if (t.face === "n" || t.face === "s") {
    const zs = t.cz + (t.face === "n" ? -20 : 20);
    if (zs !== HQ.street) {
      const xs = Math.abs(t.cx - 20 - HQ.x) < Math.abs(t.cx + 20 - HQ.x) ? t.cx - 20 : t.cx + 20;
      pts.push({ x: xs, z: HQ.street }, { x: xs, z: zs });
    }
    pts.push({ x: t.cx, z: zs }, { x: s.x, z: s.z });
  } else {
    const xs = t.cx + (t.face === "w" ? -20 : 20);
    pts.push({ x: xs, z: HQ.street }, { x: xs, z: t.cz }, { x: s.x, z: s.z });
  }
  // Drop zero-length legs.
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.01);
}

export function routeLength(pts: Array<{ x: number; z: number }>): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return d;
}

/** Where along a route `d` metres from its start, and which way it is heading. */
export function alongRoute(pts: Array<{ x: number; z: number }>, d: number): { x: number; z: number; yaw: number; done: boolean } {
  let left = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len || i === pts.length - 1) {
      const k = len > 0 ? Math.min(1, left / len) : 1;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z), done: left >= len && i === pts.length - 1 };
    }
    left -= len;
  }
  const p = pts[pts.length - 1];
  return { x: p.x, z: p.z, yaw: 0, done: true };
}

// ---- The rules ------------------------------------------------------------

export type DirectiveKey = "rush" | "triplicate" | "grand" | "redtape" | "lunch";

export interface Directive {
  key: DirectiveKey;
  /** What Stamford calls it. */
  title: string;
  /** What it means, in player words. */
  rule: string;
  /** What Stamford says when he reads it out. */
  line: string;
}

export const DIRECTIVES: Record<DirectiveKey, Directive> = {
  rush: {
    key: "rush",
    title: "Directive 9: Rush Hour Audit",
    rule: "Inspectors waddle fast this time",
    line: "Directive Nine. Rush Hour Audit. Waddle briskly, inspectors. Fun waits for no form.",
  },
  triplicate: {
    key: "triplicate",
    title: "Directive 27: In Triplicate",
    rule: "Bigger squads, but every stamp takes three times the ink",
    line: "Directive Twenty-Seven. Everything in triplicate. Three inspectors per building. Stamp slowly. Stamp thoroughly.",
  },
  grand: {
    key: "grand",
    title: "Directive 1: The Grand Audit",
    rule: "Stamford comes out himself with the last squad, and takes a lot of hits",
    line: "Directive One. The Grand Audit. I shall stamp the last building personally. With my good stamp.",
  },
  redtape: {
    key: "redtape",
    title: "Directive 48: Double Red Tape",
    rule: "Held buildings take twice as long to rip free",
    line: "Directive Forty-Eight. Double Red Tape. Use the strong tape, the kind that sticks to itself.",
  },
  lunch: {
    key: "lunch",
    title: "Directive 12: Mandatory Lunch",
    rule: "At 2:30 every inspector stops for a 30 second sandwich. Free everything!",
    line: "Directive Twelve. Mandatory Lunch. At two thirty precisely, all inspectors will eat a sandwich. No exceptions.",
  },
};
export const DIRECTIVE_ORDER: DirectiveKey[] = ["rush", "triplicate", "grand", "redtape", "lunch"];

/** Seconds into the raid of the Mandatory Lunch, and how long it lasts. */
export const LUNCH = { at: 150, dur: 30 } as const;

/** One squad's job. */
export interface Squad {
  target: number;
  /** Seconds into the raid it leaves the forecourt. */
  leave: number;
  size: number;
  /** Stamford walks with this squad. */
  boss: boolean;
}

export interface RaidPlan {
  id: number;
  directive: DirectiveKey;
  squads: Squad[];
}

export const TARGETS_PER_RAID = 5;
/** When each squad leaves: two at once, two a minute later, the last at 2:30. */
export const LEAVES = [0, 4, 60, 64, 150] as const;

/** The whole raid from its id: which buildings, which Directive, who goes when. */
export function planRaid(id: number): RaidPlan {
  const r = rng(Math.floor(id / 1000));
  const directive = DIRECTIVE_ORDER[Math.floor(r() * DIRECTIVE_ORDER.length)];
  const pool = TARGETS.map((_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, TARGETS_PER_RAID);
  // The far ones go first, so everybody arrives around the same time.
  picked.sort((a, b) => routeLength(routeTo(TARGETS[b])) - routeLength(routeTo(TARGETS[a])));
  const squads: Squad[] = picked.map((target, i) => ({
    target,
    leave: LEAVES[i],
    size: (directive === "triplicate" ? 3 : 2) + (r() < 0.3 ? 1 : 0),
    boss: directive === "grand" && i === picked.length - 1,
  }));
  return { id, directive, squads };
}

/** Waddle speed, m/s. */
export function walkSpeed(d: DirectiveKey): number {
  return d === "rush" ? 3.1 : 2.2;
}

/** Seconds one upright inspector takes to stamp a building on their own. */
export const STAMP_S = 48;
/** How much stamp `n` upright inspectors put on in `dt` seconds. */
export function stampRate(n: number, d: DirectiveKey, boss: boolean): number {
  if (n <= 0) return 0;
  const ink = d === "triplicate" ? 1.6 : 1;
  // Two inspectors are faster than one, but not twice as fast: one holds the form.
  const crew = Math.pow(n, 0.75) + (boss ? 1.2 : 0);
  return crew / (STAMP_S * ink);
}

/** Seconds of holding E to rip the tape off. */
export function ripSeconds(d: DirectiveKey): number {
  return d === "redtape" ? 7 : 3.5;
}

/** Hits to knock an inspector over, and Stamford. */
export const HP = { inspector: 2, boss: 8 } as const;
/** Seconds a knocked-over inspector lies flat before waddling home to try again. */
export const DOWN_S = 3;
/** And how long before they are back out of the door. */
export const RESPAWN_S = 14;
/** No upright inspector this near the barricade, or the tape can't come off. */
export const GUARD_R = 7;
/** How near the barricade you must stand to rip. */
export const RIP_R = 3.4;

export function lunchOn(d: DirectiveKey, raidT: number): boolean {
  return d === "lunch" && raidT >= LUNCH.at && raidT < LUNCH.at + LUNCH.dur;
}

/** Coins (through the city jar mirror), capped a UTC day per device. */
export const PAY = { ko: 2, free: 15, cityHolds: 40, dailyCap: 160 } as const;

export type Outcome = "city" | "bureau";
/** The Bureau wins if three or more of the five are ON HOLD when the clock runs out. */
export function outcomeOf(heldAtEnd: number): Outcome {
  return heldAtEnd >= 3 ? "bureau" : "city";
}

// ---- The ledger: what is ON HOLD, and the story so far ---------------------

/** One building's last word: held (since) or freed (by whom), at ms. */
export interface Mark {
  held: boolean;
  at: number;
  by?: string;
}

/** One raid, as the Bureau Report tells it. */
export interface RaidRecord {
  id: number;
  directive: DirectiveKey;
  targets: string[];
  /** Keys stamped ON HOLD during the raid, in order. */
  stamped: string[];
  /** Who ripped what off, in order. */
  freed: Array<{ key: string; by: string }>;
  /** Keys still ON HOLD when the clock ran out. */
  heldAtEnd: string[];
  outcome: Outcome | null;
  /** Inspectors knocked over, as counted by whoever wrote it (the most wins). */
  kos: number;
}

export interface Ledger {
  v: 1;
  marks: Record<string, Mark>;
  raids: RaidRecord[];
}

export const LEDGER_KEY = "bureau";
export const KEEP_RAIDS = 12;

export function emptyLedger(): Ledger {
  return { v: 1, marks: {}, raids: [] };
}

const NAME_RE = /[^\p{L}\p{N} '._-]/gu;
export function cleanName(s: unknown): string {
  return typeof s === "string" ? s.replace(NAME_RE, "").trim().slice(0, 24) || "Somebody" : "Somebody";
}

const isKey = (k: unknown): k is string => typeof k === "string" && TARGETS.some((t) => t.key === k);

/** Anything can be written to the row, so everything read from it is checked. */
export function sanitizeLedger(v: unknown): Ledger {
  const out = emptyLedger();
  if (!v || typeof v !== "object") return out;
  const o = v as Record<string, unknown>;
  if (o.marks && typeof o.marks === "object") {
    for (const [k, m] of Object.entries(o.marks as Record<string, unknown>)) {
      if (!isKey(k) || !m || typeof m !== "object") continue;
      const mm = m as Record<string, unknown>;
      const at = Number(mm.at);
      if (!Number.isFinite(at)) continue;
      out.marks[k] = { held: !!mm.held, at, ...(mm.by ? { by: cleanName(mm.by) } : {}) };
    }
  }
  if (Array.isArray(o.raids)) {
    for (const r of o.raids.slice(-KEEP_RAIDS * 2)) {
      if (!r || typeof r !== "object") continue;
      const rr = r as Record<string, unknown>;
      const id = Number(rr.id);
      if (!Number.isFinite(id) || !DIRECTIVE_ORDER.includes(rr.directive as DirectiveKey)) continue;
      const keys = (a: unknown) => (Array.isArray(a) ? a.filter(isKey).slice(0, TARGETS_PER_RAID * 4) : []);
      out.raids.push({
        id,
        directive: rr.directive as DirectiveKey,
        targets: keys(rr.targets),
        stamped: keys(rr.stamped),
        freed: Array.isArray(rr.freed)
          ? rr.freed
              .filter((f): f is { key: string; by: unknown } => !!f && typeof f === "object" && isKey((f as { key?: unknown }).key))
              .slice(0, 20)
              .map((f) => ({ key: f.key, by: cleanName(f.by) }))
          : [],
        heldAtEnd: keys(rr.heldAtEnd),
        outcome: rr.outcome === "city" || rr.outcome === "bureau" ? rr.outcome : null,
        kos: Math.max(0, Math.min(999, Math.floor(Number(rr.kos) || 0))),
      });
    }
  }
  out.raids = mergeRaids([], out.raids);
  return out;
}

function mergeRecord(a: RaidRecord, b: RaidRecord): RaidRecord {
  const seq = (x: string[], y: string[]) => [...x, ...y.filter((k) => !x.includes(k))];
  const freed = [...a.freed];
  for (const f of b.freed) if (!freed.some((g) => g.key === f.key && g.by === f.by)) freed.push(f);
  return {
    id: a.id,
    directive: a.directive,
    targets: seq(a.targets, b.targets),
    stamped: seq(a.stamped, b.stamped),
    freed: freed.slice(0, 20),
    // Whoever saw the end decides it; a record with an outcome beats one without.
    heldAtEnd: b.outcome && !a.outcome ? b.heldAtEnd : a.heldAtEnd,
    outcome: a.outcome ?? b.outcome,
    kos: Math.max(a.kos, b.kos),
  };
}

function mergeRaids(a: RaidRecord[], b: RaidRecord[]): RaidRecord[] {
  const by = new Map<number, RaidRecord>();
  for (const r of [...a, ...b]) {
    const have = by.get(r.id);
    by.set(r.id, have ? mergeRecord(have, r) : r);
  }
  return [...by.values()].sort((x, y) => x.id - y.id).slice(-KEEP_RAIDS);
}

/** Two copies of the ledger made into one: the latest mark per building, every raid. */
export function mergeLedger(a: Ledger, b: Ledger): Ledger {
  const marks: Record<string, Mark> = { ...a.marks };
  for (const [k, m] of Object.entries(b.marks)) if (!marks[k] || m.at > marks[k].at) marks[k] = m;
  return { v: 1, marks, raids: mergeRaids(a.raids, b.raids) };
}

export function heldKeys(l: Ledger): string[] {
  return TARGETS.filter((t) => l.marks[t.key]?.held).map((t) => t.key);
}

export function targetByKey(key: string): Target | undefined {
  return TARGETS.find((t) => t.key === key);
}

/** "Issue #N": the Bureau Report counts raids since it started printing. */
export const FIRST_RAID_MS = Date.UTC(2026, 11, 22, 8, 30);
export function issueNumber(id: number): number {
  return Math.max(1, Math.round((id - FIRST_RAID_MS) / (PERIOD_S * 1000)) + 1);
}
