import { useEffect, useRef, useState } from "react";
import type { CinemaUi } from "@/city/cinema";

/**
 * The Vibe Cinema's full screen view: the projector's own <video> borrowed
 * into a black page over the city (the 3D screen keeps drawing from the same
 * element, so nothing reloads), with pause and a way out. Asks the browser for
 * real full screen too where it can (not on iPhone, where the fixed page over
 * everything is the full screen).
 */
export default function CinemaFullScreen({
  ui,
  attach,
  onPause,
  onClose,
  isTouch,
}: {
  ui: CinemaUi;
  attach: (host: HTMLElement | null) => void;
  onPause: () => void;
  onClose: () => void;
  isTouch: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const [chrome, setChrome] = useState(true);
  const idleRef = useRef<number | undefined>(undefined);
  const nativeRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pauseRef = useRef(onPause);
  pauseRef.current = onPause;

  // Borrow the projector's video while open.
  useEffect(() => {
    attach(screenRef.current);
    return () => attach(null);
  }, [attach]);

  // Real full screen where the browser allows it. Leaving it (Esc, the
  // browser's own button) leaves the view too.
  useEffect(() => {
    const el = rootRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    try {
      const req = el?.requestFullscreen?.bind(el) ?? el?.webkitRequestFullscreen?.bind(el);
      const r = req?.() as Promise<void> | undefined;
      if (r && typeof r.then === "function") {
        r.then(() => {
          nativeRef.current = true;
          // A phone held upright shows a widescreen film as a strip: turn it
          // sideways where the browser lets a page do that (Android Chrome).
          const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          void o?.lock?.("landscape").catch(() => undefined);
        }).catch(() => undefined);
      }
      else if (req) nativeRef.current = true;
    } catch { /* not allowed here: the fixed page is the full screen */ }
    const onChange = () => {
      const d = document as Document & { webkitFullscreenElement?: Element | null };
      if (nativeRef.current && !(document.fullscreenElement ?? d.webkitFullscreenElement)) closeRef.current();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
      const d = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else if (d.webkitFullscreenElement) d.webkitExitFullscreen?.();
    };
  }, []);

  // Keys belong to the film while it is up: Space or K pauses, Esc or F
  // leaves. Caught before the city sees them, so nobody jumps or fires.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "KeyK") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) pauseRef.current();
      } else if (e.code === "Escape" || e.code === "KeyF") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // The controls fade after a few still seconds and come back on any touch.
  const wake = () => {
    setChrome(true);
    window.clearTimeout(idleRef.current);
    idleRef.current = window.setTimeout(() => setChrome(false), 3000);
  };
  useEffect(() => {
    wake();
    return () => window.clearTimeout(idleRef.current);
  }, []);

  const show = chrome || ui.paused || !ui.canPause;
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
  return (
    <div
      ref={rootRef}
      data-cinema-keep
      data-cinema-full
      className="fixed inset-0 z-[90] bg-black select-none"
      style={{ cursor: show ? "default" : "none" }}
      onPointerMove={wake}
      onPointerDown={wake}
    >
      <div ref={screenRef} className="absolute inset-0" />
      {/* Tapping the picture pauses on a laptop; on a phone it shows the controls. */}
      <div
        className="absolute inset-0"
        onClick={() => {
          if (!isTouch) onPause();
        }}
      />
      {!ui.canPause && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center text-white/90">
            <div className="text-[11px] uppercase tracking-[0.25em] text-amber-200/90">Next up</div>
            <div className="mt-1 text-xl font-semibold">{ui.next}</div>
            <div className="mt-1 text-sm text-white/60 tabular-nums">Starts in {mmss(Math.ceil(ui.nextIn))}</div>
          </div>
        </div>
      )}
      {ui.paused && (
        <button
          aria-label="Play"
          onClick={onPause}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-20 w-20 rounded-full border-2 border-amber-300/80 text-3xl text-white backdrop-blur-md"
          style={{ background: "rgba(30,6,12,0.55)" }}
        >
          ▶
        </button>
      )}
      <div
        className={`absolute inset-x-0 bottom-0 transition-opacity duration-300 ${show ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        style={{
          background: "linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))",
          paddingBottom: "max(14px, env(safe-area-inset-bottom))",
          paddingLeft: "max(16px, env(safe-area-inset-left))",
          paddingRight: "max(16px, env(safe-area-inset-right))",
        }}
      >
        {ui.canPause && ui.runtime > 0 && (
          <div className="mb-2 h-1 w-full rounded-full bg-white/20 overflow-hidden">
            <div className="h-full bg-amber-300" style={{ width: `${Math.min(100, (ui.at / ui.runtime) * 100)}%` }} />
          </div>
        )}
        <div className="flex items-center gap-3 pt-6 text-white">
          <button
            data-cinema-full-pause
            disabled={!ui.canPause}
            onClick={onPause}
            className="rounded-full px-4 py-2.5 text-sm border-2 border-amber-300/70 hover:bg-white/10 disabled:opacity-40"
            style={{ background: "rgba(30,6,12,0.55)" }}
          >
            {ui.paused ? "▶ Play" : "⏸ Pause"}
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{ui.canPause ? ui.title : ui.next}</div>
            {ui.canPause && (
              <div className="text-[11px] text-white/70 tabular-nums">
                {mmss(ui.at)} / {mmss(ui.runtime)}
              </div>
            )}
          </div>
          <button
            data-cinema-full-exit
            onClick={onClose}
            className="rounded-full px-4 py-2.5 text-sm border-2 border-amber-300/70 hover:bg-white/10"
            style={{ background: "rgba(30,6,12,0.55)" }}
          >
            ✕ Exit{isTouch ? "" : " (Esc)"}
          </button>
        </div>
      </div>
    </div>
  );
}
