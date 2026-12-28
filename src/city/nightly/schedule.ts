/**
 * The Nightly Show: when it is and what it is. Pure, so every copy of Vibe
 * City reads the same answer from the wall clock and
 * `src/test/cityNightly.test.ts` can check it in node.
 *
 * Once a night, on San Francisco time (the city's sky already follows SF),
 * everybody in the city is called to one place for one thing. The nights
 * take turns, so tonight's show is a function of SF's date:
 *
 *   concert  The Static Bloom headline the Vibe Bowl, 8:15 PM, fireworks
 *            over the stage for the last two minutes
 *   launch   Big Steel flies at Cape Vibe, 8:15 PM (countdown at 8:16),
 *            fireworks over the pad once the tower has caught the booster
 *   bureau   the 8:30 PM Bureau raid is the main event, fireworks over the
 *            Building Department in the wrap
 *
 * The call goes out ten minutes before. Nobody hosts it: no messages, no
 * rows, every client works it out for itself. The two hourly events keep
 * their slots (Snow War :00 to :10, Bureau :30 to :37), which is why the
 * concert and the launch start at a quarter past.
 *
 * `offsetMs` shifts the clock for one visitor (`?nightly` pulls the show
 * close) and `force` picks the kind (`?nightlykind=launch`).
 */

export const SF_TZ = "America/Los_Angeles";
/** Local hour the show night is built round (8 PM in San Francisco). */
export const SHOW_HOUR = 20;
/** How long before the start the call goes out. */
export const CALL_S = 10 * 60;
/** How long after the end the "thanks for coming" line stays. */
export const AFTER_S = 60;

export type ShowKind = "concert" | "launch" | "bureau";
export const KINDS: ShowKind[] = ["concert", "launch", "bureau"];

export interface ShowDef {
  kind: ShowKind;
  emoji: string;
  /** What it is, in player words. */
  title: string;
  /** Where it is. */
  place: string;
  /** One line on what to expect. */
  blurb: string;
  /** Minutes past SHOW_HOUR, local. */
  startMin: number;
  /** Seconds the show runs. */
  lengthS: number;
  /** Seconds into the show the fireworks start and stop. */
  finale: [number, number];
  /** Launch only: seconds into the show the launch clock reads 0. */
  launchAt?: number;
  /** Fireworks palette. */
  colors: number[];
}

export const SHOWS: Record<ShowKind, ShowDef> = {
  concert: {
    kind: "concert",
    emoji: "🎸",
    title: "The Static Bloom live",
    place: "the Vibe Bowl",
    blurb: "Headline set at the Vibe Bowl, fireworks for the closer.",
    startMin: 15,
    lengthS: 600,
    finale: [480, 600],
    colors: [0xff5fa2, 0x5ff0ff, 0xffd43b, 0xb18cff, 0xffffff],
  },
  launch: {
    kind: "launch",
    emoji: "🚀",
    title: "Big Steel launch",
    place: "Cape Vibe",
    blurb: "Countdown at the pad, then fireworks once the tower catches the booster.",
    startMin: 15,
    lengthS: 240,
    launchAt: 50,
    finale: [102, 222],
    colors: [0xffffff, 0xff8a2a, 0xffd43b, 0x5ff0ff, 0xff4d4d],
  },
  bureau: {
    kind: "bureau",
    emoji: "📋",
    title: "The Big Raid",
    place: "the Building Department",
    blurb: "The Bureau strikes the whole city at once. Fireworks if we hold.",
    startMin: 30,
    lengthS: 420,
    finale: [360, 420],
    colors: [0x7dff7a, 0xffd43b, 0xffffff, 0xff5fa2, 0x5ff0ff],
  },
};

export type NightPhase = "off" | "call" | "show" | "after";

export interface NightClock {
  kind: ShowKind;
  def: ShowDef;
  /** Which show: its start, in ms since the epoch. Also the seed. */
  id: number;
  phase: NightPhase;
  /** Seconds into the show (negative before it starts). */
  t: number;
  /** Seconds until it starts (0 once it has). */
  untilStart: number;
  /** Seconds until it ends (0 once it has). */
  left: number;
  /** Seconds into the fireworks (negative before, past their end after). */
  finaleT: number;
  finaleOn: boolean;
  /** Tomorrow's kind, for the goodbye line. */
  next: ShowKind;
}

const partsFmt = (() => {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: SF_TZ,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return null;
  }
})();

/** San Francisco's wall clock at `ms`: [year, month 1-12, day, hour, minute, second]. */
export function sfParts(ms: number): [number, number, number, number, number, number] {
  if (!partsFmt) {
    // No time zone data: assume Pacific Standard Time.
    const d = new Date(ms - 8 * 3600_000);
    return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
  }
  const parts = partsFmt.formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return [get("year"), get("month"), get("day"), get("hour") % 24, get("minute"), get("second")];
}

/** The ms at which SF's wall clock reads y-m-d h:min:00. */
export function sfMs(y: number, m: number, d: number, h: number, min: number): number {
  const guess = Date.UTC(y, m - 1, d, h, min);
  // Twice, so a guess on the far side of a daylight saving change settles.
  let at = guess;
  for (let i = 0; i < 2; i++) {
    const p = sfParts(at);
    const wall = Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]);
    at = guess - (wall - at);
  }
  return at;
}

/** Days since 1970-01-01 of SF's calendar date at `ms`. */
export function sfDay(ms: number): number {
  const p = sfParts(ms);
  return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86_400_000);
}

export function kindForDay(day: number): ShowKind {
  return KINDS[((day % KINDS.length) + KINDS.length) % KINDS.length];
}

function showOn(day: number, force: ShowKind | null): { kind: ShowKind; start: number } {
  const kind = force ?? kindForDay(day);
  const d = new Date(day * 86_400_000);
  const start = sfMs(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), SHOW_HOUR, SHOWS[kind].startMin);
  return { kind, start };
}

export function nightClock(nowMs: number, offsetMs = 0, force: ShowKind | null = null): NightClock {
  const ms = nowMs + offsetMs;
  const today = sfDay(ms);
  // Tonight's, unless tonight's is over, then tomorrow's.
  let day = today;
  let { kind, start } = showOn(day, force);
  if ((ms - start) / 1000 >= SHOWS[kind].lengthS + AFTER_S) {
    day = today + 1;
    ({ kind, start } = showOn(day, force));
  }
  const def = SHOWS[kind];
  const t = (ms - start) / 1000;
  const phase: NightPhase = t < -CALL_S ? "off" : t < 0 ? "call" : t < def.lengthS ? "show" : t < def.lengthS + AFTER_S ? "after" : "off";
  const finaleT = t - def.finale[0];
  return {
    kind,
    def,
    id: start,
    phase,
    t,
    untilStart: Math.max(0, -t),
    left: Math.max(0, def.lengthS - t),
    finaleT,
    finaleOn: t >= def.finale[0] && t < def.finale[1],
    next: force ?? kindForDay(day + 1),
  };
}

/**
 * The offset that puts this visitor at a moment of tonight's show, for
 * `?nightly=call|show|launch|finale|after` (anything else: 8 s before it starts).
 */
export function forceOffset(nowMs: number, what: string | null, force: ShowKind | null = null): number {
  const c = nightClock(nowMs, 0, force);
  const def = c.def;
  let want = -8;
  if (what === "call") want = -CALL_S + 5;
  else if (what === "show") want = 0.5;
  else if (what === "launch") want = (def.launchAt ?? 0) - 12;
  else if (what === "finale") want = def.finale[0] - 3;
  else if (what === "after") want = def.lengthS + 1;
  return (want - c.t) * 1000;
}

/** "8:15 PM" for a show start, in SF time. */
export function sfClockLabel(ms: number): string {
  const p = sfParts(ms);
  const h = p[3] % 12 || 12;
  return `${h}:${String(p[4]).padStart(2, "0")} ${p[3] < 12 ? "AM" : "PM"}`;
}

export function mmss(s: number): string {
  const n = Math.max(0, Math.ceil(s));
  const m = Math.floor(n / 60);
  return `${m}:${String(n % 60).padStart(2, "0")}`;
}

// ---- Fireworks: the plan is pure, so everybody sees the same burst ----------

export type BurstKind = "peony" | "willow" | "ring" | "crackle";

export interface Burst {
  /** Seconds into the finale it bursts. */
  at: number;
  /** Offset from the show's fireworks spot, metres. */
  x: number;
  z: number;
  /** Height of the burst over the spot. */
  h: number;
  kind: BurstKind;
  color: number;
  color2: number;
  /** Speed of the stars, m/s. */
  speed: number;
}

export function rng(seed: number): () => number {
  let s = (Math.floor(seed / 1000) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Every burst of one show's finale, in order. Slow to start, a steady middle,
 * and a barrage in the last twelve seconds.
 */
export function finalePlan(id: number, def: ShowDef): Burst[] {
  const r = rng(id);
  const len = def.finale[1] - def.finale[0];
  const out: Burst[] = [];
  const kinds: BurstKind[] = ["peony", "peony", "willow", "ring", "crackle"];
  let at = 1;
  while (at < len - 2) {
    const u = at / len;
    const barrage = at > len - 14;
    const pick = (a: number[]) => a[Math.floor(r() * a.length)];
    const kind = barrage ? (r() < 0.5 ? "peony" : "crackle") : kinds[Math.floor(r() * kinds.length)];
    out.push({
      at,
      x: (r() - 0.5) * (barrage ? 70 : 50),
      z: (r() - 0.5) * 30,
      h: 55 + r() * 30 + (kind === "willow" ? 10 : 0),
      kind,
      color: pick(def.colors),
      color2: pick(def.colors),
      speed: kind === "willow" ? 10 + r() * 3 : kind === "ring" ? 15 : 13 + r() * 6,
    });
    at += barrage ? 0.3 + r() * 0.25 : u < 0.25 ? 2.4 + r() * 1.2 : 1.1 + r() * 1.1;
  }
  return out;
}
