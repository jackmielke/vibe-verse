/**
 * The rare live thought on The Rock: one call to the `rock-minds` edge
 * function writes a fresh thought for everybody standing near the player at
 * once, from a few words about what just happened. One call, many bubbles.
 *
 * It is budgeted three times over, because thought bubbles are free and this
 * is not:
 *   - here: at most `PER_DAY` calls per device per day, never two inside
 *     `GAP_MS`, and only when something new has happened since the last;
 *   - in the function: per caller and for everybody per day, counted in
 *     `vibe_spend` through `vibe_spend_take` (the same counters as the voice
 *     caps), with a small cheap model and a hard token ceiling.
 * When any of that says no, the scripted thoughts in `rockLines.ts` carry on
 * and nobody can tell.
 */
import { supabase } from "@/integrations/supabase/client";

const SAVE = "city.rock.minds";
const PER_DAY = 6;
const GAP_MS = 75_000;

export interface MindAsk {
  cast: Array<{ id: string; name: string; role: string }>;
  /** Short plain phrases, newest last: "the visitor splatted Officer Dale". */
  events: string[];
  night: boolean;
  riot: boolean;
  breakOn: boolean;
}

let last = 0;
let inFlight = false;

function ledger(): { day: string; n: number } {
  const day = new Date().toISOString().slice(0, 10);
  try {
    const v = JSON.parse(localStorage.getItem(SAVE) ?? "null");
    if (v && v.day === day && typeof v.n === "number") return v;
  } catch {
    /* fresh */
  }
  return { day, n: 0 };
}

/** Is a live batch allowed right now? (Cheap; call it every frame if you like.) */
export function canThink(now = Date.now()): boolean {
  if (inFlight || now - last < GAP_MS) return false;
  if (typeof location !== "undefined" && /[?&]rockminds=off/.test(location.search)) return false;
  return ledger().n < PER_DAY;
}

/** Ask for a batch. Resolves to `{id, text}` pairs, or [] on any refusal or failure. */
export async function thinkLive(ask: MindAsk): Promise<Array<{ id: string; text: string }>> {
  if (!canThink()) return [];
  inFlight = true;
  last = Date.now();
  const l = ledger();
  try {
    localStorage.setItem(SAVE, JSON.stringify({ day: l.day, n: l.n + 1 }));
  } catch {
    /* private mode: the server cap still holds */
  }
  try {
    const { data, error } = await supabase.functions.invoke("rock-minds", { body: ask });
    if (error || !data || !Array.isArray(data.thoughts)) return [];
    const ids = new Set(ask.cast.map((c) => c.id));
    return (data.thoughts as Array<{ id?: unknown; text?: unknown }>)
      .filter((t) => typeof t.id === "string" && ids.has(t.id) && typeof t.text === "string")
      .map((t) => ({ id: t.id as string, text: (t.text as string).replace(/\s*[—–]\s*/g, ", ").slice(0, 120) }));
  } catch {
    return [];
  } finally {
    inFlight = false;
  }
}
