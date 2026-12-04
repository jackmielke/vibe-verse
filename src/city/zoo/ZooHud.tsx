/**
 * The Vibe Safari's HUD: the E prompt, Ranger Kiki's commentary on a ride,
 * the 📸 Snap and Hop off buttons, the Safari Log and the Golden Giraffe
 * hint. It polls `zoo.ui()` itself, four times a second, so City.tsx only
 * has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Zoo, ZooUi } from "./index";
import { SPECIES, SPECIES_INFO } from "./layout";

export function ZooHud(props: {
  zoo: React.MutableRefObject<Zoo | null>;
  isTouch: boolean;
  onAct: () => void;
  onSnap: () => void;
  onHopOff: () => void;
}) {
  const [ui, setUi] = useState<ZooUi | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const lastFlash = useRef(0);
  const lastKey = useRef("");
  useEffect(() => {
    const id = window.setInterval(() => {
      const u = props.zoo.current?.ui() ?? null;
      const show = u && (u.near || u.riding) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      if (u && u.flash !== lastFlash.current) {
        if (lastFlash.current !== 0 || u.flash > 0) {
          setFlashOn(true);
          window.setTimeout(() => setFlashOn(false), 140);
        }
        lastFlash.current = u.flash;
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [props.zoo]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(48,36,16,0.6)" };
  const k = props.isTouch ? "" : " (E)";
  return (
    <div className="flex flex-col items-center gap-2" data-zoo>
      {flashOn && <div className="fixed inset-0 bg-white/70 pointer-events-none z-[60]" />}
      {ui.riding ? (
        <div className={`${panel} rounded-2xl px-4 py-2.5 max-w-[24rem] border-amber-200/50`} style={bg}>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-amber-200/90">
            <span>🚙 Ranger Kiki</span>
            <div className="flex-1 h-1 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-amber-300/80" style={{ width: `${Math.round(ui.progress * 100)}%`, transition: "width 0.25s linear" }} />
            </div>
          </div>
          <div className="text-sm leading-snug mt-1 min-h-[2.5em]">{ui.caption || "…"}</div>
        </div>
      ) : (
        <div className={`${panel} rounded-2xl px-4 py-2 text-center border-amber-200/40`} style={bg}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200/90">🦒 Vibe Safari</div>
          <div className="text-[11px] text-white/80">
            Safari Log {ui.log.seen}/{ui.log.total}{" "}
            <span className="tracking-tight">
              {SPECIES.map((s) => (
                <span key={s} className={ui.log.seenList.includes(s) ? "" : "opacity-25 grayscale"} title={SPECIES_INFO[s].name}>
                  {SPECIES_INFO[s].emoji}
                </span>
              ))}
            </span>
            {ui.log.golden > 0 && <span className="text-amber-300"> · ✨×{ui.log.golden}</span>}
          </div>
        </div>
      )}
      <div
        className={`${panel} rounded-full px-3 py-1 text-[11px] pointer-events-none ${ui.golden.out ? "border-amber-300/80 text-amber-100 shadow-[0_0_18px_rgba(255,210,90,0.45)]" : "border-white/20 text-white/70"}`}
        style={bg}
      >
        {ui.golden.out
          ? ui.golden.close
            ? "✨ She's right here! Photograph her!"
            : `✨ Golden Giraffe spotted ${ui.golden.hint} · ${ui.golden.mins} min left`
          : `Golden Giraffe: not out now · next chance in about ${ui.golden.mins} min`}
      </div>
      {ui.toast && (
        <div className={`${panel} rounded-2xl px-4 py-1.5 text-xs text-amber-50 border-amber-200/40 pointer-events-none max-w-[24rem] text-center`} style={bg}>
          {ui.toast}
        </div>
      )}
      <div className="flex gap-2">
        {ui.riding ? (
          <>
            <button
              onClick={(e) => {
                props.onSnap();
                e.currentTarget.blur();
              }}
              className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 border-amber-200/70 hover:bg-white/10 shadow-[0_0_24px_rgba(255,214,120,0.35)]`}
              style={bg}
            >
              📸 Snap{k}
            </button>
            <button
              onClick={(e) => {
                props.onHopOff();
                e.currentTarget.blur();
              }}
              className={`${panel} rounded-full px-4 py-2.5 text-sm border border-white/30 hover:bg-white/10`}
              style={bg}
            >
              Hop off{props.isTouch ? "" : " (Space)"}
            </button>
          </>
        ) : (
          ui.action && (
            <button
              onClick={(e) => {
                props.onAct();
                e.currentTarget.blur();
              }}
              className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 border-amber-200/70 hover:bg-white/10 shadow-[0_0_24px_rgba(255,214,120,0.35)]`}
              style={bg}
            >
              {ui.action.emoji} {ui.action.label}
              {k}
            </button>
          )
        )}
      </div>
    </div>
  );
}
