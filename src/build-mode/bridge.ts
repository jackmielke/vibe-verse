/**
 * How the rest of the app talks to Ask Vibey now that it has no button of
 * its own. The way in is the profile menu in the top right (Jack, Dec 4:
 * one place for everything). `BuildModeLauncher` still owns the panel, the
 * builder check, the build polling and Ctrl/Cmd+Shift+B; it announces what
 * it knows here, and the menu asks it to open here.
 */
import { useEffect, useState } from "react";

export type BridgeTab = "history" | "news" | "builders" | "daily" | "invite";
export type BridgeBuildState = "idle" | "build" | "live";

export interface BridgeState {
  /** May this visitor build on this page at all? */
  allowed: boolean;
  admin: boolean;
  state: BridgeBuildState;
}

const OPEN = "vibe-build-open";
const STATE = "vibe-build-state";
let last: BridgeState = { allowed: false, admin: false, state: "idle" };

export interface OpenRequest {
  tab?: BridgeTab;
  prompt?: string;
}

/** Ask the launcher to open the panel, optionally on a tab or with a prompt typed in. */
export function openBuildMode(req: OpenRequest = {}) {
  window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN, { detail: req }));
}

/** The launcher's half: listen for open requests. */
export function onOpenRequest(fn: (req: OpenRequest) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<OpenRequest>).detail ?? {});
  window.addEventListener(OPEN, h);
  return () => window.removeEventListener(OPEN, h);
}

/** The launcher's half: say what is true now. */
export function publishBuildState(s: BridgeState) {
  if (s.allowed === last.allowed && s.admin === last.admin && s.state === last.state) return;
  last = s;
  window.dispatchEvent(new CustomEvent<BridgeState>(STATE, { detail: s }));
}

/** The menu's half: whether to show the builder parts, and whether a build is running. */
export function useBuildBridge(): BridgeState {
  const [s, set] = useState<BridgeState>(last);
  useEffect(() => {
    set(last);
    const h = (e: Event) => set((e as CustomEvent<BridgeState>).detail);
    window.addEventListener(STATE, h);
    return () => window.removeEventListener(STATE, h);
  }, []);
  return s;
}
