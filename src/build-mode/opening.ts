/**
 * Ask Vibey opens in two pieces: a shell drawn the instant you click (it is
 * in the launcher's own bundle), then the real panel when its code arrives,
 * usually already prefetched. Both play the same slide-in, timed from the
 * click, so the hand-over is invisible: whichever is on screen picks the
 * animation up where it is instead of starting it again.
 */
let openedAt = 0;

/** Call on the click (or the shortcut) that opens the panel. */
export function markOpen() {
  openedAt = performance.now();
}

/** Milliseconds since the panel was asked to open. */
export function sinceOpen(): number {
  return openedAt ? performance.now() - openedAt : Infinity;
}

/** A negative animation-delay that resumes the slide-in where it is. */
export function introStyle(): { animationDelay: string } | undefined {
  const t = sinceOpen();
  return Number.isFinite(t) ? { animationDelay: `-${Math.round(t)}ms` } : undefined;
}
