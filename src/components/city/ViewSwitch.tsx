/**
 * First person or third, one tap, always in the same place: right under the
 * minimap, on a laptop and on a phone (Jack, Dec 22 2026: "it should be
 * obvious that there's a button. I think there should always be a button").
 * V does the same. `read` says what the camera is doing now; when a ride or a
 * game owns the camera and has only one view, it returns null and the switch
 * steps away rather than sit there doing nothing.
 */
import { useEffect, useState } from "react";

export interface ViewNow {
  first: boolean;
  /** On a ride: glow for a moment, so nobody misses that it can be switched. */
  ride: boolean;
}

export function ViewSwitch({ read, onToggle, isTouch, hidden }: { read: () => ViewNow | null; onToggle: () => void; isTouch: boolean; hidden?: boolean }) {
  const [now, setNow] = useState<ViewNow | null>(null);
  const [glow, setGlow] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      const n = read();
      setNow((was) => (was?.first === n?.first && was?.ride === n?.ride && !was === !n ? was : n));
    }, 120);
    return () => window.clearInterval(id);
  }, [read]);
  const ride = !!now?.ride;
  useEffect(() => {
    setGlow(ride);
    if (!ride) return;
    const id = window.setTimeout(() => setGlow(false), 6000);
    return () => window.clearTimeout(id);
  }, [ride]);
  if (!now || hidden) return null;
  const seg = (on: boolean) => `rounded-full px-2.5 py-1 transition-colors ${on ? "bg-white text-slate-900" : "text-white/80"}`;
  return (
    <button
      type="button"
      onClick={(e) => {
        onToggle();
        const n = read();
        if (n) setNow(n);
        e.currentTarget.blur();
      }}
      className={`absolute z-10 flex select-none items-center justify-center gap-0.5 rounded-full border bg-black/75 p-1 text-xs font-bold shadow-[0_4px_18px_rgba(0,0,0,0.45)] transition-shadow ${glow ? "border-cyan-200 shadow-[0_0_22px_rgba(120,220,255,0.9)]" : "border-white/40"}`}
      // Centred under the minimap, whose size and corner are in LiveMap.tsx.
      style={{ left: isTouch ? 12 + 56 : 16 + 80, top: isTouch ? 64 + 112 + 18 : 118 + 160 + 18, transform: "translateX(-50%)" }}
      title={`Switch between first and third person${isTouch ? "" : " (V)"}`}
      aria-label={now.first ? "First person view. Switch to third person" : "Third person view. Switch to first person"}
      data-testid="view-switch"
      data-view={now.first ? "first" : "third"}
    >
      <span className={seg(now.first)}>1st</span>
      <span className={seg(!now.first)}>3rd</span>
      {!isTouch && <span className="px-1.5 text-[10px] font-semibold text-white/60">V</span>}
    </button>
  );
}
