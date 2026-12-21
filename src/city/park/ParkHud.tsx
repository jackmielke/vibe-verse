/**
 * Vibe Park's HUD: the Ride prompt at a ride's gate (with the wait when it is
 * out), the coaster's view switch while you ride, and Hop off while the ride
 * is stopped. Polls `park.ui()`.
 */
import { useEffect, useRef, useState } from "react";
import type { Park, ParkUi, RideKind } from "./index";

const NAMES: Record<RideKind, string> = { coaster: "Hypernova", drop: "Sky Drop", swing: "Star Swing" };
const EMOJI: Record<RideKind, string> = { coaster: "🎢", drop: "🗼", swing: "🎠" };

export function ParkHud(props: { park: React.MutableRefObject<Park | null>; isTouch: boolean; onAct: () => void; onView: () => void }) {
  const [ui, setUi] = useState<ParkUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.park.current?.ui() ?? null;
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
  }, [props.park]);

  if (!ui) return null;
  const kind = (ui.riding ?? ui.near) as RideKind;
  const panel = "glass-panel backdrop-blur-md border text-white rounded-full px-5 py-2.5 text-sm border-2 border-fuchsia-300/80 shadow-[0_0_20px_rgba(255,79,216,0.35)] hover:bg-white/10";
  const bg = { background: "rgba(40,14,80,0.62)" };
  const k = props.isTouch ? "" : " (E)";
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-park>
      {ui.riding ? (
        <div className="flex gap-2">
          {ui.riding === "coaster" && (
            <button
              onClick={(e) => {
                props.onView();
                blur(e);
              }}
              className={panel}
              style={bg}
            >
              {ui.view === "pov" ? "👀 Watch the train" : "🎢 Front seat"}
              {props.isTouch ? "" : " (V)"}
            </button>
          )}
          <button
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className={panel}
            style={bg}
          >
            {EMOJI[kind]} {ui.boarding ? `Hop off${k}` : "Hold on!"}
          </button>
        </div>
      ) : (
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={panel}
          style={bg}
        >
          {EMOJI[kind]} {ui.boarding ? `Ride ${NAMES[kind]}${k}` : `Next ride in ${ui.wait} s${k}`}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">Vibe Park</span>
        </button>
      )}
    </div>
  );
}
