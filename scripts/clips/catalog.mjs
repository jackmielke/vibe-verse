/**
 * The clip library's catalog: every feature of the Vibe Verse worth a clip.
 *
 * Each entry is { id, title, world, area, tags[], plan }. `plan` is a
 * world-film plan (see lib.mjs) or null for "on the list, not planned yet",
 * which the tracker shows as to-do. Ids are permanent: they name the files.
 */
import { IMPORTED } from "./catalog/imported.mjs";
import { CITY } from "./catalog/city.mjs";
import { WORLDS } from "./catalog/worlds.mjs";

// Filming order: the new plans first (they need checking), then the shots
// that already worked in another book.
const rows = [...CITY, ...WORLDS, ...IMPORTED];

export const CLIPS = rows.map(([id, title, world, area, tags, plan]) => ({
  id, title, world, area,
  tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
  plan: plan ?? null,
}));

const seen = new Set();
for (const c of CLIPS) {
  if (seen.has(c.id)) throw new Error(`duplicate clip id ${c.id}`);
  seen.add(c.id);
}
