/**
 * Writing a shared `world_settings` row (the sky, the weather, the holiday).
 *
 * The one rule: a supabase-js query builder is lazy. It sends nothing until
 * somebody calls `.then()` (or awaits it), so `void supabase.from(..).upsert(..)`
 * is a statement that does nothing at all. That is exactly how Vibe City's
 * God mode weather, holiday and sky button were written for three weeks:
 * every pick changed the picker's own screen, no request ever left the page,
 * the row stayed where it was in June, and the next visitor (or the same
 * person after a reload) got the old sky back. Always go through here.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export async function putWorldSetting(key: string, value: unknown): Promise<boolean> {
  try {
    const { error } = await supabase
      .from("world_settings")
      .upsert({ key, value: value as Json, updated_at: new Date().toISOString() });
    if (error) {
      console.warn(`[world_settings] ${key} not saved:`, error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn(`[world_settings] ${key} not saved:`, e);
    return false;
  }
}
