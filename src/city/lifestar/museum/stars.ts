/**
 * Idea stars in the Unknown: the ones you left (this device, always), a few
 * starter ideas, and everybody else's from the `vibe-stars` edge function
 * when it is there. Ideas are made only of chosen words
 * (supabase/functions/vibe-stars/ideas.ts), so a stranger's star is safe to
 * draw for everybody. If the function is missing or the network is down,
 * the room still works with your own stars and the starters.
 */
import { supabase } from "@/integrations/supabase/client";
import { SEED_IDEAS, validIdea, type Idea } from "../../../../supabase/functions/vibe-stars/ideas.ts";

export interface IdeaStar {
  id: string;
  idea: Idea;
  /** Who left it, if they were signed in and gave a name. */
  by?: string;
  mine?: boolean;
  seed?: boolean;
}

const KEY = "city.lifestar.ideas";
const DEVICE = "city.lifestar.device";
/** At most this many of your own are kept on the device. */
const KEEP = 30;

export function seedStars(): IdeaStar[] {
  return SEED_IDEAS.map((idea, i) => ({ id: `seed-${i}`, idea, seed: true, by: "the Life Star crew" }));
}

export function myStars(): IdeaStar[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Array<{ id: string; idea: unknown }>;
    return v.filter((s) => typeof s?.id === "string" && validIdea(s.idea)).map((s) => ({ id: s.id, idea: s.idea as Idea, mine: true }));
  } catch {
    return [];
  }
}

function device(): string {
  try {
    let d = localStorage.getItem(DEVICE);
    if (!d) {
      d = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(DEVICE, d);
    }
    return d;
  } catch {
    return "nodevice";
  }
}

/** Everybody's recent stars, or [] when the function is not there. */
export async function sharedStars(): Promise<IdeaStar[]> {
  try {
    const { data, error } = await supabase.functions.invoke("vibe-stars", { body: { action: "list" } });
    if (error || !data || !Array.isArray(data.stars)) return [];
    return (data.stars as Array<{ id: number | string; words: unknown; name?: string | null }>)
      .filter((s) => validIdea(s.words))
      .map((s) => ({ id: `s-${s.id}`, idea: s.words as Idea, by: typeof s.name === "string" && s.name ? s.name : undefined }));
  } catch {
    return [];
  }
}

/** Keep it here, and send it to the sky everybody sees. Returns the local star at once. */
export function leaveStar(idea: Idea): IdeaStar {
  const star: IdeaStar = { id: `m-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`, idea, mine: true };
  try {
    const all = [...myStars(), star].slice(-KEEP).map((s) => ({ id: s.id, idea: s.idea }));
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: the star still shows until you leave */
  }
  void supabase.functions.invoke("vibe-stars", { body: { action: "place", words: idea, device: device() } }).catch(() => undefined);
  return star;
}
