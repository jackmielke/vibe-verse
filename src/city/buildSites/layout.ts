/**
 * Build sites: everybody in Vibe City watches an Ask Vibey build happen
 * (Jack, Dec 25 2026: "watch it get built").
 *
 * A build is a code change. It reaches the live site only after it ships and
 * the next deploy lands, so what people see while it runs is a stand-in: a
 * blueprint disc where the builder stood, a scaffold that rises with the
 * build, blocks that fly in and stack, and a sign with the builder's name,
 * what they asked for and what the agent is doing right now.
 *
 * Pure: the record, how two copies merge, and how far along a site looks.
 * Nothing writes to a build; sites only mirror what the panel already reads.
 */

export type SiteStatus =
  | "queued"
  | "running"
  | "shipped"
  | "ready"
  | "failed"
  | "nochange"
  | "discarded"
  | "question";

export interface BuildSite {
  /** The build's id (vibe_builds.id). */
  id: string;
  /** Builder's name, as the panel shows it. */
  by: string;
  /** What they asked for, short. */
  what: string;
  x: number;
  y: number;
  z: number;
  /** When it was asked for (ms). */
  at: number;
  /** When this copy last changed (ms): the newer copy wins a merge. */
  u: number;
  status: SiteStatus;
  /** What the agent is doing, in words ("Claude is coding"). */
  step?: string;
  /** When it shipped (ms). */
  done?: number;
}

const STATUSES: SiteStatus[] = ["queued", "running", "shipped", "ready", "failed", "nochange", "discarded", "question"];
export const LIVE: SiteStatus[] = ["queued", "running"];
const ENDED_BAD: SiteStatus[] = ["failed", "nochange", "discarded"];

/** The shared row in `world_settings`. */
export const SITES_KEY = "build_sites";
/** How many sites the row keeps. */
export const MAX_SITES = 10;
/** A site older than this is forgotten. */
export const SITE_TTL_MS = 3 * 3600_000;
/** A build that went wrong leaves its site this long, then it is gone. */
export const FAILED_TTL_MS = 3 * 60_000;
/** A shipped site stays standing this long, or until the real thing arrives. */
export const SHIPPED_TTL_MS = 90 * 60_000;
/** Once the real change is in this page's bundle, the stand-in fades over this. */
export const ARRIVED_FADE_MS = 25_000;
/** A build usually takes a few minutes; progress eases toward 90% on this scale. */
export const TYPICAL_MS = 4 * 60_000;
/** Site radius in metres (the blueprint disc). */
export const RADIUS = 4.5;
/** How tall the scaffold stands when the build is done. */
export const HEIGHT = 6;
/** How far ahead of the builder a new site is put, so they can watch it. */
export const AHEAD = 7;
/** Past this distance a site is not drawn at all. */
export const DRAW_RANGE = 420;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown, n: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";

/** One site, cleaned, or null if it is not one. Used on every way in and out. */
export function cleanSite(raw: unknown): BuildSite | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 36);
  if (!/^[0-9a-f-]{8,36}$/.test(id)) return null;
  const x = num(r.x), y = num(r.y), z = num(r.z), at = num(r.at), u = num(r.u);
  if (x == null || y == null || z == null || at == null || u == null) return null;
  if (Math.abs(x) > 5000 || Math.abs(z) > 5000 || y < -400 || y > 2000) return null;
  const status = STATUSES.includes(r.status as SiteStatus) ? (r.status as SiteStatus) : null;
  if (!status) return null;
  const site: BuildSite = {
    id,
    by: text(r.by, 32) || "A builder",
    what: text(r.what, 90) || "something new",
    x, y, z, at, u, status,
  };
  const step = text(r.step, 60);
  if (step) site.step = step;
  const done = num(r.done);
  if (done != null) site.done = done;
  return site;
}

/** Statuses only move forward: a stale copy can't put a shipped site back to building. */
function rank(s: SiteStatus): number {
  if (s === "queued") return 0;
  if (s === "running" || s === "question") return 1;
  return 2;
}

/** Fold `incoming` into `sites`: per id the newer copy wins, never going backward. */
export function mergeSites(sites: BuildSite[], incoming: unknown[], now = Date.now()): BuildSite[] {
  const by = new Map<string, BuildSite>();
  for (const s of sites) by.set(s.id, s);
  for (const raw of incoming) {
    const s = cleanSite(raw);
    if (!s) continue;
    const had = by.get(s.id);
    if (!had) {
      by.set(s.id, s);
      continue;
    }
    const forward = rank(s.status) > rank(had.status);
    const back = rank(s.status) < rank(had.status);
    if (back) continue;
    if (forward || s.u > had.u) {
      // The place belongs to whoever made the site; keep the first one.
      by.set(s.id, { ...s, x: had.x, y: had.y, z: had.z, at: Math.min(had.at, s.at), done: s.done ?? had.done });
    }
  }
  return [...by.values()]
    .filter((s) => !expired(s, now))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_SITES);
}

/** Has this site had its time? */
export function expired(s: BuildSite, now: number): boolean {
  if (now - s.at > SITE_TTL_MS) return true;
  if (ENDED_BAD.includes(s.status)) return now - s.u > FAILED_TTL_MS;
  if (s.status === "shipped") return now - (s.done ?? s.u) > SHIPPED_TTL_MS;
  return false;
}

/** Turn a build from the panel's list into what a site needs to know. */
export function fromBuild(
  b: { id: string; status: string; step?: string | null; requester_name?: string | null; prompt: string; updated_at?: string },
): Pick<BuildSite, "id" | "status" | "step" | "by" | "what"> | null {
  if (!STATUSES.includes(b.status as SiteStatus)) return null;
  return {
    id: b.id,
    status: b.status as SiteStatus,
    step: text(b.step ?? "", 60) || undefined,
    by: text(b.requester_name ?? "", 32) || "A builder",
    what: shortWhat(b.prompt),
  };
}

/** The ask, short enough for a sign. The first sentence, if it is a long one. */
export function shortWhat(prompt: string): string {
  const one = text(prompt, 400);
  const first = one.split(/(?<=[.!?])\s/)[0] ?? one;
  const s = first.length >= 12 ? first : one;
  return s.length > 80 ? `${s.slice(0, 77).trimEnd()}...` : s;
}

/** Did the status or step change enough to tell everybody? */
export function changed(a: BuildSite, b: Pick<BuildSite, "status" | "step">): boolean {
  return a.status !== b.status || (a.step ?? "") !== (b.step ?? "");
}

export type Stage = "waiting" | "building" | "asking" | "built" | "held" | "arrived" | "fizzled";

/**
 * How far along it looks (0 to 1) and what the sign says. `arrivedAt` is set
 * when this page's own bundle already has the change (its What's New file).
 */
export function stageOf(s: BuildSite, now: number, arrivedAt: number | null): { stage: Stage; progress: number; fade: number } {
  if (arrivedAt != null) {
    const f = Math.min(1, Math.max(0, (now - arrivedAt) / ARRIVED_FADE_MS));
    return { stage: "arrived", progress: 1, fade: 1 - f };
  }
  if (ENDED_BAD.includes(s.status)) {
    const f = Math.min(1, Math.max(0, (now - s.u) / FAILED_TTL_MS));
    return { stage: "fizzled", progress: 0.4 * (1 - f), fade: 1 - f };
  }
  if (s.status === "shipped") return { stage: "built", progress: 1, fade: 1 };
  if (s.status === "ready") return { stage: "held", progress: 1, fade: 1 };
  const t = Math.max(0, now - s.at);
  const eased = 0.08 + 0.82 * (1 - Math.exp(-t / TYPICAL_MS));
  if (s.status === "queued") return { stage: "waiting", progress: Math.min(0.08, eased), fade: 1 };
  if (s.status === "question") return { stage: "asking", progress: eased, fade: 1 };
  return { stage: "building", progress: eased, fade: 1 };
}

/** The sign's lines. */
export function signLines(s: BuildSite, stage: Stage, now: number): { title: string; what: string; foot: string } {
  const mins = Math.max(0, Math.floor((now - s.at) / 60_000));
  const ago = mins < 1 ? "just now" : `${mins} min`;
  const what = `"${s.what}"`;
  switch (stage) {
    case "waiting":
      return { title: `${s.by} asked Vibey for`, what, foot: "Getting ready..." };
    case "building":
      return { title: `${s.by} is building`, what, foot: `${s.step || "Vibey is working on it"} · ${ago}` };
    case "asking":
      return { title: `${s.by} is building`, what, foot: "Vibey has a question for them" };
    case "built":
      return { title: `Built by ${s.by}`, what, foot: "Done! It appears with the next update" };
    case "held":
      return { title: `Built by ${s.by}`, what, foot: `Waiting for ${s.by} to ship it` };
    case "arrived":
      return { title: `Built by ${s.by}`, what, foot: "It's here now" };
    case "fizzled":
      return { title: `${s.by}'s build`, what, foot: "This one didn't make it" };
  }
}

/**
 * Where a new site goes: a few metres ahead of the builder along where the
 * camera looks, so they turn round and watch it go up in front of them.
 */
export function placeAhead(px: number, pz: number, lookX: number, lookZ: number): { x: number; z: number } {
  const l = Math.hypot(lookX, lookZ);
  if (l < 1e-3) return { x: px, z: pz };
  return { x: px + (lookX / l) * AHEAD, z: pz + (lookZ / l) * AHEAD };
}

/** Is the change in this bundle? Build mode names What's New files `<day>-<time>-<id8>.json`. */
export function arrivedIn(id: string, autoFiles: string[]): boolean {
  const id8 = id.slice(0, 8);
  return autoFiles.some((f) => f.endsWith(`-${id8}.json`) || f.endsWith(`-${id8}`));
}

/** Seeded 0..1 noise, so every copy stacks the same blocks in the same places. */
export function rand(seed: string, i: number): number {
  let h = 2166136261 ^ i;
  for (let k = 0; k < seed.length; k++) h = Math.imul(h ^ seed.charCodeAt(k), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Block slots inside the scaffold, bottom up: block i is placed once progress passes i / count. */
export const BLOCKS = 72;
export function blockSlot(id: string, i: number): { x: number; y: number; z: number; s: number } {
  const layers = 6;
  const layer = Math.floor((i / BLOCKS) * layers);
  const r = (RADIUS - 1.2) * (1 - layer * 0.11) * Math.sqrt(rand(id, i * 3));
  const a = rand(id, i * 3 + 1) * Math.PI * 2;
  const s = 0.45 + rand(id, i * 3 + 2) * 0.45;
  return { x: Math.cos(a) * r, y: 0.3 + layer * (HEIGHT / layers) * 0.9 + s / 2, z: Math.sin(a) * r, s };
}
