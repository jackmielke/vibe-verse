/**
 * Vibe '64's HUD: the E prompt, Hop off while riding, the wait for the next
 * monorail, and the puppet show's lines as a caption while you are near the
 * stage. Polls `fair.ui()` itself.
 */
import { useEffect, useRef, useState } from "react";
import type { Fair, FairUi } from "./index";

export function FairHud(props: { fair: React.MutableRefObject<Fair | null>; isTouch: boolean; onAct: () => void; onHopOff: () => void }) {
  const [ui, setUi] = useState<FairUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.fair.current?.ui() ?? null;
      const show = u && (u.near || u.riding || u.waiting !== null || u.show || u.showIn !== null) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 150);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.fair]);

  if (!ui) return null;
  const bg = { background: ui.night ? "rgba(16,20,44,0.72)" : "rgba(20,60,96,0.62)" };
  const panel = "glass-panel backdrop-blur-md border text-white";
  const ring = "border-sky-200/80 shadow-[0_0_20px_rgba(140,220,255,0.35)]";
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-fair>
      {ui.show && (
        <div className={`${panel} rounded-2xl px-4 py-2.5 border-2 border-rose-200/70 w-[min(88vw,420px)] text-center`} style={bg}>
          <div className="text-[10px] uppercase tracking-[0.2em] opacity-75">🧦 {ui.show.who}</div>
          <div className="text-sm mt-0.5 leading-snug">{ui.show.line}</div>
        </div>
      )}
      {!ui.show && ui.showIn !== null && !ui.riding && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-xs border ${ring}`} style={bg}>
          🧦 The Felt Frontier: next show in {Math.floor(ui.showIn / 60)}:{String(ui.showIn % 60).padStart(2, "0")}
        </div>
      )}
      {ui.waiting !== null && !ui.riding && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-xs border ${ring}`} style={bg}>
          🚝 Next train in {ui.waiting} s. Stay close to the kiosk.
        </div>
      )}
      {ui.riding && (
        <button
          onClick={(e) => {
            props.onHopOff();
            blur(e);
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 ${ring} hover:bg-white/10`}
          style={bg}
        >
          {ui.riding === "monorail" ? "🚝 Hop off" : "🛸 Step out"}
          {k("E")}
        </button>
      )}
      {ui.near && !ui.riding && (
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 ${ring} hover:bg-white/10`}
          style={bg}
        >
          {ui.near.emoji} {ui.near.verb}
          {k("E")}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">{ui.near.name}</span>
        </button>
      )}
    </div>
  );
}
