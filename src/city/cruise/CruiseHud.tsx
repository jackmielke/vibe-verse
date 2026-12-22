/**
 * The World's HUD: which deck you are on, the E prompt at whatever is in
 * reach, the plaque or the voyage board when you read one, and a countdown
 * while the tender or the helicopter carries you. Polls `cruise.ui()`.
 */
import { useEffect, useRef, useState } from "react";
import type { Cruise, CruiseUi } from "./index";

export function CruiseHud(props: { cruise: React.MutableRefObject<Cruise | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<CruiseUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.cruise.current?.ui() ?? null;
      const show = u && (u.here || u.riding || u.near) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 150);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.cruise]);

  if (!ui) return null;
  const bg = { background: ui.night ? "rgba(10,16,34,0.78)" : "rgba(16,27,51,0.7)" };
  const panel = "glass-panel backdrop-blur-md border text-white";
  const ring = "border-[#d8b25a]/80 shadow-[0_0_18px_rgba(216,178,90,0.35)]";
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-cruise>
      {ui.card && (
        <div className={`${panel} rounded-2xl px-5 py-4 border-2 ${ring} w-[min(90vw,380px)]`} style={bg}>
          <div className="text-center text-[#e9c977] tracking-[0.25em] text-xs mb-2" style={{ fontFamily: "Georgia, serif" }}>
            🌐 {ui.card.title.toUpperCase()}
          </div>
          <div className="flex flex-col gap-1.5 text-[13px] leading-snug" style={{ fontFamily: "Georgia, serif" }}>
            {ui.card.lines.map((l, i) => (
              <div key={i} className={i === 0 ? "font-semibold" : "opacity-90"}>
                {l}
              </div>
            ))}
          </div>
        </div>
      )}
      {ui.riding && (
        <div className={`${panel} rounded-full px-5 py-2 text-sm border-2 ${ring}`} style={bg}>
          {ui.riding === "heli" ? "🚁 Helicopter tour" : "🛥️ The tender"} · {ui.left}s
        </div>
      )}
      {ui.near && !ui.riding && (
        <button
          onClick={(e) => {
            props.onAct();
            e.currentTarget.blur();
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 ${ring} hover:bg-white/10`}
          style={bg}
        >
          {ui.near.emoji} {ui.near.verb}
          {k("E")}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">{ui.near.name}</span>
        </button>
      )}
      {ui.deck && !ui.riding && !ui.near && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-[11px] uppercase tracking-[0.22em] border ${ring}`} style={{ ...bg, fontFamily: "Georgia, serif" }}>
          🌐 The World · {ui.deck}
        </div>
      )}
    </div>
  );
}
