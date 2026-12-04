/**
 * Warm the sign-in dialog's 3D arch before anybody opens it.
 *
 * The dialog itself is light; what made it feel slow was the iridescent arch,
 * which needs three.js (a lazy chunk, on purpose) and a 560 KB GLB, both of
 * which used to start downloading on the tap that opened the dialog. So the
 * arch landed a second after the pop-up did. Now the log in button asks for
 * both while the page is idle, and again (immediately) the moment a pointer
 * or finger reaches for it.
 *
 * Signed-in visitors never call this, and a connection that asked to save
 * data only gets the hover/tap preload, never the idle one.
 */
let started = false;

export function preloadAuthArt(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  void import("@/components/VibeArc")
    .then((m) => m.preloadArcModel())
    .catch(() => {
      started = false;
    });
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** Preload once the page has settled. Returns a cancel for an effect cleanup. */
export function preloadAuthArtWhenIdle(): () => void {
  if (typeof window === "undefined") return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return () => {};
  const w = window as IdleWindow;
  /* A short delay first, so the idle callback is not the very first idle
     moment of a page that is still streaming in its own world. */
  let idle = 0;
  const timer = window.setTimeout(() => {
    if (w.requestIdleCallback) idle = w.requestIdleCallback(preloadAuthArt, { timeout: 4000 });
    else preloadAuthArt();
  }, 1500);
  return () => {
    window.clearTimeout(timer);
    if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle);
  };
}
