/**
 * The handshake between Ask Vibey's "Make a thing" and a world you can build in.
 *
 * Ask Vibey lives on every page and knows nothing about three.js; a world
 * that can take a design (Vibe Island, via the Wizard's layer) registers a
 * placer here while it is mounted. Placing hands the design over and closes
 * the panel; the world shows a ghost you steer, and publishes its state here
 * so `PlacementHud` (mounted once in App) can draw the buttons over it.
 *
 * From a page with no placer, the design waits in sessionStorage and the
 * player is sent to Vibe Island, which picks it up as soon as it registers.
 */
import { useSyncExternalStore } from "react";

import type { Thing } from "../../supabase/functions/vibe-wizard/spec.ts";

export interface Design {
  thing: Thing;
  /** The function's signature over the thing; placing needs it. */
  token: string;
  /** What was asked for, for the list of recent designs. */
  prompt: string;
  /** What Vibey said about it. */
  say: string;
  tier: "fast" | "smart";
  at: number;
}

export interface Placer {
  /** Where things go, in words: "Vibe Island". */
  where: string;
  begin(design: Design): void;
}

export interface Placing {
  name: string;
  /** The size dial, 0.25 to 4. */
  scale: number;
  /** Which way it faces, degrees. */
  yaw: number;
  busy: boolean;
  error: string | null;
  /** Placed, for the short celebration before the HUD goes. */
  done: boolean;
  rotate(deg: number): void;
  grow(factor: number): void;
  confirm(): void;
  cancel(): void;
}

const PENDING_KEY = "vibe.buildMode.placeDraft";
/** The world you are sent to when the page you are on cannot take a design. */
export const PLACE_ROUTE = "/city";

let placer: Placer | null = null;
let placing: Placing | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function registerPlacer(p: Placer): () => void {
  placer = p;
  emit();
  const pending = takePending();
  if (pending) window.setTimeout(() => placer === p && p.begin(pending), 400);
  return () => {
    if (placer === p) placer = null;
    if (placing) setPlacing(null);
    emit();
  };
}

export const currentPlacer = () => placer;
export const usePlacer = () => useSyncExternalStore(subscribe, () => placer, () => null);

export function setPlacing(p: Placing | null) {
  placing = p;
  emit();
}
export const usePlacing = () => useSyncExternalStore(subscribe, () => placing, () => null);

export function stashPending(d: Design) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(d));
  } catch {
    /* private mode: the player asks again on the island */
  }
}

export function takePending(): Design | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    const d = JSON.parse(raw) as Design;
    return d?.thing && d.token ? d : null;
  } catch {
    return null;
  }
}
