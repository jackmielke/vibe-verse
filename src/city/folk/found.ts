/**
 * Which hidden lookalikes this device has found (talked to), for the
 * "Lookalike 4 of 32" line in the chat panel. localStorage only, wrapped,
 * because a private window throws on access and the game must not care.
 */
import { FOLK } from "./cast";

const KEY = "city.lookalikes";

export const LOOKALIKE_TOTAL = FOLK.filter((d) => d.kind === "lookalike").length;

function read(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Mark one found; returns { count, fresh } where fresh means first time. */
export function markFound(id: string): { count: number; fresh: boolean } {
  const s = read();
  const fresh = !s.has(id);
  if (fresh) {
    s.add(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...s]));
    } catch {
      /* fine, it just won't remember */
    }
  }
  return { count: s.size, fresh };
}
