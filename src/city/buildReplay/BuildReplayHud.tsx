/**
 * The Build Replay's HUD: at the kiosk, one Watch button; while it plays, the
 * chapter being built (its name and the day it went in), a thin progress bar
 * and Skip. While it plays everything else on the page is hidden
 * (`body.vibe-build-replay`), so it reads as a film.
 *
 * It polls `replay.ui()` itself, so City.tsx only mounts it.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BuildReplay, ReplayUi } from "./index";

export function BuildReplayHud(props: { replay: React.MutableRefObject<BuildReplay | null>; isTouch: boolean; onPlay: () => void; onSkip: () => void }) {
  const [ui, setUi] = useState<ReplayUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.replay.current?.ui() ?? null;
      // Progress moves every frame; the bar only needs about a percent.
      const key = u ? JSON.stringify({ ...u, progress: Math.round(u.progress * 200) }) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(u);
      }
      id = window.setTimeout(tick, 120);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.replay]);

  const playing = !!ui?.playing;
  useEffect(() => {
    document.body.classList.toggle("vibe-build-replay", playing);
    return () => document.body.classList.remove("vibe-build-replay");
  }, [playing]);
  const skipRef = useRef(props.onSkip);
  skipRef.current = props.onSkip;
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      skipRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [playing]);

  if (!ui) return null;
  if (!ui.playing) {
    if (!ui.near) return null;
    return (
      <div className="pointer-events-auto select-none flex flex-col items-center gap-2" data-build-replay>
        <div
          className="glass-panel backdrop-blur-md border-2 border-cyan-200/70 text-white rounded-2xl px-4 py-3 w-[min(92vw,340px)] shadow-[0_0_22px_rgba(126,232,255,0.3)]"
          style={{ background: "rgba(12,22,40,0.74)" }}
        >
          <div className="font-bold">🏗️ Build Replay</div>
          <div className="mt-1 text-xs opacity-90">Watch the whole city get built, every place in the order it really went in.</div>
          <button
            onClick={(e) => {
              e.currentTarget.blur();
              props.onPlay();
            }}
            className="mt-2 w-full rounded-full px-4 py-2 text-sm font-semibold border border-cyan-200/70 bg-cyan-400/20 hover:brightness-110"
          >
            ▶ Watch it{props.isTouch ? "" : " (E)"}
          </button>
        </div>
      </div>
    );
  }
  return createPortal(
    <div data-replay-keep className="fixed inset-x-0 bottom-0 z-[60] pointer-events-none select-none flex flex-col items-center pb-[max(28px,env(safe-area-inset-bottom))]">
      <div className="text-center text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] px-4">
        {ui.finale ? (
          <>
            <div className="text-[11px] uppercase tracking-[0.35em] text-cyan-200/90">Vibe City</div>
            <div className="text-3xl sm:text-4xl font-black">Still being built.</div>
          </>
        ) : ui.name ? (
          <>
            <div className="text-[11px] uppercase tracking-[0.35em] text-cyan-200/90">
              {ui.date} · {ui.index} of {ui.count}
            </div>
            <div key={ui.name} className="text-3xl sm:text-4xl font-black animate-in fade-in zoom-in-95 duration-300">{ui.name}</div>
          </>
        ) : (
          <>
            <div className="text-[11px] uppercase tracking-[0.35em] text-cyan-200/90">Build Replay</div>
            <div className="text-3xl sm:text-4xl font-black">Before anything was here</div>
          </>
        )}
      </div>
      <div className="mt-3 w-[min(80vw,420px)] h-1 rounded-full bg-white/20 overflow-hidden">
        <div className="h-full bg-cyan-300" style={{ width: `${Math.round(ui.progress * 100)}%` }} />
      </div>
      <button
        onClick={(e) => {
          e.currentTarget.blur();
          props.onSkip();
        }}
        className="pointer-events-auto mt-3 rounded-full px-4 py-1.5 text-xs font-semibold text-white border border-white/40 bg-black/40 hover:bg-black/60"
      >
        Skip{props.isTouch ? "" : " (Esc)"}
      </button>
    </div>,
    document.body,
  );
}
