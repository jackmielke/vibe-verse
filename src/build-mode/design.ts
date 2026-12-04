/**
 * "Make a thing", client side: ask the Wizard for one design, keep the last
 * few on this device, and hand one to a world to place.
 *
 * Nothing here writes to the shared world. `design` returns a thing that
 * exists only in this browser; placing it is the world's job (the Wizard
 * controller's `place`), and the function checks the design's signature
 * before anybody else sees it.
 *
 * `?wizard=local` answers from `samples.ts` instead of the network, so the
 * whole preview and place path runs in the sandbox, which cannot reach
 * Supabase.
 */
import { supabase } from "@/integrations/supabase/client";
import { deviceId } from "@/wizard/device";

import type { Thing } from "../../supabase/functions/vibe-wizard/spec.ts";
import type { Design } from "./placement";

export type DesignReply =
  | { kind: "design"; design: Design }
  | { kind: "escalate"; say: string }
  | { kind: "no"; say: string };

const RECENT_KEY = "vibe.buildMode.designs";

export const offlineDesigns = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("wizard") === "local";

function author(): string {
  try {
    return (localStorage.getItem("city.playerName") || "a builder").slice(0, 32);
  } catch {
    return "a builder";
  }
}

export async function askDesign(text: string, tier: "fast" | "smart", base?: Design | null): Promise<DesignReply> {
  if (offlineDesigns()) {
    const { sampleFor } = await import("./samples");
    await new Promise((r) => setTimeout(r, 700));
    const thing = sampleFor(text, base?.thing);
    return {
      kind: "design",
      design: { thing, token: "local", prompt: text, say: `Here is your ${thing.name}. Spin it round, then place it wherever you like.`, tier, at: Date.now() },
    };
  }
  const { data, error } = await supabase.functions.invoke("vibe-wizard", {
    body: {
      action: "design",
      device: deviceId(),
      author: author(),
      text,
      tier,
      base: base?.thing,
      token: base?.token,
    },
  });
  if (error) {
    let msg = "Vibey could not reach the workshop. Try again?";
    try {
      const ctx = (error as { context?: Response }).context;
      const j = ctx ? await ctx.json() : null;
      if (typeof j?.error === "string") msg = j.error;
    } catch {
      /* keep the friendly one */
    }
    throw new Error(msg);
  }
  if (!data?.ok) throw new Error(String(data?.error ?? "Vibey could not make that."));
  const say = String(data.say ?? "");
  if (data.verdict === "escalate") return { kind: "escalate", say };
  if (data.verdict !== "grant" || !data.thing || !data.token) return { kind: "no", say: say || "Vibey could not make that one." };
  return {
    kind: "design",
    design: { thing: data.thing as Thing, token: String(data.token), prompt: text, say, tier: data.tier === "smart" ? "smart" : "fast", at: Date.now() },
  };
}

export function recentDesigns(): Design[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((d) => d?.thing && d.token).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberDesign(d: Design): Design[] {
  const list = [d, ...recentDesigns().filter((x) => x.at !== d.at)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* a full or private store: the list just stays short */
  }
  return list;
}
