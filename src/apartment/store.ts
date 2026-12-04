/**
 * Where your apartment is kept.
 *
 * Today: this device (localStorage). Your apartment has an id, minted the
 * first time you move in, and a secret key that never leaves the device.
 *
 * Tomorrow: the `vibe_apartments` table (see
 * `supabase/migrations/*_vibe_apartments.sql`), written only through
 * `vibe_apartment_save(id, key, data)`, which stores the key's SHA-256 on
 * first save and refuses anybody who cannot show the same key after that. The
 * same capability pattern as the Wizard's device ids: no account needed, and
 * the table is public to read because an apartment is meant to be visited.
 *
 * The migration was applied on Dec 4 2026, so `CLOUD` is on: saves follow you
 * and a friend sees your latest decor even while you are away. Set it back to
 * false to go local-only without touching anything else.
 */
import { isAptId, newAptId, sanitize, tierOf, sizeRoomFor, type Apartment, type TierId } from "./state";

/*
 * Vibe Heights homes (Studio, Penthouse) are saved exactly like the Loft, each
 * under its own id and state key on this device and its own row in the cloud.
 * The Loft keeps the original keys, so it is the same home as /apartment.
 */
import { tierStarter } from "./tiers";
const sfx = (t: TierId) => (t === "loft" ? "" : `.${t}`);

/** On: `vibe_apartments` exists in the database (applied Dec 4 2026). */
export const CLOUD = true;

const K_ID = "apartment.id";
const K_KEY = "apartment.key";
const K_STATE = "apartment.state";
const K_VISITED = "apartment.visited";

function ls(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function myAptId(tier: TierId = "loft"): string {
  const s = ls();
  const key = K_ID + sfx(tier);
  let id = s?.getItem(key) ?? "";
  if (!isAptId(id)) {
    id = newAptId();
    try { s?.setItem(key, id); if (!s?.getItem(K_KEY)) s?.setItem(K_KEY, newAptId() + newAptId()); } catch { /* private mode */ }
  }
  return id;
}

function myKey(): string {
  const s = ls();
  let k = s?.getItem(K_KEY) ?? "";
  if (k.length < 16) { k = newAptId() + newAptId(); try { s?.setItem(K_KEY, k); } catch { /* private */ } }
  return k;
}

/** Your home of this tier, or null if this device has never saved one. Sizes the room for it. */
export function loadMineOrNull(tier: TierId = "loft"): Apartment | null {
  sizeRoomFor(tier);
  try {
    const raw = ls()?.getItem(K_STATE + sfx(tier));
    if (raw) return withTier(sanitize(JSON.parse(raw)), tier);
  } catch { /* corrupt: start fresh */ }
  return null;
}

export function loadMine(defaultName: string, tier: TierId = "loft"): Apartment {
  return loadMineOrNull(tier) ?? tierStarter(tier, defaultName);
}

function withTier(a: Apartment, tier: TierId): Apartment {
  if (tier === "loft") delete a.t; else a.t = tier;
  return a;
}

const saveTimers: Partial<Record<TierId, number>> = {};
export function saveMine(apt: Apartment, tier: TierId = tierOf(apt)): void {
  apt = withTier({ ...apt }, tier);
  try { ls()?.setItem(K_STATE + sfx(tier), JSON.stringify(apt)); } catch { /* full or private */ }
  if (!CLOUD) return;
  window.clearTimeout(saveTimers[tier]);
  saveTimers[tier] = window.setTimeout(() => { void saveCloud(myAptId(tier), apt); }, 1500);
}

async function saveCloud(id: string, apt: Apartment): Promise<boolean> {
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => Promise<{ error: unknown }>;
    const { error } = await rpc("vibe_apartment_save", { p_id: id, p_key: myKey(), p_name: apt.name, p_data: apt });
    return !error;
  } catch {
    return false;
  }
}

/** Somebody's apartment from the cloud, or null (not saved, offline, or cloud not switched on yet). */
export async function loadCloud(id: string): Promise<{ apt: Apartment; updatedAt: string } | null> {
  if (!CLOUD || !isAptId(id)) return null;
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const from = supabase.from as unknown as (t: string) => {
      select(c: string): { eq(k: string, v: string): { maybeSingle(): Promise<{ data: { data: unknown; updated_at: string } | null; error: unknown }> } };
    };
    const { data, error } = await from("vibe_apartments").select("data, updated_at").eq("id", id).maybeSingle();
    if (error || !data) return null;
    // A Studio or a Penthouse opens a room its own size.
    sizeRoomFor(tierOf(data.data));
    return { apt: sanitize(data.data), updatedAt: data.updated_at };
  } catch {
    return null;
  }
}

/** Resolve to null after `ms`, so a slow network never holds the loft's door shut. */
function within<T>(p: Promise<T | null>, ms = 4000): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => window.setTimeout(() => r(null), ms))]);
}

/** Somebody's apartment, but never waiting more than four seconds for it. */
export function loadCloudQuick(id: string) { return within(loadCloud(id)); }

/** True when this device has never saved a loft of its own. */
export function isFreshDevice(tier: TierId = "loft"): boolean {
  try { return !ls()?.getItem(K_STATE + sfx(tier)); } catch { return true; }
}

/**
 * A signed-in player on a new device: the newest loft their account saved
 * anywhere, to move into here. The old device keeps its own key, so this is
 * a copy that becomes this device's loft, not a shared edit of that one.
 */
export async function loadAccountLoft(tier: TierId = "loft"): Promise<Apartment | null> {
  if (!CLOUD) return null;
  return within((async () => {
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data: u } = await supabase.auth.getUser();
      const uid = u?.user?.id;
      if (!uid) return null;
      const from = supabase.from as unknown as (t: string) => {
        select(c: string): { eq(k: string, v: string): { order(c: string, o: { ascending: boolean }): { limit(n: number): Promise<{ data: { data: unknown }[] | null; error: unknown }> } } };
      };
      const { data, error } = await from("vibe_apartments").select("data").eq("owner_user", uid).order("updated_at", { ascending: false }).limit(12);
      // Newest of this tier: a Penthouse save must not move into a new device's Loft.
      const row = (data ?? []).find((r) => tierOf(r.data) === tier);
      if (error || !row) return null;
      sizeRoomFor(tier);
      return withTier(sanitize(row.data), tier);
    } catch {
      return null;
    }
  })());
}

/** Places you have visited, newest first, for the "Friends' places" list. */
export interface Visited { id: string; name: string; at: number; share?: string }
export function readVisited(): Visited[] {
  try {
    const v = JSON.parse(ls()?.getItem(K_VISITED) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => isAptId(x?.id)).slice(0, 12) : [];
  } catch { return []; }
}
export function rememberVisit(v: Visited): void {
  const list = [v, ...readVisited().filter((x) => x.id !== v.id)].slice(0, 12);
  try { ls()?.setItem(K_VISITED, JSON.stringify(list)); } catch { /* private */ }
}
