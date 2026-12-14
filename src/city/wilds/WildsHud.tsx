/**
 * The Wilds' HUD: the E prompt (read a glyph, light a brazier, open the
 * sarcophagus, the star shaft, the Sphinx, a Watcher), the card you are
 * reading, the Sphinx's riddle, and the braziers' count in the Sun Chamber.
 *
 * It polls `wilds.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Wilds, WildsUi } from "./index";

export function WildsHud(props: { wilds: React.MutableRefObject<Wilds | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<WildsUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.wilds.current?.ui() ?? null;
      const show = u && (u.near || u.card || u.riddle || u.braziers) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.wilds]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(42,28,12,0.72)" };
  const ring = "border-amber-300/80 shadow-[0_0_22px_rgba(255,190,90,0.35)]";
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none max-w-[92vw]" data-wilds>
      {ui.dash && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-sm font-semibold tabular-nums border-amber-200/60`} style={bg}>
          🏃 Pyramid Dash {ui.dash.t.toFixed(1)}s{ui.dash.best != null ? <span className="ml-2 text-xs opacity-70">best {ui.dash.best.toFixed(1)}s</span> : null}
        </div>
      )}
      {ui.scarabs && ui.scarabs.found > 0 && (
        <div className={`${panel} rounded-full px-3 py-1 text-xs border-amber-200/40`} style={bg}>
          🪲 Golden scarabs {ui.scarabs.found} of {ui.scarabs.total}
        </div>
      )}
      {ui.braziers && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-xs border-amber-200/50`} style={bg}>
          {ui.braziers.solved ? "☀️ The way up is open" : `🔥 Braziers lit: ${ui.braziers.lit} of ${ui.braziers.total}`}
        </div>
      )}
      {ui.card && (
        <div className={`${panel} rounded-2xl px-5 py-4 border-2 ${ring} w-[min(440px,92vw)]`} style={bg}>
          <div className="flex items-start justify-between gap-3">
            <div className="text-[11px] uppercase tracking-[0.2em] text-amber-200/90">{ui.card.title}</div>
            <button
              onClick={(e) => {
                props.wilds.current?.closeCard();
                blur(e);
              }}
              className="text-white/60 hover:text-white text-sm leading-none"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-amber-50">{ui.card.text}</p>
        </div>
      )}
      {ui.riddle && (
        <div className={`${panel} rounded-2xl px-5 py-4 border-2 ${ring} w-[min(460px,92vw)]`} style={bg}>
          <div className="text-[11px] uppercase tracking-[0.2em] text-amber-200/90">🦁 The Vibe Sphinx asks</div>
          <p className="mt-2 text-sm leading-relaxed text-amber-50">{ui.riddle.q}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {ui.riddle.a.map((a, i) => {
              const picked = ui.riddle!.answered === i;
              const tone = picked ? (ui.riddle!.ok ? "bg-emerald-500/40 border-emerald-300" : "bg-rose-500/40 border-rose-300") : "border-white/30 hover:bg-white/10";
              return (
                <button
                  key={a}
                  disabled={ui.riddle!.answered !== null}
                  onClick={(e) => {
                    props.wilds.current?.answer(i);
                    blur(e);
                  }}
                  className={`rounded-full border px-4 py-1.5 text-sm ${tone}`}
                >
                  {a}
                </button>
              );
            })}
          </div>
          {ui.riddle.answered !== null && (
            <p className="mt-3 text-xs text-amber-100/90">
              {ui.riddle.ok ? "\"Correct. You may pass, small one. The glyphs inside tell the order of the fires.\"" : "\"No.\" The Sphinx closes its eyes. A new riddle comes with tomorrow's sun."}
            </p>
          )}
        </div>
      )}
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
          {props.isTouch ? "" : " (E)"}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">{ui.near.name}</span>
        </button>
      )}
    </div>
  );
}
