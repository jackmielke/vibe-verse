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
 * `CLOUD` stays false until that migration has been applied, so nothing here
 * makes a request that would fail. Flip it and links get short, saves follow
 * you, and a friend sees your latest decor even while you are away.
 */
import { isAptId, newAptId, sanitize, starter, type Apartment } from "./state";

/** Set to true once `vibe_apartments` exists in the database. */
export const CLOUD = false;

const K_ID = "apartment.id";
const K_KEY = "apartment.key";
const K_STATE = "apartment.state";
const K_VISITED = "apartment.visited";

function ls(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export function myAptId(): string {
  const s = ls();
  let id = s?.getItem(K_ID) ?? "";
  if (!isAptId(id)) {
    id = newAptId();
    try { s?.setItem(K_ID, id); s?.setItem(K_KEY, newAptId() + newAptId()); } catch { /* private mode */ }
  }
  return id;
}

function myKey(): string {
  const s = ls();
  let k = s?.getItem(K_KEY) ?? "";
  if (k.length < 16) { k = newAptId() + newAptId(); try { s?.setItem(K_KEY, k); } catch { /* private */ } }
  return k;
}

export function loadMine(defaultName: string): Apartment {
  try {
    const raw = ls()?.getItem(K_STATE);
    if (raw) return sanitize(JSON.parse(raw));
  } catch { /* corrupt: start fresh */ }
  return starter(defaultName);
}

let saveTimer = 0;
export function saveMine(apt: Apartment): void {
  try { ls()?.setItem(K_STATE, JSON.stringify(apt)); } catch { /* full or private */ }
  if (!CLOUD) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { void saveCloud(myAptId(), apt); }, 1500);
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
    return { apt: sanitize(data.data), updatedAt: data.updated_at };
  } catch {
    return null;
  }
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
