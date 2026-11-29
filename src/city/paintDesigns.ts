/**
 * My designs: the pieces you have drawn in the paint studio, kept on this
 * device so you can spray one again, or open it and change it.
 *
 * A design is a small WebP (PNG where the browser cannot encode WebP) as a
 * data URL. The art on the walls is stored separately by src/city/graffiti.ts,
 * so deleting a design here never takes a piece off a wall.
 */

export interface PaintDesign {
  id: string;
  url: string;
  /** Width over height. */
  aspect: number;
  updated: number;
}

const KEY = "vibe.city.paint.designs";
const LAST_KEY = "vibe.city.paint.last";
export const MAX_DESIGNS = 8;

export function listDesigns(): PaintDesign[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(v)) return v.filter((d) => typeof d?.id === "string" && typeof d?.url === "string").sort((a, b) => b.updated - a.updated);
  } catch {
    /* private window */
  }
  return [];
}

function write(list: PaintDesign[]) {
  // Newest first; drop the oldest until it fits.
  let l = list.sort((a, b) => b.updated - a.updated).slice(0, MAX_DESIGNS);
  while (l.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
      return;
    } catch {
      l = l.slice(0, -1);
    }
  }
}

/** Save a design, replacing the one with the same id. */
export function saveDesign(d: Omit<PaintDesign, "updated">): PaintDesign {
  const full = { ...d, updated: Date.now() };
  write([full, ...listDesigns().filter((x) => x.id !== d.id)]);
  setLastDesign(d.id);
  return full;
}

export function deleteDesign(id: string) {
  write(listDesigns().filter((x) => x.id !== id));
}

export function lastDesignId(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function setLastDesign(id: string) {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    /* fine */
  }
}

export function newDesignId() {
  return `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}
