/**
 * `lazy()` for things that open *inside* a world: sheets, dialogs, panels.
 *
 * A route's chunk going missing after a deploy is fixed by one reload, and
 * the top-level ErrorBoundary does that (lib/staleChunk.ts). For a route that
 * is right: you were leaving anyway. For a sheet opened in the middle of Vibe
 * City it is not: the reload throws you back to the loading screen, and on a
 * phone that looked like the game restarting by itself (Jack, Dec 18 2026).
 *
 * So here a stale chunk resolves to a component that draws nothing, and a
 * quiet note offers the reload for when it suits you. Any other error is
 * thrown as before.
 */
import { lazy, type ComponentType } from "react";
import { toast } from "sonner";
import { isStaleChunkError } from "@/lib/staleChunk";

let told = false;

/** Tell the player once per page that a new version is waiting. */
export function noteUpdateWaiting(): void {
  if (told) return;
  told = true;
  toast("The Vibe Verse just updated", {
    description: "Reload when it suits you to get the newest version.",
    duration: 8000,
    action: { label: "Reload", onClick: () => window.location.reload() },
  });
}

const Nothing: ComponentType<unknown> = () => null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function safeLazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((e: unknown) => {
      if (!isStaleChunkError(e)) throw e;
      noteUpdateWaiting();
      return { default: Nothing as unknown as T };
    }),
  );
}
