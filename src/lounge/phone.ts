/** A small screen you touch: smaller pictures, a stick, bigger buttons. */
export function isPhone(): boolean {
  try { return window.matchMedia("(max-width: 640px)").matches || (window.matchMedia("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 900); } catch { return false; }
}
