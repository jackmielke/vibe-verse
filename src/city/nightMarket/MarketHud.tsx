/**
 * The Night Market's HUD: the E prompt at a stall, and, while you are wearing
 * gloves (anywhere in the city), a Clap button and a way to take them off.
 *
 * It polls `market.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { NightMarket, NightMarketUi } from "./index";

export function MarketHud(props: { market: React.MutableRefObject<NightMarket | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<NightMarketUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.market.current?.ui() ?? null;
      const show = u && (u.near || u.gloves !== "none") ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.market]);

  if (!ui) return null;
  const night = ui.night;
  const bg = { background: night ? "rgba(24,8,40,0.66)" : "rgba(40,60,30,0.6)" };
  const ring = night ? "border-fuchsia-300/80 shadow-[0_0_24px_rgba(255,63,209,0.45)]" : "border-amber-200/80 shadow-[0_0_18px_rgba(255,220,120,0.35)]";
  const panel = "glass-panel backdrop-blur-md border text-white";
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-market>
      {ui.near && (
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
      {ui.gloves !== "none" && (
        <div className="flex gap-2">
          <button
            onClick={(e) => {
              props.market.current?.clap();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border ${ring} hover:bg-white/10`}
            style={bg}
          >
            👏 Clap{ui.near ? "" : k("E")}
          </button>
          <button
            onClick={(e) => {
              props.market.current?.takeOffGloves();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border border-white/30 hover:bg-white/10`}
            style={bg}
          >
            {ui.gloves === "glow" ? "🧤" : "🖐️"} Take off
          </button>
        </div>
      )}
    </div>
  );
}
