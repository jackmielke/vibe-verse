/**
 * Vibe Coaster's HUD: the Ride prompt at the station (with the wait when the
 * train is out) and Hop off while seated in the station. Polls `coaster.ui()`.
 */
import { useEffect, useRef, useState } from "react";
import type { Coaster, CoasterUi } from "./index";

export function CoasterHud(props: { coaster: React.MutableRefObject<Coaster | null>; isTouch: boolean; onAct: () => void; onHopOff: () => void }) {
  const [ui, setUi] = useState<CoasterUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.coaster.current?.ui() ?? null;
      const show = u && (u.near || u.riding) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 200);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.coaster]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white rounded-full px-5 py-2.5 text-sm border-2 border-amber-200/80 shadow-[0_0_20px_rgba(255,210,110,0.4)] hover:bg-white/10";
  const bg = { background: "rgba(18,52,86,0.6)" };
  const k = props.isTouch ? "" : " (E)";
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-coaster>
      {ui.riding ? (
        <button
          onClick={(e) => {
            props.onHopOff();
            blur(e);
          }}
          className={panel}
          style={bg}
        >
          🎢 {ui.boarding ? `Hop off${k}` : "Hold on!"}
        </button>
      ) : (
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={panel}
          style={bg}
        >
          🎢 {ui.boarding ? `Ride the Vibe Coaster${k}` : `Next train in ${ui.wait} s${k}`}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">Vibe Coaster</span>
        </button>
      )}
    </div>
  );
}
