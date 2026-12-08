/**
 * Vibe Pier's HUD: the E prompt at a booth or a ride, the power meter while a
 * game runs, and Hop off while riding. It polls `pier.ui()` itself; the meter
 * is drawn every frame from the game's start time, the same clock the pier
 * judges a throw against.
 */
import { useEffect, useRef, useState } from "react";
import type { Pier, PierUi } from "./index";
import { meterAt } from "./layout";

export function PierHud(props: { pier: React.MutableRefObject<Pier | null>; isTouch: boolean; onAct: () => void; onHopOff: () => void }) {
  const [ui, setUi] = useState<PierUi | null>(null);
  const lastKey = useRef("");
  const needle = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.pier.current?.ui() ?? null;
      const show = u && (u.near || u.game || u.riding) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 120);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.pier]);

  const live = !!ui?.game && !ui.game.over && !ui.game.busy;
  const t0 = ui?.game?.t0 ?? 0;
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const frame = () => {
      const m = meterAt((performance.now() - t0) / 1000);
      if (needle.current) needle.current.style.left = `${m * 100}%`;
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [live, t0]);

  if (!ui) return null;
  const bg = { background: ui.night ? "rgba(20,14,48,0.7)" : "rgba(18,52,86,0.6)" };
  const panel = "glass-panel backdrop-blur-md border text-white";
  const ring = "border-amber-200/80 shadow-[0_0_20px_rgba(255,210,110,0.4)]";
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  const g = ui.game;
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-pier>
      {g && (
        <div className={`${panel} rounded-2xl px-4 py-3 border-2 ${ring} w-[min(86vw,320px)]`} style={bg}>
          <div className="flex justify-between text-xs mb-2">
            <span>
              {g.emoji} {g.name}
            </span>
            <span className="opacity-80">
              Throw {Math.min(g.throwIdx + 1, g.throws)} of {g.throws} · Hits {g.hits}
            </span>
          </div>
          <div className="relative h-4 rounded-full bg-white/15 overflow-hidden">
            <div className="absolute top-0 bottom-0 bg-emerald-400/80" style={{ left: `${(0.5 - g.zone) * 100}%`, width: `${g.zone * 200}%` }} />
            <div ref={needle} className="absolute top-[-2px] bottom-[-2px] w-1.5 -ml-[3px] rounded bg-white shadow" style={{ left: "50%" }} />
          </div>
          <div className="text-[11px] mt-2 text-center opacity-85">{g.over ? (g.hits >= 2 ? "Winner! Press E to play again." : "Press E to try again.") : "Throw when the needle is in the green."}</div>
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
          {ui.riding === "wheel" ? "🎡" : "🎠"} Hop off{k("E")}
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
